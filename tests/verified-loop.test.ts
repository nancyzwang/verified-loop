import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ActionGateway, InMemoryNonceStore } from "../src/action-gateway.ts";
import { digest } from "../src/canonical.ts";
import { issueCapability } from "../src/capability.ts";
import { fixedClock } from "../src/clock.ts";
import { loadManifest } from "../src/manifest.ts";
import {
  createLoopTrust,
  DRAFT_PR_ACTION,
  runLoop,
  type LoopTrust,
} from "../src/run.ts";
import { scenarios } from "../src/scenarios.ts";
import { createSigningKeyPair } from "../src/signer.ts";
import { TrustedToolGateway } from "../src/tool-gateway.ts";
import type {
  EvidenceReceipt,
  JobManifest,
  Observation,
  UnsignedObservation,
} from "../src/types.ts";
import { verifyRun } from "../src/verifier.ts";

const manifestPath = fileURLToPath(
  new URL("../examples/release-notes/job.json", import.meta.url),
);
const manifest = await loadManifest(manifestPath);
const now = new Date("2026-07-29T12:00:00.000Z");

function trustedObservations(
  trust: LoopTrust,
  observedAt: Date = now,
): Observation[] {
  const tools = new TrustedToolGateway(
    manifest,
    scenarios["complete-run"],
    trust.observations.signer,
    fixedClock(observedAt),
  );
  return [
    tools.countLocalCommits(),
    tools.compareOnGitHub(),
    tools.inspectRequiredMetadata(),
    tools.readRepositoryHead(),
  ];
}

function resignObservation(
  unsigned: UnsignedObservation,
  trust: LoopTrust,
): Observation {
  return {
    ...unsigned,
    contentDigest: digest(unsigned),
    signature: trust.observations.signer.sign("observation", unsigned),
  };
}

test("complete evidence earns the declared draft-PR capability", () => {
  const result = runLoop({
    manifest,
    scenario: scenarios["complete-run"],
    clock: fixedClock(now),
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
    clock: fixedClock(now),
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
    clock: fixedClock(now),
  });

  assert.equal(result.receipt.decision, "deny");
  assert.equal(result.capability, null);
});

test("a forged allow receipt cannot mint a capability", () => {
  const trust = createLoopTrust();
  const result = runLoop({
    manifest,
    scenario: scenarios["truncated-pagination"],
    clock: fixedClock(now),
    trust,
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
      trust.capabilities.signer,
      trust.receipts.verifier,
    ),
    null,
  );
});

test("a prohibited action cannot earn a capability", () => {
  const result = runLoop({
    manifest,
    scenario: scenarios["complete-run"],
    clock: fixedClock(now),
    requestedAction: "github.merge",
  });

  assert.equal(result.receipt.decision, "deny");
  assert.equal(result.capability, null);
});

test("resource changes after verification invalidate the capability", () => {
  const trust = createLoopTrust();
  const result = runLoop({
    manifest,
    scenario: scenarios["complete-run"],
    clock: fixedClock(now),
    trust,
  });

  assert.throws(
    () =>
      new ActionGateway(
        trust.capabilities.verifier,
        undefined,
        fixedClock(now),
      ).openDraftPullRequest({
        capability: result.capability!,
        repository: manifest.subject.repository,
        currentHeadSha: "def456",
      }),
    /state changed/,
  );
});

test("expired capabilities are rejected at the action gateway", () => {
  const trust = createLoopTrust();
  const result = runLoop({
    manifest,
    scenario: scenarios["complete-run"],
    clock: fixedClock(now),
    trust,
  });
  const afterExpiry = new Date(
    now.getTime() + manifest.bindActionTo.receiptMaxAgeSeconds * 1_000,
  );

  assert.throws(
    () =>
      new ActionGateway(
        trust.capabilities.verifier,
        undefined,
        fixedClock(afterExpiry),
      ).openDraftPullRequest({
        capability: result.capability!,
        repository: manifest.subject.repository,
        currentHeadSha: manifest.subject.headSha,
      }),
    /expired/,
  );
});

test("a stale receipt cannot mint a fresh capability", () => {
  const trust = createLoopTrust();
  const result = runLoop({
    manifest,
    scenario: scenarios["complete-run"],
    clock: fixedClock(now),
    trust,
  });
  const afterReceiptExpiry = new Date(
    now.getTime() + (manifest.bindActionTo.receiptMaxAgeSeconds + 1) * 1_000,
  );

  assert.equal(
    issueCapability(
      manifest,
      result.receipt,
      afterReceiptExpiry,
      trust.capabilities.signer,
      trust.receipts.verifier,
    ),
    null,
  );
});

