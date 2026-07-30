import { ActionGateway } from "./action-gateway.ts";
import { issueCapability } from "./capability.ts";
import { fixedClock, systemClock, type Clock } from "./clock.ts";
import { assertJobManifest } from "./contracts.ts";
import { createSigningKeyPair, type SigningKeyPair } from "./signer.ts";
import { TrustedToolGateway } from "./tool-gateway.ts";
import type { JobManifest, LoopResult, Scenario } from "./types.ts";
import { verifyRun } from "./verifier.ts";

export const DRAFT_PR_ACTION = "github.open-draft-pull-request";

export type LoopTrust = {
  observations: SigningKeyPair;
  receipts: SigningKeyPair;
  capabilities: SigningKeyPair;
};

export function createLoopTrust(): LoopTrust {
  return {
    observations: createSigningKeyPair(),
    receipts: createSigningKeyPair(),
    capabilities: createSigningKeyPair(),
  };
}

export function runLoop(input: {
  manifest: JobManifest;
  scenario: Scenario;
  clock?: Clock;
  trust?: LoopTrust;
  requestedAction?: string;
}): LoopResult {
  const {
    manifest,
    scenario,
    clock = systemClock,
    trust = createLoopTrust(),
    requestedAction = DRAFT_PR_ACTION,
  } = input;
  assertJobManifest(manifest);
  const now = clock.now();
  const runClock = fixedClock(now);
  const tools = new TrustedToolGateway(
    manifest,
    scenario,
    trust.observations.signer,
    runClock,
  );
  const observations = [
    tools.countLocalCommits(),
    tools.compareOnGitHub(),
    tools.inspectRequiredMetadata(),
    tools.readRepositoryHead(),
  ];

  const receipt = verifyRun(
    manifest,
    observations,
    requestedAction,
    now,
    trust.receipts.signer,
    trust.observations.verifier,
  );
  const capability = issueCapability(
    manifest,
    receipt,
    now,
    trust.capabilities.signer,
    trust.receipts.verifier,
  );
  const actionResult =
    capability === null
      ? null
      : new ActionGateway(
          trust.capabilities.verifier,
          undefined,
          runClock,
        ).openDraftPullRequest({
          capability,
          repository: manifest.subject.repository,
          currentHeadSha: scenario.observedHeadSha,
        });

  return { receipt, capability, actionResult };
}
