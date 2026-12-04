package clickerwars

import (
	"chain"
	"strconv"

	"gno.land/p/nym-clickerwars042/packed/v1"
	"gno.land/r/nym-clickerwars042/players"
)

// Experience and levels. The game server counts
// the experience of each match, as it referees the match, and sends it with
// the result; this realm adds it up. A level costs 50 XP more than the one
// before up to level 10, then 500 XP each, with no last level. The game
// server unlocks races and heroes by level; a ranked match needs level 5.

const (
	xpStep       = 50 // the XP a level costs more than the one before…
	xpStepLevels = 10 // …up to this level; then every level costs xpStep × xpStepLevels
)

// lastKept is how many of a player's matches their profile remembers.
const lastKept = 5

// profile is a player's profile as this realm reads it; the state keeps it
// encoded (encodeProfile), and saveProfile writes it back after a change.
type profile struct {
	xp      int64
	matches int64
	wins    int64
	avatar  int             // the avatar chosen, plus one; 0 before any (avatars.gno)
	race    int             // the race of the last match, plus one; 0 before any
	in      [numBoards]bool // whether the player stands in each ranking (ranking.gno)
	last    string          // the last matches, newest first, lastWidth characters each (remember)
}

// profiles are packed: a profile costs its ~190 characters, not the objects
// of a struct and its arrays.
var profiles packed.Map // idKey(player) → the profile (encodeProfile)

// A profile is written in fixed widths, so that reading it needs no loop
// over its characters (each costs ~4,400 gas on chain): xp (12 digits),
// matches (8), wins (8), avatar (2), race (1), whether the player stands in
// each ranking (1 per ranking, 1 or 0), then the last matches.
const (
	profileHead = 12 + 8 + 8 + 2 + 1 + numBoards
	// A last match: its id (12), format (1), length (1), outcome (1: 2 for a
	// win, 1 for a draw, 0 for a loss), ranked (1), rating change plus
	// deltaBase (4) and experience (10).
	lastWidth       = 12 + 1 + 1 + 1 + 1 + 4 + 10
	deltaBase int64 = 5000
)

func encodeProfile(p profile) string {
	s := pad(p.xp, 12) + pad(p.matches, 8) + pad(p.wins, 8) + pad(int64(p.avatar), 2) + pad(int64(p.race), 1)
	for b := 0; b < numBoards; b++ {
		if p.in[b] {
			s += "1"
		} else {
			s += "0"
		}
	}
	return s + p.last
}

// decodeProfile reads encodeProfile; this realm wrote it.
func decodeProfile(s string) profile {
	p := profile{
		xp:      int64(atou(s[0:12])),
		matches: int64(atou(s[12:20])),
		wins:    int64(atou(s[20:28])),
		avatar:  int(atou(s[28:30])),
		race:    int(atou(s[30:31])),
		last:    s[profileHead:],
	}
	for b := 0; b < numBoards; b++ {
		p.in[b] = s[31+b] == '1'
	}
	return p
}

// profileOf returns a player's profile, empty for a player who never played.
func profileOf(id uint64) profile {
	if s, ok := profiles.Get(idKey(id)); ok {
		return decodeProfile(s)
	}
	return profile{}
}

func saveProfile(id uint64, p profile) {
	profiles.Set(idKey(id), encodeProfile(p))
}

// gain adds a match to profile p: the experience xp the game server counted,
// and the win.
func (p *profile) gain(xp int64, won bool) {
	p.xp += xp
	p.matches++
	if won {
		p.wins++
	}
}

// remember notes match r in the player's last matches, and the race they
// held.
func (p *profile) remember(r *result, pl resultPlayer) {
	outcome := "0"
	switch {
	case r.winner < 0:
		outcome = "1"
	case r.winner == pl.team:
		outcome = "2"
	}
	ranked := "0"
	if r.ranked {
		ranked = "1"
	}
	entry := pad(int64(r.id), 12) + strconv.Itoa(r.format) + strconv.Itoa(r.length) + outcome + ranked +
		pad(pl.eloDelta+deltaBase, 4) + pad(pl.xp, 10)
	p.last = entry + p.last
	if len(p.last) > lastKept*lastWidth {
		p.last = p.last[:lastKept*lastWidth]
	}
	p.race = pl.race + 1
}

