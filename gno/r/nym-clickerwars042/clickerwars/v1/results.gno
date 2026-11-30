// Package clickerwars keeps the results of Clicker Wars on chain. The game
// server referees the matches off chain, so that a move costs the players
// nothing; once a match is over, the server writes its result here, in one
// transaction: who played, who won, the scores. This realm then changes the
// ratings in r/players when the match is ranked.
//
// Every byte of state is paid for, so a result is not kept forever
// here: it goes out in the MatchRecorded event of its transaction, which the
// chain's history keeps, with its proof. The realm keeps what the game needs
// (each player's profile, the rankings), the last results for gnoweb, and
// one bit per match recorded, so that none is recorded twice.
package clickerwars

import (
	"chain"
	"strconv"
	"strings"
	"time"

	"gno.land/p/nt/bptree/v0"
	"gno.land/p/nym-clickerwars042/elo/v1"
	"gno.land/r/nym-clickerwars042/players"
)

const (
	numFormats = 2 // 0 for 1v1, 1 for 2v2
	numLengths = 3 // 0 for 4 minutes, 1 for 8, 2 for 15
	numRaces   = 4
	// rankedLevel is the level every player needs for a ranked match.
	rankedLevel = 5
	// maxGems bounds a score, in milli-gems: far above anything a match can mine.
	maxGems int64 = 1_000_000_000_000_000
	// maxBonusXP bounds the experience of a player's challenges in one match;
	// the game server never sends more.
	maxBonusXP int64 = 1000
	// recentKept is how many results this realm keeps, newest last; older
	// ones are in their MatchRecorded event.
	recentKept = 50
)

type resultPlayer struct {
	playerID uint64
	team     int
	race     int
	score    int64 // milli-gems at the end
	produced int64 // milli-gems produced during the match, the tie-break
	eloDelta int64
	bonusXP  int64 // experience of the player's challenges, counted by the game server
	xp       int64 // experience the match gave, bonusXP included
}

type result struct {
	id          uint64 // the id of the match on the game server
	format      int
	length      int
	startAt     int64
	endedAt     int64
	recordedAt  int64
	winner      int // the winning team, -1 for a draw
	forfeitTeam int // the team that surrendered, -1 if none
	ranked      bool
	players     []resultPlayer
	proof       string // sha256 of the server's journal of moves, in hex
}

// lengthSeconds is how long a match of each length lasts.
var lengthSeconds = [numLengths]int64{240, 480, 900}

var (
	recent      []string      // the last results, encoded (encodeResult); once full, recent[recentNext] goes next
	recentNext  int           // the place of the oldest result in recent, once it holds recentKept
	recorded    bptree.BPTree // idKey(id / 64) → uint64: bit id % 64 is set once match id is recorded
	resultCount int64         // the matches recorded
)

// RecordMatch writes the result of a match the game server refereed. Only
// the server key can call it, once per match. seats lists the players in
// seat order, separated by ";", each as "address,team,race,score,produced",
// with the scores in milli-gems. An address the chain has never seen
// becomes a player; the server marks guests and bots first, in the same
// transaction. Every player gains experience (levels.gno). The match is
// ranked when every player is ranked and at level 5 at least: then the
// ratings change, as Elo between the two teams. The rankings follow
// (ranking.gno). startAt and endedAt are the start and the end of play; a
// team that surrenders during the countdown ends the match before its
// start. proof is the sha256 of the server's journal of the match's moves,
// in hex: anyone can fetch the journal from the server, hash it, and replay
// it with the open referee.
func RecordMatch(cur realm, id uint64, format, length, winner, forfeitTeam int, startAt, endedAt int64, seats, proof string) {
	if server := players.Server(); server == "" || cur.Previous().Address() != server {
		panic("clickerwars: only the game server records results")
	}
	record(cross(cur), id, format, length, winner, forfeitTeam, startAt, endedAt, seats, proof)
}

