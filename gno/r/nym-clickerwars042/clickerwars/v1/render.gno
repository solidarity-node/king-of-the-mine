package clickerwars

import (
	"strconv"
	"strings"

	"gno.land/p/nt/markdown/sanitize/v0"
	rules "gno.land/p/nym-clickerwars042/rules/v1"
)

const (
	openOnHome   = 20
	recentOnHome = 10
)

// Render shows the game in gnoweb: "" for the home page and "match/{id}" for
// a match. Richer pages (columns, alerts, SVG, rules, leaderboard) come with
// the polished Render milestone.
func Render(path string) string {
	if strings.HasPrefix(path, "match/") {
		id, err := strconv.ParseUint(strings.TrimPrefix(path, "match/"), 10, 64)
		if err != nil || matches.Get(idKey(id)) == nil {
			return "# Match not found\n"
		}
		return renderMatch(getMatch(id))
	}
	return renderHome()
}

func renderHome() string {
	t := now()
	var b strings.Builder
	b.WriteString("# Clicker Wars\n\n")
	b.WriteString("A competitive economy game of gnomes and gem mines, fully on-chain. Dig your mine, raid your rivals, guard your gems: the biggest hoard at the end wins.\n\n")

	b.WriteString("## Open lobbies\n\n")
	open := 0
	openMatches.IterateByOffset(0, openOnHome, func(key string, _ any) bool {
		m := matches.Get(key).(*match)
		if m.status(t) == StatusLobby {
			b.WriteString("- " + matchLink(m) + " — " + strconv.Itoa(len(m.seats)) + "/" + strconv.Itoa(m.format.Players()) + " players, closes in " + seconds(m.lobbyDeadline-t) + "\n")
			open++
		}
		return false
	})
	if open == 0 {
		b.WriteString("No open lobby.\n")
	}

	b.WriteString("\n## Recent matches\n\n")
	if matches.Size() == 0 {
		b.WriteString("No match yet.\n")
		return b.String()
	}
	matches.ReverseIterateByOffset(0, recentOnHome, func(_ string, v any) bool {
		m := v.(*match)
		b.WriteString("- " + matchLink(m) + " — " + m.status(t).String() + "\n")
		return false
	})
	return b.String()
}

func renderMatch(stored *match) string {
	t := now()
	m := stored.view(t)
	st := m.status(t)
	var b strings.Builder
	b.WriteString("# Match #" + strconv.FormatUint(m.id, 10) + "\n\n")
	b.WriteString(formatName(m.format) + " · " + lengthName(m.length) + " · " + st.String())
	if m.ranked {
		b.WriteString(" · ranked")
	}
	b.WriteString("\n\n")

	switch st {
	case StatusLobby:
		b.WriteString("Waiting for players, closes in " + seconds(m.lobbyDeadline-t) + ".\n\n")
	case StatusReveal:
		b.WriteString("Players are revealing their race, deadline in " + seconds(m.revealDeadline-t) + ".\n\n")
	case StatusStarting:
		b.WriteString("Starts in " + seconds(m.start(t)-t) + ".\n\n")
	case StatusRunning:
		b.WriteString("Ends in " + seconds(m.end(t)-t) + ".\n\n")
	}

	if m.settled {
		switch {
		case m.winner < 0:
			b.WriteString("**Draw.**\n\n")
		case m.forfeitTeam >= 0:
			b.WriteString("**Team " + strconv.Itoa(m.winner+1) + " wins: team " + strconv.Itoa(m.forfeitTeam+1) + " surrendered.**\n\n")
		default:
			b.WriteString("**Team " + strconv.Itoa(m.winner+1) + " wins.**\n\n")
		}
		b.WriteString("| Player | Team | Race | Score | Produced | Rating |\n|---|---|---|---|---|---|\n")
		for _, p := range m.summary {
			b.WriteString("| " + displayName(p.playerID) + " | " + strconv.Itoa(p.team+1) + " | " + raceName(p.race) + " | " +
				gems(p.score) + " | " + gems(p.produced) + " | " + signed(p.eloDelta) + " |\n")
		}
		return b.String()
	}

	if st == StatusEnded && m.forfeitTeam >= 0 {
		b.WriteString("Team " + strconv.Itoa(m.forfeitTeam+1) + " surrendered.\n\n")
	}

	for _, e := range m.events {
		b.WriteString("> [!WARNING] " + attackName(e.kind) + " incoming\n")
		b.WriteString("> From " + displayName(m.seats[e.from].playerID) + " to " + displayName(m.seats[e.to].playerID) +
			", arrives in " + seconds(e.arrive-t) + ".\n\n")
	}

	b.WriteString("| Player | Team | Race | Gems | Per second | Buildings | Heroes | Defenses |\n|---|---|---|---|---|---|---|---|\n")
	for _, s := range m.seats {
		race, public := m.effectiveRace(s, t)
		name := "hidden"
		if public {
			name = raceName(race)
		}
		var rate int64
		if st == StatusRunning {
			rate = m.rate(s, t)
		}
		b.WriteString("| " + displayName(s.playerID) + " | " + strconv.Itoa(s.team+1) + " | " + name + " | " +
			gems(s.stock) + " | " + gems(rate) + " | " + buildingList(s) + " | " + heroList(s) + " | " + defenseList(s, t) + " |\n")
	}

	if len(m.log) > 0 {
		b.WriteString("\n## Journal\n\n")
		for i := len(m.log) - 1; i >= 0 && i >= len(m.log)-5; i-- {
			b.WriteString("- " + m.describe(m.log[i]) + "\n")
		}
	}
	return b.String()
}

