// ============================================================
// state.ts — load / save the persisted party state (anny_state.json)
// ============================================================
import fs   from "fs";
import path from "path";
import { STATE_FILE, type AnnyState } from "./config";

export function loadState(): AnnyState {
  const stateFile = path.resolve(STATE_FILE);
  if (!fs.existsSync(stateFile)) {
    console.error(
      `❌  State file not found at ${stateFile}.\n` +
      "    Run  npm run onboard  first."
    );
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(stateFile, "utf-8")) as AnnyState;
}

export function saveState(state: AnnyState): void {
  const stateFile = path.resolve(STATE_FILE);
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
}
