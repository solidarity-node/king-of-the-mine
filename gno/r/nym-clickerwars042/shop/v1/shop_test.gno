package shop

import (
	"chain"
	"chain/banker"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	"gno.land/p/nym-clickerwars042/packed/v1"
)

const shopPath = "gno.land/r/nym-clickerwars042/shop/v1"

var (
	adminAddr = testutils.TestAddress("admin")
	alice     = testutils.TestAddress("alice")
	bob       = testutils.TestAddress("bob")
	stranger  = testutils.TestAddress("stranger")
)

// reset puts the realm in a known state: three skins of a collection, at the
// default rate. testing.SetRealm applies to the frame that calls it, so each
// test calls it directly rather than through a helper.
func reset() {
	admin = adminAddr
	rate = DefaultRate
	owned = packed.Map{}
	lastPayment = 0
	items = []item{
		{id: "lava-crystal", cents: 149},
		{id: "lava-burst", cents: 99},
		{id: "lava-island", cents: 99},
		{id: "lava-set", cents: 199, contents: bitOf(0) | bitOf(1) | bitOf(2)},
	}
}

func ugnot(n int64) chain.Coins { return chain.Coins{{Denom: "ugnot", Amount: n}} }

func TestCatalogue(cur realm, t *testing.T) {
	reset()

	testing.SetRealm(testing.NewUserRealm(stranger))
	uassert.AbortsWithMessage(t, cur, "shop: only the admin can do this", func() {
		AddItem(cross(cur), "frost-crystal", 149, "")
	})

	testing.SetRealm(testing.NewUserRealm(adminAddr))
	AddItem(cross(cur), "frost-crystal", 149, "")
	AddItem(cross(cur), "frost-set", 499, "frost-crystal,lava-burst")
	uassert.AbortsWithMessage(t, cur, "shop: an item id is 1 to 32 lowercase letters, digits and hyphens", func() {
		AddItem(cross(cur), "Frost!", 99, "")
	})
	uassert.AbortsWithMessage(t, cur, "shop: this item exists already", func() {
		AddItem(cross(cur), "frost-crystal", 99, "")
	})
	uassert.AbortsWithMessage(t, cur, "shop: unknown item in the collection: nope", func() {
		AddItem(cross(cur), "bad-set", 99, "frost-crystal,nope")
	})
	uassert.AbortsWithMessage(t, cur, "shop: a collection cannot hold a collection", func() {
		AddItem(cross(cur), "bad-set", 99, "lava-set")
	})
	uassert.AbortsWithMessage(t, cur, "shop: an item appears twice in the collection", func() {
		AddItem(cross(cur), "bad-set", 99, "lava-burst,lava-burst")
	})
	uassert.AbortsWithMessage(t, cur, "shop: a price is between 0 and 10000 cents", func() {
		AddItem(cross(cur), "dear", 10_001, "")
	})

	SetPrice(cross(cur), "frost-crystal", 199)
	SetRate(cross(cur), 20_000_000)
	uassert.Equal(t, int64(20_000_000), Rate())
	uassert.AbortsWithMessage(t, cur, "shop: the rate must be between 100 and 10^12 ugnot per dollar", func() {
		SetRate(cross(cur), 99)
	})
	uassert.True(t, strings.Contains(CatalogJSON(""), `{"id":"frost-crystal","cents":199,"ugnot":39800000,"forSale":true,"owned":false,"contents":[]}`))
	uassert.True(t, strings.Contains(CatalogJSON(""), `"contents":["lava-burst","frost-crystal"]`))
	uassert.True(t, strings.Contains(Render(""), "| frost-crystal | $1.99 | 39.8 GNOT | itself |"))
	uassert.True(t, strings.Contains(Render(""), "| frost-set | $4.99 | 99.8 GNOT | lava-burst, frost-crystal |"))
}

func TestBuy(cur realm, t *testing.T) {
	reset()

	// $1.49 at 15 GNOT per dollar: 22.35 GNOT.
	testing.SetRealm(testing.NewUserRealm(alice))
	testing.SetOriginSend(ugnot(22_350_000))
	Buy(cross(cur), "lava-crystal")
	uassert.Equal(t, `["lava-crystal"]`, OwnedJSON(alice))
	uassert.AbortsWithMessage(t, cur, "shop: you have it already", func() {
		Buy(cross(cur), "lava-crystal")
	})

	testing.SetOriginSend(ugnot(1))
	uassert.AbortsWithMessage(t, cur, "shop: send exactly 14850000ugnot", func() {
		Buy(cross(cur), "lava-burst")
	})
	testing.SetOriginSend(nil)
	uassert.AbortsWithMessage(t, cur, "shop: send exactly 14850000ugnot", func() {
		Buy(cross(cur), "lava-burst")
	})

	// The collection costs what is missing: $1.99 × 1.98 / 3.47 = $1.13.
	uassert.True(t, strings.Contains(CatalogJSON(alice), `{"id":"lava-set","cents":113,"ugnot":16950000,"forSale":true,"owned":false`))
	uassert.True(t, strings.Contains(CatalogJSON(alice), `{"id":"lava-crystal","cents":149,"ugnot":22350000,"forSale":true,"owned":true`))
	testing.SetOriginSend(ugnot(16_950_000))
	Buy(cross(cur), "lava-set")
	uassert.Equal(t, `["lava-crystal","lava-burst","lava-island"]`, OwnedJSON(alice))
	uassert.True(t, strings.Contains(CatalogJSON(alice), `{"id":"lava-set","cents":199,"ugnot":29850000,"forSale":true,"owned":true`))
	uassert.Equal(t, bitOf(0)|bitOf(1)|bitOf(2), bitsOf("a"+alice.String()), "one number holds what an owner has")
	uassert.AbortsWithMessage(t, cur, "shop: you have it already", func() {
		Buy(cross(cur), "lava-set")
	})
	testing.SetOriginSend(nil)

	// Never less than $0.99 for a collection.
	owned = packed.Map{}
	owned.Set("a"+alice.String(), strconv.FormatUint(bitOf(0)|bitOf(2), 10))
	uassert.True(t, strings.Contains(CatalogJSON(alice), `{"id":"lava-set","cents":99,`))

	// Off sale.
	items[1].cents = 0
	testing.SetOriginSend(ugnot(14_850_000))
	uassert.AbortsWithMessage(t, cur, "shop: this item is not for sale", func() {
		Buy(cross(cur), "lava-burst")
	})
	uassert.AbortsWithMessage(t, cur, "shop: unknown item", func() {
		Buy(cross(cur), "nope")
	})
	testing.SetOriginSend(nil)
}