test("an undeclared tool cannot be used by the trusted gateway", () => {
  const trust = createLoopTrust();
  const restrictedManifest: JobManifest = {
    ...manifest,
    tools: {
      allow: manifest.tools.allow.filter((tool) => tool !== "github.compare"),
    },
  };
  const tools = new TrustedToolGateway(
    restrictedManifest,
    scenarios["complete-run"],
    trust.observations.signer,
    fixedClock(now),
  );

  assert.throws(() => tools.compareOnGitHub(), /not allowed by the manifest/);
});

test("a permitted action omitted from tools.allow is an invalid manifest", () => {
  const restrictedManifest: JobManifest = {
    ...manifest,
    tools: {
      allow: manifest.tools.allow.filter(
        (tool) => tool !== "github.open-draft-pull-request",
      ),
    },
  };
  assert.throws(
    () =>
      runLoop({
        manifest: restrictedManifest,
        scenario: scenarios["complete-run"],
        clock: fixedClock(now),
      }),
    /Every permitted action must also be in tools.allow/,
  );
});

test("an unknown declared check fails closed", () => {
  const unsupportedManifest: JobManifest = {
    ...manifest,
    checks: [...manifest.checks, "model-says-it-looks-good"],
  };
  const result = runLoop({
    manifest: unsupportedManifest,
    scenario: scenarios["complete-run"],
    clock: fixedClock(now),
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
  const trust = createLoopTrust();
  const observations = trustedObservations(trust);
  observations[1] = {
    ...observations[1]!,
    facts: { ...observations[1]!.facts, commitCount: 1 },
  };

  const receipt = verifyRun(
    manifest,
    observations,
    DRAFT_PR_ACTION,
    now,
    trust.receipts.signer,
    trust.observations.verifier,
  );

  assert.equal(receipt.decision, "deny");
  assert.equal(
    receipt.checks.find((check) => check.name === "evidence-authenticity")
      ?.result,
    "fail",
  );
});

test("stale observations fail the manifest freshness window", () => {
  const trust = createLoopTrust();
  const observedAt = new Date(
    now.getTime() - manifest.bindActionTo.receiptMaxAgeSeconds * 1_000,
  );
  const observations = trustedObservations(trust, observedAt);

  const receipt = verifyRun(
    manifest,
    observations,
    DRAFT_PR_ACTION,
    now,
    trust.receipts.signer,
    trust.observations.verifier,
  );

  assert.equal(receipt.decision, "deny");
  assert.equal(
    receipt.checks.find((check) => check.name === "evidence-freshness")?.result,
    "fail",
  );
});

test("a capability can be consumed only once", () => {
  const trust = createLoopTrust();
  const result = runLoop({
    manifest,
    scenario: scenarios["complete-run"],
    clock: fixedClock(now),
    trust,
  });
  const gateway = new ActionGateway(
    trust.capabilities.verifier,
    new InMemoryNonceStore(),
    fixedClock(now),
  );
  const input = {
    capability: result.capability!,
    repository: manifest.subject.repository,
    currentHeadSha: manifest.subject.headSha,
  };

  assert.equal(gateway.openDraftPullRequest(input).url, "simulated://pull/1");
  assert.throws(
    () => gateway.openDraftPullRequest(input),
    /already been consumed/,
  );
});

test("a signed allow receipt with failed checks cannot mint authority", () => {
  const trust = createLoopTrust();
  const result = runLoop({
    manifest,
    scenario: scenarios["truncated-pagination"],
    clock: fixedClock(now),
    trust,
  });
  const { signature: _signature, ...unsignedReceipt } = result.receipt;
  const inconsistentUnsigned = {
    ...unsignedReceipt,
    decision: "allow" as const,
  };
  const inconsistentReceipt: EvidenceReceipt = {
    ...inconsistentUnsigned,
    signature: trust.receipts.signer.sign("receipt", inconsistentUnsigned),
  };

  assert.equal(
    issueCapability(
      manifest,
      inconsistentReceipt,
      now,
      trust.capabilities.signer,
      trust.receipts.verifier,
    ),
    null,
  );
});

test("a signed allow receipt that omits required checks cannot mint authority", () => {
  const trust = createLoopTrust();
  const result = runLoop({
    manifest,
    scenario: scenarios["complete-run"],
    clock: fixedClock(now),
    trust,
  });
  const { signature: _signature, ...unsignedReceipt } = result.receipt;
  const incompleteUnsigned = {
    ...unsignedReceipt,
    checks: unsignedReceipt.checks.slice(1),
  };
  const incompleteReceipt: EvidenceReceipt = {
    ...incompleteUnsigned,
    signature: trust.receipts.signer.sign("receipt", incompleteUnsigned),
  };

  assert.equal(
    issueCapability(
      manifest,
      incompleteReceipt,
      now,
      trust.capabilities.signer,
      trust.receipts.verifier,
    ),
    null,
  );
});

test("the action gateway rejects an invalid current time", () => {
  const trust = createLoopTrust();
  const result = runLoop({
    manifest,
    scenario: scenarios["complete-run"],
    clock: fixedClock(now),
    trust,
  });

  assert.throws(
    () =>
      new ActionGateway(
        trust.capabilities.verifier,
        undefined,
        fixedClock(new Date(Number.NaN)),
      ).openDraftPullRequest({
        capability: result.capability!,
        repository: manifest.subject.repository,
        currentHeadSha: manifest.subject.headSha,
      }),
    /Current time is invalid/,
  );
});

test("signature domains cannot be substituted", () => {
  const keys = createSigningKeyPair();
  const value = { action: DRAFT_PR_ACTION };
  const receiptSignature = keys.signer.sign("receipt", value);

  assert.equal(
    keys.verifier.verify("capability", value, receiptSignature),
    false,
  );
});

test("duplicate observations fail closed without array-order ambiguity", () => {
  const trust = createLoopTrust();
  const observations = trustedObservations(trust);
  const receipt = verifyRun(
    manifest,
    [...observations, observations[0]],
    DRAFT_PR_ACTION,
    now,
    trust.receipts.signer,
    trust.observations.verifier,
  );

  assert.equal(receipt.decision, "deny");
  assert.equal(
    receipt.checks.find((item) => item.name === "observation-uniqueness")
      ?.result,
    "fail",
  );
});

test("missing facts produce a signed denial instead of throwing", () => {
  const trust = createLoopTrust();
  const observations = trustedObservations(trust);
  const {
    contentDigest: _digest,
    signature: _signature,
    ...compare
  } = observations[1]!;
  const incomplete = resignObservation(
    {
      ...compare,
      facts: { commitCount: compare.facts.commitCount! },
    },
    trust,
  );
  observations[1] = incomplete;

  const receipt = verifyRun(
    manifest,
    observations,
    DRAFT_PR_ACTION,
    now,
    trust.receipts.signer,
    trust.observations.verifier,
  );

  assert.equal(receipt.decision, "deny");
  assert.match(
    receipt.checks.find((item) => item.name === "commit-range-reconciled")!
      .summary,
    /missing, duplicated, or invalid/,
  );
});

test("authenticated but undeclared evidence sources fail policy", () => {
  const trust = createLoopTrust();
  const observations = trustedObservations(trust);
  const {
    contentDigest: _digest,
    signature: _signature,
    ...base
  } = observations[0]!;
  observations.push(
    resignObservation(
      {
        ...base,
        source: "agent-supplied",
        resource: "untrusted-summary",
      },
      trust,
    ),
  );

  const receipt = verifyRun(
    manifest,
    observations,
    DRAFT_PR_ACTION,
    now,
    trust.receipts.signer,
    trust.observations.verifier,
  );

  assert.equal(receipt.decision, "deny");
  assert.match(
    receipt.checks.find((item) => item.name === "source-policy")!.summary,
    /undeclared sources/,
  );
});

test("malformed observations fail authenticity without crashing", () => {
  const trust = createLoopTrust();
  const receipt = verifyRun(
    manifest,
    [...trustedObservations(trust), { source: "agent-supplied" }],
    DRAFT_PR_ACTION,
    now,
    trust.receipts.signer,
    trust.observations.verifier,
  );

  assert.equal(receipt.decision, "deny");
  assert.equal(
    receipt.checks.find((item) => item.name === "evidence-authenticity")
      ?.result,
    "fail",
  );
});
