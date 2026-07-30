export const INVARIANT_CHECKS = {
  sourcePolicy: "source-policy",
  observationUniqueness: "observation-uniqueness",
  evidenceAuthenticity: "evidence-authenticity",
  evidenceFreshness: "evidence-freshness",
  resourceStateBound: "resource-state-bound",
  actionDeclared: "action-declared",
} as const;

export const MANDATORY_CHECK_NAMES = Object.values(INVARIANT_CHECKS);
