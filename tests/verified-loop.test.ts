import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ActionGateway } from "../src/action-gateway.ts";
import { issueCapability } from "../src/capability.ts";
import { loadManifest } from "../src/manifest.ts";
import { DRAFT_PR_ACTION, runLoop } from "../src/run.ts";
import { scenarios } from "../src/scenarios.ts";
import { createSigningKeyPair } from "../src/signer.ts";
import { TrustedToolGateway } from "../src/tool-gateway.ts";
import type {
  EvidenceReceipt,
  JobManifest,
  Observation,
} from "../src/types.ts";
import { verifyRun } from "../src/verifier.ts";

const manifestPath = fileURLToPath(
  new URL("../examples/release-notes/job.json", import.meta.url),
);
const manifest = await loadManifest(manifestPath);
const now = new Date("2026-07-29T12:00:00.000Z");

test("complete evidence earns the declared draft-PR capability", () => {
  const result = runLoop({
    manifest,
    scenario: scenarios["complete-run"],
    now,
  });

  assert.equal(result.receipt.decision, "allow");
  assert.equal(result.capability?.action, DRAFT_PR_ACTION);
  assert.equal(result.capability?.headSha, "abc123");
  assert.equal(result.actionResult?.url, "simulated://pull/1");
  assert.ok(
    result.receipt.checks
      .flatMap((check) => check.evidence)
      .every((reference) => reference.contentDigest.startsWith("sha256:")),
  );
});

test("silent API truncation blocks the next action", () => {
  const result = runLoop({
    manifest,
    scenario: scenarios["truncated-pagination"],
    now,
  });

  assert.equal(result.receipt.decision, "deny");
  assert.equal(result.capability, null);
  assert.equal(result.actionResult, null);
  assert.match(
    result.receipt.checks[0]!.summary,
    /expected 1247, API returned 1000/,
  );
});

test("missing metadata blocks the next action", () => {
  const result = runLoop({
    manifest,
    scenario: scenarios["missing-metadata"],
    now,
  });

  assert.equal(result.receipt.decision, "deny");
  assert.equal(result.capability, null);
});

test("a forged allow receipt cannot mint a capability", () => {
  const signingKeys = createSigningKeyPair();
  const result = runLoop({
    manifest,
    scenario: scenarios["truncated-pagination"],
    now,
    signingKeys,
  });
  const forged: EvidenceReceipt = {
    ...result.receipt,
    decision: "allow",
  };

  assert.equal(
    issueCapability(
      manifest,
      forged,
      now,
      signingKeys.signer,
      signingKeys.verifier,
    ),
    null,
  );
});

test("a prohibited action cannot earn a capability", () => {
  const result = runLoop({
    manifest,
    scenario: scenarios["complete-run"],
    now,
    requestedAction: "github.merge",
  });

  assert.equal(result.receipt.decision, "deny");
  assert.equal(result.capability, null);
});

test("resource changes after verification invalidate the capability", () => {
  const signingKeys = createSigningKeyPair();
  const result = runLoop({
    manifest,
    scenario: scenarios["complete-run"],
    now,
    signingKeys,
  });

  assert.throws(
    () =>
      new ActionGateway(signingKeys.verifier).openDraftPullRequest({
        capability: result.capability!,
        repository: manifest.subject.repository,
        currentHeadSha: "def456",
        now,
      }),
    /state changed/,
  );
});

test("expired capabilities are rejected at the action gateway", () => {
  const signingKeys = createSigningKeyPair();
  const result = runLoop({
    manifest,
    scenario: scenarios["complete-run"],
    now,
    signingKeys,
  });
  const afterExpiry = new Date(
    now.getTime() + manifest.bindActionTo.receiptMaxAgeSeconds * 1_000,
  );

  assert.throws(
    () =>
      new ActionGateway(signingKeys.verifier).openDraftPullRequest({
        capability: result.capability!,
        repository: manifest.subject.repository,
        currentHeadSha: manifest.subject.headSha,
        now: afterExpiry,
      }),
    /expired/,
  );
});

