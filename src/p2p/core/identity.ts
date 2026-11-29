import { localDb } from "./localDb";
import type { LocalIdentity } from "./types";

const IDENTITY_KEY = "primary";

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  bytes.forEach((byte) => (binary += String.fromCharCode(byte)));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/** Creates a device-local signing identity. The private key is non-extractable. */
export async function getOrCreateIdentity(): Promise<LocalIdentity> {
  const existing = await localDb.get<LocalIdentity>("identity", IDENTITY_KEY);
  if (existing) return existing;

  if (!globalThis.crypto?.subtle) {
    throw new Error("Secure Web Crypto is required. Open FexTok over HTTPS.");
  }

  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"],
  ) as CryptoKeyPair;

  // Export only the public key. The private key remains non-extractable on this device.
  const publicKey = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const rawPublicKey = await crypto.subtle.exportKey("raw", pair.publicKey);
  const digest = await crypto.subtle.digest("SHA-256", rawPublicKey);
  const identity: LocalIdentity = {
    id: toBase64Url(new Uint8Array(digest).slice(0, 20)),
    publicKey,
    privateKey: pair.privateKey,
    createdAt: Date.now(),
  };
  await localDb.put("identity", IDENTITY_KEY, identity);
  return identity;
}

export async function signLocalPayload(
  privateKey: CryptoKey,
  payload: string,
): Promise<string> {
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    new TextEncoder().encode(payload),
  );
  return toBase64Url(new Uint8Array(signature));
}
