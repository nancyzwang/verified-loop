import { readFile } from "node:fs/promises";
import { assertJobManifest } from "./contracts.ts";
import type { JobManifest } from "./types.ts";

export async function loadManifest(path: string): Promise<JobManifest> {
  const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
  assertJobManifest(parsed);
  return parsed;
}
