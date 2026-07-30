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
- An attacker may alter a receipt after it is issued.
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
3. A capability grants one action on one resource version for a bounded time.
4. The action gateway verifies the capability independently.
5. A changed resource version invalidates the capability.
6. Prohibited actions remain prohibited even after another check passes.

## Not yet modeled

- Key rotation and hardware-backed signing
- Durable nonce storage and replay prevention
- Receipt revocation
- Network egress enforcement
- Credential injection that keeps secrets outside generated code
- Multi-party approval
- Compensating transactions

