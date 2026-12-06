package game

import (
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	"gno.land/p/nym-kingofthemine042/packed/v1"
	"gno.land/r/nym-kingofthemine042/players"
)

// In gno test, r/players has no admin (its init has no deployer), so no
// test can name a server key there: setup names serverAddr through
// serverKey. Most tests call record, the part of RecordMatch after the check
// of the caller; TestOnlyTheServerRecords goes through RecordMatch.

var serverAddr = testutils.TestAddress("server")

func setup() {
	recent = nil
	recentNext = 0
	recorded = packed.Map{}
	resultCount = 0
	profiles = packed.Map{}
	boards = [numBoards]packed.Map{}
	serverKey = func() address { return serverAddr }
}

// reach sets the experience of the player holding addr, who must have
// played, and their place in the level ranking.
func reach(addr address, xp int64) {
	id, _ := players.PlayerIDOf(addr)
	p := profileOf(id)
	from := p.xp
	p.xp = xp
	move(&p, id, levelBoard, from, xp)
	saveProfile(id, p)
}

// seat is a seat of RecordMatch that gains no experience.
func seat(addr address, team, race int, score, produced int64) string {
	return seatXP(addr, team, race, score, produced, 0)
}

// seatXP is a seat of RecordMatch that gains xp, as the game server counted it.
func seatXP(addr address, team, race int, score, produced, xp int64) string {
	return seatOf(addr.String(), team, race, score, produced, xp)
}

// offSeat is the seat of a guest or a bot, kind "guest" or "bot".
func offSeat(kind string, team, race int, score, produced, xp int64) string {
	return seatOf(kind, team, race, score, produced, xp)
}

func seatOf(player string, team, race int, score, produced, xp int64) string {
	return fld(player) + fld(strconv.Itoa(team)) + fld(strconv.Itoa(race)) +
		fld(strconv.FormatInt(score, 10)) + fld(strconv.FormatInt(produced, 10)) + fld(strconv.FormatInt(xp, 10))
}

// fld writes a field of the seats: its length as '0' plus the length, then the value.
func fld(v string) string {
	return string([]byte{byte('0' + len(v))}) + v
}

func has(t *testing.T, s, fragment string) {
	if !strings.Contains(s, fragment) {
		t.Errorf("missing %q in %s", fragment, s)
	}
}

func TestRecordRankedDuel(cur realm, t *testing.T) {
	setup()
	alice := testutils.TestAddress("res_alice") // wallets: unmarked, so ranked
	bob := testutils.TestAddress("res_bob")

	// A first match, a draw: both players are new, at level 1, so it is not ranked.
	record(cross(cur), 6, 0, 0, -1, -1, 1_000_000, 1_000_180, seat(alice, 0, 0, 1, 1)+seat(bob, 1, 1, 1, 1), "")
	has(t, ResultJSON(6), `"ranked":false`)
	reach(alice, 500) // level 5: ranked matches open
	reach(bob, 500)

	record(cross(cur), 7, 0, 0, 0, -1, 1_000_060, 1_000_240, seatXP(alice, 0, 0, 670_000, 670_000, 160)+seatXP(bob, 1, 1, 355_000, 355_000, 40), "")

	js := ResultJSON(7)
	has(t, js, `{"id":7,"format":0,"length":0,"startAt":1000060,"endedAt":1000240,`)
	has(t, js, `"winner":0,"surrenderTeam":-1,"ranked":true`)
	// The experience is the game server's count, as it came with the seat.
	has(t, js, `"kind":"player","name":"","team":0,"race":0,"score":670000,"produced":670000,"eloDelta":16,"xp":160}`)
	has(t, js, `"eloDelta":-16,"xp":40}`)

	aliceID, _ := players.PlayerIDOf(alice)
	bobID, _ := players.PlayerIDOf(bob)
	uassert.Equal(t, int64(1016), players.Elo(aliceID, 0))
	uassert.Equal(t, int64(984), players.Elo(bobID, 0))
	uassert.Equal(t, int64(2), ResultCount())

	uassert.AbortsWithMessage(t, cur, "game: match already recorded", func() {
		record(cross(cur), 7, 0, 0, 0, -1, 1_000_060, 1_000_240, seat(alice, 0, 0, 1, 1)+seat(bob, 1, 1, 0, 0), "")
	})
	uassert.Equal(t, int64(1016), players.Elo(aliceID, 0), "a second record changes nothing")

	home := Render("")
	has(t, home, "[Match #7](:match/7) 1v1 · 3 min — Player #"+strconv.FormatUint(aliceID, 10)+" won")
	page := Render("match/7")
	has(t, page, "1v1 · 3 min · ranked")
	has(t, page, "| 670.0 | 670.0 | +16 | +160 |")
	has(t, page, "Gem Slimes")
	bobPage := Render("player/" + strconv.FormatUint(bobID, 10))
	has(t, bobPage, "Rating: 984 in 1v1, 1000 in 2v2")
	has(t, bobPage, "**Level 5** — 40 / 250 XP to the next level\n\n▰▱▱▱▱▱▱▱▱▱\n\n")
	has(t, bobPage, "<gno-columns>\n\n![](data:image/svg+xml;base64,")
	has(t, page, "**Team 1 · winner**\n\n![](data:image/svg+xml;base64,")
	has(t, home, `<gno-button href="/r/nym-kingofthemine042/players$help&func=SetName" label="Choose your name" />`)
	has(t, home, "[Silver Golem](/r/nym-kingofthemine042/game/v1$help&func=SetAvatar&avatar=11) (25)")
	has(t, home, "2 matches on record · 2 ranked players")
	has(t, PlayerResultsJSON(bobID), `[{"id":7,"format":0,"length":0,"won":false,"draw":false,"ranked":true,"eloDelta":-16,"xp":40},{"id":6,`)
	has(t, ProfileJSON(aliceID), `"xp":660,"level":5,"levelXp":160,"nextLevelXp":250,"title":"","frame":""}`)
}

