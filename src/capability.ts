import { randomUUID } from "node:crypto";
import { digest } from "./canonical.ts";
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
  const issuedAt = new Date(receipt.issuedAt).getTime();
  const maxAgeMilliseconds = manifest.bindActionTo.receiptMaxAgeSeconds * 1_000;
  const receiptAge = now.getTime() - issuedAt;

  if (
    !Number.isFinite(issuedAt) ||
    receiptAge < 0 ||
    receiptAge >= maxAgeMilliseconds ||
    receipt.decision !== "allow" ||
    !receiptSignatureIsValid(receipt, receiptVerifier) ||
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
    signature: signer.sign(unsigned),
  };
}

export function capabilitySignatureIsValid(
  capability: Capability,
  verifier: SignatureVerifier,
): boolean {
  const { signature, ...unsigned } = capability;
  return verifier.verify(unsigned, signature);
}
