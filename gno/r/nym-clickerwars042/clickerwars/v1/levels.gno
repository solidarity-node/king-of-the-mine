package clickerwars

import (
	"strconv"

	"gno.land/p/nt/avl/v0"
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

type profile struct {
	xp        int64
	winDay    int64             // day of the last win, in days since 1970 plus one; 0 if none
	boardKeys [numBoards]string // the key of the player in each ranking, "" outside it (ranking.gno)
	avatar    int               // the avatar chosen, plus one; 0 before any (avatars.gno)
	matches   int64             // matches recorded
	wins      int64             // matches won
}

var profiles avl.Tree // idKey(player) → *profile

// profileOf returns a copy of a player's profile, empty for a player who
// never played.
func profileOf(id uint64) profile {
	if v := profiles.Get(idKey(id)); v != nil {
		return *v.(*profile)
	}
	return profile{}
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
