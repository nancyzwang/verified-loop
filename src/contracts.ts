import { readFileSync } from "node:fs";
import { Ajv2020, type ValidateFunction } from "ajv/dist/2020.js";
import type {
  Capability,
  EvidenceReceipt,
  JobManifest,
  Observation,
} from "./types.ts";

const ajv = new Ajv2020({
  allErrors: true,
  allowUnionTypes: true,
  strict: true,
});

ajv.addFormat("date-time", (value: string) => {
  const timestamp = Date.parse(value);
  return (
    Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value
  );
});
ajv.addFormat(
  "uuid",
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
);

function loadSchema(name: string): Record<string, unknown> {
  const value: unknown = JSON.parse(
    readFileSync(new URL(`../schemas/${name}`, import.meta.url), "utf8"),
  );
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${name} must contain a JSON object`);
  }
  return value as Record<string, unknown>;
}

const validateManifest = ajv.compile<JobManifest>(
  loadSchema("manifest.schema.json"),
);
const validateObservation = ajv.compile<Observation>(
  loadSchema("observation.schema.json"),
);
const validateReceipt = ajv.compile<EvidenceReceipt>(
  loadSchema("evidence-receipt.schema.json"),
);
const validateCapability = ajv.compile<Capability>(
  loadSchema("capability.schema.json"),
);

function assertionMessage(name: string, validator: ValidateFunction): string {
  return `${name} violates its published schema: ${ajv.errorsText(
    validator.errors,
    { separator: "; " },
  )}`;
}

export function assertJobManifest(
  value: unknown,
): asserts value is JobManifest {
  if (!validateManifest(value)) {
    throw new Error(assertionMessage("Manifest", validateManifest));
  }

  const permitted = new Set(value.actions.permittedAfterVerification);
  if (value.actions.prohibited.some((action) => permitted.has(action))) {
    throw new Error("An action cannot be both permitted and prohibited");
  }
  if (
    value.actions.permittedAfterVerification.some(
      (action) => !value.tools.allow.includes(action),
    )
  ) {
    throw new Error("Every permitted action must also be in tools.allow");
  }
}

export function isObservation(value: unknown): value is Observation {
  return validateObservation(value);
}

export function isEvidenceReceipt(value: unknown): value is EvidenceReceipt {
  return validateReceipt(value);
}

export function isCapability(value: unknown): value is Capability {
  return validateCapability(value);
}
