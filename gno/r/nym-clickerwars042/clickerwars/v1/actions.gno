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
	pay(s, rules.BuildingCost(b, s.buildings[b], s.race, s.heroes))
	s.buildings[b]++
}

// Mine credits the gems the caller mined by hand since their previous save,
// in milli-gems, and returns what was credited. The chain never sees the
// clicks: the app counts them and sends only their gems, along with the
// player's next move or at least once a minute. Each player has a bank of
// clicking time that fills in real time, up to a minute: a save is credited
// with at most what clicking 3 times per second for that time mines, at the
// current value of a click, and uses that time. Mining is not spending: a
// hidden player can mine.
//
// The last save may land up to 10 seconds after the end, so that the clicks
// of the last seconds count: it credits clicking until the end, not after.
func Mine(cur realm, id uint64, gems int64) int64 {
	m := getMatch(id)
	t := now()
	switch st := m.status(t); {
	case st == StatusRunning:
	case st == StatusEnded && t < m.settleableAt(t):
	default:
		panic("clickerwars: the match is not running")
	}
	m.ensureStarted(t)
	s := m.callerSeat(cur.Previous().Address())
	m.resolveUntil(t)
	if gems <= 0 {
		panic("clickerwars: mine at least one milli-gem")
	}
	at := t
	if end := m.end(t); at > end {
		at = end // clicks after the end mine nothing
	}
	since, bank := s.minedAt, s.mineBank
	if start := m.start(t); since < start {
		since, bank = start, 0
	}
	bank = rules.MineBank(bank, since, at)
	credited, used := rules.MineCredit(gems, m.clickGain(s, at), bank)
	s.mineBank = bank - used
	s.minedAt = at
	s.stock += credited
	s.produced += credited
	return credited
}

// Upgrade buys the next level of a click upgrade: 0 for the Pickaxe (+1 gem
// per click), 1 for Instinct (each click also yields 10 % of the production
// per second).
func Upgrade(cur realm, id uint64, upgrade int) {
	_, s, t := beginAction(cur, id)
	if upgrade < 0 || upgrade >= int(rules.NumUpgrades) {
		panic("clickerwars: unknown upgrade")
	}
	assertCanSpend(s, t)
	u := rules.Upgrade(upgrade)
	pay(s, rules.UpgradeCost(u, s.upgrades[u]))
	s.upgrades[u]++
}

// clickGain is what one click of seat s yields at t, in MG.
func (m *match) clickGain(s *seat, t int64) int64 {
	race, _ := m.effectiveRace(s, t)
	return rules.ClickGain(race, s.upgrades[rules.Pickaxe], s.upgrades[rules.Instinct], m.rate(s, t))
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
	assertCanSpend(s, t)
	a := attackAction(k)
	if t < s.cooldowns[a] {
		panic("clickerwars: this attack is cooling down")
	}
	m.launch(s, target, k, rules.AttackCost(k, s.race, m.rate(s, t)), t)
	s.cooldowns[a] = t + m.timings().AttackCooldown
}

