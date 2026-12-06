// Package game keeps the results of King of the Mine on chain. The game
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
package game

import (
	"chain"
	"strconv"
	"strings"
	"time"

	"gno.land/p/nym-kingofthemine042/codec/v1"
	"gno.land/p/nym-kingofthemine042/elo/v1"
	"gno.land/p/nym-kingofthemine042/packed/v1"
	"gno.land/r/nym-kingofthemine042/players"
)

const (
	numFormats = 2 // 0 for 1v1, 1 for 2v2
	numLengths = 3 // 0 for 3 minutes, 1 for 5, 2 for 15
	numRaces   = 4
	// rankedLevel is the level every player needs for a ranked match.
	rankedLevel = 5
	// maxGems bounds a score, in milli-gems: far above anything a match can mine.
	maxGems int64 = 1_000_000_000_000_000
	// maxPlayerID bounds the id of a seat "#id": any id a seat can write, as
	// r/players then says whether the player exists.
	maxPlayerID int64 = 1<<63 - 1
	// maxSeatXP bounds the experience of one seat in one match. The game
	// server counts it; it can hold the experience
	// gained off chain, carried with the player's next ranked match.
	maxSeatXP int64 = 1_000_000_000
	// recentKept is how many results this realm keeps, newest last; older
	// ones are in their MatchRecorded event. Every result rewrites the list,
	// so it stays short.
	recentKept = 20
)

// seatKind is who holds a seat: a player on chain, or a guest or a bot,
// whom the game server keeps off chain.
type seatKind uint8

const (
	onChain seatKind = iota
	guestSeat
	botSeat
	numSeatKinds
)

// seatKindNames name the kinds in RecordMatch's seats, in the results and in
// ResultJSON.
var seatKindNames = [numSeatKinds]string{"player", "guest", "bot"}

func (k seatKind) String() string { return seatKindNames[k] }

// offChainKind reads the player of a seat written as "guest" or "bot".
func offChainKind(s string) (seatKind, bool) {
	switch s {
	case seatKindNames[guestSeat]:
		return guestSeat, true
	case seatKindNames[botSeat]:
		return botSeat, true
	}
	return onChain, false
}

type resultPlayer struct {
	playerID uint64   // 0 for a guest or a bot
	kind     seatKind // onChain, guestSeat or botSeat
	team     int
	race     int
	score    int64 // milli-gems at the end
	produced int64 // milli-gems produced during the match, the tie-break
	eloDelta int64
	xp       int64 // experience the match gave, counted by the game server
}

type result struct {
	id            uint64 // the id of the match on the game server
	format        int
	length        int
	startAt       int64
	endedAt       int64
	recordedAt    int64
	winner        int // the winning team, -1 for a draw
	surrenderTeam int // the team that surrendered, -1 if none
	ranked        bool
	players       []resultPlayer
	proof         string // sha256 of the server's journal of moves, in hex
}

// lengthSeconds is how long a match of each length lasts.
var lengthSeconds = [numLengths]int64{180, 300, 900}

var (
	recent      []string   // the last results, encoded (encodeResult); once full, recent[recentNext] goes next
	recentNext  int        // the place of the oldest result in recent, once it holds recentKept
	recorded    packed.Map // codec.IDKey(id / 64) → a word whose bit id % 64 is set once match id is recorded
	resultCount int64      // the matches recorded
)

// RecordMatch writes the result of a match the game server refereed. Only
// the server key can call it, once per match: the server sends only the
// matches of "Find a player" between ranked players.
//
// seats lists the players in seat order, each as six fields: the address,
// the team, the race, the score and the gems produced, in milli-gems, and
// the experience the game server counted for the seat. Each field is its
// length, as one character ('0' plus the length), then its value: "5guest"
// is the field "guest", "3160" the number 160. Reading the fields this way
// needs no search for a separator, which costs ~4,400 gas a character on
// chain.
//
// A seat may name its player "#id" instead of an address: the player the
// server noted when the lobby filled, whose key left it during the match,
// so that the result still goes to them. A guest or a bot stays off chain:
// its seat names "guest" or "bot" instead of an address, and gains nothing
// here. An address the chain has never seen becomes a player.
//
// The match is ranked when every seat is a ranked player at level 5 at
// least: then the ratings change, as Elo between the two teams, and the
// rankings follow (ranking.gno). surrenderTeam is the team that
// surrendered, -1 if none. startAt and endedAt are the start and the end of
// play; a team that surrenders during the countdown ends the match before
// its start. proof is the sha256 of the server's journal of the match's
// moves, in hex: anyone can fetch the journal from the server, hash it, and
// replay it with the open referee.
func RecordMatch(cur realm, id uint64, format, length, winner, surrenderTeam int, startAt, endedAt int64, seats, proof string) {
	if server := serverKey(); server == "" || cur.Previous().Address() != server {
		panic("game: only the game server records results")
	}
	record(cross(cur), id, format, length, winner, surrenderTeam, startAt, endedAt, seats, proof)
}

