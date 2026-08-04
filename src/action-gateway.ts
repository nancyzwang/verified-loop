import type { Signer } from "./signer.ts";
import type { Capability, Refusal, RefusalRemedy } from "./types.ts";
import { capabilitySignatureIsValid } from "./capability.ts";

export class RefusalError extends Error {
  readonly refusal: Refusal;

  constructor(refusal: Refusal) {
    super(refusal.summary);
    this.name = "RefusalError";
    this.refusal = refusal;
  }
}

function refuse(
  code: string,
  summary: string,
  remedy: RefusalRemedy,
): never {
  throw new RefusalError({
    refusedBy: "action-gateway",
    code,
    summary,
    remedy,
  });
}

export class ActionGateway {
  private readonly signer: Signer;

  constructor(signer: Signer) {
    this.signer = signer;
  }

  openDraftPullRequest(input: {
    capability: Capability;
    repository: string;
    currentHeadSha: string;
    now: Date;
  }): { url: string } {
    const { capability, repository, currentHeadSha, now } = input;

    if (!capabilitySignatureIsValid(capability, this.signer)) {
      refuse(
        "capability-signature-invalid",
        "Capability signature is invalid",
        "escalate-to-owner",
      );
    }
    if (capability.action !== "github.open-draft-pull-request") {
      refuse(
        "capability-action-mismatch",
        "Capability does not grant draft PR creation",
        "escalate-to-owner",
      );
    }
    if (capability.resource !== repository) {
      refuse(
        "capability-resource-mismatch",
        "Capability is bound to a different repository",
        "escalate-to-owner",
      );
    }
    if (capability.headSha !== currentHeadSha) {
      refuse(
        "resource-state-changed",
        "Repository state changed after verification",
        "retry-after-reverification",
      );
    }
    if (now.getTime() >= new Date(capability.expiresAt).getTime()) {
      refuse(
        "capability-expired",
        "Capability expired",
        "retry-after-reverification",
      );
    }

    return { url: "simulated://pull/1" };
  }
}