func TestOnlyTheServerRecords(cur realm, t *testing.T) {
	setup()
	alice := testutils.TestAddress("only_alice")
	bob := testutils.TestAddress("only_bob")
	duel := seat(alice, 0, 0, 1, 1) + seat(bob, 1, 0, 0, 0)

	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsWithMessage(t, cur, "game: only the game server records results", func() {
		RecordMatch(cross(cur), 1, 0, 0, 0, -1, 1, 10, duel, "")
	})
	// A realm the server's transaction passes through is not the server.
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/attacker/relay"))
	uassert.AbortsWithMessage(t, cur, "game: only the game server records results", func() {
		RecordMatch(cross(cur), 1, 0, 0, 0, -1, 1, 10, duel, "")
	})
	uassert.Equal(t, int64(0), ResultCount())

	testing.SetRealm(testing.NewUserRealm(serverAddr))
	RecordMatch(cross(cur), 1, 0, 0, 0, -1, 1, 10, duel, "")
	has(t, ResultJSON(1), `"winner":0,"surrenderTeam":-1,"ranked":false,`)
	uassert.Equal(t, int64(1), ResultCount())
	uassert.AbortsWithMessage(t, cur, "game: match already recorded", func() {
		RecordMatch(cross(cur), 1, 0, 0, 0, -1, 1, 10, duel, "")
	})

	// While r/players names no server key, nobody records.
	serverKey = func() address { return players.Server() }
	uassert.Equal(t, address(""), players.Server())
	uassert.AbortsWithMessage(t, cur, "game: only the game server records results", func() {
		RecordMatch(cross(cur), 2, 0, 0, 0, -1, 1, 10, duel, "")
	})
	uassert.Equal(t, int64(1), ResultCount())
}

func TestDraw(cur realm, t *testing.T) {
	setup()
	alice := testutils.TestAddress("draw_alice")
	bob := testutils.TestAddress("draw_bob")
	record(cross(cur), 2, 0, 1, -1, -1, 10, 50, seatXP(alice, 0, 2, 100_000, 90_000, 6)+seatXP(bob, 1, 3, 100_000, 90_000, 6), "")
	has(t, ResultJSON(2), `"length":1,`)
	has(t, ResultJSON(2), `"eloDelta":0,"xp":6}`)
	has(t, Render("match/2"), "**Draw**")
	has(t, Render("match/2"), "1v1 · 5 min\n") // level 1 players: not ranked
}

