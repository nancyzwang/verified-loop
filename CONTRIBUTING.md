# Contributing

Thanks for helping make agent work independently inspectable.

## Development

```bash
npm test
npm run demo:blocked
npm run demo:verified
```

The project intentionally has no runtime dependencies. Keep the trusted
computing base small and make new integrations replaceable through narrow
interfaces.

## Adding a scenario

1. Describe the unsafe or incomplete condition.
2. Add a fixture in `src/scenarios.ts`.
3. Add a regression test proving that the action is denied.
4. Document which component is trusted and why.
5. If the scenario can be recovered, add the safe recovery path.

Security properties must be checked deterministically. Model-graded or human
evals can supplement those checks, but cannot replace them.

