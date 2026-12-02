// The view of the game on a big screen, chosen by
// the player in their menu and kept on the device: "tablet", the default
// since 2 December (option A of public/mockups/tablet.html), or "phone". On a
// laptop, the game sits in a frame of that device: a tablet standing up, as
// wide as the screen's height allows, or the phone of before. On a real
// tablet there is no frame: the game takes the screen, and the tablet view
// makes its column wider. On a phone, the choice is not offered.

export type View = "phone" | "tablet";

const storageKey = "clickerwars.view";
const listeners = new Set<(v: View) => void>();

/** The view the player chose on this device; the tablet until they pick the phone. */
export function viewMode(): View {
  try {
    return localStorage.getItem(storageKey) === "phone" ? "phone" : "tablet";
  } catch {
    return "tablet";
  }
}

/** Changes the view at once, and remembers it on the device. */
export function setViewMode(v: View) {
  try {
    localStorage.setItem(storageKey, v);
  } catch {
    // A private window: the choice lasts until the page closes.
  }
  apply(v);
  for (const l of listeners) l(v);
}

/** Calls l when the view changes; returns what stops it. */
export function onViewChange(l: (v: View) => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Whether the screen is big enough for the view to matter: a laptop or a tablet, not a phone. */
export const bigScreen = () => matchMedia("(min-width: 640px) and (min-height: 600px)").matches;

/** Applies the saved view before the first paint (styles.css reads html.view-tablet). */
export function installView() {
  apply(viewMode());
}

function apply(v: View) {
  document.documentElement.classList.toggle("view-tablet", v === "tablet");
}