// serverKey reads the game server's key in r/players. It is a variable so
// that the tests can name a server: in gno test, r/players has no deployer,
// so no admin can call SetServer. Nothing else changes it.
var serverKey = func() address { return players.Server() }

// record checks and writes a result; RecordMatch checks the caller first.
// It crosses into this realm, so that r/players sees this realm call it.
func record(cur realm, id uint64, format, length, winner, surrenderTeam int, startAt, endedAt int64, seats, proof string) {
	if id == 0 {
		panic("game: unknown match")
	}
	if !validProof(proof) {
		panic("game: a proof is 64 hexadecimal digits")
	}
	if isRecorded(id) {
		panic("game: match already recorded")
	}
	if format < 0 || format >= numFormats {
		panic("game: unknown format")
	}
	if length < 0 || length >= numLengths {
		panic("game: unknown length")
	}
	if winner < -1 || winner > 1 || surrenderTeam < -1 || surrenderTeam > 1 {
		panic("game: a team is 0, 1 or -1")
	}
	if surrenderTeam >= 0 && winner != 1-surrenderTeam {
		panic("game: the team that surrendered loses")
	}
	if startAt <= 0 || endedAt <= 0 || endedAt-startAt > lengthSeconds[length] {
		panic("game: invalid start or end time")
	}

	addrs, rows := parseSeats(seats, seatsOf(format))
	r := &result{
		id:            id,
		format:        format,
		length:        length,
		startAt:       startAt,
		endedAt:       endedAt,
		recordedAt:    time.Now().Unix(),
		winner:        winner,
		surrenderTeam: surrenderTeam,
		ranked:        true,
		players:       rows,
		proof:         proof,
	}
	// Each player's profile and rank are read once, for the match and the rankings.
	profs := make([]profile, len(rows))
	isRanked := make([]bool, len(rows))
	onChainSeats := 0
	for i, addr := range addrs {
		if r.players[i].kind != onChain {
			r.ranked = false
			continue
		}
		onChainSeats++
		pid := r.players[i].playerID
		if pid == 0 {
			pid = players.PlayerOf(cross(cur), addr)
		} else if _, ok := players.Player(pid); !ok {
			panic("game: unknown player")
		}
		for j := 0; j < i; j++ {
			if r.players[j].playerID == pid {
				panic("game: a player holds two seats")
			}
		}
		r.players[i].playerID = pid
		profs[i] = profileOf(pid)
		isRanked[i] = players.IsRanked(pid)
		if !isRanked[i] || levelOf(profs[i].xp) < rankedLevel {
			r.ranked = false
		}
	}
	if onChainSeats == 0 {
		panic("game: a result needs a player on chain")
	}
	var ratings []int64 // each seat's rating before the match, when it is ranked
	if r.ranked {
		ids := make([]uint64, len(r.players))
		var deltas [2]int64
		deltas, ratings = r.eloDeltas()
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
		if pl.kind != onChain {
			continue
		}
		p := profs[i]
		xpBefore := p.xp
		p.gain(pl.xp, pl.team == r.winner)
		var rating int64
		if r.ranked {
			rating = ratings[i]
		}
		rerank(&p, pl.playerID, format, r.ranked, isRanked[i], rating, rating+pl.eloDelta, xpBefore)
		p.remember(r, *pl)
		saveProfile(pl.playerID, p)
	}
	markRecorded(id)
	resultCount++
	enc := encodeResult(r)
	keep(enc)
	// The event keeps the whole result, proof included, in the chain's history.
	chain.Emit(
		"MatchRecorded",
		"id", strconv.FormatUint(id, 10),
		"winner", strconv.Itoa(winner),
		"ranked", strconv.FormatBool(r.ranked),
		"result", enc,
	)
}

func isRecorded(id uint64) bool {
	s, ok := recorded.Get(codec.IDKey(id / 64))
	return ok && codec.Atou(s)&(uint64(1)<<(id%64)) != 0
}

