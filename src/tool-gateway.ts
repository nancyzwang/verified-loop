import { digest } from "./canonical.ts";
import type { JobManifest, Observation, Scenario } from "./types.ts";

export class TrustedToolGateway {
  private readonly allowedTools: ReadonlySet<string>;
  private readonly scenario: Scenario;

  constructor(manifest: JobManifest, scenario: Scenario) {
    this.allowedTools = new Set(manifest.tools.allow);
    this.scenario = scenario;
  }

  countLocalCommits(now: Date): Observation {
    this.assertAllowed("git.count-commits");
    return this.observe(
      "git-local",
      "release-range",
      { commitCount: this.scenario.localCommitCount },
      now,
    );
  }

  compareOnGitHub(now: Date): Observation {
    this.assertAllowed("github.compare");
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
    this.assertAllowed("github.read-pull-request");
    return this.observe(
      "pull-requests",
      "release-metadata",
      {
        requiredMetadataPresent: this.scenario.requiredMetadataPresent,
        unresolvedConflictsReported: this.scenario.unresolvedConflictsReported,
      },
      now,
    );
  }

  readRepositoryHead(now: Date): Observation {
    this.assertAllowed("git.read-head");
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
    const observedAt = now.toISOString();
    return {
      source,
      resource,
      observedAt,
      contentDigest: digest({ source, resource, observedAt, facts }),
      facts,
    };
  }

  private assertAllowed(tool: string): void {
    if (!this.allowedTools.has(tool)) {
      throw new Error(`Tool is not allowed by the manifest: ${tool}`);
    }
  }
}
