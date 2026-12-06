package players

import (
	"strconv"
	"strings"

	"gno.land/p/nt/markdown/sanitize/v0"
	"gno.land/p/nym-kingofthemine042/codec/v1"
)

const latestOnHome = 10

// formatNames are the names of the formats the game has: a rating stored
// under another format id shows the id.
var formatNames = [...]string{"1v1", "2v2"}

// Render shows the registry: "" for the summary, "player/{id}" for a player.
func Render(path string) string {
	if strings.HasPrefix(path, "player/") {
		id, err := strconv.ParseUint(strings.TrimPrefix(path, "player/"), 10, 64)
		if err != nil {
			return "# Player not found\n"
		}
		return renderPlayer(id)
	}
	return renderHome()
}

func renderHome() string {
	var b strings.Builder
	b.WriteString("# King of the Mine — Players\n\n")
	b.WriteString("The permanent registry of King of the Mine players: addresses, names and ratings.\n\n")
	b.WriteString("- Players: " + strconv.Itoa(records.Size()) + "\n")
	if gameRealm != "" {
		b.WriteString("- Game realm: `" + sanitize.InlineText(gameRealm) + "`\n")
	}
	b.WriteString("\n## Latest players\n\n")
	if records.Size() == 0 {
		b.WriteString("No player yet.\n")
		return b.String()
	}
	records.ReverseIterateByOffset(0, latestOnHome, func(k, v string) bool {
		p := decodePlayer(codec.Atou(k), v)
		b.WriteString("- [" + displayName(p) + "](:player/" + strconv.FormatUint(p.id, 10) + ")\n")
		return false
	})
	return b.String()
}

func renderPlayer(id uint64) string {
	p, ok := lookupPlayer(id)
	if !ok {
		return "# Player not found\n"
	}
	var b strings.Builder
	b.WriteString("# " + displayName(p) + "\n\n")
	if rankedFlag(p.id) {
		b.WriteString("- Ranked\n")
	} else {
		b.WriteString("- Unranked (guest or bot)\n")
	}
	if r, ok := ratings.Get(idKey(p.id)); ok {
		for f := 0; f*ratingWidth < len(r); f++ {
			b.WriteString("- Rating in " + formatName(f) + ": " + strconv.FormatInt(eloOf(p.id, uint8(f)), 10) + "\n")
		}
	}
	return b.String()
}

// formatName is the name of format f: "1v1", "2v2", or "format f" for a
// format a later game realm adds.
func formatName(f int) string {
	if f < len(formatNames) {
		return formatNames[f]
	}
	return "format " + strconv.Itoa(f)
}

func displayName(p player) string {
	if p.name == "" {
		return "Player #" + strconv.FormatUint(p.id, 10)
	}
	return sanitize.InlineText(p.name)
}