// lastMatch is an entry of a profile's last matches.
type lastMatch struct {
	id             uint64
	format, length int
	outcome        int // 1 for a win, 0 for a draw, -1 for a loss
	eloDelta, xp   int64
	ranked         bool
}

// lastMatches decodes the last matches of profile p, newest first.
func (p profile) lastMatches() []lastMatch {
	var out []lastMatch
	for at := 0; at+lastWidth <= len(p.last); at += lastWidth {
		e := p.last[at : at+lastWidth]
		out = append(out, lastMatch{
			id: atou(e[0:12]), format: int(e[12] - '0'), length: int(e[13] - '0'), outcome: int(e[14]-'0') - 1,
			ranked: e[15] == '1', eloDelta: int64(atou(e[16:20])) - deltaBase, xp: int64(atou(e[20:30])),
		})
	}
	return out
}

// CarryXP adds to the player of addr the experience they gained off chain:
// as a guest, and in the matches that are not
// ranked, which stay on the game server. The server sends it with the
// player's next ranked result, or before they save their card. Only the
// server key can call it. An address the chain has never seen becomes a
// player.
func CarryXP(cur realm, addr address, xp int64) {
	if server := players.Server(); server == "" || cur.Previous().Address() != server {
		panic("clickerwars: only the game server carries experience")
	}
	carry(cross(cur), addr, xp)
}

// carry adds the experience; CarryXP checks the caller first. It crosses
// into this realm, so that r/players sees this realm call it.
func carry(cur realm, addr address, xp int64) {
	if xp <= 0 || xp > maxSeatXP {
		panic("clickerwars: invalid experience")
	}
	if !addr.IsValid() {
		panic("clickerwars: invalid address")
	}
	id := players.PlayerOf(cross(cur), addr)
	p := profileOf(id)
	before := p.xp
	p.xp += xp
	if players.IsRanked(id) {
		move(&p, id, levelBoard, before, p.xp)
	}
	saveProfile(id, p)
	chain.Emit(
		"ExperienceCarried",
		"id", strconv.FormatUint(id, 10),
		"xp", strconv.FormatInt(xp, 10),
	)
}

// levelOf is the level reached with xp experience.
func levelOf(xp int64) int64 {
	level, _, _ := progress(xp)
	return level
}

// progress returns the level reached with xp experience, the experience
// gained within that level, and what the next level costs. The game server
// uses the same curve (progression.ts): change both together.
func progress(xp int64) (level, into, next int64) {
	level = 1
	for level < xpStepLevels {
		need := xpStep * level
		if xp < need {
			return level, xp, need
		}
		xp -= need
		level++
	}
	need := int64(xpStep * xpStepLevels)
	return level + xp/need, xp % need, need
}

// titleOf is the title a level earns: none before level 10.
func titleOf(level int64) string {
	switch {
	case level >= 100:
		return "Mountain King"
	case level >= 50:
		return "Gem Baron"
	case level >= 25:
		return "Gem Hunter"
	case level >= 10:
		return "Tunneler"
	}
	return ""
}

// frameOf is the frame around the level: bronze from level 10, silver from
// 25, gold from 50, crystal from 100.
func frameOf(level int64) string {
	switch {
	case level >= 100:
		return "crystal"
	case level >= 50:
		return "gold"
	case level >= 25:
		return "silver"
	case level >= 10:
		return "bronze"
	}
	return ""
}

// ProfileJSON is a player's experience and level: "xp" in all, "level",
// "levelXp" gained within the level, "nextLevelXp" the level costs, "title"
// and "frame". A player who never played is at level 1.
func ProfileJSON(playerID uint64) string {
	p := profileOf(playerID)
	level, into, next := progress(p.xp)
	return jObj(
		jField("playerId", jUint(playerID)),
		jField("xp", jInt(p.xp)),
		jField("level", jInt(level)),
		jField("levelXp", jInt(into)),
		jField("nextLevelXp", jInt(next)),
		jField("title", jStr(titleOf(level))),
		jField("frame", jStr(frameOf(level))),
	)
}

func levelText(id uint64) string {
	level := levelOf(profileOf(id).xp)
	text := "Level " + strconv.FormatInt(level, 10)
	if title := titleOf(level); title != "" {
		text += " · " + title
	}
	return text
}
