# Security

This repository is an educational reference implementation, not a production
authorization service.

Please do not open public issues for suspected vulnerabilities. Report them
privately through GitHub's security advisory flow.

Production deployments should replace the in-memory signer, capability issuer,
nonce store, and mock tool gateway with hardened services backed by protected
keys, auditable identity, atomic replay prevention, network isolation, and
durable revocation.