// launch sends an attack of kind k from seat s to the seat `target`, for
// cost. A raid carries the Pilferer's Wallwalk when it is armed.
func (m *match) launch(s *seat, target int, k rules.AttackKind, cost int64, t int64) {
	if target < 0 || target >= len(m.seats) {
		panic("clickerwars: unknown target")
	}
	if m.seats[target].team == s.team {
		panic("clickerwars: attack an opponent")
	}
	if s.inFlight >= rules.MaxInFlight {
		panic("clickerwars: too many attacks in flight")
	}
	arrive := t + rules.Travel(k, s.race, m.length)
	if arrive >= m.end(t) {
		panic("clickerwars: the attack would arrive after the end")
	}
	pay(s, cost)
	s.inFlight++
	m.nextEventID++
	from := m.indexOf(s)
	e := &event{id: m.nextEventID, kind: k, from: from, to: target, cost: cost, launched: t, arrive: arrive}
	if k == rules.Raid && s.wallwalk {
		e.wallwalk = true
		s.wallwalk = false
	}
	m.insertEvent(e)
	chain.Emit("AttackLaunched",
		"match", strconv.FormatUint(m.id, 10),
		"kind", strconv.Itoa(int(k)),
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
	pay(s, rules.DefenseCost(rules.Ferret, m.rate(s, t), s.heroes))
	s.ferrets++
}

// Hide protects the caller's whole stock from raids for a while, during
// which they cannot spend. The Sentinel shortens its cooldown.
func Hide(cur realm, id uint64) {
	m, s, t := beginAction(cur, id)
	if t < s.cooldowns[actionHide] {
		panic("clickerwars: hide is cooling down")
	}
	s.hideUntil = t + m.timings().HideDuration
	s.cooldowns[actionHide] = t + rules.HideCooldown(m.length, s.heroes)
}

func checkHero(hero int) rules.Hero {
	if hero < 0 || hero >= int(rules.NumHeroes) {
		panic("clickerwars: unknown hero")
	}
	return rules.Hero(hero)
}

// HireHero hires a hero from the caller's tavern: 0 Foreman, 1 Engineer,
// 2 Rat Tamer, 3 Pilferer, 4 Sentinel, 5 Ferret Breeder. A player hires 3
// heroes at most, for 150, 600 then 2,400 gems, and keeps them until the
// end. The hero's active is ready at once.
func HireHero(cur realm, id uint64, hero int) {
	_, s, t := beginAction(cur, id)
	x := checkHero(hero)
	assertCanSpend(s, t)
	if s.heroes[x] > 0 {
		panic("clickerwars: this hero is already hired")
	}
	hired := s.heroes.Count()
	if hired >= rules.MaxHeroes {
		panic("clickerwars: no room left in the tavern")
	}
	pay(s, rules.HireCost(hired))
	s.heroes[x] = 1
	s.heroRank[x] = hired + 1
	s.heroReadyAt[x] = t
}

// LevelUpHero raises a hired hero to the next level, up to level 5: its
// passive and its active get stronger.
func LevelUpHero(cur realm, id uint64, hero int) {
	_, s, t := beginAction(cur, id)
	x := checkHero(hero)
	assertCanSpend(s, t)
	if s.heroes[x] == 0 {
		panic("clickerwars: hire this hero first")
	}
	if s.heroes[x] >= rules.MaxHeroLevel {
		panic("clickerwars: this hero is at the last level")
	}
	pay(s, rules.HeroLevelCost(s.heroRank[x], s.heroes[x]))
	s.heroes[x]++
}

// UseHero fires the active of a hired hero. It is free, so a hidden player
// can use it; then it recharges. target is the seat the Rat Tamer's Pack
// goes to; the other actives ignore it (pass -1).
//   - Foreman, Overtime: buildings produce twice as much for a while.
//   - Engineer, Automaton: 3 more clicks per second for a while.
//   - Rat Tamer, Pack: a free wave of Rats, whatever the Rats cooldown.
//   - Pilferer, Wallwalk: the next raid ignores Strongboxes.
//   - Sentinel, Return to Sender: the next attack that lands soon hits its sender.
//   - Ferret Breeder, Hunt: drives out the Rats in the mine.
func UseHero(cur realm, id uint64, hero int, target int) {
	m, s, t := beginAction(cur, id)
	x := checkHero(hero)
	level := s.heroes[x]
	if level == 0 {
		panic("clickerwars: hire this hero first")
	}
	if t < s.heroReadyAt[x] {
		panic("clickerwars: this hero is recharging")
	}
	d := rules.HeroDuration(x, level, m.length)
	switch x {
	case rules.Foreman:
		race, _ := m.effectiveRace(s, t)
		boost := rules.BuildingsRate(race, s.buildings, s.heroes)
		if boost == 0 {
			panic("clickerwars: build something for the Foreman to boost")
		}
		s.effects = append(s.effects, rules.Effect{Start: t, End: t + d, Delta: boost})
		s.heroUntil[x] = t + d
	case rules.Engineer:
		s.effects = append(s.effects, rules.Effect{Start: t, End: t + d, Delta: rules.MaxClicksPerSecond * m.clickGain(s, t)})
		s.heroUntil[x] = t + d
	case rules.RatTamer:
		m.launch(s, target, rules.Rats, 0, t)
	case rules.Pilferer:
		if s.wallwalk {
			panic("clickerwars: Wallwalk is already armed")
		}
		s.wallwalk = true
	case rules.Sentinel:
		s.heroUntil[x] = t + d
	case rules.FerretBreeder:
		back := m.hunt(s, t)
		if back == 0 {
			panic("clickerwars: there are no rats to hunt")
		}
		m.record(t, "hunt", m.indexOf(s), m.indexOf(s), back)
	}
	s.heroReadyAt[x] = t + rules.HeroCooldown(x, level, m.length)
	chain.Emit("HeroUsed",
		"match", strconv.FormatUint(m.id, 10),
		"seat", strconv.Itoa(m.indexOf(s)),
		"hero", strconv.Itoa(hero),
	)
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
