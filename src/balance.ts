// ============================================================
// balance.ts — display the ACS balance report for any party
//
// Usage:
//   npm run balance             → defaults to anny's party
//   npm run balance -- <partyId>
// ============================================================
import { loadState }                  from "./state";
import { getLedgerEnd, queryAcs, extractContracts } from "./ledger";
import type { CreatedEvent }          from "./ledger";

// ── Contract classifiers ─────────────────────────────────────

function isHolding(c: CreatedEvent): boolean {
  return c.templateId.includes("Holding") || c.templateId.includes("Amulet");
}
function isPreapprovalProposal(c: CreatedEvent): boolean {
  return c.templateId.includes("TransferPreapprovalProposal");
}
function isPreapproval(c: CreatedEvent): boolean {
  return (
    c.templateId.includes("TransferPreapproval") &&
    !c.templateId.includes("Proposal")
  );
}

// ── Balance extraction ────────────────────────────────────────

function holdingAmount(c: CreatedEvent): number {
  const amt = c.createArgument?.["amount"] as Record<string, unknown> | undefined;
  if (!amt) return 0;
  const raw = (amt["initialAmount"] ?? amt["value"] ?? 0) as string | number;
  return parseFloat(String(raw));
}

// ── Report ───────────────────────────────────────────────────

async function printBalanceReport(partyId: string) {
  console.log(`\nFetching ACS for: ${partyId} …`);
  const offset    = await getLedgerEnd();
  const entries   = await queryAcs(partyId, offset);
  const contracts = extractContracts(entries);

  const holdings    = contracts.filter(isHolding);
  const proposals   = contracts.filter(isPreapprovalProposal);
  const preapprovals = contracts.filter(isPreapproval);

  const totalCC = holdings.reduce((sum, h) => sum + holdingAmount(h), 0);

  console.log("\n╔══════════════════════════════════════════════════╗");
  console.log("║            ANNY — BALANCE REPORT                ║");
  console.log("╠══════════════════════════════════════════════════╣");
  console.log(`║  Party:                                          ║`);
  console.log(`║    ${partyId.slice(0, 46).padEnd(46)}  ║`);
  if (partyId.length > 46) {
    console.log(`║    ${partyId.slice(46).padEnd(46)}  ║`);
  }
  console.log("╠══════════════════════════════════════════════════╣");
  console.log(`║  PreapprovalProposals (pending): ${String(proposals.length).padStart(3)}             ║`);
  console.log(`║  TransferPreapprovals (active):  ${String(preapprovals.length).padStart(3)}             ║`);
  console.log(`║  CC Holding UTXOs:               ${String(holdings.length).padStart(3)}             ║`);
  console.log("╠══════════════════════════════════════════════════╣");
  console.log(`║  TOTAL BALANCE:  ${totalCC.toFixed(6).padStart(14)} CC            ║`);
  console.log("╚══════════════════════════════════════════════════╝\n");

  if (holdings.length > 0) {
    console.log("  Holdings breakdown:");
    holdings.forEach((h, i) => {
      console.log(`    [${i + 1}] ${h.contractId}  →  ${holdingAmount(h)} CC`);
    });
    console.log();
  }
}

// ── Main ─────────────────────────────────────────────────────

async function main() {
  let partyId: string;

  if (process.argv[2]) {
    partyId = process.argv[2];
  } else {
    const state = loadState();
    partyId = state.partyId;
  }

  await printBalanceReport(partyId);
}

main().catch((err) => {
  console.error("❌  Balance check failed:", err);
  process.exit(1);
});
