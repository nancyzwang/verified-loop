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

## Trusted computing base

- Manifest loader
- Mediated tool gateway
- Receipt signer and verifier
- Capability issuer
- Action gateway

The reference implementation keeps these in one process for clarity. A
production system should isolate them into separately authorized services.

## Untrusted components

- Model output and reasoning
- Agent-authored summaries
- Source-system prose
- Generated code
- Sandbox contents
- Any evidence object not signed by the trusted receipt issuer

## Security invariants

1. The agent cannot mint or modify authoritative evidence.
2. A failed or invalid receipt never yields a capability.
3. Unknown checks and undeclared tool calls fail closed.
4. A capability grants one action on one resource version for a bounded time.
5. A stale receipt cannot be exchanged for a fresh capability.
6. The action gateway verifies the capability using verification-only
   authority.
7. A changed resource version invalidates the capability.
8. Prohibited actions remain prohibited even after another check passes.

## Not yet modeled

- Key rotation and hardware-backed signing
- Durable nonce storage and replay prevention
- Receipt revocation
- Network egress enforcement
- Credential injection that keeps secrets outside generated code
- Multi-party approval
- Compensating transactions
