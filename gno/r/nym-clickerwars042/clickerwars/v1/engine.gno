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
	base := rules.BaseRate(race, s.buildings, s.heroes)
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
// not when the attack was launched. A target whose Sentinel's Return to
// Sender is open sends it back: it lands on its sender instead, once.
func (m *match) apply(e *event) {
	from, to := m.seats[e.from], m.seats[e.to]
	t := e.arrive
	from.inFlight--
	if t < to.heroUntil[rules.Sentinel] {
		to.heroUntil[rules.Sentinel] = 0
		m.record(t, "returned", e.from, e.to, 0)
		m.land(e, e.from, e.to)
		return
	}
	m.land(e, e.to, e.from)
}

// land applies attack e to the seat `victim`, for the benefit of the seat
// `winner`: the sender, or the Sentinel who sent it back. The attack keeps
// the force its sender gave it, and meets the victim's defenses.
func (m *match) land(e *event, victim, winner int) {
	v, w, sender := m.seats[victim], m.seats[winner], m.seats[e.from]
	t := e.arrive
	switch e.kind {
	case rules.Rats:
		if v.ferrets > 0 {
			v.ferrets--
			m.record(t, "rats_blocked", winner, victim, 0)
			return
		}
		x := rules.RatsDiversion(m.rate(v, t), sender.heroes)
		if x > 0 {
			end := t + m.timings().RatsDuration
			v.effects = append(v.effects, rules.Effect{Start: t, End: end, Delta: -x, Source: e.id})
			w.effects = append(w.effects, rules.Effect{Start: t, End: end, Delta: x, Source: e.id})
		}
		m.record(t, "rats", winner, victim, x)
	case rules.Raid:
		if t < v.hideUntil || t < v.raidShieldUntil {
			m.record(t, "raid_blocked", winner, victim, 0)
			return
		}
		attacker, _ := m.effectiveRace(sender, t)
		target, _ := m.effectiveRace(v, t)
		var protection int64
		if !e.wallwalk {
			protection = rules.StrongboxProtection(target, v.buildings[rules.Strongbox])
		}
		loot := rules.RaidLoot(v.stock, protection, attacker, sender.heroes, e.cost)
		v.stock -= loot
		w.stock += loot
		if loot > 0 {
			v.raidShieldUntil = t + m.timings().RaidShield
		}
		m.record(t, "raid", winner, victim, loot)
	}
}

// hunt drives the Rats out of seat s's mine at t, and stops the gain of the
// players they feed. It returns the production given back, in MG per second.
func (m *match) hunt(s *seat, t int64) int64 {
	var back int64
	for i := range s.effects {
		e := s.effects[i]
		if e.Delta >= 0 || e.Source == 0 || e.Start > t || e.End <= t {
			continue
		}
		back -= e.Delta
		s.effects[i].End = t
		for _, other := range m.seats {
			for j := range other.effects {
				if other.effects[j].Source == e.Source && other.effects[j].Delta > 0 && other.effects[j].End > t {
					other.effects[j].End = t
				}
			}
		}
	}
	for _, other := range m.seats {
		m.pruneEffects(other, t)
	}
	return back
}

// ratsOn is the production, in MG per second, that Rats divert from seat s
// at t: what a Hunt would give back.
func (m *match) ratsOn(s *seat, t int64) int64 {
	var x int64
	for _, e := range s.effects {
		if e.Delta < 0 && e.Source != 0 && e.Start <= t && t < e.End {
			x -= e.Delta
		}
	}
	return x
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
	return rules.RateAt(rules.BaseRate(race, s.buildings, s.heroes), s.effects, t)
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
