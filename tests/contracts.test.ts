import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Ajv2020 } from "ajv/dist/2020.js";
import { loadManifest } from "../src/manifest.ts";
import { runLoop } from "../src/run.ts";
import { scenarios } from "../src/scenarios.ts";

async function readJson(
  relativePath: string,
): Promise<Record<string, unknown>> {
  const path = fileURLToPath(new URL(relativePath, import.meta.url));
  const value: unknown = JSON.parse(await readFile(path, "utf8"));
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${relativePath} must contain a JSON object`);
  }
  return value as Record<string, unknown>;
}

test("published schemas accept the example manifest and emitted artifacts", async () => {
  const ajv = new Ajv2020({ allErrors: true });
  ajv.addFormat("date-time", (value: string) =>
    Number.isFinite(Date.parse(value)),
  );
  ajv.addFormat(
    "uuid",
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  );

  const manifestPath = fileURLToPath(
    new URL("../examples/release-notes/job.json", import.meta.url),
  );
  const manifest = await loadManifest(manifestPath);
  const result = runLoop({
    manifest,
    scenario: scenarios["complete-run"],
    now: new Date("2026-07-29T12:00:00.000Z"),
  });

  const cases = [
    {
      name: "manifest",
      schema: await readJson("../schemas/manifest.schema.json"),
      value: await readJson("../examples/release-notes/job.json"),
    },
    {
      name: "evidence receipt",
      schema: await readJson("../schemas/evidence-receipt.schema.json"),
      value: result.receipt,
    },
    {
      name: "capability",
      schema: await readJson("../schemas/capability.schema.json"),
      value: result.capability,
    },
  ];

  for (const contract of cases) {
    const validate = ajv.compile(contract.schema);
    assert.equal(
      validate(contract.value),
      true,
      `${contract.name} failed schema validation: ${JSON.stringify(validate.errors)}`,
    );
  }
});
