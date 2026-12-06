// Base64 helpers that work the same in browsers, Node and React Native.

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

// Three bytes (24 bits) make four characters of 6 bits each; a missing byte
// at the end is written "=".
export function bytesToBase64(bytes: Uint8Array): string {
  let out = "";
  for (let at = 0; at < bytes.length; at += 3) {
    const first = bytes[at]!;
    const second = bytes[at + 1];
    const third = bytes[at + 2];
    out += alphabet[first >> 2];
    out += alphabet[((first & 3) << 4) | ((second ?? 0) >> 4)];
    out += second === undefined ? "=" : alphabet[((second & 15) << 2) | ((third ?? 0) >> 6)];
    out += third === undefined ? "=" : alphabet[third & 63];
  }
  return out;
}

export function base64ToBytes(text: string): Uint8Array {
  const clean = text.replace(/[^A-Za-z0-9+/]/g, "");
  const out: number[] = [];
  for (let at = 0; at < clean.length; at += 4) {
    // The four 6-bit values of the group; -1 for a character past the end.
    const sextets = [0, 1, 2, 3].map((offset) =>
      at + offset < clean.length ? alphabet.indexOf(clean[at + offset]!) : -1,
    );
    out.push((sextets[0]! << 2) | (sextets[1]! >> 4));
    if (sextets[2]! >= 0) out.push(((sextets[1]! & 15) << 4) | (sextets[2]! >> 2));
    if (sextets[3]! >= 0) out.push(((sextets[2]! & 3) << 6) | sextets[3]!);
  }
  return new Uint8Array(out);
}

export const utf8 = {
  encode: (text: string) => new TextEncoder().encode(text),
  decode: (bytes: Uint8Array) => new TextDecoder().decode(bytes),
};
