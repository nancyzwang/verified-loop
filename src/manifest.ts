import { readFile } from "node:fs/promises";
import type { JobManifest } from "./types.ts";

export async function loadManifest(path: string): Promise<JobManifest> {
  const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
  if (parsed === null || typeof parsed !== "object") {
    throw new Error("Manifest must be a JSON object");
  }
  const value = parsed as JobManifest;

  if (
    value.version !== 1 ||
    !value.job ||
    !value.owner ||
    !value.subject?.repository ||
    !value.subject?.from ||
    !value.subject?.to ||
    !value.subject?.headSha ||
    value.sources === null ||
    typeof value.sources !== "object" ||
    !Array.isArray(value.tools?.allow) ||
    !Array.isArray(value.actions?.permittedAfterVerification) ||
    !Array.isArray(value.actions?.prohibited) ||
    !Array.isArray(value.checks) ||
    !Number.isInteger(value.bindActionTo?.receiptMaxAgeSeconds) ||
    value.bindActionTo.receiptMaxAgeSeconds < 1 ||
    value.bindActionTo.receiptMaxAgeSeconds > 86_400
  ) {
    throw new Error("Manifest is missing required or valid policy fields");
  }

  if (
    value.actions.permittedAfterVerification.some((action) =>
      value.actions.prohibited.includes(action),
    )
  ) {
    throw new Error("An action cannot be both permitted and prohibited");
  }

  return value;
}
