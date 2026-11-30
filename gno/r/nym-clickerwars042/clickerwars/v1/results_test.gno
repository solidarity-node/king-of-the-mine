package clickerwars

import (
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/avl/v0"
	"gno.land/p/nt/bptree/v0"
	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	"gno.land/r/nym-clickerwars042/players"
)

// In gno test, r/players has no admin (its init has no deployer), so no
// test can designate a server key: the tests call record, the part of
// RecordMatch after the check of the caller, and check the refusal apart.

func setup() {
	recent = nil
	recentNext = 0
	recorded = bptree.BPTree{}
	resultCount = 0
	profiles = bptree.BPTree{}
	boards = [numBoards]*avl.Node{}
}

// reach sets the experience of the player holding addr, who must have
// played, and their place in the level ranking.
func reach(addr address, xp int64) {
	id, _ := players.PlayerIDOf(addr)
	p := profileFor(id)
	p.xp = xp
	place(p, id, levelBoard, xp, true)
}

func seat(addr address, team, race int, score, produced int64) string {
	return addr.String() + "," + strconv.Itoa(team) + "," + strconv.Itoa(race) + "," +
		strconv.FormatInt(score, 10) + "," + strconv.FormatInt(produced, 10)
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
	record(cross(cur), 6, 0, 0, -1, -1, 1_000_000, 1_000_240, seat(alice, 0, 0, 1, 1)+";"+seat(bob, 1, 1, 1, 1), "")
	has(t, ResultJSON(6), `"ranked":false`)
	reach(alice, 500) // level 5: ranked matches open
	reach(bob, 500)

	record(cross(cur), 7, 0, 0, 0, -1, 1_000_060, 1_000_300, seat(alice, 0, 0, 670_000, 670_000)+";"+seat(bob, 1, 1, 355_000, 355_000), "")

	js := ResultJSON(7)
	has(t, js, `{"id":7,"format":0,"length":0,"startAt":1000060,"endedAt":1000300,`)
	has(t, js, `"winner":0,"forfeitTeam":-1,"ranked":true`)
	// 4 minutes: 40 XP, half as much again for the win, 100 for the first win of the day.
	has(t, js, `"team":0,"race":0,"score":670000,"produced":670000,"eloDelta":16,"xp":160,"bonusXP":0}`)
	has(t, js, `"eloDelta":-16,"xp":40,"bonusXP":0}`)

	aliceID, _ := players.PlayerIDOf(alice)
	bobID, _ := players.PlayerIDOf(bob)
	uassert.Equal(t, int64(1016), players.Elo(aliceID, 0))
	uassert.Equal(t, int64(984), players.Elo(bobID, 0))
	uassert.Equal(t, int64(2), ResultCount())

	uassert.AbortsWithMessage(t, cur, "clickerwars: match already recorded", func() {
		record(cross(cur), 7, 0, 0, 0, -1, 1_000_060, 1_000_300, seat(alice, 0, 0, 1, 1)+";"+seat(bob, 1, 1, 0, 0), "")
	})
	uassert.Equal(t, int64(1016), players.Elo(aliceID, 0), "a second record changes nothing")

	home := Render("")
	has(t, home, "[Match #7](:match/7) 1v1 · 4 min — Player #"+strconv.FormatUint(aliceID, 10)+" won")
	page := Render("match/7")
	has(t, page, "1v1 · 4 min · ranked")
	has(t, page, "| 670.0 | 670.0 | +16 | +160 |")
	has(t, page, "Goblin Raiders")
	bobPage := Render("player/" + strconv.FormatUint(bobID, 10))
	has(t, bobPage, "Rating: 984 in 1v1, 1000 in 2v2")
	has(t, bobPage, "**Level 5** — 40 / 250 XP to the next level\n\n▰▱▱▱▱▱▱▱▱▱\n\n")
	has(t, bobPage, "<gno-columns>\n\n![](data:image/svg+xml;base64,")
	has(t, page, "**Team 1 · winner**\n\n![](data:image/svg+xml;base64,")
	has(t, home, `<gno-button href="/r/nym-clickerwars042/players$help&func=SetName" label="Choose your name" />`)
	has(t, home, "[Silver Dwarf](/r/nym-clickerwars042/clickerwars/v1$help&func=SetAvatar&avatar=11) (25)")
	has(t, home, "2 matches on record · 2 ranked players")
	has(t, PlayerResultsJSON(bobID), `[{"id":7,"format":0,"length":0,"won":false,"draw":false,"ranked":true,"eloDelta":-16,"xp":40},{"id":6,`)
	has(t, ProfileJSON(aliceID), `"xp":660,"level":5,"levelXp":160,"nextLevelXp":250,"title":"","frame":""}`)
}

