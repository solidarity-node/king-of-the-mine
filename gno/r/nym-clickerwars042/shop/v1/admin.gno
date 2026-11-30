package shop

import (
	"chain"
	"chain/banker"
	"strconv"
	"strings"
)

func assertAdmin(cur realm) {
	if cur.Previous().Address() != admin {
		panic("shop: only the admin can do this")
	}
}

// AddItem adds an item at a price in US cents (0: not for sale yet). For a
// collection, contents lists the items it gives, separated by commas; a
// collection cannot hold another collection. The catalogue holds at most
// MaxItems items, which keep their place: an item is never removed, only
// taken off sale.
func AddItem(cur realm, id string, cents int64, contents string) {
	assertAdmin(cur)
	if !isID(id) {
		panic("shop: an item id is 1 to 32 lowercase letters, digits and hyphens")
	}
	if _, ok := lookupItem(id); ok {
		panic("shop: this item exists already")
	}
	if len(items) >= MaxItems {
		panic("shop: the catalogue holds at most " + strconv.Itoa(MaxItems) + " items")
	}
	assertCents(cents)
	var mask uint64
	if contents != "" {
		list := strings.Split(contents, ",")
		if len(list) > MaxContents {
			panic("shop: a collection holds at most " + strconv.Itoa(MaxContents) + " items")
		}
		for _, c := range list {
			j, ok := lookupItem(c)
			if !ok {
				panic("shop: unknown item in the collection: " + c)
			}
			if items[j].contents != 0 {
				panic("shop: a collection cannot hold a collection")
			}
			if mask&bitOf(j) != 0 {
				panic("shop: an item appears twice in the collection")
			}
			mask |= bitOf(j)
		}
	}
	items = append(items, item{id: id, cents: cents, contents: mask})
	chain.Emit("ItemAdded", "item", id, "cents", strconv.FormatInt(cents, 10))
}

// SetPrice changes the price of an item, in US cents; 0 takes it off sale,
// as the Founder pack after Season 1 on mainnet.
func SetPrice(cur realm, id string, cents int64) {
	assertAdmin(cur)
	assertCents(cents)
	items[mustItem(id)].cents = cents
	chain.Emit("PriceSet", "item", id, "cents", strconv.FormatInt(cents, 10))
}

// SetRate sets the price of one dollar in ugnot, as the price of GNOT moves.
// Every price in GNOT follows.
func SetRate(cur realm, ugnotPerDollar int64) {
	assertAdmin(cur)
	if ugnotPerDollar < 100 || ugnotPerDollar > 1_000_000_000_000 {
		panic("shop: the rate must be between 100 and 10^12 ugnot per dollar")
	}
	rate = ugnotPerDollar
	chain.Emit("RateSet", "ugnot", strconv.FormatInt(ugnotPerDollar, 10))
}

// Withdraw sends ugnot from the treasury to an address: the gas of the
// free players, and the team.
func Withdraw(cur realm, to address, ugnot int64) {
	assertAdmin(cur)
	if !to.IsValid() {
		panic("shop: invalid address")
	}
	if ugnot <= 0 {
		panic("shop: withdraw a positive amount")
	}
	b := banker.NewBanker(banker.BankerTypeRealmSend, cur)
	if b.GetCoin(cur.Address(), "ugnot") < ugnot {
		panic("shop: the treasury holds less than that")
	}
	b.SendCoins(cur.Address(), to, chain.Coins{{Denom: "ugnot", Amount: ugnot}})
	chain.Emit("Withdrawn", "to", to.String(), "ugnot", strconv.FormatInt(ugnot, 10))
}

func assertCents(cents int64) {
	if cents < 0 || cents > MaxCents {
		panic("shop: a price is between 0 and " + strconv.FormatInt(MaxCents, 10) + " cents")
	}
}
