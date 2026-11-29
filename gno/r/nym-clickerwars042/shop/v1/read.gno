package shop

import (
	"strconv"
	"strings"
)

// CatalogJSON lists every item with its price for addr, for the game server
// and the app: a collection costs less when addr owns some of its items.
// With an empty address, the full prices.
//
//	{"rate":17000000,"items":[{"id":"lava-crystal","cents":149,"ugnot":2533000,
//	 "forSale":true,"owned":false,"contents":[]}, …]}
func CatalogJSON(addr address) string {
	var keys []string
	if addr != "" {
		keys = ownersOf(addr)
	}
	var rows []string
	items.Iterate("", "", func(_ string, v any) bool {
		it := v.(*item)
		cents, why := quote(keys, it)
		if why != canBuy {
			cents = it.cents
		}
		var contents []string
		for _, c := range it.contents {
			contents = append(contents, jStr(c))
		}
		rows = append(rows, "{"+strings.Join([]string{
			jField("id", jStr(it.id)),
			jField("cents", strconv.FormatInt(cents, 10)),
			jField("ugnot", strconv.FormatInt(ugnotOf(cents), 10)),
			jField("forSale", jBool(it.cents > 0)),
			jField("owned", jBool(why == ownedAlready)),
			jField("contents", "["+strings.Join(contents, ",")+"]"),
		}, ",")+"}")
		return false
	})
	return "{" + jField("rate", strconv.FormatInt(rate, 10)) + "," + jField("items", "["+strings.Join(rows, ",")+"]") + "}"
}

// OwnedJSON lists the items addr owns, bought or granted, in id order:
// ["frost-crystal","lava-crystal"].
func OwnedJSON(addr address) string {
	keys := ownersOf(addr)
	var ids []string
	items.Iterate("", "", func(id string, v any) bool {
		if len(v.(*item).contents) == 0 && ownsAny(keys, id) {
			ids = append(ids, jStr(id))
		}
		return false
	})
	return "[" + strings.Join(ids, ",") + "]"
}

// Rate is the price of one euro in ugnot.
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
