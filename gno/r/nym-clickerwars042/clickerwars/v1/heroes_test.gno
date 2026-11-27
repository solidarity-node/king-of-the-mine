package clickerwars

import (
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	rules "gno.land/p/nym-clickerwars042/rules/v1"
)

func hire(cur realm, who address, id uint64, x rules.Hero) {
	testing.SetRealm(testing.NewUserRealm(who))
	HireHero(cross(cur), id, int(x))
}

func levelUp(cur realm, who address, id uint64, x rules.Hero) {
	testing.SetRealm(testing.NewUserRealm(who))
	LevelUpHero(cross(cur), id, int(x))
}

func useHero(cur realm, who address, id uint64, x rules.Hero, target int) {
	testing.SetRealm(testing.NewUserRealm(who))
	UseHero(cross(cur), id, int(x), target)
}

// give sets the stock of the player in seat i, in gems.
func give(id uint64, i int, gems int64) {
	getMatch(id).seats[i].stock = gems * rules.MG
}

func hasNot(t *testing.T, s, fragment string) {
	if strings.Contains(s, fragment) {
		t.Errorf("unexpected %q in %s", fragment, s)
	}
}

func TestHireAndLevelHeroes(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("hero_alice")
	bob := testutils.TestAddress("hero_bob")
	id := duel(cur, alice, bob, rules.Sprite, rules.Dwarf)
	js := GetMatchJSON(id)
	has(t, js, `"maxHeroes":3,"maxHeroLevel":5`)
	has(t, js, `"hireCost":150000`)
	has(t, js, `"milestone":[1,1,1,1,1],"nextMilestone":[0,10,10,10,0]`)
	// Before hiring, a hero shows its level-1 values: the Foreman's Overtime.
	has(t, js, `"heroes":[{"level":0,"readyAt":0,"until":0,"levelCost":0,"passive":1000,"passiveNext":1500,"duration":15,"durationNext":18,"cooldown":90,"cooldownNext":90,"value":0}`)

	uassert.AbortsWithMessage(t, cur, "clickerwars: not enough gems", func() { hire(cur, alice, id, rules.Foreman) })
	give(id, 0, 10_000)
	hire(cur, alice, id, rules.Foreman)
	uassert.AbortsWithMessage(t, cur, "clickerwars: this hero is already hired", func() { hire(cur, alice, id, rules.Foreman) })
	js = GetMatchJSON(id)
	has(t, js, `"hireCost":600000`)
	has(t, js, `"heroes":[{"level":1,`)
	has(t, js, `"levelCost":150000`)

	levelUp(cur, alice, id, rules.Foreman) // 150, the price of its hiring
	hire(cur, alice, id, rules.Engineer)   // 600
	hire(cur, alice, id, rules.Sentinel)   // 2400
	uassert.AbortsWithMessage(t, cur, "clickerwars: no room left in the tavern", func() { hire(cur, alice, id, rules.Pilferer) })
	js = GetMatchJSON(id)
	has(t, js, `"stock":6700000`) // 10000 − 150 − 150 − 600 − 2400
	has(t, js, `"hireCost":0`)
	has(t, js, `"heroes":[{"level":2,`)
	has(t, js, `"levelCost":600000`) // the Engineer, hired second

	uassert.AbortsWithMessage(t, cur, "clickerwars: hire this hero first", func() { levelUp(cur, alice, id, rules.Pilferer) })
	uassert.AbortsWithMessage(t, cur, "clickerwars: hire this hero first", func() { useHero(cur, alice, id, rules.Pilferer, -1) })
	uassert.AbortsWithMessage(t, cur, "clickerwars: unknown hero", func() { hire(cur, alice, id, rules.NumHeroes) })

	hide(cur, alice, id)
	uassert.AbortsWithMessage(t, cur, "clickerwars: a hidden player cannot spend", func() { levelUp(cur, alice, id, rules.Foreman) })
	useHero(cur, alice, id, rules.Sentinel, -1) // an active is not spending
	has(t, GetMatchJSON(id), `"until":`+strconv.FormatInt(now()+15, 10))
}

func TestOvertimeAndAutomaton(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("overtime_alice")
	bob := testutils.TestAddress("overtime_bob")
	id := duel(cur, alice, bob, rules.Sprite, rules.Dwarf)
	give(id, 0, 10_000)
	give(id, 1, 10_000)
	build(cur, alice, id, rules.Prospector)
	build(cur, alice, id, rules.Prospector)
	hire(cur, alice, id, rules.Foreman)
	has(t, GetMatchJSON(id), `"rate":3200`) // 1 + 2 × 1 × 1.10

	useHero(cur, alice, id, rules.Foreman, -1)
	has(t, GetMatchJSON(id), `"rate":5400`) // the buildings' 2.2 g/s, doubled
	uassert.AbortsWithMessage(t, cur, "clickerwars: this hero is recharging", func() { useHero(cur, alice, id, rules.Foreman, -1) })
	wait(15)
	has(t, GetMatchJSON(id), `"rate":3200`)

	hire(cur, alice, id, rules.Engineer)
	useHero(cur, alice, id, rules.Engineer, -1)
	has(t, GetMatchJSON(id), `"rate":7700`) // 3 clicks of 1.5 gems per second

	hire(cur, bob, id, rules.Foreman)
	uassert.AbortsWithMessage(t, cur, "clickerwars: build something for the Foreman to boost", func() { useHero(cur, bob, id, rules.Foreman, -1) })
}

