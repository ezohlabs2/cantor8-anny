// ============================================================
// config.ts — shared network constants for the anny submission
// ============================================================

/** Keycloak identity provider */
export const AUTH_BASE_URL = "https://auth.dev.digik.cantor8.tech";
export const CLIENT_ID     = "hackathon";

/** Canton DevNet node endpoints */
export const VALIDATOR_URL = "https://api.validator.dev.digik.cantor8.tech/api/validator";
export const LEDGER_URL    = "https://api.validator.dev.digik.cantor8.tech/api/ledger";

/** Well-known Canton network parties / IDs */
export const DSO_PARTY       = "DSO::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a";
export const PROVIDER_PARTY  = "cantor8-digik-1::12204e94c0e449c0efcd270dd1e68259c36471cebef132e5c7dfc2750fe8c9eed77f";
export const SYNCHRONIZER_ID = "global-domain::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a";

/** Daml package IDs (pinned to versions discovered during the workshop) */
export const WALLET_PKG_ID   = "d9a91419b27aa27002a883334015a892c35075967b07008a446bc4b5073051ec";
export const TRANSFER_PKG_ID = "55ba4deb0ad4662c4168b39859738a0e91388d252286480c7331b3f71a517281";

/** Local file paths */
export const KEY_FILE        = "anny_key.pem";
export const STATE_FILE      = "anny_state.json";
export const SECRET_FILE     = "client_secret.txt";

/** The party hint used during onboarding */
export const PARTY_HINT = "anny";

// ---------------------------------------------------------------------------
// Persisted party state (written by onboard.ts, read by subsequent scripts)
// ---------------------------------------------------------------------------
export interface AnnyState {
  partyId:        string;   // full "anny::1220..." party ID
  keyFingerprint: string;   // hex portion after "::" used in signature blocks
  publicKeyHex:   string;   // raw 32-byte Ed25519 public key as hex
}
