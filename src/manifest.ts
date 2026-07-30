import { readFile } from "node:fs/promises";
import type { JobManifest } from "./types.ts";

export async function loadManifest(path: string): Promise<JobManifest> {
  const value = JSON.parse(await readFile(path, "utf8")) as JobManifest;

  if (
    value.version !== 1 ||
    !value.job ||
    !value.owner ||
    !value.subject?.repository ||
    !value.subject?.headSha
  ) {
    throw new Error("Manifest is missing required identity or subject fields");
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

