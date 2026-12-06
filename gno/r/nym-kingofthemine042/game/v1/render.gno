package game

import (
	"strconv"
	"strings"

	"gno.land/p/nt/markdown/sanitize/v0"
	"gno.land/r/nym-kingofthemine042/players"
)

const (
	recentOnHome = 20
	milliPerGem  = 1000
)

// Render shows the results in gnoweb: "" for the latest matches,
// "match/{id}" for one match, "player/{id}" for one player and "ranking"
// for the best players.
func Render(path string) string {
	switch {
	case path == "ranking":
		return renderRanking()
	case strings.HasPrefix(path, "match/"):
		id, err := strconv.ParseUint(strings.TrimPrefix(path, "match/"), 10, 64)
		if r, ok := getResult(id); err == nil && ok {
			return renderResult(r)
		}
		if err == nil && isRecorded(id) {
			return "# Match #" + strconv.FormatUint(id, 10) + "\n\n" +
				"This realm keeps the last " + strconv.Itoa(recentKept) + " results. This one, with its proof, is in the MatchRecorded event of the transaction that recorded it, in the chain's history.\n"
		}
		return "# Match not found\n"
	case strings.HasPrefix(path, "player/"):
		id, err := strconv.ParseUint(strings.TrimPrefix(path, "player/"), 10, 64)
		if _, ok := players.Player(id); err == nil && ok {
			return renderPlayer(id)
		}
		return "# Player not found\n"
	}
	return renderHome()
}

func renderHome() string {
	var b strings.Builder
	b.WriteString("# King of the Mine\n\n")
	b.WriteString(columns([]string{
		picture("goblin-raider") + "\n\n" + picture("gnome-tinkerer"),
		"**Two gem mines. 3, 5 or 15 minutes. The biggest hoard wins.**\n\n" +
			"A competitive economy game of cave creatures and gem mines: dig your mine, raid your rivals, send rats and cave-ins, guard your gems. " +
			"The game server referees each match, so playing costs nothing; the result, the ratings and the levels are kept here, on chain.\n\n" +
			count(int(resultCount), "match", "matches") + " on record · " + count(boards[levelBoard].Size(), "ranked player", "ranked players") + "\n\n" +
			button(gamePath+":ranking", "See the ranking"),
	}))
	if top := podium(0); top != "" {
		b.WriteString("## Best duellists\n\n" + top)
	}
	b.WriteString("## Latest matches\n\n")
	if len(recent) == 0 {
		b.WriteString("No match yet.\n\n")
	} else {
		n := 0
		latest(func(r *result) bool {
			b.WriteString("- " + matchLink(r.id, r.format, r.length) + " — " + outcome(r) + "\n")
			n++
			return n >= recentOnHome
		})
		b.WriteString("\n")
	}
	b.WriteString(profileLinks())
	return b.String()
}

func renderResult(r *result) string {
	var b strings.Builder
	b.WriteString("# Match #" + strconv.FormatUint(r.id, 10) + "\n\n")
	b.WriteString(formatName(r.format) + " · " + lengthName(r.length))
	if r.ranked {
		b.WriteString(" · ranked")
	}
	b.WriteString("\n\n**" + outcome(r) + "**\n\n")
	var teams []string
	for team := 0; team < 2; team++ {
		var cell strings.Builder
		cell.WriteString("**Team " + strconv.Itoa(team+1))
		if r.winner == team {
			cell.WriteString(" · winner")
		}
		cell.WriteString("**\n\n")
		for _, p := range r.players {
			if p.team == team {
				cell.WriteString(picture(raceArt[p.race]) + "\n\n" + playerLink(p.playerID) + " — " + gems(p.score) + " gems\n\n")
			}
		}
		teams = append(teams, cell.String())
	}
	b.WriteString(columns(teams))
	b.WriteString("| Player | Team | Race | Gems | Produced | Rating | XP |\n|---|---|---|---|---|---|---|\n")
	for _, p := range r.players {
		rating := "—"
		if r.ranked {
			rating = signed(p.eloDelta)
		}
		b.WriteString("| " + seatLink(p) + " | " + strconv.Itoa(p.team+1) + " | " + raceName(p.race) + " | " +
			gems(p.score) + " | " + gems(p.produced) + " | " + rating + " | +" + strconv.FormatInt(p.xp, 10) + " |\n")
	}
	if r.proof != "" {
		b.WriteString("\nProof: `" + r.proof + "`, the sha256 of the game server's journal of this match's moves. Fetch the journal from the server, hash it, and replay it with the open referee to check this result.\n")
	}
	return b.String()
}