func TestSurrenderAndTeams(cur realm, t *testing.T) {
	setup()
	a1, a2 := testutils.TestAddress("team_a1"), testutils.TestAddress("team_a2")
	b1, b2 := testutils.TestAddress("team_b1"), testutils.TestAddress("team_b2")
	seats := seat(a1, 0, 0, 10, 10) + seat(a2, 0, 0, 10, 10) + seat(b1, 1, 0, 99, 99) + seat(b2, 1, 0, 99, 99)

	uassert.AbortsWithMessage(t, cur, "game: the team that surrendered loses", func() {
		record(cross(cur), 3, 1, 0, 1, 1, 10, 50, seats, "")
	})
	record(cross(cur), 3, 1, 0, 0, 1, 10, 50, seats, "") // team 2 led, but gave up
	has(t, Render("match/3"), "won: team 2 surrendered")
	has(t, ResultJSON(3), `"format":1,`)
}

func TestProof(cur realm, t *testing.T) {
	setup()
	alice := testutils.TestAddress("proof_alice")
	bob := testutils.TestAddress("proof_bob")
	duel := seat(alice, 0, 0, 2, 2) + seat(bob, 1, 0, 1, 1)
	proof := "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
	record(cross(cur), 40, 0, 0, 0, -1, 10, 50, duel, proof)
	has(t, ResultJSON(40), `"proof":"`+proof+`"`)
	has(t, Render("match/40"), "Proof: `"+proof+"`")
	uassert.AbortsWithMessage(t, cur, "game: a proof is 64 hexadecimal digits", func() {
		record(cross(cur), 41, 0, 0, 0, -1, 10, 50, duel, "not-a-proof")
	})
}

func TestInvalidResults(cur realm, t *testing.T) {
	setup()
	alice := testutils.TestAddress("bad_alice")
	bob := testutils.TestAddress("bad_bob")
	duel := seat(alice, 0, 0, 1, 1) + seat(bob, 1, 0, 0, 0)
	cases := []struct {
		message string
		call    func()
	}{
		{"game: unknown match", func() { record(cross(cur), 0, 0, 0, 0, -1, 10, 50, duel, "") }},
		{"game: unknown format", func() { record(cross(cur), 4, 2, 0, 0, -1, 10, 50, duel, "") }},
		{"game: unknown length", func() { record(cross(cur), 4, 0, 3, 0, -1, 10, 50, duel, "") }},
		{"game: a team is 0, 1 or -1", func() { record(cross(cur), 4, 0, 0, 2, -1, 10, 50, duel, "") }},
		{"game: invalid start or end time", func() { record(cross(cur), 4, 0, 0, 0, -1, 10, 0, duel, "") }},
		{"game: invalid start or end time", func() { record(cross(cur), 4, 0, 0, 0, -1, 0, 50, duel, "") }},
		{"game: invalid start or end time", func() { record(cross(cur), 4, 0, 0, 0, -1, 10, 191, duel, "") }}, // 181 s in 3 minutes
		{"game: wrong number of seats for this format", func() { record(cross(cur), 4, 1, 0, 0, -1, 10, 50, duel, "") }},
		{"game: the teams must have the same size", func() {
			record(cross(cur), 4, 0, 0, 0, -1, 10, 50, seat(alice, 0, 0, 1, 1)+seat(bob, 0, 0, 0, 0), "")
		}},
		{"game: a field of the seats is cut short", func() { record(cross(cur), 4, 0, 0, 0, -1, 10, 50, "x;y", "") }},
		{"game: wrong number of seats for this format", func() {
			record(cross(cur), 4, 0, 0, 0, -1, 10, 50, seat(alice, 0, 0, 1, 1), "")
		}},
		{"game: wrong number of seats for this format", func() {
			record(cross(cur), 4, 0, 0, 0, -1, 10, 50, duel+fld("x"), "")
		}},
		{`game: invalid seat value "-5"`, func() {
			record(cross(cur), 4, 0, 0, 0, -1, 10, 50, seatXP(alice, 0, 0, 1, 1, -5)+seat(bob, 1, 0, 0, 0), "")
		}},
		{`game: invalid seat value "1000000001"`, func() {
			record(cross(cur), 4, 0, 0, 0, -1, 10, 50, seatXP(alice, 0, 0, 1, 1, maxSeatXP+1)+seat(bob, 1, 0, 0, 0), "")
		}},
		{"game: invalid address", func() {
			record(cross(cur), 4, 0, 0, 0, -1, 10, 50, offSeat("nope", 0, 0, 1, 1, 0)+seat(bob, 1, 0, 0, 0), "")
		}},
		{"game: a result needs a player on chain", func() {
			record(cross(cur), 4, 0, 0, 0, -1, 10, 50, offSeat("guest", 0, 0, 1, 1, 0)+offSeat("bot", 1, 0, 0, 0, 0), "")
		}},
		{`game: invalid seat value "9"`, func() {
			record(cross(cur), 4, 0, 0, 0, -1, 10, 50, seat(alice, 0, 9, 1, 1)+seat(bob, 1, 0, 0, 0), "")
		}},
		{`game: invalid seat value "-1"`, func() {
			record(cross(cur), 4, 0, 0, 0, -1, 10, 50, seat(alice, 0, 0, -1, 1)+seat(bob, 1, 0, 0, 0), "")
		}},
		{"game: a player holds two seats", func() {
			record(cross(cur), 4, 0, 0, 0, -1, 10, 50, seat(alice, 0, 0, 1, 1)+seat(alice, 1, 0, 0, 0), "")
		}},
	}
	for _, c := range cases {
		uassert.AbortsWithMessage(t, cur, c.message, c.call)
	}
	uassert.Equal(t, int64(0), ResultCount())
}