test("a stale receipt cannot mint a fresh capability", () => {
  const signingKeys = createSigningKeyPair();
  const result = runLoop({
    manifest,
    scenario: scenarios["complete-run"],
    now,
    signingKeys,
  });
  const afterReceiptExpiry = new Date(
    now.getTime() + (manifest.bindActionTo.receiptMaxAgeSeconds + 1) * 1_000,
  );

  assert.equal(
    issueCapability(
      manifest,
      result.receipt,
      afterReceiptExpiry,
      signingKeys.signer,
      signingKeys.verifier,
    ),
    null,
  );
});

test("an undeclared tool cannot be used by the trusted gateway", () => {
  const restrictedManifest: JobManifest = {
    ...manifest,
    tools: {
      allow: manifest.tools.allow.filter((tool) => tool !== "github.compare"),
    },
  };
  const tools = new TrustedToolGateway(
    restrictedManifest,
    scenarios["complete-run"],
  );

  assert.throws(
    () => tools.compareOnGitHub(now),
    /not allowed by the manifest/,
  );
});

test("an action omitted from the tool allowlist cannot earn a capability", () => {
  const restrictedManifest: JobManifest = {
    ...manifest,
    tools: {
      allow: manifest.tools.allow.filter(
        (tool) => tool !== "github.open-draft-pull-request",
      ),
    },
  };
  const result = runLoop({
    manifest: restrictedManifest,
    scenario: scenarios["complete-run"],
    now,
  });

  assert.equal(result.receipt.decision, "deny");
  assert.equal(result.capability, null);
});

test("an unknown declared check fails closed", () => {
  const unsupportedManifest: JobManifest = {
    ...manifest,
    checks: [...manifest.checks, "model-says-it-looks-good"],
  };
  const result = runLoop({
    manifest: unsupportedManifest,
    scenario: scenarios["complete-run"],
    now,
  });

  assert.equal(result.receipt.decision, "deny");
  assert.equal(result.capability, null);
  assert.match(
    result.receipt.checks.find(
      (check) => check.name === "model-says-it-looks-good",
    )!.summary,
    /no trusted implementation/,
  );
});

test("tampered observation contents fail evidence integrity", () => {
  const signingKeys = createSigningKeyPair();
  const tools = new TrustedToolGateway(manifest, scenarios["complete-run"]);
  const observations: Observation[] = [
    tools.countLocalCommits(now),
    tools.compareOnGitHub(now),
    tools.inspectRequiredMetadata(now),
    tools.readRepositoryHead(now),
  ];
  observations[1] = {
    ...observations[1]!,
    facts: { ...observations[1]!.facts, commitCount: 1 },
  };

  const receipt = verifyRun(
    manifest,
    observations,
    DRAFT_PR_ACTION,
    now,
    signingKeys.signer,
  );

  assert.equal(receipt.decision, "deny");
  assert.equal(
    receipt.checks.find((check) => check.name === "evidence-integrity")?.result,
    "fail",
  );
});

test("stale observations fail the manifest freshness window", () => {
  const signingKeys = createSigningKeyPair();
  const observedAt = new Date(
    now.getTime() - manifest.bindActionTo.receiptMaxAgeSeconds * 1_000,
  );
  const tools = new TrustedToolGateway(manifest, scenarios["complete-run"]);
  const observations = [
    tools.countLocalCommits(observedAt),
    tools.compareOnGitHub(observedAt),
    tools.inspectRequiredMetadata(observedAt),
    tools.readRepositoryHead(observedAt),
  ];

  const receipt = verifyRun(
    manifest,
    observations,
    DRAFT_PR_ACTION,
    now,
    signingKeys.signer,
  );

  assert.equal(receipt.decision, "deny");
  assert.equal(
    receipt.checks.find((check) => check.name === "evidence-freshness")?.result,
    "fail",
  );
});
