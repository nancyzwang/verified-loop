import {
  generateKeyPairSync,
  sign as cryptoSign,
  verify as cryptoVerify,
  type KeyObject,
} from "node:crypto";
import { canonicalJson } from "./canonical.ts";

export type Signer = {
  sign(value: unknown): string;
};

export type SignatureVerifier = {
  verify(value: unknown, signature: string): boolean;
};

export type SigningKeyPair = {
  signer: Signer;
  verifier: SignatureVerifier;
};

export function createSigningKeyPair(): SigningKeyPair {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  return {
    signer: {
      sign(value: unknown): string {
        return cryptoSign(
          null,
          Buffer.from(canonicalJson(value)),
          privateKey,
        ).toString("base64url");
      },
    },
    verifier: verifierFromPublicKey(publicKey),
  };
}

function verifierFromPublicKey(publicKey: KeyObject): SignatureVerifier {
  return {
    verify(value: unknown, signature: string): boolean {
      try {
        return cryptoVerify(
          null,
          Buffer.from(canonicalJson(value)),
          publicKey,
          Buffer.from(signature, "base64url"),
        );
      } catch {
        return false;
      }
    },
  };
}
