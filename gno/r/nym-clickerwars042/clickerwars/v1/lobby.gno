package clickerwars

import (
	"chain"
	"crypto/sha256"
	"encoding/hex"
	"strconv"

	rules "gno.land/p/nym-clickerwars042/rules/v1"
	"gno.land/r/nym-clickerwars042/players"
)

// prunedPerCall bounds how many expired lobbies one CreateMatch removes from
// the open index.
const prunedPerCall = 5

// RaceCommitment is the hash a player sends when joining: the hex sha256 of
// "race|salt|address". The app computes it locally; this read-only helper is
// for terminal players, and sends the salt to the node it queries.
func RaceCommitment(race int, salt string, addr address) string {
	sum := sha256.Sum256([]byte(strconv.Itoa(race) + "|" + salt + "|" + addr.String()))
	return hex.EncodeToString(sum[:])
}

func newSeat(playerID uint64, joinAddr address, team int, raceHash string) *seat {
	return &seat{
		playerID: playerID,
		joinAddr: joinAddr,
		team:     team,
		raceHash: raceHash,
		stock:    StartingStock,
	}
}

func parseFormat(f int) rules.Format {
	if f < 0 || f >= int(rules.NumFormats) {
		panic("clickerwars: unknown format")
	}
	return rules.Format(f)
}

func parseLength(l int) rules.Length {
	if l < 0 || l >= int(rules.NumLengths) {
		panic("clickerwars: unknown length")
	}
	return rules.Length(l)
}

func checkHash(h string) {
	if len(h) != 64 {
		panic("clickerwars: a race commitment is 64 hex characters")
	}
	if _, err := hex.DecodeString(h); err != nil {
		panic("clickerwars: a race commitment is 64 hex characters")
	}
}

// CreateMatch opens a lobby and seats the caller in team 0. format is 0 for
// 1v1 and 1 for 2v2; length is 0, 1 or 2 for 5, 10 or 60 minutes. raceHash
// is RaceCommitment(race, salt, caller).
func CreateMatch(cur realm, format, length int, raceHash string) uint64 {
	f, l := parseFormat(format), parseLength(length)
	checkHash(raceHash)
	caller := cur.Previous().Address()
	t := now()
	pid := players.PlayerOf(cross(cur), caller)

	nextMatchID++
	m := &match{
		id:            nextMatchID,
		format:        f,
		length:        l,
		createdAt:     t,
		lobbyDeadline: t + rules.TimingsFor(l).Lobby,
		winner:        -1,
		forfeitTeam:   -1,
	}
	m.seats = append(m.seats, newSeat(pid, caller, 0, raceHash))
	matches.Set(idKey(m.id), m)
	openMatches.Set(idKey(m.id), true)
	playerMatches.Set(idKey(pid)+"/"+idKey(m.id), true)
	pruneOpenMatches(t)

	chain.Emit("MatchCreated", "id", strconv.FormatUint(m.id, 10), "player", strconv.FormatUint(pid, 10))
	return m.id
}

// JoinMatch seats the caller in a lobby. team is 0 or 1, or -1 for the first
// team with a free seat. When the lobby fills, the reveal phase starts.
func JoinMatch(cur realm, id uint64, team int, raceHash string) {
	checkHash(raceHash)
	m := getMatch(id)
	t := now()
	if m.status(t) != StatusLobby {
		panic("clickerwars: this match is not open")
	}
	caller := cur.Previous().Address()
	pid := players.PlayerOf(cross(cur), caller)
	if m.seatOf(pid) != nil {
		panic("clickerwars: already in this match")
	}
	perTeam := m.format.Players() / 2
	if team == -1 {
		team = 0
		if m.teamSize(0) >= perTeam {
			team = 1
		}
	}
	if team != 0 && team != 1 {
		panic("clickerwars: team is 0, 1 or -1")
	}
	if m.teamSize(team) >= perTeam {
		panic("clickerwars: this team is full")
	}
	m.seats = append(m.seats, newSeat(pid, caller, team, raceHash))
	playerMatches.Set(idKey(pid)+"/"+idKey(m.id), true)

	if m.full() {
		m.revealDeadline = t + m.timings().Reveal
		m.ranked = true
		for _, s := range m.seats {
			if !players.IsRanked(s.playerID) {
				m.ranked = false
			}
		}
		openMatches.Remove(idKey(m.id))
	}
	chain.Emit("MatchJoined", "id", strconv.FormatUint(m.id, 10), "player", strconv.FormatUint(pid, 10))
}

// CommitRace replaces the caller's race commitment while the lobby is open,
// so a player can change their mind as often as they like while waiting.
// Races lock when the lobby fills: from then on a change could answer a race
// already revealed.
func CommitRace(cur realm, id uint64, raceHash string) {
	checkHash(raceHash)
	m := getMatch(id)
	if m.status(now()) != StatusLobby {
		panic("clickerwars: races are locked once the lobby is full")
	}
	m.callerSeat(cur.Previous().Address()).raceHash = raceHash
}

// LeaveMatch removes the caller from a lobby. An empty lobby is cancelled.
func LeaveMatch(cur realm, id uint64) {
	m := getMatch(id)
	if m.status(now()) != StatusLobby {
		panic("clickerwars: this match is not open")
	}
	s := m.callerSeat(cur.Previous().Address())
	for i, other := range m.seats {
		if other == s {
			m.seats = append(m.seats[:i], m.seats[i+1:]...)
			break
		}
	}
	playerMatches.Remove(idKey(s.playerID) + "/" + idKey(m.id))
	if len(m.seats) == 0 {
		m.cancelled = true
		openMatches.Remove(idKey(m.id))
	}
}

// RevealRace reveals the caller's race. When every race is revealed, the
// countdown starts.
func RevealRace(cur realm, id uint64, race int, salt string) {
	m := getMatch(id)
	t := now()
	if m.status(t) != StatusReveal {
		panic("clickerwars: races are not being revealed")
	}
	s := m.callerSeat(cur.Previous().Address())
	if s.revealed {
		panic("clickerwars: race already revealed")
	}
	if race < 0 || race >= int(rules.NumRaces) {
		panic("clickerwars: unknown race")
	}
	if RaceCommitment(race, salt, s.joinAddr) != s.raceHash {
		panic("clickerwars: race and salt do not match the commitment")
	}
	s.race = rules.Race(race)
	s.revealed = true

	for _, other := range m.seats {
		if !other.revealed {
			return
		}
	}
	m.startAt = t + m.timings().Countdown
}

// pruneOpenMatches drops a few lobbies that are no longer open from the open
// index, oldest first, so that the home page stays short.
func pruneOpenMatches(t int64) {
	var stale []string
	openMatches.IterateByOffset(0, prunedPerCall, func(key string, _ any) bool {
		m := matches.Get(key).(*match)
		if m.status(t) != StatusLobby {
			stale = append(stale, key)
		}
		return false
	})
	for _, key := range stale {
		openMatches.Remove(key)
	}
}