// The game server counts the experience of each seat; the realm adds it up.
func TestExperience(cur realm, t *testing.T) {
	setup()
	alice := testutils.TestAddress("xp_alice")
	bob := testutils.TestAddress("xp_bob")
	record(cross(cur), 10, 0, 0, 0, -1, 1_000_000, 1_000_180, seatXP(alice, 0, 0, 2, 2, 160)+seatXP(bob, 1, 0, 1, 1, 40), "")
	has(t, ResultJSON(10), `"xp":160}`)
	has(t, ResultJSON(10), `"xp":40}`)
	// Carried experience, from a guest who signed in, comes with a seat too.
	record(cross(cur), 11, 0, 2, 0, -1, 1_001_000, 1_001_900, seatXP(alice, 0, 0, 2, 2, 761)+seatXP(bob, 1, 0, 1, 1, 0), "")

	aliceID, _ := players.PlayerIDOf(alice)
	has(t, ProfileJSON(aliceID), `"xp":921,"level":6,"levelXp":171,"nextLevelXp":300,`)
	has(t, Render("player/"+strconv.FormatUint(aliceID, 10)), "**Level 6** — 171 / 300 XP to the next level")
	has(t, ProfileJSON(999_999), `"xp":0,"level":1,"levelXp":0,"nextLevelXp":50,"title":"","frame":""}`)
}

// A guest or a bot stays off chain: its seat names its kind, and it gains
// nothing here; the match is never ranked.
func TestGuestsAndBotsStayOffChain(cur realm, t *testing.T) {
	setup()
	alice := testutils.TestAddress("off_alice")
	before := players.PlayerCount()
	record(cross(cur), 60, 0, 0, 1, -1, 1_000_000, 1_000_180, seatXP(alice, 0, 0, 2, 2, 600)+offSeat("bot", 1, 2, 9, 9, 500), "")
	uassert.Equal(t, before+1, players.PlayerCount(), "only alice is on chain")
	js := ResultJSON(60)
	has(t, js, `"ranked":false`)
	has(t, js, `{"playerId":0,"kind":"bot","name":"","team":1,"race":2,"score":9,"produced":9,"eloDelta":0,"xp":0}`)
	has(t, Render("match/60"), "**a bot won**")
	has(t, Render("match/60"), "| a bot | 2 | Rock Golems |")

	// Alice is at level 5 now, but a guest is never ranked.
	record(cross(cur), 61, 0, 0, 0, -1, 1_001_000, 1_001_180, seatXP(alice, 0, 0, 2, 2, 60)+offSeat("guest", 1, 1, 1, 1, 0), "")
	has(t, ResultJSON(61), `"ranked":false`)
	has(t, ResultJSON(61), `"kind":"guest"`)
	aliceID, _ := players.PlayerIDOf(alice)
	has(t, ProfileJSON(aliceID), `"xp":660,`)
	has(t, PlayerResultsJSON(aliceID), `[{"id":61,"format":0,"length":0,"won":true,`)
	uassert.Equal(t, int64(1000), players.Elo(aliceID, 0))
}