func TestOnlyTheServerRecords(cur realm, t *testing.T) {
	setup()
	alice := testutils.TestAddress("only_alice")
	bob := testutils.TestAddress("only_bob")
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsWithMessage(t, cur, "clickerwars: only the game server records results", func() {
		RecordMatch(cross(cur), 1, 0, 0, 0, -1, 1, 10, seat(alice, 0, 0, 1, 1)+";"+seat(bob, 1, 0, 0, 0), "")
	})
}

func TestDraw(cur realm, t *testing.T) {
	setup()
	alice := testutils.TestAddress("draw_alice")
	bob := testutils.TestAddress("draw_bob")
	record(cross(cur), 2, 0, 1, -1, -1, 10, 50, seat(alice, 0, 2, 100_000, 90_000)+";"+seat(bob, 1, 3, 100_000, 90_000), "")
	has(t, ResultJSON(2), `"length":1,`)
	has(t, ResultJSON(2), `"eloDelta":0,"xp":6,"bonusXP":0}`) // 40 s of play, no win
	has(t, Render("match/2"), "**Draw**")
	has(t, Render("match/2"), "1v1 · 8 min\n") // level 1 players: not ranked
}

func TestSurrenderAndTeams(cur realm, t *testing.T) {
	setup()
	a1, a2 := testutils.TestAddress("team_a1"), testutils.TestAddress("team_a2")
	b1, b2 := testutils.TestAddress("team_b1"), testutils.TestAddress("team_b2")
	seats := seat(a1, 0, 0, 10, 10) + ";" + seat(a2, 0, 0, 10, 10) + ";" + seat(b1, 1, 0, 99, 99) + ";" + seat(b2, 1, 0, 99, 99)

	uassert.AbortsWithMessage(t, cur, "clickerwars: the team that surrendered loses", func() {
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
	duel := seat(alice, 0, 0, 2, 2) + ";" + seat(bob, 1, 0, 1, 1)
	proof := "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
	record(cross(cur), 40, 0, 0, 0, -1, 10, 50, duel, proof)
	has(t, ResultJSON(40), `"proof":"`+proof+`"`)
	has(t, Render("match/40"), "Proof: `"+proof+"`")
	uassert.AbortsWithMessage(t, cur, "clickerwars: a proof is 64 hexadecimal digits", func() {
		record(cross(cur), 41, 0, 0, 0, -1, 10, 50, duel, "not-a-proof")
	})
}

func TestInvalidResults(cur realm, t *testing.T) {
	setup()
	alice := testutils.TestAddress("bad_alice")
	bob := testutils.TestAddress("bad_bob")
	duel := seat(alice, 0, 0, 1, 1) + ";" + seat(bob, 1, 0, 0, 0)
	cases := []struct {
		message string
		call    func()
	}{
		{"clickerwars: unknown match", func() { record(cross(cur), 0, 0, 0, 0, -1, 10, 50, duel, "") }},
		{"clickerwars: unknown format", func() { record(cross(cur), 4, 2, 0, 0, -1, 10, 50, duel, "") }},
		{"clickerwars: unknown length", func() { record(cross(cur), 4, 0, 3, 0, -1, 10, 50, duel, "") }},
		{"clickerwars: a team is 0, 1 or -1", func() { record(cross(cur), 4, 0, 0, 2, -1, 10, 50, duel, "") }},
		{"clickerwars: invalid start or end time", func() { record(cross(cur), 4, 0, 0, 0, -1, 10, 0, duel, "") }},
		{"clickerwars: invalid start or end time", func() { record(cross(cur), 4, 0, 0, 0, -1, 0, 50, duel, "") }},
		{"clickerwars: invalid start or end time", func() { record(cross(cur), 4, 0, 0, 0, -1, 10, 251, duel, "") }}, // 241 s in 4 minutes
		{"clickerwars: wrong number of seats for this format", func() { record(cross(cur), 4, 1, 0, 0, -1, 10, 50, duel, "") }},
		{"clickerwars: the teams must have the same size", func() {
			record(cross(cur), 4, 0, 0, 0, -1, 10, 50, seat(alice, 0, 0, 1, 1)+";"+seat(bob, 0, 0, 0, 0), "")
		}},
		{"clickerwars: a seat is address,team,race,score,produced[,bonusXP]", func() { record(cross(cur), 4, 0, 0, 0, -1, 10, 50, "x;y", "") }},
		{`clickerwars: invalid seat value "1001"`, func() {
			record(cross(cur), 4, 0, 0, 0, -1, 10, 50, seat(alice, 0, 0, 1, 1)+",1001;"+seat(bob, 1, 0, 0, 0), "")
		}},
		{"clickerwars: invalid address", func() { record(cross(cur), 4, 0, 0, 0, -1, 10, 50, "nope,0,0,1,1;"+seat(bob, 1, 0, 0, 0), "") }},
		{`clickerwars: invalid seat value "9"`, func() {
			record(cross(cur), 4, 0, 0, 0, -1, 10, 50, seat(alice, 0, 9, 1, 1)+";"+seat(bob, 1, 0, 0, 0), "")
		}},
		{`clickerwars: invalid seat value "-1"`, func() {
			record(cross(cur), 4, 0, 0, 0, -1, 10, 50, seat(alice, 0, 0, -1, 1)+";"+seat(bob, 1, 0, 0, 0), "")
		}},
		{"clickerwars: a player holds two seats", func() {
			record(cross(cur), 4, 0, 0, 0, -1, 10, 50, seat(alice, 0, 0, 1, 1)+";"+seat(alice, 1, 0, 0, 0), "")
		}},
	}
	for _, c := range cases {
		uassert.AbortsWithMessage(t, cur, c.message, c.call)
	}
	uassert.Equal(t, int64(0), ResultCount())
}

func TestExperience(cur realm, t *testing.T) {
	setup()
	alice := testutils.TestAddress("xp_alice")
	bob := testutils.TestAddress("xp_bob")
	duel := seat(alice, 0, 0, 2, 2) + ";" + seat(bob, 1, 0, 1, 1)
	const day = 86400
	xp := func(id uint64) string { return ResultJSON(id) }

	record(cross(cur), 10, 0, 0, 0, -1, 10*day, 10*day+240, duel, "")
	has(t, xp(10), `"xp":160,`) // 40, +20 for the win, +100 for the first win of the day
	has(t, xp(10), `"xp":40,`)
	record(cross(cur), 11, 0, 0, 0, -1, 10*day+300, 10*day+540, duel, "")
	has(t, xp(11), `"xp":60,`) // the same day: no daily bonus
	record(cross(cur), 12, 0, 2, 0, -1, 11*day, 11*day+900, duel, "")
	has(t, xp(12), `"xp":325,`) // 15 minutes the next day: 150, +75, +100
	record(cross(cur), 13, 0, 0, 1, 0, 12*day, 12*day+100, duel, "")
	has(t, xp(13), `"xp":16,`) // alice gave up after 100 s: 16 XP for her…
	has(t, xp(13), `"xp":24,`) // …and for bob 16 + 8, but no daily bonus under 2 minutes
	// Bob gave up in the countdown: the match ended before its start.
	record(cross(cur), 14, 0, 0, 0, 1, 13*day+60, 13*day+50, duel, "")
	has(t, xp(14), `"xp":0,`)

	// The experience of the challenges comes with the seat, and adds to the level.
	record(cross(cur), 15, 0, 0, 0, -1, 14*day, 14*day+240, seat(alice, 0, 0, 2, 2)+",200;"+seat(bob, 1, 0, 1, 1)+",0", "")
	has(t, xp(15), `"xp":360,"bonusXP":200}`) // 40, +20, +100 for the first win of the day, +200
	has(t, xp(15), `"xp":40,"bonusXP":0}`)

	aliceID, _ := players.PlayerIDOf(alice)
	has(t, ProfileJSON(aliceID), `"xp":921,"level":6,"levelXp":171,"nextLevelXp":300,`)
	has(t, Render("player/"+strconv.FormatUint(aliceID, 10)), "**Level 6** — 171 / 300 XP to the next level")
	has(t, ProfileJSON(999_999), `"xp":0,"level":1,"levelXp":0,"nextLevelXp":50,"title":"","frame":""}`)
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
	duel := func(id uint64, winner, loser address, at int64) {
		record(cross(cur), id, 0, 0, 0, -1, at, at+240, seat(winner, 0, 1, 2, 2)+";"+seat(loser, 1, 2, 1, 1), "")
	}
	idOf := func(a address) uint64 {
		id, _ := players.PlayerIDOf(a)
		return id
	}
	str := func(a address) string { return strconv.FormatUint(idOf(a), 10) }

	// At level 1 the match is not ranked: the level ranking takes both players, the ratings nobody.
	duel(20, alice, bob, 1_000_000)
	uassert.Equal(t, `{"board":0,"total":0,"players":[]}`, RankingJSON(0, 0, 10))
	has(t, RankingJSON(2, 0, 10), `"total":2,"players":[{"rank":1,"playerId":`+str(alice)+`,`)
	has(t, RankingJSON(2, 0, 10), `"xp":160,"level":3,"levelXp":10,"nextLevelXp":150,"title":"","frame":"","avatar":-1,"race":1,"matches":1,"wins":1},{"rank":2,"playerId":`+str(bob)+`,`)
	has(t, RankingJSON(2, 0, 10), `"ratings":[1000,1000],"xp":40,"level":1,"levelXp":40,"nextLevelXp":50,"title":"","frame":"","avatar":-1,"race":2,"matches":1,"wins":0}]}`)

	duel(21, carol, bob, 1_001_000)
	reach(alice, 500)
	reach(bob, 500)
	reach(carol, 500)
	// Level 5 for everyone: ranked matches, the same day (no daily bonus).
	duel(22, alice, bob, 1_002_000)   // alice 560 XP, bob 540
	duel(23, carol, alice, 1_003_000) // carol 560 XP, alice 600
	uassert.Equal(t, int64(984), players.Elo(idOf(bob), 0))

	// 1v1 rating: carol won her only ranked match, alice won one and lost one, bob lost.
	has(t, CardJSON(idOf(carol)), `{"ranks":[1,0,2],"ranked":true,"since":`)
	has(t, CardJSON(idOf(carol)), `,"playerId":`+str(carol)+`,`)
	has(t, CardJSON(idOf(alice)), `{"ranks":[2,0,1],`)
	has(t, CardJSON(idOf(bob)), `{"ranks":[3,0,3],`)
	has(t, RankingJSON(0, 1, 1), `{"board":0,"total":3,"players":[{"rank":2,"playerId":`+str(alice)+`,`)
	uassert.Equal(t, `{"board":1,"total":0,"players":[]}`, RankingJSON(1, 0, 10))
	uassert.Equal(t, `{"ranks":[0,0,0],"ranked":false,"since":0,"playerId":999999,"name":"","ratings":[1000,1000],"xp":0,"level":1,"levelXp":0,"nextLevelXp":50,"title":"","frame":"","avatar":-1,"race":-1,"matches":0,"wins":0}`, CardJSON(999_999))
	uassert.PanicsWithMessage(t, cur, "clickerwars: unknown ranking", func() { RankingJSON(3, 0, 1) })

	page := Render("ranking")
	has(t, page, "## 1v1 rating\n\n<gno-columns>\n\n![](data:image/svg+xml;base64,")
	has(t, page, "**1.** [Player #"+str(carol)+"](:player/"+str(carol)+")\n\n1017 rating\n\n<gno-columns-sep>")
	has(t, page, "| # | Player | Rating | Level |\n|---|---|---|---|\n| 1 | [Player #"+str(carol)+"](:player/"+str(carol)+") | ")
	has(t, page, "## 2v2 rating\n\nNobody yet.")
	has(t, page, "| 1 | [Player #"+str(alice)+"](:player/"+str(alice)+") | 5 | 600 |")
	has(t, Render(""), `<gno-button href="/r/nym-clickerwars042/clickerwars/v1:ranking" label="See the ranking" />`)
}

func TestAvatars(cur realm, t *testing.T) {
	setup()
	ana := testutils.TestAddress("avatar_ana")
	ben := testutils.TestAddress("avatar_ben")
	record(cross(cur), 30, 0, 0, 0, -1, 1_000_000, 1_000_240, seat(ana, 0, 3, 2, 2)+";"+seat(ben, 1, 0, 1, 1), "")
	anaID, _ := players.PlayerIDOf(ana)
	has(t, CardJSON(anaID), `"level":3,`)
	has(t, CardJSON(anaID), `"avatar":-1,"race":3,"matches":1,"wins":1}`)

	testing.SetRealm(testing.NewUserRealm(ana))
	SetAvatar(cross(cur), 5) // the Engineer needs level 2; ana is at level 3
	has(t, CardJSON(anaID), `"avatar":5,`)
	uassert.AbortsWithMessage(t, cur, "clickerwars: reach level 5 for this avatar", func() { SetAvatar(cross(cur), 3) })
	uassert.AbortsWithMessage(t, cur, "clickerwars: unknown avatar", func() { SetAvatar(cross(cur), numAvatars) })
	has(t, Render("player/"+strconv.FormatUint(anaID, 10)), "Avatar: Engineer\n\nMatches: 1, wins: 1\n\n")

	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("avatar_nobody")))
	uassert.AbortsWithMessage(t, cur, "clickerwars: sign in to choose an avatar", func() { SetAvatar(cross(cur), 0) })
}

