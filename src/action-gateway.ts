import type { SignatureVerifier } from "./signer.ts";
import type { Capability } from "./types.ts";
import { capabilitySignatureIsValid } from "./capability.ts";

export class ActionGateway {
  private readonly verifier: SignatureVerifier;

  constructor(verifier: SignatureVerifier) {
    this.verifier = verifier;
  }

  openDraftPullRequest(input: {
    capability: Capability;
    repository: string;
    currentHeadSha: string;
    now: Date;
  }): { url: string } {
    const { capability, repository, currentHeadSha, now } = input;
    const issuedAt = new Date(capability.issuedAt).getTime();
    const expiresAt = new Date(capability.expiresAt).getTime();

    if (!capabilitySignatureIsValid(capability, this.verifier)) {
      throw new Error("Capability signature is invalid");
    }
    if (
      !Number.isFinite(issuedAt) ||
      !Number.isFinite(expiresAt) ||
      expiresAt <= issuedAt
    ) {
      throw new Error("Capability validity window is invalid");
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
    if (now.getTime() < issuedAt) {
      throw new Error("Capability is not valid yet");
    }
    if (now.getTime() >= expiresAt) {
      throw new Error("Capability expired");
    }

    return { url: "simulated://pull/1" };
  }
}
