package clickerwars

import (
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	rules "gno.land/p/nym-clickerwars042/rules/v1"
	"gno.land/r/nym-clickerwars042/players"
)

func attack(cur realm, who address, id uint64, target int, kind rules.AttackKind) {
	testing.SetRealm(testing.NewUserRealm(who))
	Attack(cross(cur), id, target, int(kind))
}

func buyFerret(cur realm, who address, id uint64) {
	testing.SetRealm(testing.NewUserRealm(who))
	BuyDefense(cross(cur), id, int(rules.Ferret))
}

func hide(cur realm, who address, id uint64) {
	testing.SetRealm(testing.NewUserRealm(who))
	Hide(cross(cur), id)
}

func surrender(cur realm, who address, id uint64) {
	testing.SetRealm(testing.NewUserRealm(who))
	Surrender(cross(cur), id)
}

func createFormat(cur realm, who address, f rules.Format, race int, salt string) uint64 {
	testing.SetRealm(testing.NewUserRealm(who))
	return CreateMatch(cross(cur), int(f), int(rules.Length5m), RaceCommitment(race, salt, who))
}

// duel starts a 1v1 of 5 minutes between a (seat 0) and b (seat 1) and
// returns once it is running, at its start time.
func duel(cur realm, a, b address, ra, rb rules.Race) uint64 {
	id := create(cur, a, int(ra), "sa")
	join(cur, b, id, int(rb), "sb")
	reveal(cur, a, id, int(ra), "sa")
	reveal(cur, b, id, int(rb), "sb")
	wait(10)
	return id
}

func TestRatsDivertProduction(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("rats_alice")
	bob := testutils.TestAddress("rats_bob")
	id := duel(cur, alice, bob, rules.Sprite, rules.Dwarf) // both produce 1 c/s
	has(t, GetMatchJSON(id), `"ratsLoss":[0,200]`)         // alice's rats would take 20 % of 1 c/s

	attack(cur, alice, id, 1, rules.Rats) // 40 + 15 s × 1 c/s = 55 gems
	js := GetMatchJSON(id)
	has(t, js, `"stock":45000`)
	has(t, js, `"incoming":[{"id":1,"kind":0,"from":0,"to":1,`)
	uassert.AbortsWithMessage(t, cur, "clickerwars: this attack is cooling down", func() {
		attack(cur, alice, id, 1, rules.Rats)
	})

	wait(20) // the rats arrive; no transaction yet, the read applies them
	js = GetMatchJSON(id)
	has(t, js, `"rate":1200`) // alice gains 20 % of bob's production
	has(t, js, `"rate":800`)
	has(t, js, `"what":"rats","from":0,"to":1,"amount":200`)
	has(t, js, `"incoming":[]`)

	wait(45) // the rats leave
	js = GetMatchJSON(id)
	has(t, js, `"stock":119000`) // 45 + 65 s × 1 + 45 s × 0.2
	has(t, js, `"stock":156000`) // 100 + 65 s × 1 − 45 s × 0.2
}

func TestFerretStopsRats(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("cat_alice")
	bob := testutils.TestAddress("cat_bob")
	id := duel(cur, alice, bob, rules.Sprite, rules.Dwarf)

	attack(cur, alice, id, 1, rules.Rats)
	buyFerret(cur, bob, id) // bought during the travel: 30 + 10 s × 1 c/s
	has(t, GetMatchJSON(id), `"ferrets":1`)

	wait(20)
	js := GetMatchJSON(id)
	has(t, js, `"what":"rats_blocked"`)
	has(t, js, `"ferrets":0`)
	has(t, js, `"rate":1000`)
	uassert.Equal(t, -1, indexOf(js, `"rate":800`), "no diversion")
}

