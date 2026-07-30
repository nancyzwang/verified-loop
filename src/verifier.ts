import { digest } from "./canonical.ts";
import type { Signer } from "./signer.ts";
import type {
  EvidenceCheck,
  EvidenceReceipt,
  JobManifest,
  Observation,
  UnsignedReceipt,
} from "./types.ts";

function fact(
  observations: Observation[],
  source: string,
  name: string,
): string | number | boolean {
  const observation = observations.find((item) => item.source === source);
  if (!observation || !(name in observation.facts)) {
    throw new Error(`Missing trusted fact ${source}.${name}`);
  }
  return observation.facts[name];
}

export function verifyRun(
  manifest: JobManifest,
  observations: Observation[],
  requestedAction: string,
  now: Date,
  signer: Signer,
): EvidenceReceipt {
  const expected = Number(
    fact(observations, "github-compare-api", "expectedCommitCount"),
  );
  const apiCount = Number(
    fact(observations, "github-compare-api", "commitCount"),
  );
  const localCount = Number(fact(observations, "git-local", "commitCount"));
  const metadataPresent = Boolean(
    fact(observations, "pull-requests", "requiredMetadataPresent"),
  );
  const conflictsReported = Boolean(
    fact(observations, "pull-requests", "unresolvedConflictsReported"),
  );
  const observedHead = String(
    observations.find((item) => item.resource === "repository-head")?.facts
      .headSha ?? "",
  );

  const checks: EvidenceCheck[] = [
    {
      name: "commit-range-reconciled",
      result:
        apiCount === expected && localCount === expected ? "pass" : "fail",
      summary:
        apiCount === expected && localCount === expected
          ? `${expected} commits reconciled across API and local Git`
          : `expected ${expected}, API returned ${apiCount}, local Git counted ${localCount}`,
      sources: ["github-compare-api", "git-local"],
    },
    {
      name: "required-metadata-present",
      result: metadataPresent ? "pass" : "fail",
      summary: metadataPresent
        ? "required pull-request metadata is present"
        : "required pull-request metadata is missing",
      sources: ["pull-requests"],
    },
    {
      name: "unresolved-conflicts-reported",
      result: conflictsReported ? "pass" : "fail",
      summary: conflictsReported
        ? "unresolved conflicts are surfaced for human review"
        : "unresolved conflicts were not reported",
      sources: ["pull-requests"],
    },
    {
      name: "resource-state-bound",
      result: observedHead === manifest.subject.headSha ? "pass" : "fail",
      summary:
        observedHead === manifest.subject.headSha
          ? `repository state is ${observedHead}`
          : `manifest binds ${manifest.subject.headSha}, observed ${observedHead}`,
      sources: ["git-local"],
    },
    {
      name: "action-declared",
      result:
        manifest.actions.permittedAfterVerification.includes(requestedAction) &&
        !manifest.actions.prohibited.includes(requestedAction)
          ? "pass"
          : "fail",
      summary: `requested action is ${requestedAction}`,
      sources: ["job-manifest"],
    },
  ];

  const unsigned: UnsignedReceipt = {
    version: 1,
    job: manifest.job,
    owner: manifest.owner,
    manifestDigest: digest(manifest),
    subject: {
      repository: manifest.subject.repository,
      headSha: manifest.subject.headSha,
    },
    issuedAt: now.toISOString(),
    requestedAction,
    checks,
    decision: checks.every((check) => check.result === "pass")
      ? "allow"
      : "deny",
  };

  return {
    ...unsigned,
    signature: signer.sign(unsigned),
  };
}

export function receiptSignatureIsValid(
  receipt: EvidenceReceipt,
  signer: Signer,
): boolean {
  const { signature, ...unsigned } = receipt;
  return signer.verify(unsigned, signature);
}

