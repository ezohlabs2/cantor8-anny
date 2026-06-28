# Canton Network — `anny` Wallet Toolkit

TypeScript implementation of a Canton external-party workflow, built for the **Cantor8 DevNet hackathon**.

The wallet/party is named **`anny`**.

## Quick Start

```bash
# 1. Copy your shared client secret
cp /path/to/client_secret.txt .

# 2. Install dependencies
npm install

# 3. Onboard the anny party (generates key, registers on-chain)
npm run onboard

# 4. Submit TransferPreapprovalProposal
npm run preapproval

# 5. Check balance (once coins are sent to you)
npm run balance

# 6. Send Canton Coins
npm run transfer -- <recipientPartyId> <amount>

# 7. Accept an incoming transfer
npm run accept
```

## Architecture

| Script | Description |
|--------|-------------|
| `src/config.ts`        | Network constants, file paths, shared types |
| `src/auth.ts`          | Keycloak `client_credentials` JWT fetcher |
| `src/crypto.ts`        | Ed25519 keygen & signing via Node's built-in `crypto` module |
| `src/ledger.ts`        | Typed wrappers for Ledger API (ACS, prepare, executeAndWait) |
| `src/state.ts`         | Persists / loads `anny_state.json` |
| `src/onboard.ts`       | Registers the `anny` external party |
| `src/preapproval.ts`   | Submits the `TransferPreapprovalProposal` contract |
| `src/balance.ts`       | Displays ACS balance report |
| `src/transfer.ts`      | Executes a Canton Coin Token Standard transfer |
| `src/acceptTransfer.ts`| Accepts pending `AmuletTransferInstruction` contracts |

## Key Differences from the Python Reference

- **TypeScript** with full type annotations (interfaces for all API responses).
- **No subprocess / openssl calls** — Ed25519 key generation and signing use Node's built-in `crypto` module.
- **Native `fetch`** (Node 18+) instead of `urllib` or third-party HTTP libs.
- **Shared `ledger.ts` module** — eliminates the copy-paste of `prepare`/`executeAndWait` boilerplate across scripts.
- **State file** (`anny_state.json`) — the party ID and fingerprint are written once by `onboard.ts` and read automatically by all subsequent scripts.
- **`acceptTransfer.ts`** processes *all* pending instructions in one run, not just the first.

## Network Coordinates

| | |
|---|---|
| Auth (Keycloak) | `https://auth.dev.digik.cantor8.tech` |
| Validator Admin API | `https://api.validator.dev.digik.cantor8.tech/api/validator` |
| Ledger JSON API | `https://api.validator.dev.digik.cantor8.tech/api/ledger` |
| Client ID | `hackathon` |
