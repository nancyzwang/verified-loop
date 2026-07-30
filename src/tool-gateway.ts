import { digest } from "./canonical.ts";
import type { Observation, Scenario } from "./types.ts";

export class TrustedToolGateway {
  private readonly scenario: Scenario;

  constructor(scenario: Scenario) {
    this.scenario = scenario;
  }

  countLocalCommits(now: Date): Observation {
    return this.observe(
      "git-local",
      "release-range",
      { commitCount: this.scenario.localCommitCount },
      now,
    );
  }

  compareOnGitHub(now: Date): Observation {
    return this.observe(
      "github-compare-api",
      "release-range",
      {
        commitCount: this.scenario.apiCommitCount,
        expectedCommitCount: this.scenario.expectedCommitCount,
      },
      now,
    );
  }

  inspectRequiredMetadata(now: Date): Observation {
    return this.observe(
      "pull-requests",
      "release-metadata",
      {
        requiredMetadataPresent: this.scenario.requiredMetadataPresent,
        unresolvedConflictsReported:
          this.scenario.unresolvedConflictsReported,
      },
      now,
    );
  }

  readRepositoryHead(now: Date): Observation {
    return this.observe(
      "git-local",
      "repository-head",
      { headSha: this.scenario.observedHeadSha },
      now,
    );
  }

  private observe(
    source: string,
    resource: string,
    facts: Observation["facts"],
    now: Date,
  ): Observation {
    return {
      source,
      resource,
      observedAt: now.toISOString(),
      contentDigest: digest({ source, resource, facts }),
      facts,
    };
  }
}
