import type { SignatureVerifier } from "./signer.ts";
import { capabilitySignatureIsValid } from "./capability.ts";
import { systemClock, type Clock } from "./clock.ts";

export interface NonceStore {
  consume(nonce: string): boolean;
}

export class InMemoryNonceStore implements NonceStore {
  private readonly consumed = new Set<string>();

  consume(nonce: string): boolean {
    if (this.consumed.has(nonce)) {
      return false;
    }
    this.consumed.add(nonce);
    return true;
  }
}

export class ActionGateway {
  private readonly clock: Clock;
  private readonly nonceStore: NonceStore;
  private readonly verifier: SignatureVerifier;

  constructor(
    verifier: SignatureVerifier,
    nonceStore: NonceStore = new InMemoryNonceStore(),
    clock: Clock = systemClock,
  ) {
    this.clock = clock;
    this.verifier = verifier;
    this.nonceStore = nonceStore;
  }

  openDraftPullRequest(input: {
    capability: unknown;
    repository: string;
    currentHeadSha: string;
  }): { url: string } {
    const { capability, repository, currentHeadSha } = input;
    const now = this.clock.now();

    if (!capabilitySignatureIsValid(capability, this.verifier)) {
      throw new Error("Capability signature is invalid");
    }
    const issuedAt = new Date(capability.issuedAt).getTime();
    const expiresAt = new Date(capability.expiresAt).getTime();
    if (!Number.isFinite(now.getTime())) {
      throw new Error("Current time is invalid");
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
    if (!this.nonceStore.consume(capability.nonce)) {
      throw new Error("Capability has already been consumed");
    }

    return { url: "simulated://pull/1" };
  }
}
