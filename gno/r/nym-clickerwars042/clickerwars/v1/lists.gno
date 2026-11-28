package clickerwars

import (
	"strconv"
	"strings"
)

const (
	maxOpenListed   = 20
	maxPlayerListed = 10
	settleScan      = 100
)

// OpenMatchesJSON lists the lobbies that are still open, oldest first, at
// most 20: id, format, length, seats taken, seats in total, the free seats
// of each team, and the lobby deadline. Read without a transaction.
func OpenMatchesJSON() string {
	t := now()
	var rows []string
	openMatches.Iterate("", "", func(key string, _ any) bool {
		m := matches.Get(key).(*match)
		if m.status(t) != StatusLobby {
			return false
		}
		perTeam := m.format.Players() / 2
		rows = append(rows, jObj(
			jField("id", jUint(m.id)),
			jField("format", jInt(int64(m.format))),
			jField("length", jInt(int64(m.length))),
			jField("taken", strconv.Itoa(len(m.seats))),
			jField("seats", strconv.Itoa(m.format.Players())),
			jField("free", jArr([]string{
				strconv.Itoa(perTeam - m.teamSize(0)),
				strconv.Itoa(perTeam - m.teamSize(1)),
			})),
			jField("lobbyDeadline", jInt(m.lobbyDeadline)),
		))
		return len(rows) >= maxOpenListed
	})
	return jArr(rows)
}

// PlayerMatchesJSON lists the latest matches of a player, newest first, at
// most 10, with their status, so that the app can resume a match after a
// reload. Read without a transaction.
func PlayerMatchesJSON(playerID uint64) string {
	t := now()
	prefix := idKey(playerID) + "/"
	var rows []string
	// Keys are "player/match" with fixed-width ids, so the player's matches
	// form one contiguous, ordered range.
	playerMatches.ReverseIterate(prefix, prefix+"~", func(key string, _ any) bool {
		m := matches.Get(strings.TrimPrefix(key, prefix)).(*match)
		rows = append(rows, jObj(
			jField("id", jUint(m.id)),
			jField("format", jInt(int64(m.format))),
			jField("length", jInt(int64(m.length))),
			jField("status", jStr(m.status(t).String())),
		))
		return len(rows) >= maxPlayerListed
	})
	return jArr(rows)
}

// PendingSettlementsJSON lists the ids of matches that have ended and can be
// settled (the 10 seconds left for the last mined gems are over), among the
// 100 latest matches. The server's sweep settles them when no player did.
// Read without a transaction.
func PendingSettlementsJSON() string {
	t := now()
	var ids []string
	matches.ReverseIterateByOffset(0, settleScan, func(_ string, v any) bool {
		m := v.(*match)
		if m.status(t) == StatusEnded && t >= m.settleableAt(t) {
			ids = append(ids, jUint(m.id))
		}
		return false
	})
	return jArr(ids)
}
