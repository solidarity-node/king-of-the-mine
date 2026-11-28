package clickerwars

import (
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/avl/v0"
	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	rules "gno.land/p/nym-clickerwars042/rules/v1"
	"gno.land/r/nym-clickerwars042/players"
)

const gamePath = "gno.land/r/nym-clickerwars042/clickerwars/v1"

// testing.SetRealm applies to the frame that calls it, so every helper below
// switches the caller and makes its call in the same frame.

func setup(cur realm) {
	nextMatchID = 0
	matches = avl.Tree{}
	openMatches = avl.Tree{}
	playerMatches = avl.Tree{}
	// r/players authorizes clickerwars/v1 from its deployment.
}

func create(cur realm, who address, race int, salt string) uint64 {
	testing.SetRealm(testing.NewUserRealm(who))
	return CreateMatch(cross(cur), int(rules.Format1v1), int(rules.Length5m), RaceCommitment(race, salt, who))
}

func join(cur realm, who address, id uint64, race int, salt string) {
	testing.SetRealm(testing.NewUserRealm(who))
	JoinMatch(cross(cur), id, -1, RaceCommitment(race, salt, who))
}

func reveal(cur realm, who address, id uint64, race int, salt string) {
	testing.SetRealm(testing.NewUserRealm(who))
	RevealRace(cross(cur), id, race, salt)
}

func build(cur realm, who address, id uint64, b rules.Building) {
	testing.SetRealm(testing.NewUserRealm(who))
	Build(cross(cur), id, int(b))
}

func mine(cur realm, who address, id uint64, gems int64) int64 {
	testing.SetRealm(testing.NewUserRealm(who))
	return Mine(cross(cur), id, gems)
}

func upgrade(cur realm, who address, id uint64, u rules.Upgrade) {
	testing.SetRealm(testing.NewUserRealm(who))
	Upgrade(cross(cur), id, int(u))
}

func settle(cur realm, who address, id uint64) {
	testing.SetRealm(testing.NewUserRealm(who))
	Settle(cross(cur), id)
}

func leave(cur realm, who address, id uint64) {
	testing.SetRealm(testing.NewUserRealm(who))
	LeaveMatch(cross(cur), id)
}

// wait advances block time; testing.SkipHeights moves 5 seconds per block.
func wait(seconds int64) {
	testing.SkipHeights(seconds / 5)
}

func has(t *testing.T, s, fragment string) {
	if !strings.Contains(s, fragment) {
		t.Errorf("missing %q in %s", fragment, s)
	}
}