func TestRaidStealsUnprotectedStock(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("raid_alice")
	bob := testutils.TestAddress("raid_bob")
	id := duel(cur, alice, bob, rules.Sprite, rules.Dwarf)

	// The estimate: 25 % of bob's 125 gems at arrival (100 now + 25 s × 1/s).
	has(t, GetMatchJSON(id), `"raidLoot":[0,31250]`)

	attack(cur, alice, id, 1, rules.Raid) // 60 + 25 s × 1 c/s = 85 gems
	wait(25)

	// Read before any transaction: the raid already shows.
	js := GetMatchJSON(id)
	has(t, js, `"stock":93750`) // bob: 125 − 25 % of 125
	has(t, js, `"stock":71250`) // alice: 15 + 25 + 31.25
	has(t, js, `"what":"raid","from":0,"to":1,"amount":31250`)
	// Reads never write: the stored match still waits for the raid.
	m := getMatch(id)
	uassert.Equal(t, 1, len(m.events))
	uassert.Equal(t, int64(100_000), m.seats[1].stock)

	// A second raid landing within the raid shield (30 s) is blocked.
	m.seats[0].stock += 1_000_000 * rules.MG
	m.seats[0].cooldowns[actionRaid] = 0
	attack(cur, alice, id, 1, rules.Raid) // arrives 25 s later, shield ends 30 s after the first
	wait(25)
	js = GetMatchJSON(id)
	has(t, js, `"what":"raid_blocked","from":0,"to":1`)
	has(t, js, `"stock":118750`) // bob: 93.75 + 25 s × 1 c/s, nothing stolen
}

func TestStrongboxProtectsStock(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("strongbox_alice")
	bob := testutils.TestAddress("strongbox_bob")
	id := duel(cur, alice, bob, rules.Sprite, rules.Dwarf)

	has(t, GetMatchJSON(id), `"protection":0,"protectionNext":3600`)
	build(cur, bob, id, rules.Strongbox) // 100 gems: bob has 0 left
	attack(cur, alice, id, 1, rules.Raid)
	wait(25)
	// bob has 25 gems, a Dwarf's Strongbox protects 36 %: 25 % of 16 = 4.
	has(t, GetMatchJSON(id), `"stock":21000`)
}

func TestHideBlocksRaidsAndSpending(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("shel_alice")
	bob := testutils.TestAddress("shel_bob")
	id := duel(cur, alice, bob, rules.Sprite, rules.Dwarf)

	attack(cur, alice, id, 1, rules.Raid) // arrives at +25
	wait(10)
	hide(cur, bob, id) // hidden from +10 to +30
	uassert.AbortsWithMessage(t, cur, "clickerwars: a hidden player cannot spend", func() {
		build(cur, bob, id, rules.Prospector)
	})
	uassert.AbortsWithMessage(t, cur, "clickerwars: hide is cooling down", func() {
		hide(cur, bob, id)
	})
	mine(cur, bob, id, 1_000) // mining is not spending

	wait(15)
	js := GetMatchJSON(id)
	has(t, js, `"what":"raid_blocked"`)

	wait(5) // the hide is over
	build(cur, bob, id, rules.Prospector)
}

func TestAttackGuards(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("ag_alice")
	bob := testutils.TestAddress("ag_bob")
	id := duel(cur, alice, bob, rules.Sprite, rules.Dwarf)

	uassert.AbortsWithMessage(t, cur, "clickerwars: attack an opponent", func() {
		attack(cur, alice, id, 0, rules.Rats)
	})
	uassert.AbortsWithMessage(t, cur, "clickerwars: unknown target", func() {
		attack(cur, alice, id, 5, rules.Rats)
	})
	uassert.AbortsWithMessage(t, cur, "clickerwars: cave-in is not available yet", func() {
		attack(cur, alice, id, 1, rules.CaveIn)
	})
	uassert.AbortsWithMessage(t, cur, "clickerwars: unknown attack kind", func() {
		attack(cur, alice, id, 1, rules.AttackKind(9))
	})
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsWithMessage(t, cur, "clickerwars: traps arrive with cave-ins", func() {
		BuyDefense(cross(cur), id, int(rules.Traps))
	})

	attack(cur, alice, id, 1, rules.Rats)
	uassert.AbortsWithMessage(t, cur, "clickerwars: not enough gems", func() {
		attack(cur, alice, id, 1, rules.Raid) // 45 gems left, a raid costs 85
	})

	wait(280) // 20 s before the end
	uassert.AbortsWithMessage(t, cur, "clickerwars: the attack would arrive after the end", func() {
		attack(cur, alice, id, 1, rules.Raid)
	})
}

