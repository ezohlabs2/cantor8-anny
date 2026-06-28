// ============================================================
// onboard.ts — allocate the "anny" external party on Canton DevNet
//
// Steps:
//   1. Generate (or reuse) an Ed25519 keypair → anny_key.pem
//   2. POST /v0/admin/external-party/topology/generate
//   3. Sign each returned topology transaction hash
//   4. POST /v0/admin/external-party/topology/submit
//   5. Persist party state to anny_state.json
// ============================================================
import fs   from "fs";
import path from "path";
import { getToken }     from "./auth";
import { ensureKeyPair, signHexHash } from "./crypto";
import {
  VALIDATOR_URL,
  KEY_FILE, STATE_FILE, PARTY_HINT,
  type AnnyState,
} from "./config";

// ── API helpers ──────────────────────────────────────────────

interface TopologyTx {
  topology_tx: string;
  hash:        string;
}

interface GenerateResponse {
  party_id:      string;
  topology_txs:  TopologyTx[];
}

interface SubmitResponse {
  party_id: string;
}

async function generateTopology(
  publicKeyHex: string,
  partyHint: string
): Promise<GenerateResponse> {
  const token = await getToken();
  const res = await fetch(
    `${VALIDATOR_URL}/v0/admin/external-party/topology/generate`,
    {
      method:  "POST",
      headers: {
        Authorization:  `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ party_hint: partyHint, public_key: publicKeyHex }),
    }
  );
  if (!res.ok) throw new Error(`generate failed (${res.status}): ${await res.text()}`);
  return res.json() as Promise<GenerateResponse>;
}

async function submitTopology(
  publicKeyHex: string,
  signedTxs: { topology_tx: string; signed_hash: string }[]
): Promise<SubmitResponse> {
  const token = await getToken();
  const res = await fetch(
    `${VALIDATOR_URL}/v0/admin/external-party/topology/submit`,
    {
      method:  "POST",
      headers: {
        Authorization:  `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        public_key:          publicKeyHex,
        signed_topology_txs: signedTxs,
      }),
    }
  );
  if (!res.ok) throw new Error(`submit failed (${res.status}): ${await res.text()}`);
  return res.json() as Promise<SubmitResponse>;
}

// ── Signing strategy ─────────────────────────────────────────
// The hash from /generate is a multihash (first 4 hex chars = "1220" prefix).
// Strategy 1: sign the full multihash (34 bytes).
// Strategy 2 (fallback): sign only the raw SHA-256 portion (strip "1220" prefix → 32 bytes).

function buildSignedTxs(
  txs: TopologyTx[],
  keyFile: string,
  stripPrefix: boolean
) {
  return txs.map((tx) => {
    const hashHex   = stripPrefix ? tx.hash.slice(4) : tx.hash;
    const signedHex = signHexHash(hashHex, keyFile);
    return { topology_tx: tx.topology_tx, signed_hash: signedHex };
  });
}

// ── Main ─────────────────────────────────────────────────────

async function main() {
  const keyFile   = path.resolve(KEY_FILE);
  const stateFile = path.resolve(STATE_FILE);

  console.log("──────────────────────────────────────────");
  console.log("  Canton DevNet — Onboarding party: anny  ");
  console.log("──────────────────────────────────────────\n");

  console.log("Step 1: Ensuring Ed25519 keypair …");
  const publicKeyHex = ensureKeyPair(keyFile);
  console.log(`  Public key (hex): ${publicKeyHex}\n`);

  console.log("Step 2: Requesting topology transactions from validator …");
  const genResp = await generateTopology(publicKeyHex, PARTY_HINT);
  const { party_id: partyId, topology_txs: txs } = genResp;
  // Key fingerprint is the hex segment after "::" in the party ID
  const keyFingerprint = partyId.split("::")[1];
  console.log(`  Party ID:         ${partyId}`);
  console.log(`  Key fingerprint:  ${keyFingerprint}`);
  console.log(`  Topology txs:     ${txs.length}\n`);

  // Strategy 1 — full multihash
  console.log("Step 3a: Signing with full multihash …");
  const signedFull = buildSignedTxs(txs, keyFile, false);
  try {
    const submitResp = await submitTopology(publicKeyHex, signedFull);
    console.log("\n✅  ONBOARD SUCCESS (full multihash strategy)");
    console.log("  Registered Party ID:", submitResp.party_id);
    saveState({ partyId, keyFingerprint, publicKeyHex }, stateFile);
    return;
  } catch (err) {
    console.warn("  Strategy 1 failed:", (err as Error).message);
  }

  // Strategy 2 — raw SHA-256 (strip 4-char "1220" prefix)
  console.log("\nStep 3b: Signing with raw SHA-256 (stripped prefix) …");
  const signedRaw = buildSignedTxs(txs, keyFile, true);
  try {
    const submitResp = await submitTopology(publicKeyHex, signedRaw);
    console.log("\n✅  ONBOARD SUCCESS (raw SHA-256 strategy)");
    console.log("  Registered Party ID:", submitResp.party_id);
    saveState({ partyId, keyFingerprint, publicKeyHex }, stateFile);
  } catch (err) {
    console.error("\n❌  Both signing strategies failed:", (err as Error).message);
    process.exit(1);
  }
}

function saveState(state: AnnyState, stateFile: string) {
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
  console.log(`\n  📁  Party state saved to ${path.basename(stateFile)}`);
}

main().catch((err) => {
  console.error("Unexpected error:", err);
  process.exit(1);
});