func (m *match) describe(l logEntry) string {
	from, to := displayName(m.seats[l.from].playerID), displayName(m.seats[l.to].playerID)
	switch l.what {
	case "rats":
		return "Rats from " + from + " divert " + gems(l.amount) + " gems per second from " + to + "."
	case "rats_blocked":
		return "A ferret of " + to + " stopped the rats of " + from + "."
	case "raid":
		return from + " raided " + to + " for " + gems(l.amount) + " gems."
	case "raid_blocked":
		return to + " was protected from the raid of " + from + "."
	case "returned":
		return "The Sentinel of " + to + " sent the attack of " + from + " back."
	case "hunt":
		return "The ferrets of " + from + " drove out " + gems(l.amount) + " gems per second of rats."
	case "surrender":
		return from + " surrendered."
	}
	return l.what
}

func heroList(s *seat) string {
	var parts []string
	for x := rules.Hero(0); x < rules.NumHeroes; x++ {
		if n := s.heroes[x]; n > 0 {
			parts = append(parts, heroName(x)+" "+strconv.Itoa(n))
		}
	}
	if len(parts) == 0 {
		return "—"
	}
	return strings.Join(parts, ", ")
}

func heroName(x rules.Hero) string {
	switch x {
	case rules.Foreman:
		return "Foreman"
	case rules.Engineer:
		return "Engineer"
	case rules.RatTamer:
		return "Rat Tamer"
	case rules.Pilferer:
		return "Pilferer"
	case rules.Sentinel:
		return "Sentinel"
	case rules.FerretBreeder:
		return "Ferret Breeder"
	}
	return "unknown"
}

func defenseList(s *seat, t int64) string {
	var parts []string
	if s.ferrets > 0 {
		parts = append(parts, strconv.Itoa(s.ferrets)+" Ferret")
	}
	if t < s.hideUntil {
		parts = append(parts, "hidden")
	}
	if t < s.raidShieldUntil {
		parts = append(parts, "raid shield")
	}
	if s.surrendered {
		parts = append(parts, "surrendered")
	}
	if len(parts) == 0 {
		return "—"
	}
	return strings.Join(parts, ", ")
}

func attackName(k rules.AttackKind) string {
	switch k {
	case rules.Rats:
		return "Rats"
	case rules.Raid:
		return "Raid"
	case rules.CaveIn:
		return "Cave-in"
	}
	return "Attack"
}

func matchLink(m *match) string {
	id := strconv.FormatUint(m.id, 10)
	return "[Match #" + id + "](:match/" + id + ") " + formatName(m.format) + " · " + lengthName(m.length)
}

func displayName(id uint64) string {
	if name := playerName(id); name != "" {
		return sanitize.TableCell(name)
	}
	return "Player #" + strconv.FormatUint(id, 10)
}

func buildingList(s *seat) string {
	var parts []string
	for b := rules.Prospector; b < rules.NumBuildings; b++ {
		if n := s.buildings[b]; n > 0 {
			parts = append(parts, strconv.Itoa(n)+" "+buildingName(b))
		}
	}
	if len(parts) == 0 {
		return "—"
	}
	return strings.Join(parts, ", ")
}

// gems formats milli-gems with one decimal.
func gems(mc int64) string {
	sign := ""
	if mc < 0 {
		sign, mc = "-", -mc
	}
	return sign + strconv.FormatInt(mc/rules.MG, 10) + "." + strconv.FormatInt(mc%rules.MG/100, 10)
}

func signed(v int64) string {
	if v > 0 {
		return "+" + strconv.FormatInt(v, 10)
	}
	return strconv.FormatInt(v, 10)
}

func seconds(s int64) string {
	if s < 0 {
		s = 0
	}
	return strconv.FormatInt(s, 10) + " s"
}

func formatName(f rules.Format) string {
	if f == rules.Format2v2 {
		return "2v2"
	}
	return "1v1"
}

func lengthName(l rules.Length) string {
	return strconv.FormatInt(l.Seconds()/60, 10) + " min"
}

func raceName(r rules.Race) string {
	switch r {
	case rules.Gnome:
		return "Gnome Tinkerers"
	case rules.Goblin:
		return "Goblin Raiders"
	case rules.Dwarf:
		return "Dwarf Wardens"
	case rules.Sprite:
		return "Sprite Swarm"
	}
	return "unknown"
}

func buildingName(b rules.Building) string {
	switch b {
	case rules.Burrow:
		return "Burrow"
	case rules.Prospector:
		return "Prospector"
	case rules.MineShaft:
		return "Mine Shaft"
	case rules.CrystalForge:
		return "Crystal Forge"
	case rules.Strongbox:
		return "Strongbox"
	}
	return "unknown"
}
