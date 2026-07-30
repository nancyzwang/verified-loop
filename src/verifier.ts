import { digest } from "./canonical.ts";
import type { SignatureVerifier, Signer } from "./signer.ts";
import type {
  EvidenceCheck,
  EvidenceReference,
  EvidenceReceipt,
  JobManifest,
  Observation,
  UnsignedReceipt,
} from "./types.ts";

type CheckFactory = () => EvidenceCheck;

function fact(
  observations: Observation[],
  source: string,
  name: string,
): string | number | boolean {
  const observation = observations.find((item) => item.source === source);
  if (!observation || !(name in observation.facts)) {
    throw new Error(`Missing trusted fact ${source}.${name}`);
  }
  return observation.facts[name]!;
}

function evidenceFor(
  observations: Observation[],
  sources: string[],
): EvidenceReference[] {
  return observations
    .filter((observation) => sources.includes(observation.source))
    .map(({ source, resource, observedAt, contentDigest }) => ({
      source,
      resource,
      observedAt,
      contentDigest,
    }));
}

function check(
  observations: Observation[],
  input: Omit<EvidenceCheck, "evidence">,
): EvidenceCheck {
  return {
    ...input,
    evidence: evidenceFor(observations, input.sources),
  };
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

  const declaredChecks: Record<string, CheckFactory> = {
    "commit-range-reconciled": () =>
      check(observations, {
        name: "commit-range-reconciled",
        result:
          apiCount === expected && localCount === expected ? "pass" : "fail",
        summary:
          apiCount === expected && localCount === expected
            ? `${expected} commits reconciled across API and local Git`
            : `expected ${expected}, API returned ${apiCount}, local Git counted ${localCount}`,
        sources: ["github-compare-api", "git-local"],
      }),
    "required-metadata-present": () =>
      check(observations, {
        name: "required-metadata-present",
        result: metadataPresent ? "pass" : "fail",
        summary: metadataPresent
          ? "required pull-request metadata is present"
          : "required pull-request metadata is missing",
        sources: ["pull-requests"],
      }),
    "unresolved-conflicts-reported": () =>
      check(observations, {
        name: "unresolved-conflicts-reported",
        result: conflictsReported ? "pass" : "fail",
        summary: conflictsReported
          ? "unresolved conflicts are surfaced for human review"
          : "unresolved conflicts were not reported",
        sources: ["pull-requests"],
      }),
  };

  const checks: EvidenceCheck[] = manifest.checks.map((name) => {
    const createCheck = declaredChecks[name];
    return createCheck
      ? createCheck()
      : check(observations, {
          name,
          result: "fail",
          summary: `no trusted implementation exists for declared check ${name}`,
          sources: [],
        });
  });

  const requiredSources = Object.entries(manifest.sources)
    .filter(([, requirement]) => requirement !== "optional")
    .map(([source]) => source);
  const observedSources = new Set(
    observations.map((observation) => observation.source),
  );
  const missingSources = requiredSources.filter(
    (source) => !observedSources.has(source),
  );
  checks.push(
    check(observations, {
      name: "required-source-coverage",
      result: missingSources.length === 0 ? "pass" : "fail",
      summary:
        missingSources.length === 0
          ? "all required and authoritative sources were observed"
          : `missing required sources: ${missingSources.join(", ")}`,
      sources: requiredSources,
    }),
  );

  const invalidEvidence = observations.filter(
    (observation) =>
      observation.contentDigest !==
      digest({
        source: observation.source,
        resource: observation.resource,
        observedAt: observation.observedAt,
        facts: observation.facts,
      }),
  );
  checks.push(
    check(observations, {
      name: "evidence-integrity",
      result: invalidEvidence.length === 0 ? "pass" : "fail",
      summary:
        invalidEvidence.length === 0
          ? "all observation digests match their contents"
          : `${invalidEvidence.length} observation digest(s) do not match`,
      sources: [...observedSources],
    }),
  );

  const maxEvidenceAge = manifest.bindActionTo.receiptMaxAgeSeconds * 1_000;
  const staleOrInvalidEvidence = observations.filter((observation) => {
    const observedAt = new Date(observation.observedAt).getTime();
    const age = now.getTime() - observedAt;
    return !Number.isFinite(observedAt) || age < 0 || age >= maxEvidenceAge;
  });
  checks.push(
    check(observations, {
      name: "evidence-freshness",
      result: staleOrInvalidEvidence.length === 0 ? "pass" : "fail",
      summary:
        staleOrInvalidEvidence.length === 0
          ? "all observations are within the manifest freshness window"
          : `${staleOrInvalidEvidence.length} observation(s) are stale, future-dated, or invalid`,
      sources: [...observedSources],
    }),
  );

  checks.push(
    check(observations, {
      name: "resource-state-bound",
      result: observedHead === manifest.subject.headSha ? "pass" : "fail",
      summary:
        observedHead === manifest.subject.headSha
          ? `repository state is ${observedHead}`
          : `manifest binds ${manifest.subject.headSha}, observed ${observedHead}`,
      sources: ["git-local"],
    }),
  );
  checks.push(
    check(observations, {
      name: "action-declared",
      result:
        manifest.actions.permittedAfterVerification.includes(requestedAction) &&
        manifest.tools.allow.includes(requestedAction) &&
        !manifest.actions.prohibited.includes(requestedAction)
          ? "pass"
          : "fail",
      summary: `requested action is ${requestedAction}`,
      sources: ["job-manifest"],
    }),
  );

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
  verifier: SignatureVerifier,
): boolean {
  const { signature, ...unsigned } = receipt;
  return verifier.verify(unsigned, signature);
}
