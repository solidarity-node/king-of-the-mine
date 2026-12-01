// Package shop sells the premium items of Clicker Wars: skins of the Lava Forge and Frost Cave collections, the
// Founder pack, emotes, and no-ads, which removes the video ad between
// matches. Every item has a price in US cents; its price in GNOT is that
// price at the rate the admin sets. Nothing sold here changes a match.
//
// Two ways in. A wallet pays in GNOT with Buy. A player without a wallet
// goes through the game server's payment page (a demo during the test), and
// the server calls Grant with the number of the payment, which can be used
// only once. Wearing an item is chosen on the game server, without a
// transaction. The GNOT received stays here, in the treasury, until the
// admin withdraws it.
//
// The state is kept small, since every byte of it is paid for: the
// catalogue is one list, what an owner has is one number with a bit per item
// of the list, and of the payments only the last number is kept.
package shop

import (
	"chain"
	"chain/runtime/unsafe"
	"strconv"

	"gno.land/p/nym-clickerwars042/packed/v1"
	"gno.land/r/nym-clickerwars042/players"
)

const (
	// DefaultRate is the price of one dollar in ugnot until the admin sets
	// it: 15 GNOT, about one dollar in November 2026.
	DefaultRate int64 = 15_000_000
	// MinCents is the least a collection costs, even with one item missing.
	MinCents int64 = 99
	// MaxCents bounds a price: 100 dollars.
	MaxCents int64 = 10_000
	// MaxItems bounds the catalogue: an owner's items are the bits of one
	// uint64. A later version of the shop can hold more.
	MaxItems = 64
	// MaxContents bounds the items of a collection.
	MaxContents = 16
	maxIDLen    = 32
)

type item struct {
	id       string
	cents    int64  // the price in US cents; 0 when not for sale
	contents uint64 // the items a collection gives, one bit per item of the catalogue; 0 for a single item
}

var (
	admin address // the deployer
	rate  = DefaultRate

	items       []item     // the catalogue, in the order the admin added it; an item's bit is its place
	owned       packed.Map // owner key (see ownersOf) → the bits of the items owned, in decimal; packed, an owner costs ~40 bytes
	lastPayment int64      // the number of the last payment that gave something
)

func init(cur realm) {
	admin = cur.Previous().Address()
}

// Buy buys an item, or what is missing of a collection, with the exact price
// in ugnot sent along. It must be called directly by a wallet.
func Buy(cur realm, id string) {
	prev := cur.Previous()
	// The pair that makes a payment safe: a direct call from a wallet, so the
	// coins of the transaction did reach this realm, then their amount.
	if !prev.IsUserCall() {
		panic("shop: Buy must be called directly by a wallet")
	}
	buyer := prev.Address()
	i := mustItem(id)
	keys := ownersOf(buyer)
	cents := mustQuote(ownedBits(keys), i)
	price := ugnotOf(cents)
	sent := unsafe.OriginSend()
	if len(sent) != 1 || sent.AmountOf("ugnot") != price {
		panic("shop: send exactly " + strconv.FormatInt(price, 10) + "ugnot")
	}
	give(keys, i)
	chain.Emit("Bought", "item", id, "buyer", buyer.String(), "ugnot", strconv.FormatInt(price, 10))
}

// Grant gives an item, or what is missing of a collection, to addr after a
// payment outside the chain: the demo payment page during the test, a card
// later. payment is the number the game server gave that payment: each
// number is larger than the last one that gave something, so the same
// payment cannot give twice. The number says nothing about the payment; the
// server keeps what it stands for. Only the game server's key can call it.
func Grant(cur realm, addr address, id string, payment int64) {
	if s := players.Server(); s == "" || cur.Previous().Address() != s {
		panic("shop: only the game server can grant an item")
	}
	grant(addr, id, payment)
}