// A code realm between the wallet and Buy could keep the coins of the
// transaction and still pass an amount check: Buy only takes direct calls.
func TestBuyThroughACodeRealm(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/attacker/wrapper"))
	testing.SetOriginSend(ugnot(22_350_000))
	uassert.AbortsWithMessage(t, cur, "shop: Buy must be called directly by a wallet", func() {
		Buy(cross(cur), "lava-crystal")
	})
	testing.SetOriginSend(nil)
	uassert.Equal(t, `[]`, OwnedJSON(testutils.TestAddress("wrapper")))
}

func TestGrant(cur realm, t *testing.T) {
	reset()

	testing.SetRealm(testing.NewUserRealm(stranger))
	uassert.AbortsWithMessage(t, cur, "shop: only the game server can grant an item", func() {
		Grant(cross(cur), bob, "lava-set", 1)
	})

	grant(bob, "lava-set", 1)
	uassert.Equal(t, `["lava-crystal","lava-burst","lava-island"]`, OwnedJSON(bob))
	uassert.True(t, strings.Contains(CatalogJSON(""), `"lastPayment":1,`))
	uassert.PanicsWithMessage(t, cur, "shop: this payment was already used", func() {
		grant(alice, "lava-crystal", 1)
	})
	uassert.PanicsWithMessage(t, cur, "shop: this payment was already used", func() {
		grant(alice, "lava-crystal", 0)
	})
	uassert.PanicsWithMessage(t, cur, "shop: you have it already", func() {
		grant(bob, "lava-crystal", 2)
	})
	uassert.Equal(t, int64(1), lastPayment, "a refused grant keeps its number free")
	grant(alice, "lava-crystal", 2)
	uassert.Equal(t, `["lava-crystal"]`, OwnedJSON(alice))
	// Numbers may skip: a payment refused on the server never reached the chain.
	grant(alice, "lava-island", 7)
	uassert.Equal(t, `["lava-crystal","lava-island"]`, OwnedJSON(alice))
}

// What a player owns follows them: a purchase made by an address before it
// joined a player still counts, and new ones go under the player.
func TestOwnersOf(cur realm, t *testing.T) {
	reset()
	owned.Set("a"+alice.String(), strconv.FormatUint(bitOf(0), 10))
	owned.Set("p7", strconv.FormatUint(bitOf(1), 10))
	uassert.Equal(t, bitOf(0)|bitOf(1), ownedBits([]string{"a" + alice.String(), "p7"}))
	give([]string{"a" + alice.String(), "p7"}, 3)
	uassert.Equal(t, bitOf(0)|bitOf(1)|bitOf(2), bitsOf("p7"), "the collection goes under the player")
	uassert.Equal(t, bitOf(0), bitsOf("a"+alice.String()))
}

func TestCatalogueLimit(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(adminAddr))
	for len(items) < MaxItems {
		AddItem(cross(cur), "item-"+strconv.Itoa(len(items)), 99, "")
	}
	uassert.AbortsWithMessage(t, cur, "shop: the catalogue holds at most 64 items", func() {
		AddItem(cross(cur), "one-more", 99, "")
	})
	// The last place is a bit like the others.
	grant(bob, "item-63", 1)
	uassert.Equal(t, bitOf(63), bitsOf("a"+bob.String()))
}

func TestWithdraw(cur realm, t *testing.T) {
	reset()
	testing.IssueCoins(chain.PackageAddress(shopPath), ugnot(50_000_000))

	testing.SetRealm(testing.NewUserRealm(stranger))
	uassert.AbortsWithMessage(t, cur, "shop: only the admin can do this", func() {
		Withdraw(cross(cur), stranger, 1)
	})

	testing.SetRealm(testing.NewUserRealm(adminAddr))
	uassert.AbortsWithMessage(t, cur, "shop: the treasury holds less than that", func() {
		Withdraw(cross(cur), bob, 50_000_001)
	})
	Withdraw(cross(cur), bob, 30_000_000)
	bk := banker.NewReadonlyBanker()
	uassert.Equal(t, int64(30_000_000), bk.GetCoin(bob, "ugnot"))
	uassert.Equal(t, int64(20_000_000), bk.GetCoin(chain.PackageAddress(shopPath), "ugnot"))
}
