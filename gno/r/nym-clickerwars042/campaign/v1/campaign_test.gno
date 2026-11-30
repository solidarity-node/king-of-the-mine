package campaign

import (
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
)

var (
	adminAddr = testutils.TestAddress("admin")
	stranger  = testutils.TestAddress("stranger")
)

// reset empties the campaign. testing.SetRealm applies to the frame that
// calls it, so each test calls it directly rather than through a helper.
func reset() {
	admin = adminAddr
	chapters = nil
	levels = nil
}

func TestCampaign(cur realm, t *testing.T) {
	reset()

	testing.SetRealm(testing.NewUserRealm(stranger))
	uassert.AbortsWithMessage(t, cur, "campaign: only the admin can do this", func() {
		AddChapter(cross(cur), "The Crystal")
	})

	testing.SetRealm(testing.NewUserRealm(adminAddr))
	uassert.AbortsWithMessage(t, cur, "campaign: no such chapter", func() {
		AddLevel(cross(cur), 1, "First Swing", "", 0, 0, 120, 100_000, OpenPickaxe, 0, 0, 0, GoalHandMined, 120_000, 200_000, 260_000, 320_000, 10, "")
	})
	AddChapter(cross(cur), "The Crystal")
	AddLevel(cross(cur), 1, "First Swing", "The crystal hums. Give it a tap.", 0, 0, 120, 100_000, 0, 0, 0, 0, GoalHandMined, 120_000, 200_000, 260_000, 320_000, 10, "")
	AddLevel(cross(cur), 1, "Pip the Tinkerer", "", 0, 0, 180, 100_000, 1<<1|OpenHeroes, 0, 0, 0, GoalWin, 0, 700_000, 900_000, 1_200_000, 20, "crystal-keeper")
	uassert.Equal(t, 2, Levels())

	uassert.AbortsWithMessage(t, cur, "campaign: a level name holds letters, digits, spaces and ! ? , . - ' : only", func() {
		AddLevel(cross(cur), 1, "Bad \"name\"", "", 0, 0, 120, 0, 0, 0, 0, 0, GoalWin, 0, 1, 2, 3, 0, "")
	})
	uassert.AbortsWithMessage(t, cur, "campaign: unknown race", func() {
		AddLevel(cross(cur), 1, "Nope", "", 4, 0, 120, 0, 0, 0, 0, 0, GoalWin, 0, 1, 2, 3, 0, "")
	})
	uassert.AbortsWithMessage(t, cur, "campaign: a level lasts 60 to 900 seconds", func() {
		AddLevel(cross(cur), 1, "Nope", "", 0, 0, 30, 0, 0, 0, 0, 0, GoalWin, 0, 1, 2, 3, 0, "")
	})
	uassert.AbortsWithMessage(t, cur, "campaign: unknown bits in open", func() {
		AddLevel(cross(cur), 1, "Nope", "", 0, 0, 120, 0, 1<<11, 0, 0, 0, GoalWin, 0, 1, 2, 3, 0, "")
	})
	uassert.AbortsWithMessage(t, cur, "campaign: unknown attack kinds", func() {
		AddLevel(cross(cur), 1, "Nope", "", 0, 0, 120, 0, 0, 1<<6, 0, 0, GoalWin, 0, 1, 2, 3, 0, "")
	})
	uassert.AbortsWithMessage(t, cur, "campaign: unknown goal", func() {
		AddLevel(cross(cur), 1, "Nope", "", 0, 0, 120, 0, 0, 0, 0, 0, NumGoals, 0, 1, 2, 3, 0, "")
	})
	uassert.AbortsWithMessage(t, cur, "campaign: the star thresholds must grow, from above 0", func() {
		AddLevel(cross(cur), 1, "Nope", "", 0, 0, 120, 0, 0, 0, 0, 0, GoalWin, 0, 3, 2, 1, 0, "")
	})
	uassert.AbortsWithMessage(t, cur, "campaign: a title is 1 to 32 lowercase letters, digits and hyphens", func() {
		AddLevel(cross(cur), 1, "Nope", "", 0, 0, 120, 0, 0, 0, 0, 0, GoalWin, 0, 1, 2, 3, 0, "Bad Title")
	})

	SetLevel(cross(cur), 1, 1, "First Swing", "Tap it.", 0, 0, 120, 100_000, 0, 0, 0, 0, GoalHandMined, 150_000, 200_000, 260_000, 320_000, 10, "")
	uassert.AbortsWithMessage(t, cur, "campaign: no such level", func() {
		SetLevel(cross(cur), 3, 1, "Nope", "", 0, 0, 120, 0, 0, 0, 0, 0, GoalWin, 0, 1, 2, 3, 0, "")
	})
	SetChapter(cross(cur), 1, "The Old Crystal")

	j := LevelsJSON()
	uassert.True(t, strings.HasPrefix(j, `{"chapters":["The Old Crystal"],"levels":[{"n":1,"chapter":1,"name":"First Swing","line":"Tap it.","race":0,"bot":0,"seconds":120,"stock":100000,"open":0,`))
	uassert.True(t, strings.Contains(j, `"goal":1,"target":150000,"stars":[200000,260000,320000],"nuggets":10,"title":""}`))
	uassert.True(t, strings.Contains(j, `"open":1026,`)) // the Prospector and the heroes
	uassert.True(t, strings.Contains(j, `"title":"crystal-keeper"}]}`))

	AddLevel(cross(cur), 1, "Squeak", "", 1, 0, 180, 100_000, 0, 0, 1, 0, GoalChase, 8, 500_000, 1_700_000, 2_600_000, 15, "")
	r := Render("")
	uassert.True(t, strings.Contains(r, "| 3 | Squeak | Chase 8 rats | Goblin Raiders, Easy bot | 3:00 |"))
	uassert.True(t, strings.Contains(r, "## Chapter 1 · The Old Crystal"))
	uassert.True(t, strings.Contains(r, "| 1 | First Swing | Mine 150 gems by hand | Gnome Tinkerers, Easy bot | 2:00 | 200 · 260 · 320 | 10 nuggets |"))
	uassert.True(t, strings.Contains(r, "| 2 | Pip the Tinkerer | Win the duel | Gnome Tinkerers, Easy bot | 3:00 | 700 · 900 · 1,200 | 20 nuggets, title crystal-keeper |"))
}
