package shop

import "gno.land/p/nym-kingofthemine042/codec/v1"

// CatalogJSON lists the packs of diamonds and every item with its price for
// addr, in the order of the catalogue, for the game server and the app: a
// collection costs less when addr owns some of its items. diamonds is what
// addr has. With an empty address, the full prices and no diamonds.
// lastPayment is the number of the last payment that gave something: the
// game server numbers the next one above it.
//
//	{"rate":15000000,"lastPayment":12,"diamonds":250,
//	 "packs":[{"id":"pouch","diamonds":400,"cents":390,"ugnot":58500000,"forSale":true}, …],
//	 "items":[{"id":"lava-crystal","diamonds":150,"forSale":true,"owned":false,"contents":[]}, …]}
func CatalogJSON(addr address) string {
	var bits uint64
	var have int64
	if addr != "" {
		keys := ownersOf(addr)
		bits, have = ownedBits(keys), balanceOf(keys)
	}
	packRows := make([]string, 0, len(packs))
	for _, p := range packs {
		packRows = append(packRows, codec.Obj(
			codec.Field("id", codec.Str(p.id)),
			codec.Field("diamonds", codec.Int(p.diamonds)),
			codec.Field("cents", codec.Int(p.cents)),
			codec.Field("ugnot", codec.Int(ugnotOf(p.cents))),
			codec.Field("forSale", codec.Bool(p.cents > 0)),
		))
	}
	rows := make([]string, 0, len(items))
	for i, it := range items {
		price, why := quote(bits, i)
		if why != canBuy {
			price = it.diamonds
		}
		rows = append(rows, codec.Obj(
			codec.Field("id", codec.Str(it.id)),
			codec.Field("diamonds", codec.Int(price)),
			codec.Field("forSale", codec.Bool(it.diamonds > 0)),
			codec.Field("owned", codec.Bool(why == ownedAlready)),
			codec.Field("contents", codec.Arr(idsOf(it.contents, codec.Str))),
		))
	}
	return codec.Obj(
		codec.Field("rate", codec.Int(rate)),
		codec.Field("lastPayment", codec.Int(lastPayment)),
		codec.Field("diamonds", codec.Int(have)),
		codec.Field("packs", codec.Arr(packRows)),
		codec.Field("items", codec.Arr(rows)),
	)
}

// OwnedJSON lists the single items addr owns, bought or granted, in the order
// of the catalogue: ["lava-crystal","frost-crystal"].
func OwnedJSON(addr address) string {
	bits := ownedBits(ownersOf(addr))
	var ids []string
	for i, it := range items {
		if it.contents == 0 && bits&bitOf(i) != 0 {
			ids = append(ids, codec.Str(it.id))
		}
	}
	return codec.Arr(ids)
}

// DiamondsOf is what addr has, its player's diamonds included.
func DiamondsOf(addr address) int64 { return balanceOf(ownersOf(addr)) }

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
