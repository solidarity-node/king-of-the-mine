package clickerwars

import (
	"strconv"
	"strings"

	rules "gno.land/p/nym-clickerwars042/rules/v1"
	"gno.land/r/nym-clickerwars042/players"
)

// GetMatchJSON returns the state of a match at the last block time, with
// every attack that has arrived already applied and every value the app
// needs already computed: stocks, production rates, next costs, cooldowns,
// attacks in flight and the journal. Amounts are in milli-gems, rates in
// milli-gems per second, times in Unix seconds, players by seat index.
//
// Between two blocks a client extrapolates each stock as
// stock + rate × (t − now), until nextChangeAt, then reads again.
//
// It is a plain function, not a crossing one, so it can be read without a
// transaction (vm/qeval). It computes on a copy and writes nothing.
func GetMatchJSON(id uint64) string {
	t := now()
	m := getMatch(id).view(t)
	st := m.status(t)
	fields := []string{
		jField("id", jUint(m.id)),
		jField("format", jInt(int64(m.format))),
		jField("length", jInt(int64(m.length))),
		jField("status", jStr(st.String())),
		jField("now", jInt(t)),
		jField("createdAt", jInt(m.createdAt)),
		jField("lobbyDeadline", jInt(m.lobbyDeadline)),
		jField("revealDeadline", jInt(m.revealDeadline)),
		jField("startAt", jInt(m.start(t))),
		jField("endAt", jInt(m.end(t))),
		jField("ranked", jBool(m.ranked)),
		jField("forfeitTeam", jInt(int64(m.forfeitTeam))),
		jField("ratsDuration", jInt(m.timings().RatsDuration)),
		jField("hideDuration", jInt(m.timings().HideDuration)),
		jField("raidShieldDuration", jInt(m.timings().RaidShield)),
	}
	if m.settled {
		fields = append(fields, jField("winner", jInt(int64(m.winner))))
		var rows []string
		for _, p := range m.summary {
			rows = append(rows, jObj(
				jField("playerId", jUint(p.playerID)),
				jField("name", jStr(playerName(p.playerID))),
				jField("team", jInt(int64(p.team))),
				jField("race", jInt(int64(p.race))),
				jField("score", jInt(p.score)),
				jField("produced", jInt(p.produced)),
				jField("eloDelta", jInt(p.eloDelta)),
			))
		}
		fields = append(fields, jField("summary", jArr(rows)))
		return jObj(fields...)
	}

	running := st == StatusRunning
	var rows []string
	for i, s := range m.seats {
		rows = append(rows, m.seatJSON(i, s, t, running))
	}
	var incoming []string
	for _, e := range m.events {
		incoming = append(incoming, jObj(
			jField("id", jUint(e.id)),
			jField("kind", jInt(int64(e.kind))),
			jField("from", strconv.Itoa(e.from)),
			jField("to", strconv.Itoa(e.to)),
			jField("launchedAt", jInt(e.launched)),
			jField("arriveAt", jInt(e.arrive)),
		))
	}
	var journal []string
	for _, l := range m.log {
		journal = append(journal, jObj(
			jField("at", jInt(l.at)),
			jField("what", jStr(l.what)),
			jField("from", strconv.Itoa(l.from)),
			jField("to", strconv.Itoa(l.to)),
			jField("amount", jInt(l.amount)),
		))
	}
	fields = append(fields,
		jField("players", jArr(rows)),
		jField("incoming", jArr(incoming)),
		jField("log", jArr(journal)),
	)
	return jObj(fields...)
}