func TestSurrenderInDuel(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("sur_alice")
	bob := testutils.TestAddress("sur_bob")
	id := duel(cur, alice, bob, rules.Sprite, rules.Dwarf)

	wait(40)
	attack(cur, alice, id, 1, rules.Raid) // alice: 140 − 85 = 55; lands at +65
	wait(10)
	surrender(cur, bob, id) // bob leads with 150 gems, but gives up
	js := GetMatchJSON(id)
	has(t, js, `"status":"ended"`)
	has(t, js, `"forfeitTeam":1`)
	uassert.AbortsWithMessage(t, cur, "clickerwars: the match is not running", func() {
		build(cur, alice, id, rules.Prospector)
	})

	wait(30) // the raid would have landed: it never does
	settle(cur, alice, id)
	js = GetMatchJSON(id)
	has(t, js, `"winner":0`)
	has(t, js, `"score":150000`) // bob's stock when he surrendered
	has(t, js, `"score":65000`)  // alice: 55 + 10 s × 1 c/s
	has(t, Render("match/1"), "team 2 surrendered")

	aliceID, _ := players.PlayerIDOf(alice)
	bobID, _ := players.PlayerIDOf(bob)
	uassert.Equal(t, int64(1016), players.Elo(aliceID, 0))
	uassert.Equal(t, int64(984), players.Elo(bobID, 0))
}

func TestSurrenderBeforeTheStart(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("sbs_alice")
	bob := testutils.TestAddress("sbs_bob")
	id := create(cur, alice, 0, "a")
	uassert.AbortsWithMessage(t, cur, "clickerwars: nothing to surrender", func() {
		surrender(cur, alice, id) // in the lobby, leave instead
	})
	join(cur, bob, id, 1, "b")
	surrender(cur, alice, id) // dodging after seeing the opponent costs a loss
	wait(10)
	settle(cur, bob, id)
	has(t, GetMatchJSON(id), `"winner":1`)
}

func TestSurrenderNeedsTheWholeTeam(cur realm, t *testing.T) {
	setup(cur)
	a1 := testutils.TestAddress("team_a1")
	a2 := testutils.TestAddress("team_a2")
	b1 := testutils.TestAddress("team_b1")
	b2 := testutils.TestAddress("team_b2")

	id := createFormat(cur, a1, rules.Format2v2, 0, "1")
	testing.SetRealm(testing.NewUserRealm(a2))
	JoinMatch(cross(cur), id, 0, RaceCommitment(0, "2", a2))
	testing.SetRealm(testing.NewUserRealm(b1))
	JoinMatch(cross(cur), id, 1, RaceCommitment(0, "3", b1))
	testing.SetRealm(testing.NewUserRealm(b2))
	JoinMatch(cross(cur), id, 1, RaceCommitment(0, "4", b2))
	reveal(cur, a1, id, 0, "1")
	reveal(cur, a2, id, 0, "2")
	reveal(cur, b1, id, 0, "3")
	reveal(cur, b2, id, 0, "4")
	wait(10)

	// In 2v2 the attacker picks one of the two opponents.
	attack(cur, a1, id, 3, rules.Rats)
	uassert.AbortsWithMessage(t, cur, "clickerwars: attack an opponent", func() {
		attack(cur, a1, id, 1, rules.Raid) // a2 is a teammate
	})

	surrender(cur, b1, id)
	has(t, GetMatchJSON(id), `"status":"running"`)
	uassert.AbortsWithMessage(t, cur, "clickerwars: already surrendered", func() {
		surrender(cur, b1, id)
	})
	surrender(cur, b2, id)
	has(t, GetMatchJSON(id), `"forfeitTeam":1`)
	wait(10)
	settle(cur, a1, id)
	has(t, GetMatchJSON(id), `"winner":0`)
}

func indexOf(s, sub string) int {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return i
		}
	}
	return -1
}
