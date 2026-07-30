# Evidence receipt

The receipt is the portable boundary between observation and authorization.
OpenTelemetry or another event stream may supply raw observations, but the
action gateway consumes a compact, signed receipt.

## Required bindings

Every trusted observation binds and signs:

- the job and manifest digest
- the observation issuer key ID
- the source and resource
- a canonical UTC observation time
- the observed facts

Every receipt then binds:

- a digest of the human-owned manifest
- the job and accountable owner
- the receipt issuer key ID
- the repository and immutable head SHA
- the requested next action
- the exact checks evaluated
- the source, resource, observation time, and content digest used for each check
- the decision and issue time

The signature covers the canonical JSON representation of every field except
the signature itself.

An observation digest covers every unsigned observation field. The verifier
also checks the observation signature, job and manifest binding, contract,
source policy, uniqueness, and freshness. This lets a reviewer trace every
check to the exact evidence version summarized by the receipt without
embedding the full raw payload.

Observation, receipt, and capability signatures use distinct keys and
domain-separated signing payloads. Signed artifacts carry the issuer key ID so
a consumer can select the expected verifier before accepting them.

## Capability derivation

A valid, fresh `allow` receipt may mint one short-lived capability. Its expiry
is anchored to the receipt issue time, so delaying capability issuance cannot
extend the manifest's freshness window. The capability repeats the action,
resource, head SHA, receipt digest, and expiration. The action gateway verifies
the signature, validity window, and current resource state, then atomically
consumes the capability nonce through its configured nonce store.

Trusted gateways obtain time from an injected clock. Action callers cannot
supply the time used for freshness or expiry decisions.

Receipts do not grant ambient authority and are not bearer credentials.

The included nonce store is in-memory. Deployments must replace it with a
durable, shared, atomic store to preserve one-time use across processes and
restarts.
