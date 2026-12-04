package campaign

import (
	"strconv"
	"strings"

	"gno.land/p/nt/markdown/sanitize/v0"
)

var (
	raceNames = [numRaces]string{"Crystal Growers", "Gem Slimes", "Rock Golems", "Spark Wisps"}
	botNames  = [numBots]string{"Easy", "Normal", "Hard"}
)

// Render shows the campaign: each chapter and its levels, with what clears
// them, who they face, and what the stars and the first clear give.
func Render(_ string) string {
	var b strings.Builder
	b.WriteString("# King of the Mine — Story\n\n")
	b.WriteString("The story mode of King of the Mine: solo matches against the game's bots, one level after the other. ")
	b.WriteString("Only the levels' settings live here; the game server plays them and keeps each player's stars, so a level costs nothing on chain.\n\n")
	if len(levels) == 0 {
		b.WriteString("No level yet.\n")
		return b.String()
	}
	for c, name := range chapters {
		b.WriteString("## Chapter " + strconv.Itoa(c+1) + " · " + sanitize.InlineText(name) + "\n\n")
		b.WriteString("| # | Level | To clear it | Against | Time | Stars: your hoard | First clear |\n|---|---|---|---|---|---|---|\n")
		for i, l := range levels {
			if l.chapter != c+1 {
				continue
			}
			gives := strconv.FormatInt(l.nuggets, 10) + " nuggets"
			if l.title != "" {
				gives += ", title " + l.title
			}
			b.WriteString("| " + strconv.Itoa(i+1) + " | " + sanitize.TableCell(l.name) + " | " + goalText(l) + " | " +
				raceNames[l.race] + ", " + botNames[l.bot] + " bot | " + strconv.Itoa(l.seconds/60) + ":" + twoDigits(l.seconds%60) + " | " +
				gems(l.stars[0]) + " · " + gems(l.stars[1]) + " · " + gems(l.stars[2]) + " | " + gives + " |\n")
		}
		b.WriteString("\n")
	}
	return b.String()
}

func goalText(l level) string {
	switch l.goal {
	case GoalWin:
		return "Win the duel"
	case GoalHandMined:
		return "Mine " + gems(l.target) + " gems by hand"
	case GoalProspectors:
		return "Own " + strconv.FormatInt(l.target, 10) + " Prospectors"
	case GoalChase:
		switch l.botAttacks {
		case 1 << 0:
			return "Chase " + strconv.FormatInt(l.target, 10) + " rats"
		case 1 << 1:
			return "Catch " + strconv.FormatInt(l.target, 10) + " thieves"
		case 1 << 5:
			return "Clear " + strconv.FormatInt(l.target, 10) + " traps"
		}
		return "Chase " + strconv.FormatInt(l.target, 10) + " intruders"
	case GoalRaidLoss:
		return "Lose less than " + gems(l.target) + " gems to raids"
	case GoalTrolls:
		return "Knock out " + strconv.FormatInt(l.target, 10) + " trolls"
	default:
		return "Win with a hero hired"
	}
}

// gems writes milli-gems as whole gems, with thousands separated.
func gems(mg int64) string {
	s := strconv.FormatInt(mg/1000, 10)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "," + s[i:]
	}
	return s
}

func twoDigits(n int) string {
	if n < 10 {
		return "0" + strconv.Itoa(n)
	}
	return strconv.Itoa(n)
}
