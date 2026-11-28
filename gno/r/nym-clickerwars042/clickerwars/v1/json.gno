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
		jField("maxClicksPerSecond", jInt(rules.MaxClicksPerSecond)),
		jField("mineWindow", jInt(rules.MineWindow)),
		jField("mineGrace", jInt(rules.MineGrace)),
		jField("maxHeroes", strconv.Itoa(rules.MaxHeroes)),
		jField("maxHeroLevel", strconv.Itoa(rules.MaxHeroLevel)),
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
	milestones := make([]string, 0, int(rules.NumBuildings))
	nextMilestones := make([]string, 0, int(rules.NumBuildings))
	for b := rules.Burrow; b < rules.NumBuildings; b++ {
		n := s.buildings[b]
		if b == rules.Burrow {
			n = 1
		}
		buildings = append(buildings, strconv.Itoa(n))
		milestones = append(milestones, jInt(rules.Milestone(b, n)))
		nextMilestones = append(nextMilestones, strconv.Itoa(rules.NextMilestone(b, n)))
		if b == rules.Burrow || !public {
			costs = append(costs, "0")
		} else {
			costs = append(costs, jInt(rules.BuildingCost(b, s.buildings[b], race, s.heroes)))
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
		gains = append(gains, jInt(rules.BaseRate(race, more, s.heroes)-rules.BaseRate(race, s.buildings, s.heroes)))
	}

	raceValue := int64(-1)
	var ratsCost, raidCost, ferretCost, protection, protectionNext, ratsTravel, raidTravel int64
	var clickGain, pickaxeNext, instinctNext int64
	if public {
		protection = rules.StrongboxProtection(race, s.buildings[rules.Strongbox])
		protectionNext = rules.StrongboxProtection(race, s.buildings[rules.Strongbox]+1)
		ratsTravel = rules.Travel(rules.Rats, race, m.length)
		raidTravel = rules.Travel(rules.Raid, race, m.length)
		raceValue = int64(race)
		clickGain = m.clickGain(s, t)
		pickaxeNext = rules.ClickGain(race, s.upgrades[rules.Pickaxe]+1, s.upgrades[rules.Instinct], current)
		instinctNext = rules.ClickGain(race, s.upgrades[rules.Pickaxe], s.upgrades[rules.Instinct]+1, current)
		ratsCost = rules.AttackCost(rules.Rats, race, current)
		raidCost = rules.AttackCost(rules.Raid, race, current)
		ferretCost = rules.DefenseCost(rules.Ferret, current, s.heroes)
	}

	loot := make([]string, 0, len(m.seats))
	rats := make([]string, 0, len(m.seats))
	for _, target := range m.seats {
		loot = append(loot, jInt(m.raidEstimate(s, target, t)))
		rats = append(rats, jInt(m.ratsEstimate(s, target, t)))
	}

	hireCost := int64(0)
	if public && s.heroes.Count() < rules.MaxHeroes {
		hireCost = rules.HireCost(s.heroes.Count())
	}
	heroes := make([]string, 0, int(rules.NumHeroes))
	for x := rules.Hero(0); x < rules.NumHeroes; x++ {
		heroes = append(heroes, m.heroJSON(s, x, race, public, t))
	}

	var effects []string
	for _, e := range s.effects {
		effects = append(effects, jObj(
			jField("start", jInt(e.Start)),
			jField("end", jInt(e.End)),
			jField("delta", jInt(e.Delta)),
			jField("source", jUint(e.Source)),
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
		jField("milestone", jArr(milestones)),
		jField("nextMilestone", jArr(nextMilestones)),
		jField("buildingGain", jArr(gains)),
		jField("protection", jInt(protection)),
		jField("protectionNext", jInt(protectionNext)),
		jField("ratsLoss", jArr(rats)),
		jField("raidLoot", jArr(loot)),
		jField("attackTravel", jArr([]string{jInt(ratsTravel), jInt(raidTravel)})),
		jField("clickGain", jInt(clickGain)),
		jField("clickGainAfter", jArr([]string{jInt(pickaxeNext), jInt(instinctNext)})),
		jField("minedAt", jInt(s.minedAt)),
		jField("mineBank", jInt(s.mineBank)),
		jField("upgrades", jArr([]string{strconv.Itoa(s.upgrades[rules.Pickaxe]), strconv.Itoa(s.upgrades[rules.Instinct])})),
		jField("upgradeCost", jArr([]string{
			jInt(rules.UpgradeCost(rules.Pickaxe, s.upgrades[rules.Pickaxe])),
			jInt(rules.UpgradeCost(rules.Instinct, s.upgrades[rules.Instinct])),
		})),
		jField("attackCost", jArr([]string{jInt(ratsCost), jInt(raidCost)})),
		jField("attackReadyAt", jArr([]string{jInt(s.cooldowns[actionRats]), jInt(s.cooldowns[actionRaid])})),
		jField("inFlight", strconv.Itoa(s.inFlight)),
		jField("ferretCost", jInt(ferretCost)),
		jField("ferrets", strconv.Itoa(s.ferrets)),
		jField("hideUntil", jInt(s.hideUntil)),
		jField("hideReadyAt", jInt(s.cooldowns[actionHide])),
		jField("raidShieldUntil", jInt(s.raidShieldUntil)),
		jField("effects", jArr(effects)),
		jField("hireCost", jInt(hireCost)),
		jField("wallwalk", jBool(s.wallwalk)),
		jField("heroes", jArr(heroes)),
	)
}

// heroJSON describes hero x of seat s: its level and timers, and the values
// of its passive and active, at its level, or at level 1 before it is hired,
// then at the next level.
func (m *match) heroJSON(s *seat, x rules.Hero, race rules.Race, public bool, t int64) string {
	level := s.heroes[x]
	shown := level
	if shown == 0 {
		shown = 1
	}
	next := shown + 1
	if next > rules.MaxHeroLevel {
		next = shown
	}
	var levelCost, value int64
	if level > 0 && level < rules.MaxHeroLevel {
		levelCost = rules.HeroLevelCost(s.heroRank[x], level)
	}
	if public {
		switch x {
		case rules.Foreman:
			h := s.heroes
			h[x] = shown
			value = rules.BuildingsRate(race, s.buildings, h)
		case rules.Engineer:
			value = rules.MaxClicksPerSecond * m.clickGain(s, t)
		case rules.FerretBreeder:
			value = m.ratsOn(s, t)
		}
	}
	return jObj(
		jField("level", strconv.Itoa(level)),
		jField("readyAt", jInt(s.heroReadyAt[x])),
		jField("until", jInt(s.heroUntil[x])),
		jField("levelCost", jInt(levelCost)),
		jField("passive", jInt(rules.HeroPassive(x, shown))),
		jField("passiveNext", jInt(rules.HeroPassive(x, next))),
		jField("duration", jInt(rules.HeroDuration(x, shown, m.length))),
		jField("durationNext", jInt(rules.HeroDuration(x, next, m.length))),
		jField("cooldown", jInt(rules.HeroCooldown(x, shown, m.length))),
		jField("cooldownNext", jInt(rules.HeroCooldown(x, next, m.length))),
		jField("value", jInt(value)),
	)
}

// raidEstimate is what a raid launched at t by seat from would steal from
// seat to if it got through: the loot on the target's stock projected to
// the arrival, with its production but without the attacks landing before,
// the Pilferer and an armed Wallwalk included.
// It is 0 for a teammate, or while a race is hidden.
func (m *match) raidEstimate(from, to *seat, t int64) int64 {
	attacker, public := m.effectiveRace(from, t)
	target, targetPublic := m.effectiveRace(to, t)
	if from.team == to.team || !public || !targetPublic {
		return 0
	}
	more, _ := m.produced(to, t+rules.Travel(rules.Raid, attacker, m.length))
	cost := rules.AttackCost(rules.Raid, attacker, m.rate(from, t))
	var protection int64
	if !from.wallwalk {
		protection = rules.StrongboxProtection(target, to.buildings[rules.Strongbox])
	}
	return rules.RaidLoot(to.stock+more, protection, attacker, from.heroes, cost)
}

// ratsEstimate is the production a wave of Rats from seat from would divert
// from seat to if it landed now, the Rat Tamer included. It is 0 for a
// teammate, or while a race is hidden.
func (m *match) ratsEstimate(from, to *seat, t int64) int64 {
	_, public := m.effectiveRace(from, t)
	_, targetPublic := m.effectiveRace(to, t)
	if from.team == to.team || !public || !targetPublic {
		return 0
	}
	return rules.RatsDiversion(m.rate(to, t), from.heroes)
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
