package clickerwars

import (
	"strconv"
	"strings"

	"gno.land/r/nym-clickerwars042/players"
)

const maxPlayerListed = 10

// ResultJSON is the result of a match, for the game server and other
// clients: scores in milli-gems, players in seat order.
func ResultJSON(id uint64) string {
	r, ok := getResult(id)
	if !ok {
		panic("clickerwars: unknown match")
	}
	var rows []string
	for _, p := range r.players {
		rows = append(rows, jObj(
			jField("playerId", jUint(p.playerID)),
			jField("name", jStr(playerName(p.playerID))),
			jField("team", strconv.Itoa(p.team)),
			jField("race", strconv.Itoa(p.race)),
			jField("score", jInt(p.score)),
			jField("produced", jInt(p.produced)),
			jField("eloDelta", jInt(p.eloDelta)),
			jField("xp", jInt(p.xp)),
			jField("bonusXP", jInt(p.bonusXP)),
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

// PlayerResultsJSON lists the latest results of a player, newest first.
func PlayerResultsJSON(playerID uint64) string {
	prefix := idKey(playerID) + "/"
	var rows []string
	playerResults.ReverseIterate(prefix, prefix+"~", func(key string, _ any) bool {
		id, _ := strconv.ParseUint(strings.TrimPrefix(key, prefix), 10, 64)
		r, _ := getResult(id)
		for _, p := range r.players {
			if p.playerID != playerID {
				continue
			}
			rows = append(rows, jObj(
				jField("id", jUint(r.id)),
				jField("format", strconv.Itoa(r.format)),
				jField("length", strconv.Itoa(r.length)),
				jField("endedAt", jInt(r.endedAt)),
				jField("won", jBool(r.winner == p.team)),
				jField("draw", jBool(r.winner == -1)),
				jField("eloDelta", jInt(p.eloDelta)),
				jField("xp", jInt(p.xp)),
			))
		}
		return len(rows) >= maxPlayerListed
	})
	return jArr(rows)
}

// ResultCount is the number of matches on record.
func ResultCount() int {
	return results.Size()
}

func playerName(id uint64) string {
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
