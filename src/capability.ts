import { randomUUID } from "node:crypto";
import { digest } from "./canonical.ts";
import type { Signer } from "./signer.ts";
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
): Capability | null {
  if (
    receipt.decision !== "allow" ||
    !receiptSignatureIsValid(receipt, signer) ||
    receipt.manifestDigest !== digest(manifest) ||
    !manifest.actions.permittedAfterVerification.includes(
      receipt.requestedAction,
    ) ||
    manifest.actions.prohibited.includes(receipt.requestedAction)
  ) {
    return null;
  }

  const expiresAt = new Date(
    now.getTime() + manifest.bindActionTo.receiptMaxAgeSeconds * 1_000,
  );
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
  signer: Signer,
): boolean {
  const { signature, ...unsigned } = capability;
  return signer.verify(unsigned, signature);
}