// The experience a guest gained before signing in comes once, before their
// first result on chain.
// A loser who detaches their key during the match does not escape: the
// game server names the player it noted when the lobby filled.
func TestSeatOfANotedPlayer(cur realm, t *testing.T) {
	setup()
	alice := testutils.TestAddress("noted_alice")
	bob := testutils.TestAddress("noted_bob")
	record(cross(cur), 80, 0, 0, 0, -1, 1_000_000, 1_000_180, seatXP(alice, 0, 0, 2, 2, 600)+seatXP(bob, 1, 0, 1, 1, 600), "")
	bobID, _ := players.PlayerIDOf(bob)
	// Bob's key left his player; the server names the player.
	record(cross(cur), 81, 0, 0, 0, -1, 1_001_000, 1_001_180, seatXP(alice, 0, 0, 2, 2, 60)+offSeat("#"+strconv.FormatUint(bobID, 10), 1, 0, 1, 1, 40), "")
	has(t, ResultJSON(81), `"ranked":true`)
	has(t, ResultJSON(81), `{"playerId":`+strconv.FormatUint(bobID, 10)+`,"kind":"player",`)
	uassert.Equal(t, int64(984), players.Elo(bobID, 0))
	has(t, ProfileJSON(bobID), `"xp":640,`)
	uassert.AbortsWithMessage(t, cur, "game: unknown player", func() {
		record(cross(cur), 82, 0, 0, 0, -1, 1_002_000, 1_002_180, seat(alice, 0, 0, 2, 2)+offSeat("#999999", 1, 0, 1, 1, 0), "")
	})
	uassert.AbortsWithMessage(t, cur, `game: invalid seat value "x"`, func() {
		record(cross(cur), 82, 0, 0, 0, -1, 1_002_000, 1_002_180, seat(alice, 0, 0, 2, 2)+offSeat("#x", 1, 0, 1, 1, 0), "")
	})
}

func TestCarryXP(cur realm, t *testing.T) {
	setup()
	ana := testutils.TestAddress("carry_ana") // a wallet: ranked
	carry(cross(cur), ana, 620)
	anaID, _ := players.PlayerIDOf(ana)
	has(t, ProfileJSON(anaID), `"xp":620,"level":5,`)
	has(t, RankingJSON(2, 0, 10), `"total":1,"players":[{"rank":1,"playerId":`+strconv.FormatUint(anaID, 10)+`,`)
	record(cross(cur), 70, 0, 0, 0, -1, 1_000_000, 1_000_180, seatXP(ana, 0, 0, 2, 2, 60)+offSeat("bot", 1, 0, 1, 1, 0), "")
	has(t, ProfileJSON(anaID), `"xp":680,`)
	has(t, RankingJSON(2, 0, 10), `"total":1,`)
	uassert.AbortsWithMessage(t, cur, "game: invalid experience", func() { carry(cross(cur), ana, 0) })
	testing.SetRealm(testing.NewUserRealm(ana))
	uassert.AbortsWithMessage(t, cur, "game: only the game server carries experience", func() { CarryXP(cross(cur), ana, 10) })
	testing.SetRealm(testing.NewUserRealm(serverAddr))
	CarryXP(cross(cur), ana, 10)
	has(t, ProfileJSON(anaID), `"xp":690,`)
	uassert.AbortsWithMessage(t, cur, "game: invalid address", func() { CarryXP(cross(cur), "nope", 10) })
}

func TestLevels(t *testing.T) {
	cases := []struct{ xp, level, into, next int64 }{
		{0, 1, 0, 50}, {49, 1, 49, 50}, {50, 2, 0, 100}, {150, 3, 0, 150}, {500, 5, 0, 250},
		{2249, 9, 449, 450}, {2250, 10, 0, 500}, {2749, 10, 499, 500}, {2750, 11, 0, 500},
		{2250 + 500*90, 100, 0, 500}, {2250 + 500*990 + 7, 1000, 7, 500},
	}
	for _, c := range cases {
		level, into, next := progress(c.xp)
		uassert.Equal(t, c.level, level, "level for "+strconv.FormatInt(c.xp, 10))
		uassert.Equal(t, c.into, into, "into for "+strconv.FormatInt(c.xp, 10))
		uassert.Equal(t, c.next, next, "next for "+strconv.FormatInt(c.xp, 10))
	}
	uassert.Equal(t, "", titleOf(9))
	uassert.Equal(t, "Tunneler", titleOf(10))
	uassert.Equal(t, "Gem Hunter", titleOf(25))
	uassert.Equal(t, "Gem Baron", titleOf(50))
	uassert.Equal(t, "Mountain King", titleOf(1000))
	uassert.Equal(t, "", frameOf(9))
	uassert.Equal(t, "bronze", frameOf(10))
	uassert.Equal(t, "silver", frameOf(25))
	uassert.Equal(t, "gold", frameOf(50))
	uassert.Equal(t, "crystal", frameOf(100))
}

