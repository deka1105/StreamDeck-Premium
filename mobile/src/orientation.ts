// Screen orientation: the deck and settings screens are designed for a phone
// held upright, so they stay portrait; the Panel screen (a desk display) may
// turn to landscape. iPads keep every orientation everywhere, as before.
//
// Guarded: a build without the native module must keep working (stays portrait).
import { Platform } from "react-native";

type Mod = typeof import("expo-screen-orientation");
let mod: Mod | null | undefined;
function load(): Mod | null {
  if (mod !== undefined) return mod;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = require("expo-screen-orientation") as Mod;
  } catch {
    mod = null;
  }
  return mod;
}

const isPad = Platform.OS === "ios" && (Platform as { isPad?: boolean }).isPad === true;

/** Deck, settings and every other screen: upright on phones. */
export function holdPortrait(): void {
  const m = load();
  if (!m || isPad) return;
  m.lockAsync(m.OrientationLock.PORTRAIT_UP).catch(() => {});
}

/** The Panel screen: follow the phone (landscape or portrait). */
export function allowRotation(): void {
  const m = load();
  if (!m) return;
  m.unlockAsync().catch(() => {});
}
