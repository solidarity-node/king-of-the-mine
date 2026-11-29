// Package shop sells the premium cosmetics of Clicker Wars: skins of the Lava Forge and Frost Cave collections, the
// Founder pack, emotes. Every item has a price in euro cents; its price in
// GNOT is that price at the rate the admin sets. Nothing sold here changes a
// match: it is only a look.
//
// Two ways in. A wallet pays in GNOT with Buy. A player without a wallet
// goes through the game server's payment page (a demo during the test), and
// the server calls Grant with a hash of the payment, which can be used only
// once. Wearing an item is chosen on the game server, without a transaction.
// The GNOT received stays here, in the treasury, until the admin withdraws it.
package shop

import (
	"chain"
	"chain/runtime/unsafe"
	"strconv"

	"gno.land/p/nt/avl/v0"
	"gno.land/r/nym-clickerwars042/players"
)

const (
	// DefaultRate is the price of one euro in ugnot until the admin sets it:
	// 17 GNOT, about one euro in November 2026.
	DefaultRate int64 = 17_000_000
	// MinCents is the least a collection costs, even with one item missing.
	MinCents int64 = 99
	// MaxCents bounds a price: 100 euros.
	MaxCents int64 = 10_000
	// MaxContents bounds the items of a collection.
	MaxContents = 16
	maxIDLen    = 32
)

type item struct {
	id       string
	cents    int64    // the price in euro cents; 0 when not for sale
	contents []string // the items a collection gives; empty for a single item
}

var (
	admin address // the deployer
	rate  = DefaultRate

	items      avl.Tree // id → *item
	owned      avl.Tree // owner + "/" + id → true
	usedHashes avl.Tree // payment hash → true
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
	it := mustItem(id)
	keys := ownersOf(buyer)
	cents := mustQuote(keys, it)
	price := ugnotOf(cents)
	sent := unsafe.OriginSend()
	if len(sent) != 1 || sent.AmountOf("ugnot") != price {
		panic("shop: send exactly " + strconv.FormatInt(price, 10) + "ugnot")
	}
	give(keys, it)
	chain.Emit("Bought", "item", id, "buyer", buyer.String(), "ugnot", strconv.FormatInt(price, 10))
}

// Grant gives an item, or what is missing of a collection, to addr after a
// payment outside the chain: the demo payment page during the test, a card
// later. paymentHash is sha256(payment id | the server's secret), in hex: it
// says nothing about the payment, and the same payment cannot give twice.
// Only the game server's key can call it.
func Grant(cur realm, addr address, id string, paymentHash string) {
	if s := players.Server(); s == "" || cur.Previous().Address() != s {
		panic("shop: only the game server can grant an item")
	}
	grant(addr, id, paymentHash)
}

// grant is Grant after the check of the caller. The tests call it: r/players
// has no admin in them, so no server key can be set.
func grant(addr address, id string, paymentHash string) {
	if !addr.IsValid() {
		panic("shop: invalid address")
	}
	if !isHash(paymentHash) {
		panic("shop: the payment hash must be 64 lowercase hex characters")
	}
	if usedHashes.Has(paymentHash) {
		panic("shop: this payment was already used")
	}
	it := mustItem(id)
	keys := ownersOf(addr)
	mustQuote(keys, it)
	usedHashes.Set(paymentHash, true)
	give(keys, it)
	chain.Emit("Granted", "item", id, "to", addr.String())
}

// What stops a purchase.
const (
	canBuy = iota
	notForSale
	ownedAlready
)

// quote is what the owner with these keys pays for it, in euro cents, or
// what stops the purchase. A collection costs its price in proportion to the
// items still missing, never less than MinCents: nobody pays twice for what
// they own.
func quote(keys []string, it *item) (int64, int) {
	if it.cents == 0 {
		return 0, notForSale
	}
	if len(it.contents) == 0 {
		if ownsAny(keys, it.id) {
			return 0, ownedAlready
		}
		return it.cents, canBuy
	}
	full, missing := int64(0), int64(0)
	for _, c := range it.contents {
		p := mustItem(c).cents
		full += p
		if !ownsAny(keys, c) {
			missing += p
		}
	}
	if missing == 0 {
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

func mustQuote(keys []string, it *item) int64 {
	cents, why := quote(keys, it)
	switch why {
	case notForSale:
		panic("shop: this item is not for sale")
	case ownedAlready:
		panic("shop: you have it already")
	}
	return cents
}

func ugnotOf(cents int64) int64 { return cents * rate / 100 }

// give records it, or each missing item of a collection, under the last of
// the keys: the player when there is one (see ownersOf).
func give(keys []string, it *item) {
	owner := keys[len(keys)-1]
	if len(it.contents) == 0 {
		owned.Set(owner+"/"+it.id, true)
		return
	}
	for _, c := range it.contents {
		if !ownsAny(keys, c) {
			owned.Set(owner+"/"+c, true)
		}
	}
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

func ownsAny(keys []string, id string) bool {
	for _, k := range keys {
		if owned.Has(k + "/" + id) {
			return true
		}
	}
	return false
}

func lookupItem(id string) (*item, bool) {
	v := items.Get(id)
	if v == nil {
		return nil, false
	}
	return v.(*item), true
}

func mustItem(id string) *item {
	it, ok := lookupItem(id)
	if !ok {
		panic("shop: unknown item")
	}
	return it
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

func isHash(s string) bool {
	if len(s) != 64 {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		if !(c >= '0' && c <= '9' || c >= 'a' && c <= 'f') {
			return false
		}
	}
	return true
}
