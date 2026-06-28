// ============================================================
// ledger.ts — shared Ledger API helpers
//             (auth headers, ledger-end, ACS query)
// ============================================================
import { randomUUID } from "crypto";
import { getToken }  from "./auth";
import { LEDGER_URL } from "./config";

// ── Types ─────────────────────────────────────────────────────

export interface CreatedEvent {
  contractId:     string;
  templateId:     string;
  createArgument: Record<string, unknown>;
}

export interface AcsEntry {
  contractEntry?: {
    JsActiveContract?: {
      createdEvent?: CreatedEvent;
    };
  };
}

export interface PrepareResponse {
  preparedTransaction:     unknown;
  preparedTransactionHash: string;
  hashingSchemeVersion:    string;
}

export interface ExecuteResponse {
  updateId: string;
}

// ── Ledger-end ────────────────────────────────────────────────

export async function getLedgerEnd(): Promise<string> {
  const token = await getToken();
  const res = await fetch(`${LEDGER_URL}/v2/state/ledger-end`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`ledger-end failed (${res.status}): ${await res.text()}`);
  const body = (await res.json()) as { offset: string };
  return body.offset;
}

// ── Active-contracts query ────────────────────────────────────

/**
 * Returns the full ACS payload for a party using a wildcard filter.
 * The wildcard avoids the package-name/ID parser bug documented in session_results.md.
 */
export async function queryAcs(partyId: string, offset: string): Promise<AcsEntry[]> {
  const token = await getToken();
  const body = {
    activeAtOffset: offset,
    filter: {
      filtersByParty: {
        [partyId]: {
          cumulative: [
            { identifierFilter: { WildcardFilter: { value: {} } } },
          ],
        },
      },
    },
  };

  const res = await fetch(`${LEDGER_URL}/v2/state/active-contracts`, {
    method:  "POST",
    headers: {
      Authorization:  `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`ACS query failed (${res.status}): ${await res.text()}`);
  return res.json() as Promise<AcsEntry[]>;
}

/** Extracts the raw CreatedEvent objects from an ACS response */
export function extractContracts(entries: AcsEntry[]): CreatedEvent[] {
  return entries
    .map((e) => e.contractEntry?.JsActiveContract?.createdEvent)
    .filter((c): c is CreatedEvent => c !== undefined);
}

// ── Interactive submission ────────────────────────────────────

export async function prepare(payload: unknown): Promise<PrepareResponse> {
  const token = await getToken();
  const res = await fetch(`${LEDGER_URL}/v2/interactive-submission/prepare`, {
    method:  "POST",
    headers: {
      Authorization:  `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`prepare failed (${res.status}): ${await res.text()}`);
  return res.json() as Promise<PrepareResponse>;
}

interface SignatureBlock {
  party:      string;
  fingerprint: string;
  sigBase64:  string;
}

export async function executeAndWait(
  preparedTransaction: unknown,
  hashingSchemeVersion: string,
  sig: SignatureBlock
): Promise<ExecuteResponse> {
  const token = await getToken();
  const submissionId = randomUUID();

  const payload = {
    preparedTransaction,
    hashingSchemeVersion,
    submissionId,
    deduplicationPeriod: { Empty: {} },
    partySignatures: {
      signatures: [
        {
          party: sig.party,
          signatures: [
            {
              format:               "SIGNATURE_FORMAT_CONCAT",
              signature:            sig.sigBase64,
              signedBy:             sig.fingerprint,
              signingAlgorithmSpec: "SIGNING_ALGORITHM_SPEC_ED25519",
            },
          ],
        },
      ],
    },
  };

  const res = await fetch(`${LEDGER_URL}/v2/interactive-submission/executeAndWait`, {
    method:  "POST",
    headers: {
      Authorization:  `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`executeAndWait failed (${res.status}): ${await res.text()}`);
  return res.json() as Promise<ExecuteResponse>;
}
