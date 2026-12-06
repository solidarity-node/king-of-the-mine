// Parsing of the values returned by a vm/qeval query, such as
// `("text" string)` or `(1 uint64)\n(true bool)`.
import { utf8 } from "./base64.ts";

/** Splits a qeval result into its values, each as `[literal, type]`. */
export function qevalValues(raw: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  let at = 0;
  while (at < raw.length) {
    while (at < raw.length && raw[at] !== "(") at++;
    if (at >= raw.length) break;
    at++; // (
    let literal = "";
    if (raw[at] === '"') {
      const end = endOfQuoted(raw, at);
      literal = raw.slice(at, end + 1);
      at = end + 1;
    } else {
      const space = raw.indexOf(" ", at);
      literal = raw.slice(at, space);
      at = space;
    }
    const close = raw.indexOf(")", at);
    out.push([literal, raw.slice(at, close).trim()]);
    at = close + 1;
  }
  return out;
}

/** The index of the quote that closes the string literal opening at `start`. */
function endOfQuoted(text: string, start: number): number {
  for (let at = start + 1; at < text.length; at++) {
    if (text[at] === "\\") {
      at++;
      continue;
    }
    if (text[at] === '"') return at;
  }
  throw new Error("unterminated string in qeval result");
}

/** Decodes a Go double-quoted string literal. */
export function unquoteGo(literal: string): string {
  if (literal.length < 2 || literal[0] !== '"' || literal[literal.length - 1] !== '"') {
    throw new Error(`not a Go string literal: ${literal.slice(0, 40)}`);
  }
  const bytes: number[] = [];
  const pushText = (text: string) => {
    for (const byte of utf8.encode(text)) bytes.push(byte);
  };
  const body = literal.slice(1, -1);
  for (let at = 0; at < body.length; at++) {
    const char = body[at]!;
    if (char !== "\\") {
      pushText(char);
      continue;
    }
    const escaped = body[++at];
    switch (escaped) {
      case "a":
        bytes.push(7);
        break;
      case "b":
        bytes.push(8);
        break;
      case "f":
        bytes.push(12);
        break;
      case "n":
        bytes.push(10);
        break;
      case "r":
        bytes.push(13);
        break;
      case "t":
        bytes.push(9);
        break;
      case "v":
        bytes.push(11);
        break;
      case "\\":
        bytes.push(92);
        break;
      case '"':
        bytes.push(34);
        break;
      case "'":
        bytes.push(39);
        break;
      case "x":
        bytes.push(parseInt(body.slice(at + 1, at + 3), 16));
        at += 2;
        break;
      case "u":
        pushText(String.fromCodePoint(parseInt(body.slice(at + 1, at + 5), 16)));
        at += 4;
        break;
      case "U":
        pushText(String.fromCodePoint(parseInt(body.slice(at + 1, at + 9), 16)));
        at += 8;
        break;
      default:
        if (escaped !== undefined && escaped >= "0" && escaped <= "7") {
          bytes.push(parseInt(body.slice(at, at + 3), 8));
          at += 2;
          break;
        }
        throw new Error(`unknown escape \\${escaped}`);
    }
  }
  return utf8.decode(new Uint8Array(bytes));
}

/** The single string returned by an expression. */
export function qevalString(raw: string): string {
  const [first] = qevalValues(raw);
  if (first?.[1] !== "string") throw new Error(`expected a string, got: ${raw.slice(0, 80)}`);
  return unquoteGo(first[0]);
}
