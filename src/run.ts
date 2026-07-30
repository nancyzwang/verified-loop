import { ActionGateway } from "./action-gateway.ts";
import { issueCapability } from "./capability.ts";
import { createSigningKeyPair, type SigningKeyPair } from "./signer.ts";
import { TrustedToolGateway } from "./tool-gateway.ts";
import type { JobManifest, LoopResult, Scenario } from "./types.ts";
import { verifyRun } from "./verifier.ts";

export const DRAFT_PR_ACTION = "github.open-draft-pull-request";

export function runLoop(input: {
  manifest: JobManifest;
  scenario: Scenario;
  now?: Date;
  signingKeys?: SigningKeyPair;
  requestedAction?: string;
}): LoopResult {
  const {
    manifest,
    scenario,
    now = new Date(),
    signingKeys = createSigningKeyPair(),
    requestedAction = DRAFT_PR_ACTION,
  } = input;
  const tools = new TrustedToolGateway(manifest, scenario);
  const observations = [
    tools.countLocalCommits(now),
    tools.compareOnGitHub(now),
    tools.inspectRequiredMetadata(now),
    tools.readRepositoryHead(now),
  ];

  const receipt = verifyRun(
    manifest,
    observations,
    requestedAction,
    now,
    signingKeys.signer,
  );
  const capability = issueCapability(
    manifest,
    receipt,
    now,
    signingKeys.signer,
    signingKeys.verifier,
  );
  const actionResult =
    capability === null
      ? null
      : new ActionGateway(signingKeys.verifier).openDraftPullRequest({
          capability,
          repository: manifest.subject.repository,
          currentHeadSha: scenario.observedHeadSha,
          now,
        });

  return { receipt, capability, actionResult };
}
