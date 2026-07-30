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
- the sources used for each check
- the decision and issue time

The signature covers the canonical JSON representation of every field except
the signature itself.

## Capability derivation

A valid `allow` receipt may mint one short-lived capability. The capability
repeats the action, resource, head SHA, receipt digest, and expiration. The
action gateway verifies both the signature and current resource state.

Receipts do not grant ambient authority and are not bearer credentials.