func TestFullMatch(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("flow_alice")
	bob := testutils.TestAddress("flow_bob")

	id := create(cur, alice, int(rules.Gnome), "salt-a")
	has(t, GetMatchJSON(id), `"status":"lobby"`)

	join(cur, bob, id, int(rules.Goblin), "salt-b")
	js := GetMatchJSON(id)
	has(t, js, `"status":"reveal"`)
	has(t, js, `"ranked":true`)
	has(t, js, `"race":-1`) // races stay hidden until revealed

	reveal(cur, alice, id, int(rules.Gnome), "salt-a")
	reveal(cur, bob, id, int(rules.Goblin), "salt-b")
	has(t, GetMatchJSON(id), `"status":"starting"`)

	wait(10) // countdown
	has(t, GetMatchJSON(id), `"status":"running"`)

	wait(60)
	js = GetMatchJSON(id)
	has(t, js, `"stock":160000`) // alice: 100 + 60 s × 1 g/s
	has(t, js, `"stock":151000`) // bob: 100 + 60 s × 0.85 g/s (Goblin −15 %)

	build(cur, alice, id, rules.Prospector) // 60 gems
	has(t, GetMatchJSON(id), `"stock":100000`)

	wait(10)
	has(t, GetMatchJSON(id), `"stock":122500`) // 10 s × (1 + 1 × 1.25) g/s

	// 70 s in: 30 gems mined by hand, sent in one save.
	uassert.Equal(t, int64(30_000), mine(cur, alice, id, 30_000))
	has(t, GetMatchJSON(id), `"stock":152500`)

	stranger := testutils.TestAddress("flow_stranger")
	uassert.AbortsWithMessage(t, cur, "clickerwars: the match has not ended", func() {
		settle(cur, stranger, id)
	})

	wait(230) // to the end: 300 s in total
	has(t, GetMatchJSON(id), `"status":"ended"`)
	uassert.AbortsWithMessage(t, cur, "clickerwars: the match is not running", func() {
		build(cur, alice, id, rules.Prospector)
	})
	// The last gems mined by hand may still arrive for 10 seconds.
	uassert.AbortsWithMessage(t, cur, "clickerwars: the last mined gems may still arrive; settle in a few seconds", func() {
		settle(cur, stranger, id)
	})
	wait(10)
	uassert.AbortsWithMessage(t, cur, "clickerwars: the match is not running", func() {
		mine(cur, alice, id, 1_000)
	})

	settle(cur, stranger, id)
	js = GetMatchJSON(id)
	has(t, js, `"status":"settled"`)
	has(t, js, `"winner":0`)
	has(t, js, `"score":670000`) // 152.5 + 230 s × 2.25 g/s
	has(t, js, `"score":355000`) // 100 + 300 s × 0.85 g/s
	has(t, js, `"eloDelta":16`)
	has(t, js, `"eloDelta":-16`)

	aliceID, _ := players.PlayerIDOf(alice)
	bobID, _ := players.PlayerIDOf(bob)
	uassert.Equal(t, int64(1016), players.Elo(aliceID, 0))
	uassert.Equal(t, int64(984), players.Elo(bobID, 0))

	settle(cur, stranger, id) // a second call does nothing
	uassert.Equal(t, int64(1016), players.Elo(aliceID, 0))

	page := Render("match/" + "1")
	has(t, page, "Team 1 wins.")
	has(t, page, "+16")
}

func TestRevealMustMatchCommitment(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("rev_alice")
	bob := testutils.TestAddress("rev_bob")
	id := create(cur, alice, int(rules.Dwarf), "right")
	join(cur, bob, id, int(rules.Sprite), "other")

	uassert.AbortsWithMessage(t, cur, "clickerwars: race and salt do not match the commitment", func() {
		reveal(cur, alice, id, int(rules.Dwarf), "wrong")
	})
	uassert.AbortsWithMessage(t, cur, "clickerwars: race and salt do not match the commitment", func() {
		reveal(cur, alice, id, int(rules.Gnome), "right")
	})
	reveal(cur, alice, id, int(rules.Dwarf), "right")
	uassert.AbortsWithMessage(t, cur, "clickerwars: race already revealed", func() {
		reveal(cur, alice, id, int(rules.Dwarf), "right")
	})
}

func TestUnrevealedRaceDefaultsToGnome(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("def_alice")
	bob := testutils.TestAddress("def_bob")
	id := create(cur, alice, int(rules.Sprite), "a")
	join(cur, bob, id, int(rules.Goblin), "b")
	reveal(cur, alice, id, int(rules.Sprite), "a")

	wait(45) // reveal deadline
	has(t, GetMatchJSON(id), `"status":"starting"`)
	uassert.AbortsWithMessage(t, cur, "clickerwars: races are not being revealed", func() {
		reveal(cur, bob, id, int(rules.Goblin), "b")
	})

	wait(10)
	js := GetMatchJSON(id)
	has(t, js, `"status":"running"`)
	has(t, js, `"race":3`) // alice: Sprite
	has(t, js, `"race":0`) // bob: Gnome by default

	build(cur, bob, id, rules.Prospector) // the first action fixes the default race
	m := getMatch(id)
	uassert.True(t, m.seats[1].defaulted)
}

