# Verified Loop

**A runnable reference implementation for proof-carrying agent actions.**

An agent can propose an action. It cannot authorize itself to perform it.
`verified-loop` turns evidence emitted by trusted system boundaries into a
short-lived capability for exactly one next action.

The flagship demo models a release-notes agent that receives a plausible but
silently truncated GitHub API response: 1,000 commits for a 1,247-commit
release. The draft may look complete. The loop still refuses to open a pull
request.

```text
observed work → signed evidence receipt → deterministic verification
             → state-bound capability → permitted action or halt
```

## Try it

Requires Node.js 22.6 or newer. There are no runtime dependencies.

```bash
npm run demo:blocked
npm run demo:verified
npm test
```

The blocked demo reports:

```text
DENY  github.open-draft-pull-request
✗ commit-range-reconciled: expected 1247, observed 1000
Capability issued: no
```

The verified demo reports:

```text
ALLOW github.open-draft-pull-request
✓ commit-range-reconciled: 1247 commits
Capability issued: yes
Draft pull request: simulated://pull/1
```

## What this proves

The MVP demonstrates five properties:

1. The agent has no direct implementation of the consequential write.
2. Evidence is recorded and signed by the trusted gateway, not supplied by the
   agent.
3. Deterministic checks catch silent input truncation.
4. Passing checks grants only the action declared by the manifest.
5. The capability is bound to the exact repository state, action, and expiry.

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

## Adversarial scenarios

The test suite covers:

- complete inputs
- silently truncated pagination
- forged receipt contents
- repository state changing after verification
- expired capabilities
- an attempt to substitute a prohibited action

Next scenarios to add:

- missing required metadata
- conflicting authoritative sources
- prompt injection in source material
- direct network-access attempts
- capability replay
- receipt revocation and compensating actions

## Trust boundary

This example keeps the trusted computing base deliberately small:

- the manifest loader
- the mediated tool gateway
- the receipt signer and verifier
- the capability issuer
- the action gateway

An agent may read receipts, explain failures, and propose remediation. It may
not write authoritative evidence, change the manifest, mint capabilities, or
bypass the action gateway.

See [`docs/threat-model.md`](docs/threat-model.md) and
[`docs/receipt-spec.md`](docs/receipt-spec.md).

## Design principles

- **The prompt explains the work; the manifest constrains it.**
- **Telemetry is raw material; the receipt is the portable interface.**
- **Verification and evaluation are different loops.**
- **Passing earns one permission, not general trust.**
- **Authorization is bound to immutable state.**
- **Failure should be visible, bounded, and recoverable.**

## Roadmap

- JSON Schema validation at every trust boundary
- OpenTelemetry-to-receipt reducer
- DSSE/in-toto-compatible receipt envelopes
- local container and Vercel Sandbox adapters
- GitHub App adapter with short-lived installation tokens
- OPA and Cedar policy adapters
- receipt review UI
- offline agent-quality eval suite and benchmark report

## Contributing

Start with a failing scenario. A useful contribution should show the unsafe or
incomplete run, the expected denial, and the smallest policy or boundary change
that makes the result safe.

See [`CONTRIBUTING.md`](CONTRIBUTING.md).