func (m *match) seatJSON(i int, s *seat, t int64, running bool) string {
	race, public := m.effectiveRace(s, t)
	var rate int64
	if running {
		rate = m.rate(s, t)
	}
	current := m.rate(s, t)

	buildings := make([]string, 0, int(rules.NumBuildings))
	costs := make([]string, 0, int(rules.NumBuildings))
	for b := rules.Burrow; b < rules.NumBuildings; b++ {
		n := s.buildings[b]
		if b == rules.Burrow {
			n = 1
		}
		buildings = append(buildings, strconv.Itoa(n))
		if b == rules.Burrow || !public {
			costs = append(costs, "0")
		} else {
			costs = append(costs, jInt(rules.BuildingCost(b, s.buildings[b], race)))
		}
	}

	gains := make([]string, 0, int(rules.NumBuildings))
	for b := rules.Burrow; b < rules.NumBuildings; b++ {
		if b == rules.Burrow || !public {
			gains = append(gains, "0")
			continue
		}
		more := s.buildings
		more[b]++
		gains = append(gains, jInt(rules.BaseRate(race, more)-rules.BaseRate(race, s.buildings)))
	}

	raceValue := int64(-1)
	var rushGain, ratsCost, raidCost, ferretCost, protection, ratsTravel, raidTravel int64
	if public {
		protection = rules.StrongboxProtection(race, s.buildings[rules.Strongbox])
		ratsTravel = rules.Travel(rules.Rats, race, m.length)
		raidTravel = rules.Travel(rules.Raid, race, m.length)
		raceValue = int64(race)
		rushGain = rules.RushGain(race, current)
		ratsCost = rules.AttackCost(rules.Rats, race, current)
		raidCost = rules.AttackCost(rules.Raid, race, current)
		ferretCost = rules.DefenseCost(rules.Ferret, current)
	}

	var effects []string
	for _, e := range s.effects {
		effects = append(effects, jObj(
			jField("start", jInt(e.Start)),
			jField("end", jInt(e.End)),
			jField("delta", jInt(e.Delta)),
		))
	}

	return jObj(
		jField("seat", strconv.Itoa(i)),
		jField("playerId", jUint(s.playerID)),
		jField("name", jStr(playerName(s.playerID))),
		jField("team", jInt(int64(s.team))),
		jField("race", jInt(raceValue)),
		jField("revealed", jBool(s.revealed)),
		jField("surrendered", jBool(s.surrendered)),
		jField("stock", jInt(s.stock)),
		jField("produced", jInt(s.produced)),
		jField("rate", jInt(rate)),
		jField("nextChangeAt", jInt(m.nextChange(s, t))),
		jField("buildings", jArr(buildings)),
		jField("nextCost", jArr(costs)),
		jField("buildingGain", jArr(gains)),
		jField("protection", jInt(protection)),
		jField("attackTravel", jArr([]string{jInt(ratsTravel), jInt(raidTravel)})),
		jField("rushGain", jInt(rushGain)),
		jField("rushReadyAt", jInt(s.cooldowns[actionRush])),
		jField("attackCost", jArr([]string{jInt(ratsCost), jInt(raidCost)})),
		jField("attackReadyAt", jArr([]string{jInt(s.cooldowns[actionRats]), jInt(s.cooldowns[actionRaid])})),
		jField("inFlight", strconv.Itoa(s.inFlight)),
		jField("ferretCost", jInt(ferretCost)),
		jField("ferrets", strconv.Itoa(s.ferrets)),
		jField("hideUntil", jInt(s.hideUntil)),
		jField("hideReadyAt", jInt(s.cooldowns[actionHide])),
		jField("raidShieldUntil", jInt(s.raidShieldUntil)),
		jField("effects", jArr(effects)),
		jField("powerUsed", jBool(s.powerUsed)),
	)
}

// nextChange is the next time the stock or production of seat s changes
// other than by its own rate: the next start or end of one of its effects,
// the next attack arrival, or the end of the match.
func (m *match) nextChange(s *seat, t int64) int64 {
	next := m.end(t)
	earlier := func(x int64) {
		if x > t && (next == 0 || x < next) {
			next = x
		}
	}
	for _, e := range s.effects {
		earlier(e.Start)
		earlier(e.End)
	}
	if len(m.events) > 0 {
		earlier(m.events[0].arrive)
	}
	return next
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
