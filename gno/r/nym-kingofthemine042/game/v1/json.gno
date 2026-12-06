package game

import (
	"strconv"

	"gno.land/p/nym-kingofthemine042/codec/v1"
	"gno.land/r/nym-kingofthemine042/players"
)

// ResultJSON is the result of a match among the last recentKept, for the
// game server and other clients: scores in milli-gems, players in seat
// order, each of "kind" "player", or "guest" or "bot" with "playerId" 0.
// "surrenderTeam" is the team that surrendered, -1 if none. An older result
// is in the MatchRecorded event of its transaction.
func ResultJSON(id uint64) string {
	r, ok := getResult(id)
	if !ok {
		if isRecorded(id) {
			panic("game: only the last " + strconv.Itoa(recentKept) + " results are kept; see the MatchRecorded event of this match")
		}
		panic("game: unknown match")
	}
	var rows []string
	for _, p := range r.players {
		rows = append(rows, codec.Obj(
			codec.Field("playerId", codec.Uint(p.playerID)),
			codec.Field("kind", codec.Str(p.kind.String())),
			codec.Field("name", codec.Str(playerName(p.playerID))),
			codec.Field("team", strconv.Itoa(p.team)),
			codec.Field("race", strconv.Itoa(p.race)),
			codec.Field("score", codec.Int(p.score)),
			codec.Field("produced", codec.Int(p.produced)),
			codec.Field("eloDelta", codec.Int(p.eloDelta)),
			codec.Field("xp", codec.Int(p.xp)),
		))
	}
	return codec.Obj(
		codec.Field("id", codec.Uint(r.id)),
		codec.Field("format", strconv.Itoa(r.format)),
		codec.Field("length", strconv.Itoa(r.length)),
		codec.Field("startAt", codec.Int(r.startAt)),
		codec.Field("endedAt", codec.Int(r.endedAt)),
		codec.Field("recordedAt", codec.Int(r.recordedAt)),
		codec.Field("winner", strconv.Itoa(r.winner)),
		codec.Field("surrenderTeam", strconv.Itoa(r.surrenderTeam)),
		codec.Field("ranked", codec.Bool(r.ranked)),
		codec.Field("proof", codec.Str(r.proof)),
		codec.Field("players", codec.Arr(rows)),
	)
}

// PlayerResultsJSON lists the last matches of a player, newest first, as
// their profile remembers them (lastKept at most).
func PlayerResultsJSON(playerID uint64) string {
	var rows []string
	for _, m := range profileOf(playerID).lastMatches() {
		rows = append(rows, codec.Obj(
			codec.Field("id", codec.Uint(m.id)),
			codec.Field("format", strconv.Itoa(m.format)),
			codec.Field("length", strconv.Itoa(m.length)),
			codec.Field("won", codec.Bool(m.outcome == 1)),
			codec.Field("draw", codec.Bool(m.outcome == 0)),
			codec.Field("ranked", codec.Bool(m.ranked)),
			codec.Field("eloDelta", codec.Int(m.eloDelta)),
			codec.Field("xp", codec.Int(m.xp)),
		))
	}
	return codec.Arr(rows)
}

// ResultCount is the number of matches recorded.
func ResultCount() int64 {
	return resultCount
}

func playerName(id uint64) string {
	if id == 0 {
		return ""
	}
	if p, ok := players.Player(id); ok {
		return p.Name
	}
	return ""
}
