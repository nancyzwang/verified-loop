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

## Refusals

The verifier explains itself through the receipt's `checks`. The capability issuer
and the action gateway explain themselves with a `Refusal`:

```json
{
  "refusedBy": "capability-issuer",
  "code": "receipt-not-allow",
  "summary": "receipt decision is \"deny\": commit-range-reconciled did not pass",
  "remedy": "fix-inputs"
}
```

`code` is stable and machine-readable, for a policy engine. `summary` is a clear description of the refusal. `remedy` is to suggest how/if an agent can proceed or retry.

| remedy | meaning | codes |
|---|---|---|
| `retry-after-reverification` | the agent clears this alone, by re-observing | `resource-state-changed`, `capability-expired` |
| `fix-inputs` | the evidence was incomplete; fix the source, then re-verify | `receipt-not-allow` |
| `escalate-to-owner` | needs a human or a manifest change; do not retry | `receipt-signature-invalid`, `receipt-manifest-mismatch`, `action-not-permitted`, `action-prohibited`, `capability-signature-invalid`, `capability-action-mismatch`, `capability-resource-mismatch` |

The rule behind the table: **time and state drift are recoverable; integrity and
policy failures are not.**

The issuer evaluates every condition and reports all failures together, as the
verifier does with checks. The gateway throws on the first, because it is the last
boundary before a consequential write and a refusal there must not be ignorable.
