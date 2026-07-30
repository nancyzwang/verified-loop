import { randomUUID } from "node:crypto";
import { digest } from "./canonical.ts";
import { isCapability } from "./contracts.ts";
import { MANDATORY_CHECK_NAMES } from "./policy.ts";
import type { SignatureVerifier, Signer } from "./signer.ts";
import type {
  Capability,
  EvidenceReceipt,
  JobManifest,
  UnsignedCapability,
} from "./types.ts";
import { receiptSignatureIsValid } from "./verifier.ts";

export function issueCapability(
  manifest: JobManifest,
  receipt: EvidenceReceipt,
  now: Date,
  signer: Signer,
  receiptVerifier: SignatureVerifier,
): Capability | null {
  if (!receiptSignatureIsValid(receipt, receiptVerifier)) {
    return null;
  }

  const issuedAt = new Date(receipt.issuedAt).getTime();
  const maxAgeMilliseconds = manifest.bindActionTo.receiptMaxAgeSeconds * 1_000;
  const receiptAge = now.getTime() - issuedAt;
  const allChecksPass =
    receipt.checks.length > 0 &&
    receipt.checks.every((check) => check.result === "pass");
  const expectedCheckNames = [...manifest.checks, ...MANDATORY_CHECK_NAMES];
  const actualCheckNames = receipt.checks.map((check) => check.name);
  const checkCoverageIsExact =
    actualCheckNames.length === expectedCheckNames.length &&
    new Set(actualCheckNames).size === actualCheckNames.length &&
    expectedCheckNames.every((name) => actualCheckNames.includes(name));

  if (
    !Number.isFinite(now.getTime()) ||
    !Number.isFinite(issuedAt) ||
    receiptAge < 0 ||
    receiptAge >= maxAgeMilliseconds ||
    receipt.decision !== "allow" ||
    !allChecksPass ||
    !checkCoverageIsExact ||
    receipt.version !== 1 ||
    receipt.job !== manifest.job ||
    receipt.owner !== manifest.owner ||
    receipt.manifestDigest !== digest(manifest) ||
    receipt.subject.repository !== manifest.subject.repository ||
    receipt.subject.headSha !== manifest.subject.headSha ||
    !manifest.tools.allow.includes(receipt.requestedAction) ||
    !manifest.actions.permittedAfterVerification.includes(
      receipt.requestedAction,
    ) ||
    manifest.actions.prohibited.includes(receipt.requestedAction)
  ) {
    return null;
  }

  const expiresAt = new Date(issuedAt + maxAgeMilliseconds);
  const unsigned: UnsignedCapability = {
    version: 1,
    issuerKeyId: signer.keyId,
    action: receipt.requestedAction,
    resource: receipt.subject.repository,
    headSha: receipt.subject.headSha,
    receiptDigest: digest(receipt),
    issuedAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
    nonce: randomUUID(),
  };

  return {
    ...unsigned,
    signature: signer.sign("capability", unsigned),
  };
}

export function capabilitySignatureIsValid(
  value: unknown,
  verifier: SignatureVerifier,
): value is Capability {
  if (!isCapability(value) || value.issuerKeyId !== verifier.keyId) {
    return false;
  }
  const { signature, ...unsigned } = value;
  return verifier.verify("capability", unsigned, signature);
}
