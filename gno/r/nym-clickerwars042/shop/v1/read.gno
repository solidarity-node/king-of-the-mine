package shop

import (
	"strconv"
	"strings"
)

// CatalogJSON lists every item with its price for addr, in the order of the
// catalogue, for the game server and the app: a collection costs less when
// addr owns some of its items. With an empty address, the full prices.
// lastPayment is the number of the last payment that gave something: the
// game server numbers the next one above it.
//
//	{"rate":15000000,"lastPayment":12,"items":[{"id":"lava-crystal","cents":149,
//	 "ugnot":22350000,"forSale":true,"owned":false,"contents":[]}, …]}
func CatalogJSON(addr address) string {
	var bits uint64
	if addr != "" {
		bits = ownedBits(ownersOf(addr))
	}
	rows := make([]string, 0, len(items))
	for i, it := range items {
		cents, why := quote(bits, i)
		if why != canBuy {
			cents = it.cents
		}
		rows = append(rows, "{"+strings.Join([]string{
			jField("id", jStr(it.id)),
			jField("cents", strconv.FormatInt(cents, 10)),
			jField("ugnot", strconv.FormatInt(ugnotOf(cents), 10)),
			jField("forSale", jBool(it.cents > 0)),
			jField("owned", jBool(why == ownedAlready)),
			jField("contents", "["+strings.Join(idsOf(it.contents, jStr), ",")+"]"),
		}, ",")+"}")
	}
	return "{" + strings.Join([]string{
		jField("rate", strconv.FormatInt(rate, 10)),
		jField("lastPayment", strconv.FormatInt(lastPayment, 10)),
		jField("items", "["+strings.Join(rows, ",")+"]"),
	}, ",") + "}"
}

// OwnedJSON lists the single items addr owns, bought or granted, in the order
// of the catalogue: ["lava-crystal","frost-crystal"].
func OwnedJSON(addr address) string {
	bits := ownedBits(ownersOf(addr))
	var ids []string
	for i, it := range items {
		if it.contents == 0 && bits&bitOf(i) != 0 {
			ids = append(ids, jStr(it.id))
		}
	}
	return "[" + strings.Join(ids, ",") + "]"
}

// idsOf lists the items whose bits are in mask, each written by f.
func idsOf(mask uint64, f func(string) string) []string {
	var out []string
	for i, it := range items {
		if mask&bitOf(i) != 0 {
			out = append(out, f(it.id))
		}
	}
	return out
}

// Rate is the price of one dollar in ugnot.
func Rate() int64 { return rate }

// Admin is the address that manages the catalogue and the treasury.
func Admin() address { return admin }

func jField(key, raw string) string { return jStr(key) + ":" + raw }

func jBool(v bool) string {
	if v {
		return "true"
	}
	return "false"
}

// jStr quotes an id or a key: they hold only letters, digits and hyphens.
func jStr(s string) string { return "\"" + s + "\"" }
