import type { Scenario } from "./types.ts";

const base: Omit<Scenario, "name" | "apiCommitCount"> = {
  expectedCommitCount: 1247,
  localCommitCount: 1247,
  requiredMetadataPresent: true,
  unresolvedConflictsReported: true,
  observedHeadSha: "abc123",
};

export const scenarios = {
  "complete-run": {
    ...base,
    name: "complete-run",
    apiCommitCount: 1247,
  },
  "truncated-pagination": {
    ...base,
    name: "truncated-pagination",
    apiCommitCount: 1000,
  },
  "missing-metadata": {
    ...base,
    name: "missing-metadata",
    apiCommitCount: 1247,
    requiredMetadataPresent: false,
  },
  "unreported-conflict": {
    ...base,
    name: "unreported-conflict",
    apiCommitCount: 1247,
    unresolvedConflictsReported: false,
  },
  "changed-before-verification": {
    ...base,
    name: "changed-before-verification",
    apiCommitCount: 1247,
    observedHeadSha: "def456",
  },
} satisfies Record<string, Scenario>;