func TestLobbyExpiresAndLeave(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("lob_alice")
	bob := testutils.TestAddress("lob_bob")

	id := create(cur, alice, 0, "x")
	has(t, Render(""), "[Match #1](:match/1)")
	wait(300)
	has(t, GetMatchJSON(id), `"status":"cancelled"`)
	has(t, Render(""), "No open lobby.")
	uassert.AbortsWithMessage(t, cur, "clickerwars: this match is not open", func() {
		join(cur, bob, id, 0, "y")
	})

	other := create(cur, alice, 0, "x")
	leave(cur, alice, other)
	has(t, GetMatchJSON(other), `"status":"cancelled"`)
}

func TestActionGuards(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("grd_alice")
	bob := testutils.TestAddress("grd_bob")
	stranger := testutils.TestAddress("grd_stranger")

	id := create(cur, alice, 0, "a")
	uassert.AbortsWithMessage(t, cur, "clickerwars: already in this match", func() {
		join(cur, alice, id, 0, "a")
	})
	join(cur, bob, id, 0, "b")
	uassert.AbortsWithMessage(t, cur, "clickerwars: the match is not running", func() {
		build(cur, alice, id, rules.Prospector)
	})
	reveal(cur, alice, id, 0, "a")
	reveal(cur, bob, id, 0, "b")
	wait(10)

	uassert.AbortsWithMessage(t, cur, "clickerwars: the caller does not play in this match", func() {
		build(cur, stranger, id, rules.Prospector)
	})
	uassert.AbortsWithMessage(t, cur, "clickerwars: not enough gems", func() {
		build(cur, alice, id, rules.CrystalForge)
	})
	uassert.AbortsWithMessage(t, cur, "clickerwars: unknown building", func() {
		build(cur, alice, id, rules.Burrow)
	})
}

func TestUnrankedMatchKeepsRatings(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("unr_alice")
	bob := testutils.TestAddress("unr_bob")

	id := create(cur, alice, 0, "a")
	join(cur, bob, id, 0, "b")
	// Which players are ranked is decided by r/players and tested there; here
	// the match is made unranked directly, as a match with a guest would be.
	getMatch(id).ranked = false
	has(t, GetMatchJSON(id), `"ranked":false`)
	reveal(cur, alice, id, 0, "a")
	reveal(cur, bob, id, 0, "b")
	wait(320)
	settle(cur, alice, id)

	aliceID, _ := players.PlayerIDOf(alice)
	uassert.Equal(t, players.DefaultElo, players.Elo(aliceID, 0), "no rating change")
	js := GetMatchJSON(id)
	has(t, js, `"winner":-1`) // identical play: a draw
	has(t, js, `"eloDelta":0`)
}

func TestInvalidArguments(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("arg_alice")
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsWithMessage(t, cur, "clickerwars: unknown format", func() {
		CreateMatch(cross(cur), 9, 0, RaceCommitment(0, "a", alice))
	})
	uassert.AbortsWithMessage(t, cur, "clickerwars: unknown length", func() {
		CreateMatch(cross(cur), 0, 9, RaceCommitment(0, "a", alice))
	})
	uassert.AbortsWithMessage(t, cur, "clickerwars: a race commitment is 64 hex characters", func() {
		CreateMatch(cross(cur), 0, 0, "not-a-hash")
	})
	uassert.Equal(t, "# Match not found\n", Render("match/42"))
	uassert.Equal(t, "# Match not found\n", Render("match/[x](y)"))
}

func TestJSONStrings(t *testing.T) {
	uassert.Equal(t, `"a\"b\\c\u000a"`, jStr("a\"b\\c\n"))
	uassert.Equal(t, `{"k":[1,2]}`, jObj(jField("k", jArr([]string{"1", "2"}))))
}

