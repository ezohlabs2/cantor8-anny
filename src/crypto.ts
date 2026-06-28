// ============================================================
// crypto.ts — Ed25519 key helpers using Node's built-in crypto
//             No openssl subprocess calls required.
// ============================================================
import crypto from "crypto";
import fs     from "fs";

// ── Key generation ───────────────────────────────────────────

/**
 * Generates an Ed25519 keypair and writes the private key as PEM.
 * If the file already exists it is left untouched (idempotent).
 * Returns the raw 32-byte public key as a hex string.
 */
export function ensureKeyPair(pemPath: string): string {
  let privateKey: crypto.KeyObject;

  if (fs.existsSync(pemPath)) {
    // Re-derive public key from existing private key
    const pem = fs.readFileSync(pemPath, "utf-8");
    privateKey = crypto.createPrivateKey(pem);
  } else {
    const pair = crypto.generateKeyPairSync("ed25519");
    privateKey  = pair.privateKey;
    const pem   = privateKey.export({ type: "pkcs8", format: "pem" }) as string;
    fs.writeFileSync(pemPath, pem, { mode: 0o600 });
    console.log(`  🔑  New private key written to ${pemPath}`);
  }

  return extractRawPublicKeyHex(privateKey);
}

/**
 * Returns the raw 32-byte Ed25519 public key hex from a private key.
 * The DER-encoded SubjectPublicKeyInfo has the raw key as its last 32 bytes.
 */
function extractRawPublicKeyHex(privateKey: crypto.KeyObject): string {
  // Export to PEM then re-import as public key to avoid overload ambiguity
  const pemStr   = privateKey.export({ type: "pkcs8", format: "pem" }) as string;
  const pubKey   = crypto.createPublicKey(pemStr);
  const derBytes = pubKey.export({ type: "spki", format: "der" }) as Buffer;
  return derBytes.slice(-32).toString("hex");
}

// ── Signing ──────────────────────────────────────────────────

/**
 * Signs a Buffer of raw bytes with the Ed25519 private key stored at pemPath.
 * Returns the 64-byte signature as a Buffer.
 */
export function signBytes(data: Buffer, pemPath: string): Buffer {
  const pem        = fs.readFileSync(pemPath, "utf-8");
  const privateKey = crypto.createPrivateKey(pem);
  // crypto.sign with null algorithm = raw Ed25519 (no pre-hashing)
  return crypto.sign(null, data, privateKey);
}

/**
 * Convenience: decodes a base64-encoded hash and signs it.
 * Returns the signature as a base64 string (ready for the ledger API).
 */
export function signBase64Hash(hashB64: string, pemPath: string): string {
  const hashBytes  = Buffer.from(hashB64, "base64");
  const sigBytes   = signBytes(hashBytes, pemPath);
  return sigBytes.toString("base64");
}

/**
 * Convenience: decodes a hex hash and signs it.
 * Returns the signature as a hex string (used during topology submission).
 */
export function signHexHash(hashHex: string, pemPath: string): string {
  const hashBytes = Buffer.from(hashHex, "hex");
  const sigBytes  = signBytes(hashBytes, pemPath);
  return sigBytes.toString("hex");
}
