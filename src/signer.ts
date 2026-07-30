import {
  createHash,
  generateKeyPairSync,
  sign as cryptoSign,
  verify as cryptoVerify,
  type KeyObject,
} from "node:crypto";
import { canonicalJson } from "./canonical.ts";

export type SignaturePurpose = "observation" | "receipt" | "capability";

export type Signer = {
  keyId: string;
  sign(purpose: SignaturePurpose, value: unknown): string;
};

export type SignatureVerifier = {
  keyId: string;
  verify(purpose: SignaturePurpose, value: unknown, signature: string): boolean;
};

export type SigningKeyPair = {
  signer: Signer;
  verifier: SignatureVerifier;
};

export function createSigningKeyPair(): SigningKeyPair {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const keyId = `sha256:${createHash("sha256")
    .update(publicKey.export({ type: "spki", format: "der" }))
    .digest("hex")}`;
  return {
    signer: {
      keyId,
      sign(purpose: SignaturePurpose, value: unknown): string {
        return cryptoSign(
          null,
          signingPayload(purpose, value),
          privateKey,
        ).toString("base64url");
      },
    },
    verifier: verifierFromPublicKey(keyId, publicKey),
  };
}

function signingPayload(purpose: SignaturePurpose, value: unknown): Buffer {
  return Buffer.concat([
    Buffer.from(`verified-loop/${purpose}/v1\u0000`, "utf8"),
    Buffer.from(canonicalJson(value), "utf8"),
  ]);
}

function verifierFromPublicKey(
  keyId: string,
  publicKey: KeyObject,
): SignatureVerifier {
  return {
    keyId,
    verify(
      purpose: SignaturePurpose,
      value: unknown,
      signature: string,
    ): boolean {
      try {
        return cryptoVerify(
          null,
          signingPayload(purpose, value),
          publicKey,
          Buffer.from(signature, "base64url"),
        );
      } catch {
        return false;
      }
    },
  };
}