func TestPackAndRatTamer(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("pack_alice")
	bob := testutils.TestAddress("pack_bob")
	id := duel(cur, alice, bob, rules.Sprite, rules.Dwarf)
	give(id, 0, 10_000)
	hire(cur, alice, id, rules.RatTamer)
	has(t, GetMatchJSON(id), `"ratsLoss":[0,300]`) // 30 % with the Rat Tamer

	attack(cur, alice, id, 1, rules.Rats)       // 55 gems, and the Rats cool down
	useHero(cur, alice, id, rules.RatTamer, 1)  // free, whatever the cooldown
	has(t, GetMatchJSON(id), `"stock":9795000`) // 10000 − 150 − 55
	uassert.AbortsWithMessage(t, cur, "clickerwars: too many attacks in flight", func() { attack(cur, alice, id, 1, rules.Raid) })

	wait(20) // both waves land: 30 % of 1 g/s, then 30 % of the 0.7 g/s left
	js := GetMatchJSON(id)
	has(t, js, `"rate":1510`)
	has(t, js, `"rate":490`)
}

func TestWallwalkAndPilferer(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("wallwalk_alice")
	bob := testutils.TestAddress("wallwalk_bob")
	id := duel(cur, alice, bob, rules.Sprite, rules.Dwarf)
	build(cur, bob, id, rules.Strongbox) // a Dwarf's first Strongbox protects 36 %
	give(id, 0, 10_000)
	give(id, 1, 500)
	hire(cur, alice, id, rules.Pilferer)
	// 525 gems at arrival, 64 % unprotected, 25 % of it, +50 % for the Pilferer.
	has(t, GetMatchJSON(id), `"raidLoot":[0,126000]`)

	useHero(cur, alice, id, rules.Pilferer, -1)
	js := GetMatchJSON(id)
	has(t, js, `"wallwalk":true`)
	has(t, js, `"raidLoot":[0,196875]`) // the Strongbox no longer counts
	uassert.AbortsWithMessage(t, cur, "clickerwars: this hero is recharging", func() { useHero(cur, alice, id, rules.Pilferer, -1) })

	attack(cur, alice, id, 1, rules.Raid)
	has(t, GetMatchJSON(id), `"wallwalk":false`)
	wait(25)
	has(t, GetMatchJSON(id), `"what":"raid","from":0,"to":1,"amount":196875`)
}

func TestReturnToSender(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("return_alice")
	bob := testutils.TestAddress("return_bob")
	id := duel(cur, alice, bob, rules.Sprite, rules.Dwarf)
	give(id, 0, 1_000)
	give(id, 1, 10_000)
	hire(cur, bob, id, rules.Sentinel)
	attack(cur, alice, id, 1, rules.Raid) // 85 gems, lands in 25 s
	wait(15)
	useHero(cur, bob, id, rules.Sentinel, -1) // open for 15 s: the raid lands inside
	wait(10)
	js := GetMatchJSON(id)
	has(t, js, `"what":"returned","from":0,"to":1`)
	// The raid hits alice instead: 25 % of her 940 gems, for bob.
	has(t, js, `"what":"raid","from":1,"to":0,"amount":235000`)
	has(t, js, `"stock":705000`)
	has(t, js, `"stock":10110000`) // 10000 − 150 + 25 s + 235
}

func TestHuntAndFerretBreeder(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("hunt_alice")
	bob := testutils.TestAddress("hunt_bob")
	id := duel(cur, alice, bob, rules.Sprite, rules.Dwarf)
	give(id, 1, 10_000)
	hire(cur, bob, id, rules.FerretBreeder)
	has(t, GetMatchJSON(id), `"ferretCost":20000`) // (30 + 10 s × 1 g/s) halved
	uassert.AbortsWithMessage(t, cur, "clickerwars: there are no rats to hunt", func() { useHero(cur, bob, id, rules.FerretBreeder, -1) })

	attack(cur, alice, id, 1, rules.Rats)
	wait(20)
	js := GetMatchJSON(id)
	has(t, js, `"rate":800`)
	has(t, js, `"value":200`) // a Hunt would give back 0.2 g/s

	useHero(cur, bob, id, rules.FerretBreeder, -1)
	js = GetMatchJSON(id)
	has(t, js, `"what":"hunt","from":1,"to":1,"amount":200`)
	hasNot(t, js, `"rate":800`)
	hasNot(t, js, `"rate":1200`) // alice no longer feeds on bob
}

func TestSentinelShortensHide(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("sentinel_alice")
	bob := testutils.TestAddress("sentinel_bob")
	id := duel(cur, alice, bob, rules.Sprite, rules.Dwarf)
	give(id, 1, 10_000)
	hire(cur, bob, id, rules.Sentinel)
	hide(cur, bob, id)
	has(t, GetMatchJSON(id), `"hideReadyAt":`+strconv.FormatInt(now()+30, 10)) // 60 s halved
}