func TestLists(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("list_alice")
	bob := testutils.TestAddress("list_bob")

	uassert.Equal(t, "[]", OpenMatchesJSON())
	first := create(cur, alice, 0, "a")
	second := create(cur, alice, 0, "b")
	open := OpenMatchesJSON()
	has(t, open, `{"id":1,"format":0,"length":0,"taken":1,"seats":2,"free":[0,1],`)
	has(t, open, `{"id":2,`)

	join(cur, bob, first, 0, "c")
	open = OpenMatchesJSON()
	uassert.Equal(t, -1, strings.Index(open, `"id":1,`), "a full match is no longer open")
	has(t, open, `"id":2,`)

	aliceID, _ := players.PlayerIDOf(alice)
	mine := PlayerMatchesJSON(aliceID)
	has(t, mine, `[{"id":2,"format":0,"length":0,"status":"lobby"},{"id":1,"format":0,"length":0,"status":"reveal"}]`)
	_ = second
	uassert.Equal(t, "[]", PlayerMatchesJSON(999_999))
}

func commitRace(cur realm, who address, id uint64, race int, salt string) {
	testing.SetRealm(testing.NewUserRealm(who))
	CommitRace(cross(cur), id, RaceCommitment(race, salt, who))
}

func TestRaceCanChangeInTheLobby(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("chg_alice")
	bob := testutils.TestAddress("chg_bob")
	stranger := testutils.TestAddress("chg_stranger")

	id := create(cur, alice, int(rules.Gnome), "first")
	commitRace(cur, alice, id, int(rules.Goblin), "second")
	commitRace(cur, alice, id, int(rules.Dwarf), "third") // as often as she likes
	uassert.AbortsWithMessage(t, cur, "clickerwars: the caller does not play in this match", func() {
		commitRace(cur, stranger, id, 0, "x")
	})

	join(cur, bob, id, int(rules.Sprite), "b") // the lobby is full: races lock
	uassert.AbortsWithMessage(t, cur, "clickerwars: races are locked once the lobby is full", func() {
		commitRace(cur, alice, id, int(rules.Gnome), "fourth")
	})

	// Only the last commitment counts.
	uassert.AbortsWithMessage(t, cur, "clickerwars: race and salt do not match the commitment", func() {
		reveal(cur, alice, id, int(rules.Gnome), "first")
	})
	reveal(cur, alice, id, int(rules.Dwarf), "third")
	has(t, GetMatchJSON(id), `"race":2`)
}

func TestBotFacingValues(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("bot_alice")
	bob := testutils.TestAddress("bot_bob")
	id := create(cur, alice, int(rules.Gnome), "a")
	join(cur, bob, id, int(rules.Goblin), "b")
	reveal(cur, alice, id, int(rules.Gnome), "a")
	reveal(cur, bob, id, int(rules.Goblin), "b")
	wait(10)

	js := GetMatchJSON(id)
	has(t, js, `"ratsDuration":45,"hideDuration":20,"raidShieldDuration":30`)
	has(t, js, `"buildingGain":[0,1250,6250,37500,0]`) // Gnome: buildings +25 %
	has(t, js, `"buildingGain":[0,850,4250,25500,0]`)  // Goblin: production -15 %
	has(t, js, `"attackTravel":[20,25]`)
	has(t, js, `"attackTravel":[14,17]`) // Goblin Raiders travel 30 % faster
	has(t, js, `"protection":0`)

	build(cur, alice, id, rules.Strongbox)
	has(t, GetMatchJSON(id), `"protection":3000`)
}

func TestPendingSettlements(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("pend_alice")
	bob := testutils.TestAddress("pend_bob")
	id := duel(cur, alice, bob, rules.Gnome, rules.Gnome)
	uassert.Equal(t, "[]", PendingSettlementsJSON())
	wait(300)
	uassert.Equal(t, "[]", PendingSettlementsJSON(), "the last mined gems may still arrive")
	wait(10)
	uassert.Equal(t, "[1]", PendingSettlementsJSON())
	settle(cur, alice, id)
	uassert.Equal(t, "[]", PendingSettlementsJSON())
}

