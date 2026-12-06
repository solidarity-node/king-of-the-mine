// Parsing of the values returned by a vm/qeval query, such as
// `("text" string)` or `(1 uint64)\n(true bool)`.

const textDecoder = new TextDecoder();

/** Splits a qeval result into its values, each as `[literal, type]`. */
export function qevalValues(raw: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  let i = 0;
  while (i < raw.length) {
    while (i < raw.length && raw[i] !== "(") i++;
    if (i >= raw.length) break;
    i++; // (
    let literal = "";
    if (raw[i] === '"') {
      const end = endOfQuoted(raw, i);
      literal = raw.slice(i, end + 1);
      i = end + 1;
    } else {
      const space = raw.indexOf(" ", i);
      literal = raw.slice(i, space);
      i = space;
    }
    const close = raw.indexOf(")", i);
    out.push([literal, raw.slice(i, close).trim()]);
    i = close + 1;
  }
  return out;
}

function endOfQuoted(s: string, start: number): number {
  for (let i = start + 1; i < s.length; i++) {
    if (s[i] === "\\") {
      i++;
      continue;
    }
    if (s[i] === '"') return i;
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
    for (const b of new TextEncoder().encode(text)) bytes.push(b);
  };
  const body = literal.slice(1, -1);
  for (let i = 0; i < body.length; i++) {
    const c = body[i]!;
    if (c !== "\\") {
      pushText(c);
      continue;
    }
    const e = body[++i];
    switch (e) {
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
        bytes.push(parseInt(body.slice(i + 1, i + 3), 16));
        i += 2;
        break;
      case "u":
        pushText(String.fromCodePoint(parseInt(body.slice(i + 1, i + 5), 16)));
        i += 4;
        break;
      case "U":
        pushText(String.fromCodePoint(parseInt(body.slice(i + 1, i + 9), 16)));
        i += 8;
        break;
      default:
        if (e !== undefined && e >= "0" && e <= "7") {
          bytes.push(parseInt(body.slice(i, i + 3), 8));
          i += 2;
          break;
        }
        throw new Error(`unknown escape \\${e}`);
    }
  }
  return textDecoder.decode(new Uint8Array(bytes));
}

/** The single string returned by an expression. */
export function qevalString(raw: string): string {
  const [first] = qevalValues(raw);
  if (first?.[1] !== "string") throw new Error(`expected a string, got: ${raw.slice(0, 80)}`);
  return unquoteGo(first[0]);
}
