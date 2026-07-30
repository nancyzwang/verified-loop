import { digest } from "./canonical.ts";
import type { Clock } from "./clock.ts";
import type { Signer } from "./signer.ts";
import type {
  JobManifest,
  Observation,
  Scenario,
  UnsignedObservation,
} from "./types.ts";

export class TrustedToolGateway {
  private readonly allowedTools: ReadonlySet<string>;
  private readonly clock: Clock;
  private readonly job: string;
  private readonly manifestDigest: string;
  private readonly observationSigner: Signer;
  private readonly scenario: Scenario;

  constructor(
    manifest: JobManifest,
    scenario: Scenario,
    observationSigner: Signer,
    clock: Clock,
  ) {
    this.allowedTools = new Set(manifest.tools.allow);
    this.clock = clock;
    this.job = manifest.job;
    this.manifestDigest = digest(manifest);
    this.observationSigner = observationSigner;
    this.scenario = scenario;
  }

  countLocalCommits(): Observation {
    this.assertAllowed("git.count-commits");
    return this.observe("git-local", "release-range", {
      commitCount: this.scenario.localCommitCount,
    });
  }

  compareOnGitHub(): Observation {
    this.assertAllowed("github.compare");
    return this.observe("github-compare-api", "release-range", {
      commitCount: this.scenario.apiCommitCount,
      expectedCommitCount: this.scenario.expectedCommitCount,
    });
  }

  inspectRequiredMetadata(): Observation {
    this.assertAllowed("github.read-pull-request");
    return this.observe("pull-requests", "release-metadata", {
      requiredMetadataPresent: this.scenario.requiredMetadataPresent,
      unresolvedConflictsReported: this.scenario.unresolvedConflictsReported,
    });
  }

  readRepositoryHead(): Observation {
    this.assertAllowed("git.read-head");
    return this.observe("git-local", "repository-head", {
      headSha: this.scenario.observedHeadSha,
    });
  }

  private observe(
    source: string,
    resource: string,
    facts: Observation["facts"],
  ): Observation {
    const observedAt = this.clock.now().toISOString();
    const unsigned: UnsignedObservation = {
      version: 1,
      job: this.job,
      manifestDigest: this.manifestDigest,
      issuerKeyId: this.observationSigner.keyId,
      source,
      resource,
      observedAt,
      facts,
    };
    return {
      ...unsigned,
      contentDigest: digest(unsigned),
      signature: this.observationSigner.sign("observation", unsigned),
    };
  }

  private assertAllowed(tool: string): void {
    if (!this.allowedTools.has(tool)) {
      throw new Error(`Tool is not allowed by the manifest: ${tool}`);
    }
  }
}
