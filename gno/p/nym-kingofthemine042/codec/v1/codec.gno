// Package codec holds the small encoders and decoders the King of the Mine
// realms share: numbers a realm writes in
// decimal and reads back without strconv, keys of fixed width that sort like
// the numbers they hold, the ids of items and titles, and a JSON writer.
//
// On chain, a loop over the characters of a string costs ~4,400 gas a
// character: Atou trusts what a realm wrote and checks nothing, and
// the realms keep their values in fixed widths, so that reading one needs no
// search for a separator. ParseInt checks what comes from outside a realm.
package codec

import (
	"strconv"
	"strings"
)

// IDKeyWidth is the width of IDKey, and the most Pad writes: the 20 digits
// of the largest uint64.
const IDKeyWidth = 20

const zeros = "00000000000000000000" // IDKeyWidth zeros

// IDKey writes id in IDKeyWidth digits, so that the keys sort like the ids.
func IDKey(id uint64) string {
	s := strconv.FormatUint(id, 10)
	return zeros[:IDKeyWidth-len(s)] + s
}

// Pad writes v, 0 or more, in width digits, at most IDKeyWidth. It panics
// when v is negative or does not fit: a realm stores only what it can read
// back.
func Pad(v int64, width int) string {
	if v < 0 {
		panic("codec: a negative number where none can be")
	}
	d := strconv.FormatInt(v, 10)
	if len(d) > width || width > IDKeyWidth {
		panic("codec: a number too large to store")
	}
	return zeros[:width-len(d)] + d
}

// Atou reads a number of digits only, as a realm wrote it (IDKey, Pad,
// strconv.FormatUint). It checks nothing, and costs less than
// strconv.ParseUint.
//
// The loops of this package range over their strings: ~1,600 gas a
// character, against ~4,600 for a loop on an index (measured with gno test).
func Atou(s string) uint64 {
	var v uint64
	for _, c := range s {
		v = v*10 + uint64(c-'0')
	}
	return v
}

// maxDigits bounds ParseInt: 18 digits always fit in an int64.
const maxDigits = 18

// ParseInt reads a number given to a realm: an optional "-", then 1 to 18
// digits. It reports false for anything else.
func ParseInt(s string) (int64, bool) {
	digits := s
	if len(s) > 0 && s[0] == '-' {
		digits = s[1:]
	}
	if len(digits) == 0 || len(digits) > maxDigits {
		return 0, false
	}
	var v int64
	for _, c := range digits {
		if c < '0' || c > '9' {
			return 0, false
		}
		v = v*10 + int64(c-'0')
	}
	if len(digits) < len(s) {
		v = -v
	}
	return v, true
}

// MaxIDLen bounds the length of an id.
const MaxIDLen = 32

// IsID reports whether s is an id, as the shop's items and packs and the
// story's titles have: 1 to MaxIDLen lowercase letters, digits and hyphens.
func IsID(s string) bool {
	if len(s) == 0 || len(s) > MaxIDLen {
		return false
	}
	for _, c := range s {
		if !(c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '-') {
			return false
		}
	}
	return true
}

// A JSON writer: exact integers, and strings escaped per RFC 8259. The
// builder of p/onbloc/json/v0 writes numbers as float64, which loses the
// precision of large integers. Each function returns a JSON value, ready to
// go in Field, Obj or Arr.

// Str writes s as a JSON string: a quote, a backslash or a control character
// in s is escaped, so that no text can end the string early. The rest is
// copied byte for byte.
func Str(s string) string {
	const hexDigits = "0123456789abcdef"
	var b strings.Builder
	b.WriteByte('"')
	from := 0 // the first byte not written yet
	for i, c := range s {
		if c != '"' && c != '\\' && c >= 0x20 {
			continue
		}
		b.WriteString(s[from:i])
		if c < 0x20 {
			b.WriteString("\\u00")
			b.WriteByte(hexDigits[c>>4])
			b.WriteByte(hexDigits[c&0xf])
		} else {
			b.WriteByte('\\')
			b.WriteByte(byte(c))
		}
		from = i + 1
	}
	b.WriteString(s[from:])
	b.WriteByte('"')
	return b.String()
}

// Field writes a member of an object: key, then raw, a JSON value.
func Field(key, raw string) string { return Str(key) + ":" + raw }

// Obj writes an object of members written by Field.
func Obj(fields ...string) string { return "{" + strings.Join(fields, ",") + "}" }

// Arr writes an array of JSON values.
func Arr(items []string) string { return "[" + strings.Join(items, ",") + "]" }

// Int writes v as a JSON number.
func Int(v int64) string { return strconv.FormatInt(v, 10) }

// Uint writes v as a JSON number.
func Uint(v uint64) string { return strconv.FormatUint(v, 10) }

// Bool writes v as true or false.
func Bool(v bool) string {
	if v {
		return "true"
	}
	return "false"
}
