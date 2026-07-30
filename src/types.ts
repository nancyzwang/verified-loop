export type CheckResult = "pass" | "fail" | "review";
export type Decision = "allow" | "deny";

export type JobManifest = {
  version: 1;
  job: string;
  owner: string;
  subject: {
    repository: string;
    from: string;
    to: string;
    headSha: string;
  };
  sources: Record<string, "authoritative" | "required" | "optional">;
  tools: {
    allow: string[];
  };
  actions: {
    permittedAfterVerification: string[];
    prohibited: string[];
  };
  checks: string[];
  bindActionTo: {
    headSha: true;
    receiptMaxAgeSeconds: number;
  };
};

export type Observation = {
  source: string;
  resource: string;
  observedAt: string;
  contentDigest: string;
  facts: Record<string, string | number | boolean>;
};

export type EvidenceReference = Pick<
  Observation,
  "source" | "resource" | "observedAt" | "contentDigest"
>;

export type EvidenceCheck = {
  name: string;
  result: CheckResult;
  summary: string;
  sources: string[];
  evidence: EvidenceReference[];
};

export type UnsignedReceipt = {
  version: 1;
  job: string;
  owner: string;
  manifestDigest: string;
  subject: {
    repository: string;
    headSha: string;
  };
  issuedAt: string;
  requestedAction: string;
  checks: EvidenceCheck[];
  decision: Decision;
};

export type EvidenceReceipt = UnsignedReceipt & {
  signature: string;
};

export type UnsignedCapability = {
  version: 1;
  action: string;
  resource: string;
  headSha: string;
  receiptDigest: string;
  issuedAt: string;
  expiresAt: string;
  nonce: string;
};

export type Capability = UnsignedCapability & {
  signature: string;
};

export type Scenario = {
  name: string;
  expectedCommitCount: number;
  apiCommitCount: number;
  localCommitCount: number;
  requiredMetadataPresent: boolean;
  unresolvedConflictsReported: boolean;
  observedHeadSha: string;
};

export type LoopResult = {
  receipt: EvidenceReceipt;
  capability: Capability | null;
  actionResult: { url: string } | null;
};