func markRecorded(id uint64) {
	var word uint64
	if s, ok := recorded.Get(codec.IDKey(id / 64)); ok {
		word = codec.Atou(s)
	}
	recorded.Set(codec.IDKey(id/64), strconv.FormatUint(word|uint64(1)<<(id%64), 10))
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
// results: "id|format|length|startAt|endedAt|recordedAt|winner|
// surrenderTeam|ranked|proof|seats", ranked as 1 or 0, the seats separated
// by ";", each as "player,team,race,score,produced,eloDelta,xp", player
// being the player's id, or "guest" or "bot" for a seat off chain.
func encodeResult(r *result) string {
	seats := ""
	for i, p := range r.players {
		if i > 0 {
			seats += ";"
		}
		seats += seatToken(p) + "," + strconv.Itoa(p.team) + "," + strconv.Itoa(p.race) + "," +
			strconv.FormatInt(p.score, 10) + "," + strconv.FormatInt(p.produced, 10) + "," +
			strconv.FormatInt(p.eloDelta, 10) + "," + strconv.FormatInt(p.xp, 10)
	}
	ranked := "0"
	if r.ranked {
		ranked = "1"
	}
	return strconv.FormatUint(r.id, 10) + "|" + strconv.Itoa(r.format) + "|" + strconv.Itoa(r.length) + "|" +
		strconv.FormatInt(r.startAt, 10) + "|" + strconv.FormatInt(r.endedAt, 10) + "|" + strconv.FormatInt(r.recordedAt, 10) + "|" +
		strconv.Itoa(r.winner) + "|" + strconv.Itoa(r.surrenderTeam) + "|" + ranked + "|" + r.proof + "|" + seats
}

// decodeResult reads a line of encodeResult; this realm wrote it.
func decodeResult(s string) *result {
	f := strings.Split(s, "|")
	r := &result{
		id:            codec.Atou(f[0]),
		format:        atoi(f[1]),
		length:        atoi(f[2]),
		startAt:       atoi64(f[3]),
		endedAt:       atoi64(f[4]),
		recordedAt:    atoi64(f[5]),
		winner:        atoi(f[6]),
		surrenderTeam: atoi(f[7]),
		ranked:        f[8] == "1",
		proof:         f[9],
	}
	for _, seat := range strings.Split(f[10], ";") {
		v := strings.Split(seat, ",")
		pl := resultPlayer{
			team: atoi(v[1]), race: atoi(v[2]), score: atoi64(v[3]),
			produced: atoi64(v[4]), eloDelta: atoi64(v[5]), xp: atoi64(v[6]),
		}
		if kind, ok := offChainKind(v[0]); ok {
			pl.kind = kind
		} else {
			pl.playerID = codec.Atou(v[0])
		}
		r.players = append(r.players, pl)
	}
	return r
}

// seatToken is the player of a seat in encodeResult: their id, or "guest" or
// "bot".
func seatToken(p resultPlayer) string {
	if p.kind != onChain {
		return p.kind.String()
	}
	return strconv.FormatUint(p.playerID, 10)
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
// the same size. The address of a seat off chain is "".
func parseSeats(seats string, n int) ([]address, []resultPlayer) {
	addrs := make([]address, n)
	rows := make([]resultPlayer, n)
	var size [2]int
	at := 0
	for i := 0; i < n; i++ {
		var f [6]string
		for k := range f {
			f[k], at = field(seats, at)
		}
		team, race := parseInt(f[1], 0, 1), parseInt(f[2], 0, numRaces-1)
		size[team]++
		rows[i] = resultPlayer{team: int(team), race: int(race), score: parseInt(f[3], 0, maxGems), produced: parseInt(f[4], 0, maxGems)}
		if kind, ok := offChainKind(f[0]); ok {
			rows[i].kind = kind // a guest or a bot gains nothing here
			continue
		}
		if len(f[0]) > 1 && f[0][0] == '#' {
			// The player the game server noted when the lobby filled, whose key left it since.
			rows[i].playerID = uint64(parseInt(f[0][1:], 1, maxPlayerID))
		} else {
			addr := address(f[0])
			if !addr.IsValid() {
				panic("game: invalid address")
			}
			addrs[i] = addr
		}
		rows[i].xp = parseInt(f[5], 0, maxSeatXP)
	}
	if at != len(seats) {
		panic("game: wrong number of seats for this format")
	}
	if size[0] != size[1] {
		panic("game: the teams must have the same size")
	}
	return addrs, rows
}

// field reads the field of seats at position at: its length, as '0' plus the
// length, then its value. It returns the value and the position after it.
func field(seats string, at int) (string, int) {
	if at >= len(seats) {
		panic("game: wrong number of seats for this format")
	}
	n := int(seats[at]) - '0'
	if n < 0 || at+1+n > len(seats) {
		panic("game: a field of the seats is cut short")
	}
	return seats[at+1 : at+1+n], at + 1 + n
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

// parseInt reads a number of the seats, between min and max.
func parseInt(s string, min, max int64) int64 {
	v, ok := codec.ParseInt(s)
	if !ok || v < min || v > max {
		panic("game: invalid seat value " + strconv.Quote(s))
	}
	return v
}

func seatsOf(format int) int {
	if format == 1 {
		return 4
	}
	return 2
}

// eloDeltas is the rating change of each team, Elo between the average
// ratings of the two teams, and the rating of each seat before the match.
func (r *result) eloDeltas() ([2]int64, []int64) {
	var teams [2][]int64
	seats := make([]int64, len(r.players))
	for i, p := range r.players {
		seats[i] = players.Elo(p.playerID, uint8(r.format))
		teams[p.team] = append(teams[p.team], seats[i])
	}
	r0, r1 := elo.TeamRating(teams[0]), elo.TeamRating(teams[1])
	score0 := elo.Draw
	switch r.winner {
	case 0:
		score0 = elo.Win
	case 1:
		score0 = elo.Loss
	}
	return [2]int64{elo.Delta(r0, r1, score0), elo.Delta(r1, r0, elo.Win-score0)}, seats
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
