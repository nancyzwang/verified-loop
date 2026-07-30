# Threat model

## Goal

Prevent an agent from performing a consequential action unless trusted,
job-specific evidence establishes that the declared executable conditions have
passed.

## In scope

- The agent may omit inputs, misunderstand tool output, or produce plausible
  prose from incomplete data.
- Source content may contain prompt injection.
- The agent may attempt an action that was not declared in the manifest.
- The agent may attempt to invoke a tool that was not allowlisted.
- A manifest may declare a check for which no trusted implementation exists.
- An attacker may alter a receipt after it is issued.
- An attacker may alter observation contents after collection.
- A valid receipt may be presented after its freshness window.
- The protected resource may change after verification.
- A capability may expire before use.
- A valid capability may be replayed.
- A signature may be presented as a different artifact type.
- An untrusted caller may attempt to supply a favorable clock value.

## Trusted computing base

- Manifest loader
- Mediated tool gateway
- Observation signer and verifier
- Receipt signer and verifier
- Capability issuer, signer, and verifier
- Action gateway
- Nonce-consumption store
- Clock supplied to trusted components

The reference implementation keeps these in one process for clarity. A
production system should isolate them into separately authorized services.

## Untrusted components

- Model output and reasoning
- Agent-authored summaries
- Source-system prose
- Generated code
- Sandbox contents
- Any observation not signed by the configured observation issuer

## Security invariants

1. The agent cannot mint or modify authoritative evidence.
2. A failed or invalid receipt never yields a capability.
3. Malformed, duplicated, unauthentic, misbound, or undeclared evidence fails
   closed.
4. Unknown checks and undeclared tool calls fail closed.
5. A capability grants one action on one resource version for a bounded time.
6. A stale receipt cannot be exchanged for a fresh capability.
7. Artifact signatures are key-separated and domain-separated.
8. The action gateway verifies the capability using verification-only
   authority.
9. A changed resource version invalidates the capability.
10. A shared nonce store rejects a second use of the same capability.
11. Prohibited actions remain prohibited even after another check passes.

## Not yet modeled

- Public-key distribution, key rotation, and hardware-backed signing
- Durable, shared nonce storage across processes and restarts
- Receipt revocation
- Network egress enforcement
- Credential injection that keeps secrets outside generated code
- Multi-party approval
- Compensating transactions
