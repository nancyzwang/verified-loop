import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ActionGateway } from "../src/action-gateway.ts";
import { issueCapability } from "../src/capability.ts";
import { loadManifest } from "../src/manifest.ts";
import { DRAFT_PR_ACTION, runLoop } from "../src/run.ts";
import { scenarios } from "../src/scenarios.ts";
import { createSigner } from "../src/signer.ts";
import type { EvidenceReceipt, JobManifest } from "../src/types.ts";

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
    result.receipt.checks[0].summary,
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
  const signer = createSigner();
  const result = runLoop({
    manifest,
    scenario: scenarios["truncated-pagination"],
    now,
    signer,
  });
  const forged: EvidenceReceipt = {
    ...result.receipt,
    decision: "allow",
  };

  const decision = issueCapability(manifest, forged, now, signer);

  assert.equal(decision.granted, false);
  assert.deepEqual(
    decision.granted ? [] : decision.refusals.map((item) => item.code),
    ["receipt-signature-invalid"],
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
  const signer = createSigner();
  const result = runLoop({
    manifest,
    scenario: scenarios["complete-run"],
    now,
    signer,
  });

  assert.throws(
    () =>
      new ActionGateway(signer).openDraftPullRequest({
        capability: result.capability!,
        repository: manifest.subject.repository,
        currentHeadSha: "def456",
        now,
      }),
    /state changed/,
  );
});

test("expired capabilities are rejected at the action gateway", () => {
  const signer = createSigner();
  const result = runLoop({
    manifest,
    scenario: scenarios["complete-run"],
    now,
    signer,
  });
  const afterExpiry = new Date(
    now.getTime() + manifest.bindActionTo.receiptMaxAgeSeconds * 1_000,
  );

  assert.throws(
    () =>
      new ActionGateway(signer).openDraftPullRequest({
        capability: result.capability!,
        repository: manifest.subject.repository,
        currentHeadSha: manifest.subject.headSha,
        now: afterExpiry,
      }),
    /expired/,
  );
});

test("a gateway refusal is recorded on the loop result", () => {
  const permitsMerge: JobManifest = {
    ...manifest,
    actions: { permittedAfterVerification: ["github.merge"], prohibited: [] },
  };

  const result = runLoop({
    manifest: permitsMerge,
    scenario: scenarios["complete-run"],
    now,
    requestedAction: "github.merge",
  });

  assert.equal(result.receipt.decision, "allow");
  assert.equal(result.capability?.action, "github.merge");
  assert.equal(result.actionResult, null);
  assert.deepEqual(result.refusals, [
    {
      refusedBy: "action-gateway",
      code: "capability-action-mismatch",
      summary: "Capability does not grant draft PR creation",
      remedy: "escalate-to-owner",
    },
  ]);
});
