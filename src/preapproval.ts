// ============================================================
// preapproval.ts — submit a TransferPreapprovalProposal for anny
//
// Steps:
//   1. Load anny_state.json (written by onboard.ts)
//   2. POST /v2/interactive-submission/prepare  (create command)
//   3. Sign the returned transaction hash with anny's private key
//   4. POST /v2/interactive-submission/executeAndWait
// ============================================================
import { randomUUID }      from "crypto";
import { loadState }       from "./state";
import { signBase64Hash }  from "./crypto";
import { prepare, executeAndWait } from "./ledger";
import {
  KEY_FILE,
  SYNCHRONIZER_ID,
  PROVIDER_PARTY,
  WALLET_PKG_ID,
} from "./config";

async function main() {
  console.log("──────────────────────────────────────────────────────");
  console.log("  Canton DevNet — Submit TransferPreapprovalProposal  ");
  console.log("──────────────────────────────────────────────────────\n");

  const state = loadState();
  const { partyId, keyFingerprint } = state;
  console.log(`  Party:       ${partyId}`);
  console.log(`  Fingerprint: ${keyFingerprint}\n`);

  const templateId = `${WALLET_PKG_ID}:Splice.Wallet.TransferPreapproval:TransferPreapprovalProposal`;

  // ── Step 1: Prepare ──────────────────────────────────────
  console.log("Step 1: Preparing transaction …");
  const prepPayload = {
    commandId:                  `preapproval-${randomUUID()}`,
    actAs:                      [partyId],
    synchronizerId:             SYNCHRONIZER_ID,
    packageIdSelectionPreference: [WALLET_PKG_ID],
    commands: [
      {
        CreateCommand: {
          templateId,
          createArguments: {
            receiver: partyId,
            provider: PROVIDER_PARTY,
          },
        },
      },
    ],
  };

  const prepResp = await prepare(prepPayload);
  console.log("  Transaction hash:    ", prepResp.preparedTransactionHash);
  console.log("  Hashing scheme:      ", prepResp.hashingSchemeVersion);

  // ── Step 2: Sign ─────────────────────────────────────────
  console.log("\nStep 2: Signing transaction hash locally …");
  const sigBase64 = signBase64Hash(prepResp.preparedTransactionHash, KEY_FILE);

  // ── Step 3: Execute ──────────────────────────────────────
  console.log("\nStep 3: Submitting signed transaction …");
  const execResp = await executeAndWait(
    prepResp.preparedTransaction,
    prepResp.hashingSchemeVersion,
    { party: partyId, fingerprint: keyFingerprint, sigBase64 }
  );

  console.log("\n✅  TransferPreapprovalProposal submitted successfully!");
  console.log("  Update ID:", execResp.updateId);
  console.log("\n  The validator must now accept the proposal to create the");
  console.log("  active TransferPreapproval contract.");
}

main().catch((err) => {
  console.error("\n❌  Preapproval submission failed:", err);
  process.exit(1);
});