// grant is Grant after the check of the caller. The tests call it: r/players
// has no admin in them, so no server key can be set.
func grant(addr address, id string, payment int64) {
	if !addr.IsValid() {
		panic("shop: invalid address")
	}
	if payment <= lastPayment {
		panic("shop: this payment was already used")
	}
	i := mustItem(id)
	keys := ownersOf(addr)
	mustQuote(ownedBits(keys), i)
	lastPayment = payment
	give(keys, i)
	chain.Emit("Granted", "item", id, "to", addr.String(), "payment", strconv.FormatInt(payment, 10))
}

// What stops a purchase.
const (
	canBuy = iota
	notForSale
	ownedAlready
)

// quote is what an owner of the items in bits pays for item i, in US
// cents, or what stops the purchase. A collection costs its price in
// proportion to the items still missing, never less than MinCents: nobody
// pays twice for what they own.
func quote(bits uint64, i int) (int64, int) {
	it := items[i]
	if it.cents == 0 {
		return 0, notForSale
	}
	if it.contents == 0 {
		if bits&bitOf(i) != 0 {
			return 0, ownedAlready
		}
		return it.cents, canBuy
	}
	full, missing := int64(0), int64(0)
	for j := range items {
		if it.contents&bitOf(j) == 0 {
			continue
		}
		full += items[j].cents
		if bits&bitOf(j) == 0 {
			missing += items[j].cents
		}
	}
	if it.contents&^bits == 0 {
		return 0, ownedAlready
	}
	cents := it.cents
	if missing < full {
		cents = it.cents * missing / full
	}
	if cents < MinCents {
		cents = MinCents
	}
	if cents > it.cents {
		cents = it.cents
	}
	return cents, canBuy
}

func mustQuote(bits uint64, i int) int64 {
	cents, why := quote(bits, i)
	switch why {
	case notForSale:
		panic("shop: this item is not for sale")
	case ownedAlready:
		panic("shop: you have it already")
	}
	return cents
}

func ugnotOf(cents int64) int64 { return cents * rate / 100 }

func bitOf(i int) uint64 { return uint64(1) << uint(i) }

// give records item i, or every item of a collection, under the last of the
// keys: the player when there is one (see ownersOf). An owner's entry is one
// number, so a purchase after the first adds nothing to the state.
func give(keys []string, i int) {
	add := items[i].contents
	if add == 0 {
		add = bitOf(i)
	}
	owner := keys[len(keys)-1]
	owned.Set(owner, strconv.FormatUint(bitsOf(owner)|add, 10))
}

// ownersOf lists where addr's purchases are kept: its address, then its
// player when the address belongs to one. A new purchase goes under the last
// key, the player, so that every device of the player sees it; one made
// before the address joined a player stays under the address.
func ownersOf(addr address) []string {
	keys := []string{"a" + addr.String()}
	if id, ok := players.PlayerIDOf(addr); ok {
		keys = append(keys, "p"+strconv.FormatUint(id, 10))
	}
	return keys
}

func bitsOf(key string) uint64 {
	s, ok := owned.Get(key)
	if !ok {
		return 0
	}
	// Digits only, written by give: cheaper than strconv.ParseUint on chain.
	var bits uint64
	for i := 0; i < len(s); i++ {
		bits = bits*10 + uint64(s[i]-'0')
	}
	return bits
}

// ownedBits is what the owner with these keys has, under any of them.
func ownedBits(keys []string) uint64 {
	var bits uint64
	for _, k := range keys {
		bits |= bitsOf(k)
	}
	return bits
}

// lookupItem is the place of an item in the catalogue.
func lookupItem(id string) (int, bool) {
	for i := range items {
		if items[i].id == id {
			return i, true
		}
	}
	return 0, false
}

func mustItem(id string) int {
	i, ok := lookupItem(id)
	if !ok {
		panic("shop: unknown item")
	}
	return i
}

// isID: 1 to 32 lowercase letters, digits and hyphens.
func isID(s string) bool {
	if len(s) == 0 || len(s) > maxIDLen {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		if !(c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '-') {
			return false
		}
	}
	return true
}