// record checks and writes a result; RecordMatch checks the caller first.
// It crosses into this realm, so that r/players sees this realm call it.
func record(cur realm, id uint64, format, length, winner, forfeitTeam int, startAt, endedAt int64, seats, proof string) {
	if id == 0 {
		panic("clickerwars: unknown match")
	}
	if !validProof(proof) {
		panic("clickerwars: a proof is 64 hexadecimal digits")
	}
	if isRecorded(id) {
		panic("clickerwars: match already recorded")
	}
	if format < 0 || format >= numFormats {
		panic("clickerwars: unknown format")
	}
	if length < 0 || length >= numLengths {
		panic("clickerwars: unknown length")
	}
	if winner < -1 || winner > 1 || forfeitTeam < -1 || forfeitTeam > 1 {
		panic("clickerwars: a team is 0, 1 or -1")
	}
	if forfeitTeam >= 0 && winner != 1-forfeitTeam {
		panic("clickerwars: the team that surrendered loses")
	}
	if startAt <= 0 || endedAt <= 0 || endedAt-startAt > lengthSeconds[length] {
		panic("clickerwars: invalid start or end time")
	}

	addrs, rows := parseSeats(seats, seatsOf(format))
	r := &result{
		id:          id,
		format:      format,
		length:      length,
		startAt:     startAt,
		endedAt:     endedAt,
		recordedAt:  time.Now().Unix(),
		winner:      winner,
		forfeitTeam: forfeitTeam,
		ranked:      true,
		players:     rows,
		proof:       proof,
	}
	isRanked := make([]bool, len(addrs)) // read once, for the match and the rankings
	for i, addr := range addrs {
		pid := players.PlayerOf(cross(cur), addr)
		for j := 0; j < i; j++ {
			if r.players[j].playerID == pid {
				panic("clickerwars: a player holds two seats")
			}
		}
		r.players[i].playerID = pid
		isRanked[i] = players.IsRanked(pid)
		if !isRanked[i] || levelOf(profileOf(pid).xp) < rankedLevel {
			r.ranked = false
		}
	}
	if r.ranked {
		deltas := r.eloDeltas()
		ids := make([]uint64, len(r.players))
		perSeat := make([]int64, len(r.players))
		for i := range r.players {
			r.players[i].eloDelta = deltas[r.players[i].team]
			ids[i] = r.players[i].playerID
			perSeat[i] = r.players[i].eloDelta
		}
		players.ApplyElo(cross(cur), uint8(format), ids, perSeat)
	}

	for i := range r.players {
		pl := &r.players[i]
		p := profileFor(pl.playerID)
		pl.xp = r.award(p, pl.team, pl.bonusXP)
		rerank(p, pl.playerID, format, r.ranked, isRanked[i])
		p.remember(r, *pl)
	}
	markRecorded(id)
	resultCount++
	enc := encodeResult(r)
	keep(enc)
	// The event keeps the whole result, proof included, in the chain's history.
	chain.Emit("MatchRecorded", "id", strconv.FormatUint(id, 10), "winner", strconv.Itoa(winner), "ranked", strconv.FormatBool(r.ranked), "result", enc)
}

func isRecorded(id uint64) bool {
	v := recorded.Get(idKey(id / 64))
	return v != nil && v.(uint64)&(uint64(1)<<(id%64)) != 0
}

func markRecorded(id uint64) {
	var word uint64
	if v := recorded.Get(idKey(id / 64)); v != nil {
		word = v.(uint64)
	}
	recorded.Set(idKey(id/64), word|uint64(1)<<(id%64))
}

// keep adds an encoded result to the last ones, in place of the oldest once
// recentKept are kept: the state stops growing.
func keep(enc string) {
	if len(recent) < recentKept {
		recent = append(recent, enc)
		return
	}
	recent[recentNext] = enc
	recentNext = (recentNext + 1) % recentKept
}

// latest calls f with the kept results, newest first, until f returns true.
func latest(f func(r *result) bool) {
	n := len(recent)
	if n == 0 {
		return
	}
	newest := (recentNext - 1 + n) % n // recentNext stays 0 until the list is full: the newest is then the last
	for k := 0; k < n; k++ {
		if f(decodeResult(recent[(newest-k+n)%n])) {
			return
		}
	}
}

// encodeResult writes a result on one line, for the event and the last
// results: "id|format|length|startAt|endedAt|recordedAt|winner|forfeitTeam|
// ranked|proof|seats", ranked as 1 or 0, the seats separated by ";", each as
// "playerID,team,race,score,produced,eloDelta,bonusXP,xp".
func encodeResult(r *result) string {
	seats := make([]string, len(r.players))
	for i, p := range r.players {
		seats[i] = strings.Join([]string{
			strconv.FormatUint(p.playerID, 10), strconv.Itoa(p.team), strconv.Itoa(p.race),
			strconv.FormatInt(p.score, 10), strconv.FormatInt(p.produced, 10), strconv.FormatInt(p.eloDelta, 10),
			strconv.FormatInt(p.bonusXP, 10), strconv.FormatInt(p.xp, 10),
		}, ",")
	}
	ranked := "0"
	if r.ranked {
		ranked = "1"
	}
	return strings.Join([]string{
		strconv.FormatUint(r.id, 10), strconv.Itoa(r.format), strconv.Itoa(r.length),
		strconv.FormatInt(r.startAt, 10), strconv.FormatInt(r.endedAt, 10), strconv.FormatInt(r.recordedAt, 10),
		strconv.Itoa(r.winner), strconv.Itoa(r.forfeitTeam), ranked, r.proof, strings.Join(seats, ";"),
	}, "|")
}

