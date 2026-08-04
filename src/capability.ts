import { randomUUID } from "node:crypto";
import { digest } from "./canonical.ts";
import type { Signer } from "./signer.ts";
import type {
  Capability,
  EvidenceReceipt,
  JobManifest,
  Refusal,
  RefusalRemedy,
  UnsignedCapability,
} from "./types.ts";
import { receiptSignatureIsValid } from "./verifier.ts";

export type CapabilityDecision =
  | { granted: true; capability: Capability }
  | { granted: false; refusals: Refusal[] };

function refusal(
  code: string,
  summary: string,
  remedy: RefusalRemedy,
): Refusal {
  return { refusedBy: "capability-issuer", code, summary, remedy };
}

export function issueCapability(
  manifest: JobManifest,
  receipt: EvidenceReceipt,
  now: Date,
  signer: Signer,
): CapabilityDecision {
  const refusals: Refusal[] = [];

  if (!receiptSignatureIsValid(receipt, signer)) {
    refusals.push(
      refusal(
        "receipt-signature-invalid",
        "receipt signature does not verify",
        "escalate-to-owner",
      ),
    );
  }
  if (receipt.manifestDigest !== digest(manifest)) {
    refusals.push(
      refusal(
        "receipt-manifest-mismatch",
        "receipt was issued against a different manifest",
        "escalate-to-owner",
      ),
    );
  }
  if (receipt.decision !== "allow") {
    const failed = receipt.checks
      .filter((check) => check.result !== "pass")
      .map((check) => check.name);
    refusals.push(
      refusal(
        "receipt-not-allow",
        `receipt decision is "${receipt.decision}"${
          failed.length > 0 ? `: ${failed.join(", ")} did not pass` : ""
        }`,
        "fix-inputs",
      ),
    );
  }
  if (
    !manifest.actions.permittedAfterVerification.includes(
      receipt.requestedAction,
    )
  ) {
    refusals.push(
      refusal(
        "action-not-permitted",
        `${receipt.requestedAction} is not in permittedAfterVerification`,
        "escalate-to-owner",
      ),
    );
  }
  if (manifest.actions.prohibited.includes(receipt.requestedAction)) {
    refusals.push(
      refusal(
        "action-prohibited",
        `${receipt.requestedAction} is prohibited by the manifest`,
        "escalate-to-owner",
      ),
    );
  }

  if (refusals.length > 0) {
    return { granted: false, refusals };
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
    granted: true,
    capability: { ...unsigned, signature: signer.sign(unsigned) },
  };
}

export function capabilitySignatureIsValid(
  capability: Capability,
  signer: Signer,
): boolean {
  const { signature, ...unsigned } = capability;
  return signer.verify(unsigned, signature);
}

