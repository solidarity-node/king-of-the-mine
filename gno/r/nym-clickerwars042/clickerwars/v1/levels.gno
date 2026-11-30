package clickerwars

import (
	"strconv"
	"strings"

	"gno.land/p/nt/bptree/v0"
)

// Experience and levels. Every recorded match gives
// its players experience: 10 XP per minute of play, half as much again for a
// win, and 100 more for the first win of the day (UTC) in a match of two
// minutes at least. A level costs 50 XP more than the one before up to level
// 10, then 500 XP each, with no last level. The game server unlocks races
// and heroes by level; a ranked match needs level 5.

const (
	xpPerMinute     = 10
	dailyWinXP      = 100
	dailyWinMinPlay = 120 // seconds of play for the daily win bonus
	xpStep          = 50  // the XP a level costs more than the one before…
	xpStepLevels    = 10  // …up to this level; then every level costs xpStep × xpStepLevels
	secondsPerDay   = 86400
)

// lastKept is how many of a player's matches their profile remembers.
const lastKept = 5

type profile struct {
	xp        int64
	winDay    int64             // day of the last win, in days since 1970 plus one; 0 if none
	boardKeys [numBoards]string // the key of the player in each ranking, "" outside it (ranking.gno)
	avatar    int               // the avatar chosen, plus one; 0 before any (avatars.gno)
	matches   int64             // matches recorded
	wins      int64             // matches won
	race      int               // the race of the last match, plus one; 0 before any
	last      [lastKept]string  // the last matches, newest first, encoded (remember); "" when fewer
}

// profiles: a B+ tree holds up to 32 entries per node, so a new player
// costs less storage than in an AVL tree. A profile
// changes in place, through its pointer: a match adds nothing to the state.
var profiles bptree.BPTree // idKey(player) → *profile

// profileOf returns a copy of a player's profile, empty for a player who
// never played.
func profileOf(id uint64) profile {
	if v := profiles.Get(idKey(id)); v != nil {
		return *v.(*profile)
	}
	return profile{}
}

// profileFor returns the profile of a player to change it, made for a player
// who never played.
func profileFor(id uint64) *profile {
	if v := profiles.Get(idKey(id)); v != nil {
		return v.(*profile)
	}
	p := &profile{}
	profiles.Set(idKey(id), p)
	return p
}

// remember notes match r in the player's last matches, and the race they
// held: "id|format|length|outcome|eloDelta|xp|ranked", outcome 1 for a win,
// 0 for a draw, -1 for a loss.
func (p *profile) remember(r *result, pl resultPlayer) {
	outcome := "-1"
	switch {
	case r.winner < 0:
		outcome = "0"
	case r.winner == pl.team:
		outcome = "1"
	}
	ranked := "0"
	if r.ranked {
		ranked = "1"
	}
	copy(p.last[1:], p.last[:lastKept-1])
	p.last[0] = strings.Join([]string{
		strconv.FormatUint(r.id, 10), strconv.Itoa(r.format), strconv.Itoa(r.length), outcome,
		strconv.FormatInt(pl.eloDelta, 10), strconv.FormatInt(pl.xp, 10), ranked,
	}, "|")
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
	for _, s := range p.last {
		if s == "" {
			break
		}
		f := strings.Split(s, "|")
		out = append(out, lastMatch{
			id: atou(f[0]), format: atoi(f[1]), length: atoi(f[2]), outcome: atoi(f[3]),
			eloDelta: atoi64(f[4]), xp: atoi64(f[5]), ranked: f[6] == "1",
		})
	}
	return out
}

// award gives the player of profile p, in team, the experience of match r
// and the bonus of their challenges, and returns it; it also counts the
// match, and the win. The caller stores p.
func (r *result) award(p *profile, team int, bonus int64) int64 {
	played := r.endedAt - r.startAt
	if played < 0 {
		played = 0
	}
	xp := played * xpPerMinute / 60
	if team == r.winner {
		xp += xp / 2
		day := r.endedAt/secondsPerDay + 1
		if played >= dailyWinMinPlay && p.winDay != day {
			xp += dailyWinXP
			p.winDay = day
		}
	}
	xp += bonus
	p.xp += xp
	p.matches++
	if team == r.winner {
		p.wins++
	}
	return xp
}

// levelOf is the level reached with xp experience.
func levelOf(xp int64) int64 {
	level, _, _ := progress(xp)
	return level
}

// progress returns the level reached with xp experience, the experience
// gained within that level, and what the next level costs.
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