func renderPlayer(id uint64) string {
	var b strings.Builder
	b.WriteString("# " + displayName(id) + "\n\n")
	p := profileOf(id)
	_, into, next := progress(p.xp)
	var card strings.Builder
	card.WriteString("**" + levelText(id) + "** — " + strconv.FormatInt(into, 10) + " / " + strconv.FormatInt(next, 10) + " XP to the next level\n\n")
	card.WriteString(xpBar(into, next) + "\n\n")
	if a := avatarOf(p); a >= 0 {
		card.WriteString("Avatar: " + avatarNames[a] + "\n\n")
	}
	card.WriteString("Matches: " + strconv.FormatInt(p.matches, 10) + ", wins: " + strconv.FormatInt(p.wins, 10) + "\n\n")
	card.WriteString("Rating: " + strconv.FormatInt(players.Elo(id, 0), 10) + " in 1v1, " + strconv.FormatInt(players.Elo(id, 1), 10) + " in 2v2")
	if !players.IsRanked(id) {
		card.WriteString(" (guests and bots are not ranked)")
	}
	b.WriteString(columns([]string{picture(faceOf(id)), card.String()}))
	b.WriteString("## Latest matches\n\n")
	last := p.lastMatches()
	for _, m := range last {
		text := "Lost"
		switch m.outcome {
		case 1:
			text = "Won"
		case 0:
			text = "Draw"
		}
		if m.ranked {
			text += ", " + signed(m.eloDelta) + " rating"
		}
		b.WriteString("- " + matchLink(m.id, m.format, m.length) + " — " + text + ", +" + strconv.FormatInt(m.xp, 10) + " XP\n")
	}
	if len(last) == 0 {
		b.WriteString("No match yet.\n")
	}
	return b.String()
}

// outcome says who won: by name in 1v1, by team in 2v2.
func outcome(r *result) string {
	if r.winner < 0 {
		return "Draw"
	}
	var winners []string
	for _, p := range r.players {
		if p.team == r.winner {
			winners = append(winners, seatName(p, false))
		}
	}
	text := strings.Join(winners, " and ") + " won"
	if r.surrenderTeam >= 0 {
		text += ": team " + strconv.Itoa(r.surrenderTeam+1) + " surrendered"
	}
	return text
}

func matchLink(matchID uint64, format, length int) string {
	id := strconv.FormatUint(matchID, 10)
	return "[Match #" + id + "](:match/" + id + ") " + formatName(format) + " · " + lengthName(length)
}

// seatLink names the player of a seat, with a link to their page; a guest
// or a bot, kept off chain, has none.
func seatLink(p resultPlayer) string {
	return seatName(p, true)
}

func seatName(p resultPlayer, link bool) string {
	if p.kind != onChain {
		return "a " + p.kind.String()
	}
	if link {
		return playerLink(p.playerID)
	}
	return displayName(p.playerID)
}

func playerLink(id uint64) string {
	s := strconv.FormatUint(id, 10)
	return "[" + displayName(id) + "](:player/" + s + ")"
}

// displayName is a player's pseudonym, escaped: players choose it.
func displayName(id uint64) string {
	if name := playerName(id); name != "" {
		return sanitize.TableCell(name)
	}
	return "Player #" + strconv.FormatUint(id, 10)
}

// gems writes milli-gems as gems, with one decimal.
func gems(milliGems int64) string {
	sign := ""
	if milliGems < 0 {
		sign, milliGems = "-", -milliGems
	}
	return sign + strconv.FormatInt(milliGems/milliPerGem, 10) + "." + strconv.FormatInt(milliGems%milliPerGem/100, 10)
}

func count(n int, one, many string) string {
	if n == 1 {
		return "1 " + one
	}
	return strconv.Itoa(n) + " " + many
}

func signed(v int64) string {
	if v > 0 {
		return "+" + strconv.FormatInt(v, 10)
	}
	return strconv.FormatInt(v, 10)
}

func formatName(f int) string {
	if f == 1 {
		return "2v2"
	}
	return "1v1"
}

func lengthName(l int) string {
	switch l {
	case 1:
		return "5 min"
	case 2:
		return "15 min"
	}
	return "3 min"
}

func raceName(r int) string {
	switch r {
	case 0:
		return "Crystal Growers"
	case 1:
		return "Gem Slimes"
	case 2:
		return "Rock Golems"
	case 3:
		return "Spark Wisps"
	}
	return "unknown"
}
