// ============================================================
// transfer.ts — execute a Canton Coin transfer from anny
//
// Usage:
//   npm run transfer -- <recipientPartyId> <amount>
//
// Steps:
//   1. Load anny_state.json
//   2. Query ACS to find active CC holdings
//   3. Select enough holdings to cover the amount
//   4. POST /v0/scan-proxy/registry/transfer-instruction/v1/transfer-factory
//      to get factoryId, choiceContext, disclosedContracts
//   5. POST /v2/interactive-submission/prepare (ExerciseCommand)
//   6. Sign hash locally
//   7. POST /v2/interactive-submission/executeAndWait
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
  type CreatedEvent,
} from "./ledger";
import { getToken }        from "./auth";
import {
  KEY_FILE,
  VALIDATOR_URL,
  SYNCHRONIZER_ID,
  DSO_PARTY,
  TRANSFER_PKG_ID,
} from "./config";

// ── Types ─────────────────────────────────────────────────────

interface TransferFactoryResponse {
  factoryId:     string;
  transferKind:  string;
  choiceContext: {
    choiceContextData:  unknown;
    disclosedContracts: unknown[];
  };
}

// ── Helpers ───────────────────────────────────────────────────

function holdingAmount(c: CreatedEvent): number {
  const amt = c.createArgument?.["amount"] as Record<string, unknown> | undefined;
  if (!amt) return 0;
  return parseFloat(String(amt["initialAmount"] ?? amt["value"] ?? 0));
}

function isHolding(c: CreatedEvent): boolean {
  return c.templateId.includes("Holding") || c.templateId.includes("Amulet");
}

function toIso(d: Date): string {
  return d.toISOString().replace(/\.\d{3}Z$/, ".000000Z");
}

// ── Transfer Factory ─────────────────────────────────────────

async function callTransferFactory(
  sender:    string,
  receiver:  string,
  amount:    number,
  inputCids: string[],
  nowStr:    string,
  expiryStr: string
): Promise<TransferFactoryResponse> {
  const token = await getToken();
  const body = {
    choiceArguments: {
      expectedAdmin: DSO_PARTY,
      transfer: {
        sender,
        receiver,
        amount:     String(amount),
        instrumentId: { admin: DSO_PARTY, id: "Amulet" },
        inputHoldingCids: inputCids,
        requestedAt:  nowStr,
        executeBefore: expiryStr,
        meta: { values: {} },
      },
      extraArgs: {
        meta: { values: {} },
        context: { values: {} },  // placeholder — factory fills the real context
      },
    },
  };

  const res = await fetch(
    `${VALIDATOR_URL}/v0/scan-proxy/registry/transfer-instruction/v1/transfer-factory`,
    {
      method:  "POST",
      headers: {
        Authorization:  `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) throw new Error(`transfer-factory failed (${res.status}): ${await res.text()}`);
  return res.json() as Promise<TransferFactoryResponse>;
}

// ── Main ─────────────────────────────────────────────────────

async function main() {
  if (process.argv.length < 4) {
    console.error("Usage: npm run transfer -- <recipientPartyId> <amount>");
    process.exit(1);
  }

  const recipient = process.argv[2];
  const amount    = parseFloat(process.argv[3]);

  if (isNaN(amount) || amount <= 0) {
    console.error("Amount must be a positive number.");
    process.exit(1);
  }

  const state = loadState();
  const { partyId: sender, keyFingerprint } = state;

  console.log("─────────────────────────────────────────────────");
  console.log("  Canton DevNet — Token Standard Transfer        ");
  console.log("─────────────────────────────────────────────────\n");
  console.log(`  From:    ${sender}`);
  console.log(`  To:      ${recipient}`);
  console.log(`  Amount:  ${amount} CC\n`);

  // ── Step 1: Find holdings ────────────────────────────────
  console.log("Step 1: Querying active holdings …");
  const offset    = await getLedgerEnd();
  const entries   = await queryAcs(sender, offset);
  const contracts = extractContracts(entries);
  const holdings  = contracts.filter(isHolding);
  console.log(`  Found ${holdings.length} holding(s).`);

  // Greedily select enough to cover the amount
  let selectedSum = 0;
  const selectedCids: string[] = [];
  for (const h of holdings) {
    selectedCids.push(h.contractId);
    selectedSum += holdingAmount(h);
    if (selectedSum >= amount) break;
  }

  if (selectedSum < amount) {
    console.error(
      `\n❌  Insufficient balance: have ${selectedSum} CC, need ${amount} CC.`
    );
    process.exit(1);
  }
  console.log(`  Selected ${selectedCids.length} input(s) covering ${selectedSum} CC.`);

  // ── Step 2: Transfer Factory ─────────────────────────────
  const now    = new Date();
  const expiry = new Date(now.getTime() + 5 * 60 * 1000);
  const nowStr    = toIso(now);
  const expiryStr = toIso(expiry);

  console.log("\nStep 2: Requesting context from Transfer Factory …");
  const factoryResp = await callTransferFactory(
    sender, recipient, amount, selectedCids, nowStr, expiryStr
  );
  console.log("  Factory ID:", factoryResp.factoryId);
  const disclosedContracts = factoryResp.choiceContext.disclosedContracts;
  console.log(`  Disclosed contracts: ${disclosedContracts.length}`);

  // ── Step 3: Prepare ──────────────────────────────────────
  const templateId = `${TRANSFER_PKG_ID}:Splice.Api.Token.TransferInstructionV1:TransferFactory`;

  console.log("\nStep 3: Preparing transaction …");
  const prepPayload = {
    commandId:                  `transfer-${randomUUID()}`,
    actAs:                      [sender],
    synchronizerId:             SYNCHRONIZER_ID,
    packageIdSelectionPreference: [TRANSFER_PKG_ID],
    disclosedContracts,
    commands: [
      {
        ExerciseCommand: {
          templateId,
          contractId: factoryResp.factoryId,
          choice:     "TransferFactory_Transfer",
          choiceArgument: {
            expectedAdmin: DSO_PARTY,
            transfer: {
              sender,
              receiver: recipient,
              amount:   String(amount),
              instrumentId: { admin: DSO_PARTY, id: "Amulet" },
              inputHoldingCids: selectedCids,
              requestedAt:   nowStr,
              executeBefore: expiryStr,
              meta: { values: {} },
            },
            extraArgs: {
              meta:    { values: {} },
              context: factoryResp.choiceContext.choiceContextData,
            },
          },
        },
      },
    ],
  };

  const prepResp = await prepare(prepPayload);
  console.log("  Transaction hash:", prepResp.preparedTransactionHash);

  // ── Step 4: Sign ─────────────────────────────────────────
  console.log("\nStep 4: Signing hash locally …");
  const sigBase64 = signBase64Hash(prepResp.preparedTransactionHash, KEY_FILE);

  // ── Step 5: Execute ──────────────────────────────────────
  console.log("\nStep 5: Submitting execution package …");
  const execResp = await executeAndWait(
    prepResp.preparedTransaction,
    prepResp.hashingSchemeVersion,
    { party: sender, fingerprint: keyFingerprint, sigBase64 }
  );

  console.log("\n🎉  TRANSFER SUCCESS!");
  console.log("  Update ID:", execResp.updateId);
  console.log("\n  Run  npm run balance  to verify the new balance.");
}

main().catch((err) => {
  console.error("\n❌  Transfer failed:", err);
  process.exit(1);
});
