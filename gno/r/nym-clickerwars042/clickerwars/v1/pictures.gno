package clickerwars

import (
	"strconv"
	"strings"

	"gno.land/p/nt/avl/v0"
	"gno.land/p/nym-clickerwars042/art/v1"
	"gno.land/r/nym-clickerwars042/players"
)

// The pictures and buttons of the Render pages:
// the game's drawings, from the art package as SVG data URLs (the only
// images gnoweb shows from a realm), gnoweb's columns and buttons, and
// links that open a transaction in gnoweb ("$help&func=…") for a player who
// signed in with a wallet.

// avatarArt is the drawing of each avatar; the level avatars reuse the
// drawing of their race, tinted in the app.
var avatarArt = [numAvatars]string{
	"gnome-tinkerer", "goblin-raider", "dwarf-warden", "sprite-swarm",
	"hero-foreman", "hero-engineer", "hero-rat-tamer", "hero-pilferer", "hero-sentinel", "hero-ferret-breeder",
	"gnome-tinkerer", "dwarf-warden", "goblin-raider", "sprite-swarm",
}

var raceArt = [numRaces]string{"gnome-tinkerer", "goblin-raider", "dwarf-warden", "sprite-swarm"}

// Where gnoweb shows the pages and takes the calls of this realm and of
// r/players. A new version of this realm changes gamePath.
const (
	gamePath    = "/r/nym-clickerwars042/clickerwars/v1"
	playersPath = "/r/nym-clickerwars042/players"
)

func picture(name string) string {
	return "![](" + art.DataURL(name) + ")"
}

// faceOf is the drawing a player shows: their avatar, or else the mascot of
// the race of their last match.
func faceOf(id uint64) string {
	if a := avatarOf(profileOf(id)); a >= 0 {
		return avatarArt[a]
	}
	if r := lastRace(id); r >= 0 {
		return raceArt[r]
	}
	return raceArt[0]
}

// columns lays out blocks of markdown side by side.
func columns(blocks []string) string {
	return "<gno-columns>\n\n" + strings.Join(blocks, "\n\n<gno-columns-sep>\n\n") + "\n\n</gno-columns>\n\n"
}

func button(href, label string) string {
	return `<gno-button href="` + href + `" label="` + label + `" />`
}

// xpBar draws the experience gained within a level, in ten steps.
func xpBar(into, next int64) string {
	full := 0
	if next > 0 {
		full = int(into * 10 / next)
	}
	return strings.Repeat("▰", full) + strings.Repeat("▱", 10-full)
}

// podium shows the first three players of a ranking board, with their faces.
func podium(board int) string {
	var blocks []string
	boards[board].TraverseByOffset(0, 3, true, true, func(n *avl.Node) bool {
		id := n.Value().(uint64)
		score := strconv.FormatInt(players.Elo(id, uint8(board)), 10) + " rating"
		if board == levelBoard {
			score = "Level " + strconv.FormatInt(levelOf(profileOf(id).xp), 10)
		}
		blocks = append(blocks, picture(faceOf(id))+"\n\n**"+strconv.Itoa(len(blocks)+1)+".** "+playerLink(id)+"\n\n"+score)
		return false
	})
	if len(blocks) == 0 {
		return ""
	}
	return columns(blocks)
}

// profileLinks lists the transactions a player who signed in with a wallet
// can send from gnoweb: their name in r/players, and each avatar here.
func profileLinks() string {
	var b strings.Builder
	b.WriteString("## Your miner\n\n")
	b.WriteString("> [!TIP] Signed in with a wallet?\n")
	b.WriteString("> These links open a transaction for your wallet. Players who signed in by email change their name and avatar on their card, in the game.\n\n")
	b.WriteString(button(playersPath+"$help&func=SetName", "Choose your name") + "\n\n")
	b.WriteString("Avatars, with the level each needs: ")
	for i := 0; i < numAvatars; i++ {
		if i > 0 {
			b.WriteString(" · ")
		}
		b.WriteString("[" + avatarNames[i] + "](" + gamePath + "$help&func=SetAvatar&avatar=" + strconv.Itoa(i) + ")")
		if need := avatarLevels[i]; need > 1 {
			b.WriteString(" (" + strconv.FormatInt(need, 10) + ")")
		}
	}
	b.WriteString("\n")
	return b.String()
}