func TestRenderPaths(cur realm, t *testing.T) {
	setup()
	has(t, Render(""), "No match yet.")
	uassert.Equal(t, "# Match not found\n", Render("match/42"))
	uassert.Equal(t, "# Match not found\n", Render("match/[x](y)"))
	uassert.Equal(t, "# Player not found\n", Render("player/999999"))
	uassert.Equal(t, "[]", PlayerResultsJSON(999_999))
	uassert.PanicsWithMessage(t, cur, "clickerwars: unknown match", func() { ResultJSON(42) })
}

func TestJSONStrings(t *testing.T) {
	uassert.Equal(t, `"a\"b\\c\u000a"`, jStr("a\"b\\c\n"))
	uassert.Equal(t, `{"k":[1,2]}`, jObj(jField("k", jArr([]string{"1", "2"}))))
}

// The realm keeps the last results, one bit per match recorded, and the last
// matches of each player: a match adds nothing once those are full.
func TestKeptResults(cur realm, t *testing.T) {
	setup()
	alice := testutils.TestAddress("kept_alice")
	bob := testutils.TestAddress("kept_bob")
	for id := uint64(1); id <= recentKept+5; id++ {
		start := int64(2_000_000 + id*1000)
		record(cross(cur), id, 0, 0, int(id%2), -1, start, start+240, seat(alice, 0, 0, 10, 10)+";"+seat(bob, 1, 1, 9, 9), strings.Repeat("a", 64))
	}
	uassert.Equal(t, int64(recentKept+5), ResultCount())
	uassert.Equal(t, recentKept, len(recent))
	has(t, ResultJSON(recentKept+5), `"id":55,`)
	has(t, ResultJSON(6), `"id":6,`)
	uassert.PanicsWithMessage(t, cur, "clickerwars: only the last 50 results are kept; see the MatchRecorded event of this match", func() {
		ResultJSON(5)
	})
	uassert.PanicsWithMessage(t, cur, "clickerwars: unknown match", func() {
		ResultJSON(999)
	})
	// A match that left the last results is still known: never recorded twice.
	uassert.AbortsWithMessage(t, cur, "clickerwars: match already recorded", func() {
		record(cross(cur), 5, 0, 0, 0, -1, 2_005_000, 2_005_240, seat(alice, 0, 0, 1, 1)+";"+seat(bob, 1, 1, 0, 0), "")
	})
	has(t, Render("match/5"), "is in the MatchRecorded event")
	has(t, Render("match/55"), "# Match #55")
	home := Render("")
	uassert.True(t, strings.Index(home, "Match #55") < strings.Index(home, "Match #54"), "the newest first")
	uassert.False(t, strings.Contains(home, "[Match #35]"), "20 on the home page")

	aliceID, _ := players.PlayerIDOf(alice)
	last := profileOf(aliceID).lastMatches()
	uassert.Equal(t, lastKept, len(last))
	uassert.Equal(t, uint64(55), last[0].id)
	uassert.Equal(t, -1, last[0].outcome) // match 55: team 55 % 2 = 1 won, alice is in team 0
	has(t, Render("player/"+strconv.FormatUint(aliceID, 10)), "[Match #55](:match/55) 1v1 · 4 min — ")
	uassert.Equal(t, 0, profileOf(aliceID).race-1)
}

func TestEncodeResult(t *testing.T) {
	r := &result{id: 9, format: 1, length: 2, startAt: 10, endedAt: 900, recordedAt: 950, winner: -1, forfeitTeam: -1, ranked: true, proof: strings.Repeat("b", 64),
		players: []resultPlayer{{playerID: 3, team: 0, race: 2, score: 1_500, produced: 2_000, eloDelta: -4, bonusXP: 60, xp: 210}, {playerID: 8, team: 1, race: 3, score: 1_500, produced: 1_900, eloDelta: 4, xp: 150}}}
	enc := encodeResult(r)
	uassert.Equal(t, "9|1|2|10|900|950|-1|-1|1|"+strings.Repeat("b", 64)+"|3,0,2,1500,2000,-4,60,210;8,1,3,1500,1900,4,0,150", enc)
	uassert.Equal(t, enc, encodeResult(decodeResult(enc)))
}
