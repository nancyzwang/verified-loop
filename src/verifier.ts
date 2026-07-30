import { digest } from "./canonical.ts";
import { isEvidenceReceipt, isObservation } from "./contracts.ts";
import { INVARIANT_CHECKS } from "./policy.ts";
import type { SignatureVerifier, Signer } from "./signer.ts";
import type {
  EvidenceCheck,
  EvidenceReference,
  EvidenceReceipt,
  JobManifest,
  Observation,
  UnsignedReceipt,
} from "./types.ts";

type ObservationSelector = {
  source: string;
  resource: string;
};

type CheckFactory = () => EvidenceCheck;

function matchingObservations(
  observations: Observation[],
  selector: ObservationSelector,
): Observation[] {
  return observations.filter(
    (observation) =>
      observation.source === selector.source &&
      observation.resource === selector.resource,
  );
}

function oneObservation(
  observations: Observation[],
  selector: ObservationSelector,
): Observation | undefined {
  const matches = matchingObservations(observations, selector);
  return matches.length === 1 ? matches[0] : undefined;
}

function fact(
  observations: Observation[],
  selector: ObservationSelector,
  name: string,
): string | number | boolean | undefined {
  return oneObservation(observations, selector)?.facts[name];
}

function numberFact(
  observations: Observation[],
  selector: ObservationSelector,
  name: string,
): number | undefined {
  const value = fact(observations, selector, name);
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function booleanFact(
  observations: Observation[],
  selector: ObservationSelector,
  name: string,
): boolean | undefined {
  const value = fact(observations, selector, name);
  return typeof value === "boolean" ? value : undefined;
}

function stringFact(
  observations: Observation[],
  selector: ObservationSelector,
  name: string,
): string | undefined {
  const value = fact(observations, selector, name);
  return typeof value === "string" ? value : undefined;
}

function evidenceReference(observation: Observation): EvidenceReference {
  const { source, resource, observedAt, contentDigest, issuerKeyId } =
    observation;
  return {
    source,
    resource,
    observedAt,
    contentDigest,
    issuerKeyId,
  };
}

function check(input: {
  name: string;
  result: EvidenceCheck["result"];
  summary: string;
  sources: string[];
  observations?: Observation[];
}): EvidenceCheck {
  return {
    name: input.name,
    result: input.result,
    summary: input.summary,
    sources: [...new Set(input.sources)],
    evidence: (input.observations ?? []).map(evidenceReference),
  };
}

export function observationSignatureIsValid(
  value: unknown,
  verifier: SignatureVerifier,
): value is Observation {
  if (!isObservation(value) || value.issuerKeyId !== verifier.keyId) {
    return false;
  }
  const { contentDigest, signature, ...unsigned } = value;
  return (
    contentDigest === digest(unsigned) &&
    verifier.verify("observation", unsigned, signature)
  );
}

export function verifyRun(
  manifest: JobManifest,
  rawObservations: unknown[],
  requestedAction: string,
  now: Date,
  receiptSigner: Signer,
  observationVerifier: SignatureVerifier,
): EvidenceReceipt {
  const observations = rawObservations.filter(isObservation);
  const manifestDigest = digest(manifest);

  const compareSelector = {
    source: "github-compare-api",
    resource: "release-range",
  };
  const localRangeSelector = {
    source: "git-local",
    resource: "release-range",
  };
  const metadataSelector = {
    source: "pull-requests",
    resource: "release-metadata",
  };
  const headSelector = {
    source: "git-local",
    resource: "repository-head",
  };

  const expected = numberFact(
    observations,
    compareSelector,
    "expectedCommitCount",
  );
  const apiCount = numberFact(observations, compareSelector, "commitCount");
  const localCount = numberFact(
    observations,
    localRangeSelector,
    "commitCount",
  );
  const metadataPresent = booleanFact(
    observations,
    metadataSelector,
    "requiredMetadataPresent",
  );
  const conflictsReported = booleanFact(
    observations,
    metadataSelector,
    "unresolvedConflictsReported",
  );
  const observedHead = stringFact(observations, headSelector, "headSha");

  const declaredChecks: Record<string, CheckFactory> = {
    "commit-range-reconciled": () => {
      const inputsValid =
        expected !== undefined &&
        apiCount !== undefined &&
        localCount !== undefined;
      const passed =
        inputsValid && apiCount === expected && localCount === expected;
      return check({
        name: "commit-range-reconciled",
        result: passed ? "pass" : "fail",
        summary: !inputsValid
          ? "required commit-count evidence is missing, duplicated, or invalid"
          : passed
            ? `${expected} commits reconciled across API and local Git`
            : `expected ${expected}, API returned ${apiCount}, local Git counted ${localCount}`,
        sources: ["github-compare-api", "git-local"],
        observations: [
          ...matchingObservations(observations, compareSelector),
          ...matchingObservations(observations, localRangeSelector),
        ],
      });
    },
    "required-metadata-present": () =>
      check({
        name: "required-metadata-present",
        result: metadataPresent === true ? "pass" : "fail",
        summary:
          metadataPresent === undefined
            ? "required metadata evidence is missing, duplicated, or invalid"
            : metadataPresent
              ? "required pull-request metadata is present"
              : "required pull-request metadata is missing",
        sources: ["pull-requests"],
        observations: matchingObservations(observations, metadataSelector),
      }),
    "unresolved-conflicts-reported": () =>
      check({
        name: "unresolved-conflicts-reported",
        result: conflictsReported === true ? "pass" : "fail",
        summary:
          conflictsReported === undefined
            ? "conflict evidence is missing, duplicated, or invalid"
            : conflictsReported
              ? "unresolved conflicts are surfaced for human review"
              : "unresolved conflicts were not reported",
        sources: ["pull-requests"],
        observations: matchingObservations(observations, metadataSelector),
      }),
  };

  const checks: EvidenceCheck[] = manifest.checks.map((name) => {
    const createCheck = declaredChecks[name];
    return createCheck
      ? createCheck()
      : check({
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
  const undeclaredSources = [...observedSources].filter(
    (source) => !(source in manifest.sources),
  );
  checks.push(
    check({
      name: INVARIANT_CHECKS.sourcePolicy,
      result:
        missingSources.length === 0 && undeclaredSources.length === 0
          ? "pass"
          : "fail",
      summary:
        missingSources.length > 0
          ? `missing required sources: ${missingSources.join(", ")}`
          : undeclaredSources.length > 0
            ? `observed undeclared sources: ${undeclaredSources.join(", ")}`
            : "all required sources were observed and all sources were declared",
      sources: [...requiredSources, ...undeclaredSources],
      observations,
    }),
  );

  const observationCounts = new Map<string, number>();
  for (const observation of observations) {
    const key = `${observation.source}\u0000${observation.resource}`;
    observationCounts.set(key, (observationCounts.get(key) ?? 0) + 1);
  }
  const duplicateKeys = [...observationCounts.entries()]
    .filter(([, count]) => count > 1)
    .map(([key]) => key.replace("\u0000", "/"));
  checks.push(
    check({
      name: INVARIANT_CHECKS.observationUniqueness,
      result: duplicateKeys.length === 0 ? "pass" : "fail",
      summary:
        duplicateKeys.length === 0
          ? "each source and resource has exactly one observation"
          : `duplicate observations: ${duplicateKeys.join(", ")}`,
      sources: [...observedSources],
      observations,
    }),
  );

  const invalidEvidenceCount =
    rawObservations.length -
    observations.length +
    observations.filter(
      (observation) =>
        observation.job !== manifest.job ||
        observation.manifestDigest !== manifestDigest ||
        !observationSignatureIsValid(observation, observationVerifier),
    ).length;
  checks.push(
    check({
      name: INVARIANT_CHECKS.evidenceAuthenticity,
      result: invalidEvidenceCount === 0 ? "pass" : "fail",
      summary:
        invalidEvidenceCount === 0
          ? "all observations are schema-valid, job-bound, and authentic"
          : `${invalidEvidenceCount} observation(s) are malformed, misbound, or unauthentic`,
      sources: [...observedSources],
      observations,
    }),
  );

  const maxEvidenceAge = manifest.bindActionTo.receiptMaxAgeSeconds * 1_000;
  const staleOrInvalidEvidence = observations.filter((observation) => {
    const observedAt = new Date(observation.observedAt).getTime();
    const age = now.getTime() - observedAt;
    return !Number.isFinite(observedAt) || age < 0 || age >= maxEvidenceAge;
  });
  checks.push(
    check({
      name: INVARIANT_CHECKS.evidenceFreshness,
      result: staleOrInvalidEvidence.length === 0 ? "pass" : "fail",
      summary:
        staleOrInvalidEvidence.length === 0
          ? "all observations are within the manifest freshness window"
          : `${staleOrInvalidEvidence.length} observation(s) are stale, future-dated, or invalid`,
      sources: [...observedSources],
      observations,
    }),
  );

  checks.push(
    check({
      name: INVARIANT_CHECKS.resourceStateBound,
      result:
        observedHead !== undefined && observedHead === manifest.subject.headSha
          ? "pass"
          : "fail",
      summary:
        observedHead === undefined
          ? "repository-head evidence is missing, duplicated, or invalid"
          : observedHead === manifest.subject.headSha
            ? `repository state is ${observedHead}`
            : `manifest binds ${manifest.subject.headSha}, observed ${observedHead}`,
      sources: ["git-local"],
      observations: matchingObservations(observations, headSelector),
    }),
  );
  checks.push(
    check({
      name: INVARIANT_CHECKS.actionDeclared,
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
    issuerKeyId: receiptSigner.keyId,
    manifestDigest,
    subject: {
      repository: manifest.subject.repository,
      headSha: manifest.subject.headSha,
    },
    issuedAt: now.toISOString(),
    requestedAction,
    checks,
    decision: checks.every((item) => item.result === "pass") ? "allow" : "deny",
  };

  return {
    ...unsigned,
    signature: receiptSigner.sign("receipt", unsigned),
  };
}

export function receiptSignatureIsValid(
  value: unknown,
  verifier: SignatureVerifier,
): value is EvidenceReceipt {
  if (!isEvidenceReceipt(value) || value.issuerKeyId !== verifier.keyId) {
    return false;
  }
  const { signature, ...unsigned } = value;
  return verifier.verify("receipt", unsigned, signature);
}
