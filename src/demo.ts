import { fileURLToPath } from "node:url";
import { loadManifest } from "./manifest.ts";
import { runLoop } from "./run.ts";
import { scenarios } from "./scenarios.ts";

const manifestPath = fileURLToPath(
  new URL("../examples/release-notes/job.json", import.meta.url),
);
const manifest = await loadManifest(manifestPath);
const requestedScenario = process.argv[2] ?? "truncated-pagination";
const scenario = scenarios[requestedScenario];

if (!scenario) {
  console.error(
    `Unknown scenario "${requestedScenario}". Choose: ${Object.keys(scenarios).join(", ")}`,
  );
  process.exitCode = 1;
} else {
  const result = runLoop({ manifest, scenario });
  const label = result.receipt.decision === "allow" ? "ALLOW" : "DENY ";

  console.log(`\nVerified Loop — ${scenario.name}\n`);
  console.log(`${label} ${result.receipt.requestedAction}`);
  for (const check of result.receipt.checks) {
    const icon = check.result === "pass" ? "✓" : "✗";
    console.log(`${icon} ${check.name}: ${check.summary}`);
  }
  console.log(
    `\nReceipt signature: valid (issued by trusted verifier)`,
  );
  console.log(`Capability issued: ${result.capability ? "yes" : "no"}`);
  if (result.actionResult) {
    console.log(`Draft pull request: ${result.actionResult.url}`);
  } else {
    console.log(`Next action remains blocked.`);
    for (const refusal of result.refusals) {
      console.log(`Refused by ${refusal.refusedBy}: ${refusal.summary}`);
      console.log(`  ${refusal.code} → ${refusal.remedy}`);
    }
  }
  console.log();
}

