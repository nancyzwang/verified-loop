# Verified Loop

**A runnable reference implementation for proof-carrying agent actions.**

[![CI](https://github.com/nancyzwang/verified-loop/actions/workflows/ci.yml/badge.svg)](https://github.com/nancyzwang/verified-loop/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

An agent can propose an action. It cannot authorize itself to perform it.
`verified-loop` turns evidence emitted by trusted system boundaries into a
short-lived capability for exactly one next action.

> [!IMPORTANT]
> This is an experimental, educational reference implementation—not a
> production authorization service. The signer, source adapters, action, and
> persistence model are intentionally local and ephemeral.

The flagship demo models a release-notes agent that receives a plausible but
silently truncated GitHub API response: 1,000 commits for a 1,247-commit
release. The draft may look complete. The loop still refuses to open a pull
request.

```text
observed work → signed evidence receipt → deterministic verification
             → state-bound capability → permitted action or halt
```

## Quick start

Requires Node.js 22.6 or newer. Runtime JSON Schema enforcement uses Ajv.

```bash
git clone https://github.com/nancyzwang/verified-loop.git
cd verified-loop
npm ci
npm run demo:blocked
npm run demo:verified
npm run check
```

The blocked demo reports:

```text
DENY  github.open-draft-pull-request
✗ commit-range-reconciled: expected 1247, API returned 1000, local Git counted 1247
Capability issued: no
```

The verified demo reports:

```text
ALLOW github.open-draft-pull-request
✓ commit-range-reconciled: 1247 commits reconciled across API and local Git
Capability issued: yes
Draft pull request: simulated://pull/1
```

## What this proves

The reference implementation demonstrates these properties:

1. The agent has no direct implementation of the consequential write.
2. Every observation is signed by the trusted gateway and bound to the job,
   manifest, source, resource, timestamp, and facts.
3. Receipts bind each check to timestamped, content-addressed observations.
4. Deterministic checks catch silent input truncation and fail closed when a
   declared check has no trusted implementation.
5. Malformed contracts, duplicate observations, unknown sources, undeclared
   tools, and unsupported checks fail closed.
6. Observation, receipt, and capability signatures use separate keys and
   domains.
7. Passing checks grants only the action declared by the manifest.
8. Capabilities are bound to repository state, receipt freshness, action, and
   expiry, and their nonces are consumed once.

It does **not** prove that arbitrary release-note prose is true. It proves that
this constrained job satisfied its executable requirements and that the next
permission was granted on that basis.

## Architecture

```mermaid
flowchart LR
    M[Human-owned manifest] --> O[Trusted orchestrator]
    O --> A[Agent harness]
    A --> T[Mediated tool gateway]
    T --> S[Source systems]
    T --> E[Signed evidence]
    E --> V[Deterministic verifier]
    V -->|pass| C[Short-lived capability]
    V -->|halt| H[Missing or conflicting evidence]
    C --> W[Action gateway]
```

The model provider, agent harness, sandbox, identity provider, policy engine,
telemetry backend, and source systems are intentionally replaceable. The public
contract is the manifest, evidence receipt, and capability—not an individual
cloud product.

## The reference job

[`examples/release-notes/job.json`](examples/release-notes/job.json) declares:

- authoritative sources and completeness requirements
- approved tools
- the one action that can be earned
- prohibited actions
- resource-version and freshness binding
- halt conditions

The trusted tool gateway records observations. The verifier turns those
observations into a signed receipt. Only a passing receipt can mint a
capability, and the action gateway independently checks that capability before
performing a write.

The JSON Schemas in [`schemas/`](schemas/) define the manifest, trusted
observation, receipt, and capability contracts. The same schemas are enforced
at runtime and exercised against emitted artifacts in CI.

## Adversarial scenarios

The test suite covers:

- complete inputs
- silently truncated pagination
- missing required metadata
- forged receipt contents
- internally inconsistent signed receipts
- tampered observation contents
- malformed and duplicate observations
- stale receipts
- stale observations
- undeclared tool calls
- undeclared evidence sources
- unsupported manifest checks
- signature-domain substitution
- capability replay
- repository state changing after verification
- expired capabilities
- an attempt to substitute a prohibited action

Next scenarios to add:

- conflicting authoritative sources
- prompt injection in source material
- direct network-access attempts
- receipt revocation and compensating actions

## Trust boundary

This example keeps the trusted computing base deliberately small:

- the manifest loader
- the mediated tool gateway
- separate observation, receipt, and capability signing domains
- runtime contract validators
- the capability issuer
- the action gateway
- the nonce-consumption store

An agent may read receipts, explain failures, and propose remediation. It may
not write authoritative evidence, change the manifest, mint capabilities, or
bypass the action gateway.

See [`docs/threat-model.md`](docs/threat-model.md) and
[`docs/receipt-spec.md`](docs/receipt-spec.md).

## Repository layout

```text
examples/   Human-owned job manifests
schemas/    JSON Schema contracts
src/        Trusted gateway, verifier, signer, and capability flow
tests/      Adversarial regression tests
docs/       Receipt specification and threat model
```

## Design principles

- **The prompt explains the work; the manifest constrains it.**
- **Telemetry is raw material; the receipt is the portable interface.**
- **Verification and evaluation are different loops.**
- **Passing earns one permission, not general trust.**
- **Authorization is bound to immutable state.**
- **Failure should be visible, bounded, and recoverable.**

## Roadmap

- generated standalone contract validators
- OpenTelemetry-to-receipt reducer
- DSSE/in-toto-compatible receipt envelopes
- local container and Vercel Sandbox adapters
- GitHub App adapter with short-lived installation tokens
- OPA and Cedar policy adapters
- receipt review UI
- offline agent-quality eval suite and benchmark report

## Production gaps

The reference path remains intentionally local. A production deployment still
needs durable atomic nonce storage, public-key distribution and rotation,
receipt revocation, real source and action adapters, network isolation, and
auditable service identities and time sources. The in-memory nonce store
prevents replay only for consumers sharing that store instance.

## Contributing

Start with a failing scenario. A useful contribution should show the unsafe or
incomplete run, the expected denial, and the smallest policy or boundary change
that makes the result safe.

See [`CONTRIBUTING.md`](CONTRIBUTING.md).

Please report suspected vulnerabilities using the process in
[`SECURITY.md`](SECURITY.md).

## License

Licensed under the [Apache License 2.0](LICENSE).
