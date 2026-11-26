package players

import (
	"chain"
	"strconv"
)

func assertGame(cur realm) {
	if gameRealm == "" || cur.Previous().PkgPath() != gameRealm {
		panic("players: only the authorized game realm can do this")
	}
}

// PlayerOf returns the id of the player holding addr, creating the player on
// its first action. Only the authorized game realm can call it.
func PlayerOf(cur realm, addr address) uint64 {
	assertGame(cur)
	return getOrCreate(addr).id
}

// ApplyElo adds deltas[i] to the rating of playerIDs[i] in the given format.
// Only the authorized game realm can call it, and only for ranked players.
func ApplyElo(cur realm, format uint8, playerIDs []uint64, deltas []int64) {
	assertGame(cur)
	if len(playerIDs) != len(deltas) {
		panic("players: one delta per player")
	}
	for i, id := range playerIDs {
		p := mustPlayer(id)
		if !isRanked(p) {
			panic("players: only ranked players have a rating")
		}
		setElo(p, format, eloOf(p, format)+deltas[i])
		chain.Emit("EloUpdated",
			"id", strconv.FormatUint(id, 10),
			"format", strconv.Itoa(int(format)),
			"elo", strconv.FormatInt(eloOf(p, format), 10),
		)
	}
}
