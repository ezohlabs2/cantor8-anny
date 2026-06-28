// ============================================================
// acceptTransfer.ts — accept any pending AmuletTransferInstruction for anny
//
// Steps:
//   1. Load anny_state.json
//   2. Query ACS for a pending AmuletTransferInstruction contract
//   3. GET choice-contexts for "accept" from scan-proxy
//   4. POST /v2/interactive-submission/prepare (ExerciseCommand)
//   5. Sign hash locally
//   6. POST /v2/interactive-submission/executeAndWait
// ============================================================
import { randomUUID }      from "crypto";
import { loadState }       from "./state";
import { signBase64Hash }  from "./crypto";
import {
  getLedgerEnd,
  queryAcs,
  extractContracts,
  prepare,
  executeAndWait,
} from "./ledger";
import { getToken }        from "./auth";
import {
  KEY_FILE,
  VALIDATOR_URL,
  SYNCHRONIZER_ID,
  TRANSFER_PKG_ID,
} from "./config";

// ── Types ─────────────────────────────────────────────────────

interface ChoiceContextResponse {
  choiceContextData:  unknown;
  disclosedContracts: unknown[];
}

// ── Helpers ───────────────────────────────────────────────────

async function fetchAcceptContext(contractId: string): Promise<ChoiceContextResponse> {
  const token = await getToken();
  const url = `${VALIDATOR_URL}/v0/scan-proxy/registry/transfer-instruction/v1/${contractId}/choice-contexts/accept`;

  const res = await fetch(url, {
    method:  "POST",
    headers: {
      Authorization:  `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  if (!res.ok) throw new Error(`choice-contexts failed (${res.status}): ${await res.text()}`);
  return res.json() as Promise<ChoiceContextResponse>;
}

// ── Main ─────────────────────────────────────────────────────

async function main() {
  console.log("──────────────────────────────────────────────────────");
  console.log("  Canton DevNet — Accept Pending Transfer for anny    ");
  console.log("──────────────────────────────────────────────────────\n");

  const state = loadState();
  const { partyId, keyFingerprint } = state;
  const interfaceId = `${TRANSFER_PKG_ID}:Splice.Api.Token.TransferInstructionV1:TransferInstruction`;

  // ── Step 1: Find pending transfer instructions ───────────
  console.log("Step 1: Scanning ACS for pending transfer instructions …");
  const offset    = await getLedgerEnd();
  const entries   = await queryAcs(partyId, offset);
  const contracts = extractContracts(entries);
  const pending   = contracts.filter((c) =>
    c.templateId.includes("AmuletTransferInstruction")
  );

  if (pending.length === 0) {
    console.log("  No pending AmuletTransferInstruction contracts found.");
    return;
  }

  console.log(`  Found ${pending.length} pending instruction(s).`);

  // Process each pending instruction
  for (const instruction of pending) {
    const contractId = instruction.contractId;
    console.log(`\n  Processing: ${contractId}`);

    // ── Step 2: Get choice context ────────────────────────
    console.log("  Step 2: Fetching accept choice context from scan-proxy …");
    const contextResp = await fetchAcceptContext(contractId);
    console.log(`    Disclosed contracts: ${contextResp.disclosedContracts.length}`);

    // ── Step 3: Prepare ───────────────────────────────────
    console.log("  Step 3: Preparing exercise transaction …");
    const prepPayload = {
      commandId:                  `accept-${randomUUID()}`,
      actAs:                      [partyId],
      synchronizerId:             SYNCHRONIZER_ID,
      packageIdSelectionPreference: [TRANSFER_PKG_ID],
      disclosedContracts:         contextResp.disclosedContracts,
      commands: [
        {
          ExerciseCommand: {
            templateId: interfaceId,
            contractId,
            choice:     "TransferInstruction_Accept",
            choiceArgument: {
              extraArgs: {
                meta:    { values: {} },
                context: contextResp.choiceContextData,
              },
            },
          },
        },
      ],
    };

    const prepResp = await prepare(prepPayload);
    console.log("    Transaction hash:", prepResp.preparedTransactionHash);

    // ── Step 4: Sign ──────────────────────────────────────
    console.log("  Step 4: Signing hash locally …");
    const sigBase64 = signBase64Hash(prepResp.preparedTransactionHash, KEY_FILE);

    // ── Step 5: Execute ───────────────────────────────────
    console.log("  Step 5: Submitting …");
    const execResp = await executeAndWait(
      prepResp.preparedTransaction,
      prepResp.hashingSchemeVersion,
      { party: partyId, fingerprint: keyFingerprint, sigBase64 }
    );

    console.log("  🎉  Accepted! Update ID:", execResp.updateId);
  }

  console.log("\nRun  npm run balance  to verify the credited holdings.");
}

main().catch((err) => {
  console.error("\n❌  Accept transfer failed:", err);
  process.exit(1);
});
