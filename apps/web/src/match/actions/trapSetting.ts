// The trap setting the player picked last, kept on the device for the next trap.
const trapKey = "kingofthemine.trapSetting";

export function loadTrapSetting(): number {
  try {
    const saved = Number(localStorage.getItem(trapKey));
    return Number.isInteger(saved) && saved >= 0 ? saved : 0;
  } catch {
    return 0;
  }
}

export function saveTrapSetting(setting: number): void {
  try {
    localStorage.setItem(trapKey, String(setting));
  } catch {
    // The setting is only kept for this match.
  }
}