func TestRanking(cur realm, t *testing.T) {
	setup()
	alice, bob, carol := testutils.TestAddress("rank_alice"), testutils.TestAddress("rank_bob"), testutils.TestAddress("rank_carol")
	duel := func(id uint64, winner, loser address, at, winXP, loseXP int64) {
		record(cross(cur), id, 0, 0, 0, -1, at, at+180, seatXP(winner, 0, 1, 2, 2, winXP)+seatXP(loser, 1, 2, 1, 1, loseXP), "")
	}
	idOf := func(a address) uint64 {
		id, _ := players.PlayerIDOf(a)
		return id
	}
	str := func(a address) string { return strconv.FormatUint(idOf(a), 10) }

	// At level 1 the match is not ranked: the level ranking takes both players, the ratings nobody.
	duel(20, alice, bob, 1_000_000, 160, 40)
	uassert.Equal(t, `{"board":0,"total":0,"players":[]}`, RankingJSON(0, 0, 10))
	has(t, RankingJSON(2, 0, 10), `"total":2,"players":[{"rank":1,"playerId":`+str(alice)+`,`)
	has(t, RankingJSON(2, 0, 10), `"xp":160,"level":3,"levelXp":10,"nextLevelXp":150,"title":"","frame":"","avatar":-1,"race":1,"matches":1,"wins":1},{"rank":2,"playerId":`+str(bob)+`,`)
	has(t, RankingJSON(2, 0, 10), `"ratings":[1000,1000],"xp":40,"level":1,"levelXp":40,"nextLevelXp":50,"title":"","frame":"","avatar":-1,"race":2,"matches":1,"wins":0}]}`)

	duel(21, carol, bob, 1_001_000, 160, 40)
	reach(alice, 500)
	reach(bob, 500)
	reach(carol, 500)
	// Level 5 for everyone: ranked matches.
	duel(22, alice, bob, 1_002_000, 60, 40)   // alice 560 XP, bob 540
	duel(23, carol, alice, 1_003_000, 60, 40) // carol 560 XP, alice 600
	uassert.Equal(t, int64(984), players.Elo(idOf(bob), 0))

	// 1v1 rating: carol won her only ranked match, alice won one and lost one, bob lost.
	has(t, CardJSON(idOf(carol)), `{"ranks":[1,0,2],"ranked":true,"since":`)
	has(t, CardJSON(idOf(carol)), `,"playerId":`+str(carol)+`,`)
	has(t, CardJSON(idOf(alice)), `{"ranks":[2,0,1],`)
	has(t, CardJSON(idOf(bob)), `{"ranks":[3,0,3],`)
	has(t, RankingJSON(0, 1, 1), `{"board":0,"total":3,"players":[{"rank":2,"playerId":`+str(alice)+`,`)
	uassert.Equal(t, `{"board":1,"total":0,"players":[]}`, RankingJSON(1, 0, 10))
	uassert.Equal(t, `{"ranks":[0,0,0],"ranked":false,"since":0,"playerId":999999,"name":"","ratings":[1000,1000],"xp":0,"level":1,"levelXp":0,"nextLevelXp":50,"title":"","frame":"","avatar":-1,"race":-1,"matches":0,"wins":0}`, CardJSON(999_999))
	uassert.PanicsWithMessage(t, cur, "game: unknown ranking", func() { RankingJSON(3, 0, 1) })

	page := Render("ranking")
	has(t, page, "## 1v1 rating\n\n<gno-columns>\n\n![](data:image/svg+xml;base64,")
	has(t, page, "**1.** [Player #"+str(carol)+"](:player/"+str(carol)+")\n\n1017 rating\n\n<gno-columns-sep>")
	has(t, page, "| # | Player | Rating | Level |\n|---|---|---|---|\n| 1 | [Player #"+str(carol)+"](:player/"+str(carol)+") | ")
	has(t, page, "## 2v2 rating\n\nNobody yet.")
	has(t, page, "| 1 | [Player #"+str(alice)+"](:player/"+str(alice)+") | 5 | 600 |")
	has(t, Render(""), `<gno-button href="/r/nym-kingofthemine042/game/v1:ranking" label="See the ranking" />`)
}

