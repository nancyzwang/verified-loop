import type { Signer } from "./signer.ts";
import type { Capability } from "./types.ts";
import { capabilitySignatureIsValid } from "./capability.ts";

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
      throw new Error("Capability signature is invalid");
    }
    if (capability.action !== "github.open-draft-pull-request") {
      throw new Error(`Capability does not grant draft PR creation`);
    }
    if (capability.resource !== repository) {
      throw new Error("Capability is bound to a different repository");
    }
    if (capability.headSha !== currentHeadSha) {
      throw new Error("Repository state changed after verification");
    }
    if (now.getTime() >= new Date(capability.expiresAt).getTime()) {
      throw new Error("Capability expired");
    }

    return { url: "simulated://pull/1" };
  }
}
