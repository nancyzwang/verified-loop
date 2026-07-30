import {
  generateKeyPairSync,
  sign as cryptoSign,
  verify as cryptoVerify,
  type KeyObject,
} from "node:crypto";
import { canonicalJson } from "./canonical.ts";

export type Signer = {
  sign(value: unknown): string;
  verify(value: unknown, signature: string): boolean;
};

export function createSigner(): Signer {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  return signerFromKeys(privateKey, publicKey);
}

function signerFromKeys(privateKey: KeyObject, publicKey: KeyObject): Signer {
  return {
    sign(value: unknown): string {
      return cryptoSign(
        null,
        Buffer.from(canonicalJson(value)),
        privateKey,
      ).toString("base64url");
    },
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