func TestAvatars(cur realm, t *testing.T) {
	setup()
	ana := testutils.TestAddress("avatar_ana")
	ben := testutils.TestAddress("avatar_ben")
	record(cross(cur), 30, 0, 0, 0, -1, 1_000_000, 1_000_180, seatXP(ana, 0, 3, 2, 2, 160)+seat(ben, 1, 0, 1, 1), "")
	anaID, _ := players.PlayerIDOf(ana)
	has(t, CardJSON(anaID), `"level":3,`)
	has(t, CardJSON(anaID), `"avatar":-1,"race":3,"matches":1,"wins":1}`)

	testing.SetRealm(testing.NewUserRealm(ana))
	SetAvatar(cross(cur), 5) // the Engineer needs level 2; ana is at level 3
	has(t, CardJSON(anaID), `"avatar":5,`)
	uassert.AbortsWithMessage(t, cur, "game: reach level 5 for this avatar", func() { SetAvatar(cross(cur), 3) })
	uassert.AbortsWithMessage(t, cur, "game: unknown avatar", func() { SetAvatar(cross(cur), numAvatars) })
	has(t, Render("player/"+strconv.FormatUint(anaID, 10)), "Avatar: Engineer\n\nMatches: 1, wins: 1\n\n")

	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("avatar_nobody")))
	uassert.AbortsWithMessage(t, cur, "game: sign in to choose an avatar", func() { SetAvatar(cross(cur), 0) })
}

func TestRenderPaths(cur realm, t *testing.T) {
	setup()
	has(t, Render(""), "No match yet.")
	uassert.Equal(t, "# Match not found\n", Render("match/42"))
	uassert.Equal(t, "# Match not found\n", Render("match/[x](y)"))
	uassert.Equal(t, "# Player not found\n", Render("player/999999"))
	uassert.Equal(t, "[]", PlayerResultsJSON(999_999))
	uassert.PanicsWithMessage(t, cur, "game: unknown match", func() { ResultJSON(42) })
}

// The realm keeps the last results, one bit per match recorded, and the last
// matches of each player: a match adds nothing once those are full.
func TestKeptResults(cur realm, t *testing.T) {
	setup()
	alice := testutils.TestAddress("kept_alice")
	bob := testutils.TestAddress("kept_bob")
	for id := uint64(1); id <= recentKept+5; id++ {
		start := int64(2_000_000 + id*1000)
		record(cross(cur), id, 0, 0, int(id%2), -1, start, start+180, seat(alice, 0, 0, 10, 10)+seat(bob, 1, 1, 9, 9), strings.Repeat("a", 64))
	}
	uassert.Equal(t, int64(recentKept+5), ResultCount())
	uassert.Equal(t, recentKept, len(recent))
	has(t, ResultJSON(recentKept+5), `"id":25,`)
	has(t, ResultJSON(6), `"id":6,`)
	uassert.PanicsWithMessage(t, cur, "game: only the last 20 results are kept; see the MatchRecorded event of this match", func() {
		ResultJSON(5)
	})
	uassert.PanicsWithMessage(t, cur, "game: unknown match", func() {
		ResultJSON(999)
	})
	// A match that left the last results is still known: never recorded twice.
	uassert.AbortsWithMessage(t, cur, "game: match already recorded", func() {
		record(cross(cur), 5, 0, 0, 0, -1, 2_005_000, 2_005_180, seat(alice, 0, 0, 1, 1)+seat(bob, 1, 1, 0, 0), "")
	})
	has(t, Render("match/5"), "is in the MatchRecorded event")
	has(t, Render("match/25"), "# Match #25")
	home := Render("")
	uassert.True(t, strings.Index(home, "Match #25") < strings.Index(home, "Match #24"), "the newest first")
	uassert.False(t, strings.Contains(home, "[Match #5]"), "only the kept results on the home page")

	aliceID, _ := players.PlayerIDOf(alice)
	last := profileOf(aliceID).lastMatches()
	uassert.Equal(t, lastKept, len(last))
	uassert.Equal(t, uint64(25), last[0].id)
	uassert.Equal(t, -1, last[0].outcome) // match 25: team 25 % 2 = 1 won, alice is in team 0
	has(t, Render("player/"+strconv.FormatUint(aliceID, 10)), "[Match #25](:match/25) 1v1 · 3 min — ")
	uassert.Equal(t, 0, profileOf(aliceID).race-1)
}

