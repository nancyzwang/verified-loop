# Evidence receipt

The receipt is the portable boundary between observation and authorization.
OpenTelemetry or another event stream may supply raw observations, but the
action gateway consumes a compact, signed receipt.

## Required bindings

Every receipt binds:

- a digest of the human-owned manifest
- the job and accountable owner
- the repository and immutable head SHA
- the requested next action
- the exact checks evaluated
- the source, resource, observation time, and content digest used for each check
- the decision and issue time

The signature covers the canonical JSON representation of every field except
the signature itself.

An observation digest covers its source, resource, timestamp, and facts. The
verifier fails closed if an observation no longer matches its digest. This lets
a reviewer trace every check to the exact evidence version summarized by the
receipt without embedding the full raw payload.

## Capability derivation

A valid, fresh `allow` receipt may mint one short-lived capability. Its expiry
is anchored to the receipt issue time, so delaying capability issuance cannot
extend the manifest's freshness window. The capability repeats the action,
resource, head SHA, receipt digest, and expiration. The action gateway verifies
the signature, validity window, and current resource state.

Receipts do not grant ambient authority and are not bearer credentials.