func TestMineAndUpgrades(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("clk_alice")
	bob := testutils.TestAddress("clk_bob")
	id := duel(cur, alice, bob, rules.Sprite, rules.Dwarf)

	uassert.AbortsWithMessage(t, cur, "clickerwars: mine at least one milli-gem", func() {
		mine(cur, alice, id, 0)
	})
	uassert.Equal(t, int64(0), mine(cur, alice, id, 3_000), "no clicking time in hand at the start")

	wait(10)                                                    // 10 s of clicking in hand
	uassert.Equal(t, int64(4_500), mine(cur, alice, id, 4_500)) // 3 clicks of 1.5 gems (Sprite)
	uassert.Equal(t, int64(7_000), mine(cur, bob, id, 7_000))   // 10 clicks of 0.7 gem (Dwarf)
	js := GetMatchJSON(id)
	has(t, js, `"stock":114500`) // alice: 100 + 10 s × 1 + 4.5
	has(t, js, `"stock":117000`) // bob: 100 + 10 s × 1 + 7
	has(t, js, `"clickGain":1500`)
	has(t, js, `"maxClicksPerSecond":3,"mineWindow":60,"mineGrace":10`)
	has(t, js, `"minedAt":`+strconv.FormatInt(now(), 10)+`,"mineBank":9000`) // alice used 1 s of 10
	hasNot(t, js, "click"+"Tokens")
	uassert.Equal(t, int64(40_500), mine(cur, alice, id, 1_000_000), "the 9 s left: 27 clicks of 1.5 gems")
	uassert.Equal(t, int64(0), mine(cur, alice, id, 1_000), "nothing left in hand")

	upgrade(cur, alice, id, rules.Pickaxe) // 50 gems
	js = GetMatchJSON(id)
	has(t, js, `"stock":105000`) // 114.5 + 40.5 − 50
	has(t, js, `"upgrades":[1,0]`)
	has(t, js, `"upgradeCost":[80000,300000]`)
	has(t, js, `"clickGain":3000`)             // (1 + 1) × 1.5
	has(t, js, `"clickGainAfter":[4500,3150]`) // one more Pickaxe, or a first Instinct

	wait(5) // 5 s in hand, a click now worth 3 gems
	uassert.Equal(t, int64(45_000), mine(cur, alice, id, 100_000), "no more than clicking could mine")
	has(t, GetMatchJSON(id), `"stock":155000`) // 105 + 5 s × 1 + 45

	testing.SetRealm(testing.NewUserRealm(alice))
	Hide(cross(cur), id)
	uassert.AbortsWithMessage(t, cur, "clickerwars: a hidden player cannot spend", func() {
		upgrade(cur, alice, id, rules.Pickaxe)
	})
	wait(5)
	uassert.Equal(t, int64(1_000), mine(cur, alice, id, 1_000), "a hidden player can mine")
	uassert.AbortsWithMessage(t, cur, "clickerwars: unknown upgrade", func() {
		upgrade(cur, alice, id, rules.NumUpgrades)
	})

	wait(100) // the bank holds a minute at most
	uassert.Equal(t, int64(540_000), mine(cur, alice, id, 1_000_000))
}

func TestLastSaveAfterTheEnd(cur realm, t *testing.T) {
	setup(cur)
	alice := testutils.TestAddress("grace_alice")
	bob := testutils.TestAddress("grace_bob")
	id := duel(cur, alice, bob, rules.Gnome, rules.Gnome)
	wait(270)
	uassert.Equal(t, int64(30_000), mine(cur, alice, id, 30_000))
	wait(30) // the match ends: 300 s
	has(t, GetMatchJSON(id), `"status":"ended","now"`)
	has(t, GetMatchJSON(id), `"mineGrace":10`)
	wait(5) // 5 s after the end, the clicks until the end still count
	// The bank kept 50 s after the first save, and filled for 30 s until the
	// end (not after): a minute at most.
	uassert.Equal(t, int64(180_000), mine(cur, alice, id, 1_000_000), "clicking until the end, not after")
	uassert.Equal(t, int64(0), mine(cur, alice, id, 1_000), "nothing more to credit")
	wait(5)
	settle(cur, bob, id)
	has(t, GetMatchJSON(id), `"score":610000`) // 100 + 300 s × 1 + 30 + 180
}
