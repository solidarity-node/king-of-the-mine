package clickerwars

import (
	"strconv"
	"strings"

	"gno.land/r/nym-clickerwars042/players"
)

// ResultJSON is the result of a match among the last recentKept, for the
// game server and other clients: scores in milli-gems, players in seat
// order, each of "kind" "player", or "guest" or "bot" with "playerId" 0. An older result is in the MatchRecorded event of its transaction.
func ResultJSON(id uint64) string {
	r, ok := getResult(id)
	if !ok {
		if isRecorded(id) {
			panic("clickerwars: only the last " + strconv.Itoa(recentKept) + " results are kept; see the MatchRecorded event of this match")
		}
		panic("clickerwars: unknown match")
	}
	var rows []string
	for _, p := range r.players {
		rows = append(rows, jObj(
			jField("playerId", jUint(p.playerID)),
			jField("kind", jStr(kindName(p.kind))),
			jField("name", jStr(playerName(p.playerID))),
			jField("team", strconv.Itoa(p.team)),
			jField("race", strconv.Itoa(p.race)),
			jField("score", jInt(p.score)),
			jField("produced", jInt(p.produced)),
			jField("eloDelta", jInt(p.eloDelta)),
			jField("xp", jInt(p.xp)),
		))
	}
	return jObj(
		jField("id", jUint(r.id)),
		jField("format", strconv.Itoa(r.format)),
		jField("length", strconv.Itoa(r.length)),
		jField("startAt", jInt(r.startAt)),
		jField("endedAt", jInt(r.endedAt)),
		jField("recordedAt", jInt(r.recordedAt)),
		jField("winner", strconv.Itoa(r.winner)),
		jField("forfeitTeam", strconv.Itoa(r.forfeitTeam)),
		jField("ranked", jBool(r.ranked)),
		jField("proof", jStr(r.proof)),
		jField("players", jArr(rows)),
	)
}

// PlayerResultsJSON lists the last matches of a player, newest first, as
// their profile remembers them (lastKept at most).
func PlayerResultsJSON(playerID uint64) string {
	var rows []string
	for _, m := range profileOf(playerID).lastMatches() {
		rows = append(rows, jObj(
			jField("id", jUint(m.id)),
			jField("format", strconv.Itoa(m.format)),
			jField("length", strconv.Itoa(m.length)),
			jField("won", jBool(m.outcome == 1)),
			jField("draw", jBool(m.outcome == 0)),
			jField("ranked", jBool(m.ranked)),
			jField("eloDelta", jInt(m.eloDelta)),
			jField("xp", jInt(m.xp)),
		))
	}
	return jArr(rows)
}

// ResultCount is the number of matches recorded.
func ResultCount() int64 {
	return resultCount
}

// kindName is the kind of a seat in ResultJSON.
func kindName(kind int) string {
	switch kind {
	case guestSeat:
		return "guest"
	case botSeat:
		return "bot"
	}
	return "player"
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

// A minimal JSON writer: exact integers, and strings escaped per RFC 8259.
// The builder of p/onbloc/json/v0 encodes numbers as float64, which loses
// precision on large integers.

func jObj(fields ...string) string  { return "{" + strings.Join(fields, ",") + "}" }
func jArr(items []string) string    { return "[" + strings.Join(items, ",") + "]" }
func jField(key, raw string) string { return jStr(key) + ":" + raw }
func jInt(v int64) string           { return strconv.FormatInt(v, 10) }
func jUint(v uint64) string         { return strconv.FormatUint(v, 10) }

func jBool(v bool) string {
	if v {
		return "true"
	}
	return "false"
}

func jStr(s string) string {
	const hexDigits = "0123456789abcdef"
	var b strings.Builder
	b.WriteByte('"')
	for i := 0; i < len(s); i++ {
		c := s[i]
		switch {
		case c == '"' || c == '\\':
			b.WriteByte('\\')
			b.WriteByte(c)
		case c < 0x20:
			b.WriteString("\\u00")
			b.WriteByte(hexDigits[c>>4])
			b.WriteByte(hexDigits[c&0xf])
		default:
			b.WriteByte(c)
		}
	}
	b.WriteByte('"')
	return b.String()
}
