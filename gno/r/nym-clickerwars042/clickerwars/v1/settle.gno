package clickerwars

import (
	"chain"
	"strconv"

	"gno.land/p/nym-clickerwars042/elo/v1"
	"gno.land/r/nym-clickerwars042/players"
)

// Settle freezes the scores of an ended match, updates ratings if the match
// is ranked, and compacts the match into a short summary. Anyone can call it;
// a second call does nothing.
func Settle(cur realm, id uint64) {
	m := getMatch(id)
	if m.settled {
		return
	}
	t := now()
	if m.status(t) != StatusEnded {
		panic("clickerwars: the match has not ended")
	}
	if t < m.settleableAt(t) {
		panic("clickerwars: the last mined gems may still arrive; settle in a few seconds")
	}
	m.ensureStarted(t)
	m.resolveUntil(m.end(t))

	var score, produced [2]int64
	for _, s := range m.seats {
		score[s.team] += s.stock
		produced[s.team] += s.produced
	}
	m.winner = -1
	switch {
	case m.forfeitTeam >= 0:
		m.winner = 1 - m.forfeitTeam
	case score[0] > score[1]:
		m.winner = 0
	case score[1] > score[0]:
		m.winner = 1
	case produced[0] > produced[1]:
		m.winner = 0
	case produced[1] > produced[0]:
		m.winner = 1
	}

	var deltas [2]int64
	if m.ranked {
		deltas = m.eloDeltas()
		ids := make([]uint64, len(m.seats))
		perSeat := make([]int64, len(m.seats))
		for i, s := range m.seats {
			ids[i] = s.playerID
			perSeat[i] = deltas[s.team]
		}
		players.ApplyElo(cross(cur), uint8(m.format), ids, perSeat)
	}

	m.summary = make([]summaryPlayer, len(m.seats))
	for i, s := range m.seats {
		m.summary[i] = summaryPlayer{
			playerID: s.playerID,
			team:     s.team,
			race:     s.race,
			score:    s.stock,
			produced: s.produced,
			eloDelta: deltas[s.team],
		}
	}
	m.seats = nil
	m.events = nil
	m.log = nil
	m.settled = true
	chain.Emit("MatchSettled", "id", strconv.FormatUint(m.id, 10), "winner", strconv.Itoa(m.winner))
}

// eloDeltas returns the rating change of each team, computed on the teams'
// average ratings.
func (m *match) eloDeltas() [2]int64 {
	var ratings [2][]int64
	for _, s := range m.seats {
		ratings[s.team] = append(ratings[s.team], players.Elo(s.playerID, uint8(m.format)))
	}
	r0, r1 := elo.TeamRating(ratings[0]), elo.TeamRating(ratings[1])
	score0 := elo.Draw
	switch m.winner {
	case 0:
		score0 = elo.Win
	case 1:
		score0 = elo.Loss
	}
	return [2]int64{
		elo.Delta(r0, r1, score0),
		elo.Delta(r1, r0, elo.Win-score0),
	}
}