func TestEncodeResult(t *testing.T) {
	r := &result{id: 9, format: 1, length: 2, startAt: 10, endedAt: 900, recordedAt: 950, winner: -1, surrenderTeam: -1, ranked: true, proof: strings.Repeat("b", 64),
		players: []resultPlayer{{playerID: 3, team: 0, race: 2, score: 1_500, produced: 2_000, eloDelta: -4, xp: 210}, {kind: botSeat, team: 1, race: 3, score: 1_500, produced: 1_900}}}
	enc := encodeResult(r)
	uassert.Equal(t, "9|1|2|10|900|950|-1|-1|1|"+strings.Repeat("b", 64)+"|3,0,2,1500,2000,-4,210;bot,1,3,1500,1900,0,0", enc)
	uassert.Equal(t, enc, encodeResult(decodeResult(enc)))
}

// A profile and its last matches are read at the offsets their widths give.
func TestProfileWidths(t *testing.T) {
	r := &result{id: 123_456_789_012, format: 1, length: 2, winner: 0, ranked: true}
	p := profile{xp: 999_999_999_999, matches: 12_345_678, wins: 7, avatar: numAvatars, race: numRaces}
	p.in[levelBoard] = true
	p.remember(r, resultPlayer{team: 1, race: 2, eloDelta: -4_999, xp: 9_999_999_999})
	p.remember(&result{id: 5, winner: -1}, resultPlayer{eloDelta: 4_999})
	enc := encodeProfile(p)
	uassert.Equal(t, profileHead+2*lastWidth, len(enc))
	uassert.Equal(t, enc, encodeProfile(decodeProfile(enc)))
	back := decodeProfile(enc)
	uassert.Equal(t, p.xp, back.xp)
	uassert.Equal(t, p.matches, back.matches)
	uassert.Equal(t, p.wins, back.wins)
	uassert.Equal(t, 1, back.race, "the race of the last match, plus one")
	uassert.Equal(t, numAvatars, back.avatar)
	uassert.True(t, back.in[levelBoard])
	uassert.False(t, back.in[0])
	last := back.lastMatches()
	uassert.Equal(t, 2, len(last))
	uassert.Equal(t, uint64(5), last[0].id)
	uassert.Equal(t, 0, last[0].outcome)
	uassert.Equal(t, int64(4_999), last[0].eloDelta)
	uassert.Equal(t, uint64(123_456_789_012), last[1].id)
	uassert.Equal(t, 1, last[1].format)
	uassert.Equal(t, 2, last[1].length)
	uassert.Equal(t, -1, last[1].outcome)
	uassert.True(t, last[1].ranked)
	uassert.Equal(t, int64(-4_999), last[1].eloDelta)
	uassert.Equal(t, int64(9_999_999_999), last[1].xp)
}

// The player of a key of rankKey starts after the value and the separator.
func TestRankKey(t *testing.T) {
	for _, v := range []int64{-rankTop - 1, -5, 0, 1016, rankTop + 1} {
		uassert.Equal(t, uint64(42), rankedID(rankKey(v, 42)))
	}
	uassert.True(t, rankKey(1100, 9) < rankKey(1000, 1), "the highest value first")
	uassert.True(t, rankKey(1000, 1) < rankKey(1000, 2), "then the oldest player")
}

// Each kind of seat has one name, in the seats, the results and ResultJSON.
func TestSeatKinds(t *testing.T) {
	for k := onChain; k < numSeatKinds; k++ {
		kind, ok := offChainKind(k.String())
		uassert.Equal(t, k != onChain, ok, k.String())
		if ok {
			uassert.True(t, k == kind, k.String())
			uassert.Equal(t, k.String(), seatToken(resultPlayer{kind: k}))
		}
	}
	uassert.Equal(t, "7", seatToken(resultPlayer{playerID: 7}))
	_, ok := offChainKind("7")
	uassert.False(t, ok)
}
