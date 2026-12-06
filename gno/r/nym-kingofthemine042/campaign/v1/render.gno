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
		b.WriteString("| # | Level | To clear it | Against | Time | Stars: your hoard | First clear | Rules |\n|---|---|---|---|---|---|---|---|\n")
		for i, l := range levels {
			if l.chapter != int64(c+1) {
				continue
			}
			gives := strconv.FormatInt(l.nuggets, 10) + " nuggets"
			if l.title != "" {
				gives += ", title " + l.title
			}
			b.WriteString("| " + strconv.Itoa(i+1) + " | " + sanitize.TableCell(l.name) + " | " + goalText(l) + " | " +
				raceNames[l.race] + ", " + botNames[l.bot] + " bot | " + strconv.FormatInt(l.seconds/60, 10) + ":" + twoDigits(l.seconds%60) + " | " +
				gems(l.stars[0]) + " · " + gems(l.stars[1]) + " · " + gems(l.stars[2]) + " | " + gives + " | " + rulesText(l) + " |\n")
		}
		b.WriteString("\n")
	}
	return b.String()
}

// goalText says what clears a level: its goal, and its second goal if any
// ("Also" in the game).
func goalText(l level) string {
	text := oneGoal(l.goal, l.target, l.botAttacks)
	if l.rules.goal2 != NoGoal {
		second := oneGoal(l.rules.goal2, l.rules.target2, l.botAttacks)
		text += ". Also: " + strings.ToLower(second[:1]) + second[1:]
	}
	return text
}

// oneGoal says what goal asks. A chase names the intruders the bot sends,
// when it sends one kind.
func oneGoal(goal, target, botAttacks int64) string {
	switch goal {
	case GoalWin:
		return "Win the duel"
	case GoalHandMined:
		return "Mine " + gems(target) + " gems by hand"
	case GoalProspectors:
		return "Own " + strconv.FormatInt(target, 10) + " Prospectors"
	case GoalChase:
		switch botAttacks {
		case attackRats:
			return "Chase " + strconv.FormatInt(target, 10) + " rats"
		case attackRaid:
			return "Catch " + strconv.FormatInt(target, 10) + " thieves"
		case attackTrap:
			return "Clear " + strconv.FormatInt(target, 10) + " traps"
		}
		return "Chase " + strconv.FormatInt(target, 10) + " intruders"
	case GoalRaidLoss:
		return "Lose less than " + gems(target) + " gems to raids"
	case GoalTrolls:
		return "Knock out " + strconv.FormatInt(target, 10) + " trolls"
	default:
		return "Win with a hero hired"
	}
}

// rulesText lists what a level changes from a plain duel, "—" for nothing,
// under the names the game gives the level rules.
func rulesText(l level) string {
	r := l.rules
	var out []string
	if r.you != AnyRace {
		out = append(out, "you play as "+raceNames[r.you])
	}
	if r.tapBP != NeutralBP {
		out = append(out, "taps "+times(r.tapBP))
	}
	if r.buildBP != NeutralBP {
		out = append(out, "building prices "+times(r.buildBP))
	}
	if r.prodBP != NeutralBP {
		out = append(out, "production "+times(r.prodBP))
	}
	if r.botProdBP != NeutralBP {
		out = append(out, "their production "+times(r.botProdBP))
	}
	if r.botStock != l.stock {
		out = append(out, "their head start "+gems(r.botStock)+" gems")
	}
	if r.flags&NoTap != 0 {
		out = append(out, "no tapping")
	}
	if r.flags&NoChase != 0 {
		out = append(out, "no chasing")
	}
	if len(out) == 0 {
		return "—"
	}
	return strings.Join(out, ", ")
}

// times writes a multiplier in basis points: x2, /2, or as a percentage change.
func times(bp int64) string {
	switch {
	case bp%NeutralBP == 0:
		return "x" + strconv.FormatInt(bp/NeutralBP, 10)
	case NeutralBP%bp == 0:
		return "/" + strconv.FormatInt(NeutralBP/bp, 10)
	case bp > NeutralBP:
		return "+" + strconv.FormatInt((bp-NeutralBP)/100, 10) + "%"
	}
	return "-" + strconv.FormatInt((NeutralBP-bp)/100, 10) + "%"
}

// gems writes milli-gems as whole gems, with thousands separated.
func gems(milliGems int64) string {
	s := strconv.FormatInt(milliGems/1000, 10)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "," + s[i:]
	}
	return s
}

func twoDigits(n int64) string {
	if n < 10 {
		return "0" + strconv.FormatInt(n, 10)
	}
	return strconv.FormatInt(n, 10)
}
