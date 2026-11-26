package clickerwars

import rules "gno.land/p/nym-clickerwars042/rules/v1"

// ensureStarted fixes the start of a match whose reveal deadline passed, and
// gives the default race to players who did not reveal.
func (m *match) ensureStarted(t int64) {
	if m.startAt == 0 {
		m.startAt = m.start(t)
	}
	for _, s := range m.seats {
		if !s.revealed && !s.defaulted {
			s.race = rules.Gnome
			s.defaulted = true
			s.powerUsed = true
		}
	}
}

// produced is what seat s produces from its last update to t, without
// changing anything. t is clamped to the end of the match.
func (m *match) produced(s *seat, t int64) (amount int64, until int64) {
	start, end := m.start(t), m.end(t)
	if start == 0 {
		return 0, s.lastUpdate
	}
	if t > end {
		t = end
	}
	last := s.lastUpdate
	if last < start {
		last = start
	}
	if t <= last {
		return 0, last
	}
	race, _ := m.effectiveRace(s, t)
	base := rules.BaseRate(race, s.buildings)
	return rules.Produced(base, s.effects, last, t), t
}

// update writes the production of seat s up to t.
func (m *match) update(s *seat, t int64) {
	amount, until := m.produced(s, t)
	s.stock += amount
	s.produced += amount
	s.lastUpdate = until
	m.pruneEffects(s, until)
}

func (m *match) pruneEffects(s *seat, t int64) {
	kept := s.effects[:0]
	for _, e := range s.effects {
		if e.End > t {
			kept = append(kept, e)
		}
	}
	s.effects = kept
}

// resolveUntil brings the match up to t: every attack that arrived by t is
// applied in arrival order, both players being first brought up to its
// arrival time; then every player is updated to t. t is clamped to the end,
// so attacks still travelling when a team surrenders never land.
func (m *match) resolveUntil(t int64) {
	if end := m.end(t); end != 0 && t > end {
		t = end
	}
	for len(m.events) > 0 && m.events[0].arrive <= t {
		e := m.events[0]
		m.events = m.events[1:]
		m.update(m.seats[e.from], e.arrive)
		m.update(m.seats[e.to], e.arrive)
		m.apply(e)
	}
	for _, s := range m.seats {
		m.update(s, t)
	}
}

// apply resolves an attack at its arrival time. Defenses are checked now,
// not when the attack was launched.
func (m *match) apply(e *event) {
	from, to := m.seats[e.from], m.seats[e.to]
	t := e.arrive
	from.inFlight--
	switch e.kind {
	case rules.Rats:
		if to.ferrets > 0 {
			to.ferrets--
			m.record(t, "rats_blocked", e.from, e.to, 0)
			return
		}
		x := rules.RatsDiversion(m.rate(to, t))
		if x > 0 {
			end := t + m.timings().RatsDuration
			to.effects = append(to.effects, rules.Effect{Start: t, End: end, Delta: -x})
			from.effects = append(from.effects, rules.Effect{Start: t, End: end, Delta: x})
		}
		m.record(t, "rats", e.from, e.to, x)
	case rules.Raid:
		if t < to.hideUntil || t < to.raidShieldUntil {
			m.record(t, "raid_blocked", e.from, e.to, 0)
			return
		}
		attacker, _ := m.effectiveRace(from, t)
		target, _ := m.effectiveRace(to, t)
		loot := rules.RaidLoot(to.stock, rules.StrongboxProtection(target, to.buildings[rules.Strongbox]), attacker, e.cost)
		to.stock -= loot
		from.stock += loot
		if loot > 0 {
			to.raidShieldUntil = t + m.timings().RaidShield
		}
		m.record(t, "raid", e.from, e.to, loot)
	}
}

// insertEvent keeps the events sorted by arrival time, then by id.
func (m *match) insertEvent(e *event) {
	m.events = append(m.events, e)
	for i := len(m.events) - 1; i > 0; i-- {
		a, b := m.events[i-1], m.events[i]
		if a.arrive < b.arrive || (a.arrive == b.arrive && a.id < b.id) {
			break
		}
		m.events[i-1], m.events[i] = b, a
	}
}

// rate is the current production of seat s, in MG per second.
func (m *match) rate(s *seat, t int64) int64 {
	race, _ := m.effectiveRace(s, t)
	return rules.RateAt(rules.BaseRate(race, s.buildings), s.effects, t)
}

// snapshot is a deep copy of the match that can be resolved without
// changing the stored state.
func (m *match) snapshot() *match {
	c := *m
	c.seats = make([]*seat, len(m.seats))
	for i, s := range m.seats {
		cs := *s
		cs.effects = append([]rules.Effect(nil), s.effects...)
		c.seats[i] = &cs
	}
	c.events = make([]*event, len(m.events))
	for i, e := range m.events {
		ce := *e
		c.events[i] = &ce
	}
	c.log = append([]logEntry(nil), m.log...)
	return &c
}

// view is the match as it stands at t, with every arrived attack applied.
// Reads use it, so that an attack that landed shows before anyone acts.
func (m *match) view(t int64) *match {
	v := m.snapshot()
	if !v.settled && v.start(t) != 0 {
		v.ensureStarted(t)
		v.resolveUntil(t)
	}
	return v
}