// decodeResult reads a line of encodeResult; this realm wrote it.
func decodeResult(s string) *result {
	f := strings.Split(s, "|")
	r := &result{
		id:          atou(f[0]),
		format:      atoi(f[1]),
		length:      atoi(f[2]),
		startAt:     atoi64(f[3]),
		endedAt:     atoi64(f[4]),
		recordedAt:  atoi64(f[5]),
		winner:      atoi(f[6]),
		forfeitTeam: atoi(f[7]),
		ranked:      f[8] == "1",
		proof:       f[9],
	}
	for _, seat := range strings.Split(f[10], ";") {
		v := strings.Split(seat, ",")
		r.players = append(r.players, resultPlayer{
			playerID: atou(v[0]), team: atoi(v[1]), race: atoi(v[2]), score: atoi64(v[3]),
			produced: atoi64(v[4]), eloDelta: atoi64(v[5]), bonusXP: atoi64(v[6]), xp: atoi64(v[7]),
		})
	}
	return r
}

func atou(s string) uint64 {
	v, _ := strconv.ParseUint(s, 10, 64)
	return v
}

func atoi64(s string) int64 {
	v, _ := strconv.ParseInt(s, 10, 64)
	return v
}

func atoi(s string) int {
	v, _ := strconv.Atoi(s)
	return v
}

// parseSeats reads the seats of RecordMatch: n of them, the two teams of
// the same size. A seat may end with the experience of the player's
// challenges; without it, there is none.
func parseSeats(seats string, n int) ([]address, []resultPlayer) {
	parts := strings.Split(seats, ";")
	if len(parts) != n {
		panic("clickerwars: wrong number of seats for this format")
	}
	addrs := make([]address, n)
	rows := make([]resultPlayer, n)
	var size [2]int
	for i, part := range parts {
		f := strings.Split(part, ",")
		if len(f) != 5 && len(f) != 6 {
			panic("clickerwars: a seat is address,team,race,score,produced[,bonusXP]")
		}
		addr := address(f[0])
		if !addr.IsValid() {
			panic("clickerwars: invalid address")
		}
		team, race := parseInt(f[1], 0, 1), parseInt(f[2], 0, numRaces-1)
		size[team]++
		addrs[i] = addr
		rows[i] = resultPlayer{team: int(team), race: int(race), score: parseInt(f[3], 0, maxGems), produced: parseInt(f[4], 0, maxGems)}
		if len(f) == 6 {
			rows[i].bonusXP = parseInt(f[5], 0, maxBonusXP)
		}
	}
	if size[0] != size[1] {
		panic("clickerwars: the teams must have the same size")
	}
	return addrs, rows
}

// validProof accepts an empty proof, or a sha256 in lowercase hex.
func validProof(p string) bool {
	if p == "" {
		return true
	}
	if len(p) != 64 {
		return false
	}
	for i := 0; i < len(p); i++ {
		if !(p[i] >= '0' && p[i] <= '9' || p[i] >= 'a' && p[i] <= 'f') {
			return false
		}
	}
	return true
}

func parseInt(s string, min, max int64) int64 {
	v, err := strconv.ParseInt(s, 10, 64)
	if err != nil || v < min || v > max {
		panic("clickerwars: invalid seat value " + strconv.Quote(s))
	}
	return v
}

func seatsOf(format int) int {
	if format == 1 {
		return 4
	}
	return 2
}

// eloDeltas is the rating change of each team: Elo between the average
// ratings of the two teams.
func (r *result) eloDeltas() [2]int64 {
	var ratings [2][]int64
	for _, p := range r.players {
		ratings[p.team] = append(ratings[p.team], players.Elo(p.playerID, uint8(r.format)))
	}
	r0, r1 := elo.TeamRating(ratings[0]), elo.TeamRating(ratings[1])
	score0 := elo.Draw
	switch r.winner {
	case 0:
		score0 = elo.Win
	case 1:
		score0 = elo.Loss
	}
	return [2]int64{elo.Delta(r0, r1, score0), elo.Delta(r1, r0, elo.Win-score0)}
}

func idKey(id uint64) string {
	s := strconv.FormatUint(id, 10)
	return strings.Repeat("0", 20-len(s)) + s
}

// getResult is a result among the last kept.
func getResult(id uint64) (*result, bool) {
	prefix := strconv.FormatUint(id, 10) + "|"
	var found *result
	for _, enc := range recent {
		if strings.HasPrefix(enc, prefix) {
			found = decodeResult(enc)
		}
	}
	return found, found != nil
}
