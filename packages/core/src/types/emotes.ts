// The emotes: the free lines every player
// can say in a match, and the premium ones, numbered after them.

/** What a player can say in a match: a fixed list, so nobody can write anything hurtful. */
export const emotes = ["Good game!", "Nice one!", "Oops!", "Watch out!", "Help me!", "Thanks!"] as const;

/**
 * The emotes sold in the shop, after the six free ones: an emote's
 * number is its place in `emotes`, then in this list. A phrase shows in a
 * bubble; a gesture plays on the player's island. Never free text.
 */
export const premiumEmotes: ReadonlyArray<{ id: string; text?: string; gesture?: string; name: string }> = [
  { id: "phrase-is-that-all", text: "Is that all?", name: "“Is that all?”" },
  { id: "phrase-gem-rain", text: "Gem rain!", name: "“Gem rain!”" },
  { id: "phrase-too-slow", text: "Too slow!", name: "“Too slow!”" },
  { id: "gesture-dance", gesture: "dance", name: "Dance" },
  { id: "gesture-laugh", gesture: "laugh", name: "Laugh" },
  { id: "gesture-wave", gesture: "wave", name: "Wave" },
  { id: "gesture-fist", gesture: "fist", name: "Fist up" },
  { id: "lava-gesture", gesture: "stomp", name: "Lava stomp" },
  { id: "frost-gesture", gesture: "shiver", name: "Frost shiver" },
  // Bought with nuggets. Always added at the end: an emote's number must not move.
  { id: "phrase-rematch", text: "Rematch?", name: "“Rematch?”" },
  { id: "phrase-shiny", text: "Shiny!", name: "“Shiny!”" },
  { id: "phrase-hold-my-pickaxe", text: "Hold my pickaxe", name: "“Hold my pickaxe”" },
  { id: "phrase-not-my-gems", text: "Not my gems!", name: "“Not my gems!”" },
];

/** What a bubble says for an emote, by its number: its phrase, or the name of its gesture. */
export function emoteLabel(emoteNumber: number): string {
  const emote = emoteOf(emoteNumber);
  if (!emote) return "";
  return emote.text ?? `✦ ${premiumEmotes[emoteNumber - emotes.length]?.name ?? ""}`;
}

/** The text or gesture of an emote, by its number: a free phrase, then the shop's. */
export function emoteOf(emoteNumber: number): { text?: string; gesture?: string } | null {
  if (emoteNumber >= 0 && emoteNumber < emotes.length) return { text: emotes[emoteNumber] };
  return premiumEmotes[emoteNumber - emotes.length] ?? null;
}
