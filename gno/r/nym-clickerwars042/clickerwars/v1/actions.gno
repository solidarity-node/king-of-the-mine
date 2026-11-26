package clickerwars

import (
	"chain"
	"strconv"

	rules "gno.land/p/nym-clickerwars042/rules/v1"
)

// beginAction checks that the match is running, finds the caller's seat and
// brings the match up to the current block time.
func beginAction(cur realm, id uint64) (*match, *seat, int64) {
	m := getMatch(id)
	t := now()
	if m.status(t) != StatusRunning {
		panic("clickerwars: the match is not running")
	}
	m.ensureStarted(t)
	s := m.callerSeat(cur.Previous().Address())
	m.resolveUntil(t)
	return m, s, t
}

func assertCanSpend(s *seat, t int64) {
	if t < s.hideUntil {
		panic("clickerwars: a hidden player cannot spend")
	}
}

func pay(s *seat, cost int64) {
	if s.stock < cost {
		panic("clickerwars: not enough gems")
	}
	s.stock -= cost
}

// Build buys the next copy of a building: 1 Prospector, 2 Mine Shaft, 3 Crystal Forge,
// 4 Strongbox. The Burrow (0) cannot be built.
func Build(cur realm, id uint64, building int) {
	_, s, t := beginAction(cur, id)
	if building <= int(rules.Burrow) || building >= int(rules.NumBuildings) {
		panic("clickerwars: unknown building")
	}
	assertCanSpend(s, t)
	b := rules.Building(building)
	pay(s, rules.BuildingCost(b, s.buildings[b], s.race))
	s.buildings[b]++
}

// Rush yields 15 gems plus 3 seconds of production, once per cooldown.
func Rush(cur realm, id uint64) {
	m, s, t := beginAction(cur, id)
	if t < s.cooldowns[actionRush] {
		panic("clickerwars: rush is cooling down")
	}
	gain := rules.RushGain(s.race, m.rate(s, t))
	s.stock += gain
	s.produced += gain
	s.cooldowns[actionRush] = t + rules.RushCooldown(s.race, m.length)
}

func attackAction(k rules.AttackKind) int {
	if k == rules.Rats {
		return actionRats
	}
	return actionRaid
}

// Attack launches a visible attack at the player in seat `target`: kind 0
// for Rats, 1 for a Raid. Everyone sees it coming, with its arrival time.
func Attack(cur realm, id uint64, target int, kind int) {
	m, s, t := beginAction(cur, id)
	if kind == int(rules.CaveIn) {
		panic("clickerwars: cave-in is not available yet")
	}
	if kind != int(rules.Rats) && kind != int(rules.Raid) {
		panic("clickerwars: unknown attack kind")
	}
	k := rules.AttackKind(kind)
	if target < 0 || target >= len(m.seats) {
		panic("clickerwars: unknown target")
	}
	if m.seats[target].team == s.team {
		panic("clickerwars: attack an opponent")
	}
	assertCanSpend(s, t)
	a := attackAction(k)
	if t < s.cooldowns[a] {
		panic("clickerwars: this attack is cooling down")
	}
	if s.inFlight >= rules.MaxInFlight {
		panic("clickerwars: too many attacks in flight")
	}
	arrive := t + rules.Travel(k, s.race, m.length)
	if arrive >= m.end(t) {
		panic("clickerwars: the attack would arrive after the end")
	}
	cost := rules.AttackCost(k, s.race, m.rate(s, t))
	pay(s, cost)
	s.cooldowns[a] = t + m.timings().AttackCooldown
	s.inFlight++
	m.nextEventID++
	from := m.indexOf(s)
	m.insertEvent(&event{id: m.nextEventID, kind: k, from: from, to: target, cost: cost, launched: t, arrive: arrive})
	chain.Emit("AttackLaunched",
		"match", strconv.FormatUint(m.id, 10),
		"kind", strconv.Itoa(kind),
		"from", strconv.Itoa(from),
		"to", strconv.Itoa(target),
		"arrive", strconv.FormatInt(arrive, 10),
	)
}

// BuyDefense buys a consumable defense: 0 for a Ferret, which stops the next
// wave of Rats. Traps arrive with cave-in.
func BuyDefense(cur realm, id uint64, kind int) {
	m, s, t := beginAction(cur, id)
	if kind == int(rules.Traps) {
		panic("clickerwars: traps arrive with cave-ins")
	}
	if kind != int(rules.Ferret) {
		panic("clickerwars: unknown defense")
	}
	assertCanSpend(s, t)
	pay(s, rules.DefenseCost(rules.Ferret, m.rate(s, t)))
	s.ferrets++
}

// Hide protects the caller's whole stock from raids for a while, during
// which they cannot spend.
func Hide(cur realm, id uint64) {
	m, s, t := beginAction(cur, id)
	if t < s.cooldowns[actionHide] {
		panic("clickerwars: hide is cooling down")
	}
	tm := m.timings()
	s.hideUntil = t + tm.HideDuration
	s.cooldowns[actionHide] = t + tm.HideCooldown
}

// Surrender gives up the match once the lobby is full. A team gives up when
// all its players have surrendered: the match ends at once and counts as a
// loss for that team, ratings included.
func Surrender(cur realm, id uint64) {
	m := getMatch(id)
	t := now()
	switch m.status(t) {
	case StatusReveal, StatusStarting, StatusRunning:
	default:
		panic("clickerwars: nothing to surrender")
	}
	s := m.callerSeat(cur.Previous().Address())
	if s.surrendered {
		panic("clickerwars: already surrendered")
	}
	if m.start(t) != 0 {
		m.ensureStarted(t)
		m.resolveUntil(t)
	}
	s.surrendered = true
	m.record(t, "surrender", m.indexOf(s), m.indexOf(s), 0)
	for _, other := range m.seats {
		if other.team == s.team && !other.surrendered {
			return
		}
	}
	m.endedAt = t
	m.forfeitTeam = s.team
	chain.Emit("TeamSurrendered", "match", strconv.FormatUint(m.id, 10), "team", strconv.Itoa(s.team))
}
