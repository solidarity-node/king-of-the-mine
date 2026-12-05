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
		AddLevel(cross(cur), 1, "First Swing", "", 0, 0, 120, 100_000, OpenPickaxe, 0, 0, 0, GoalHandMined, 120_000, 200_000, 260_000, 320_000, 10, "", AnyRace, NeutralBP, NeutralBP, NeutralBP, NeutralBP, 100_000, 0, NoGoal, 0)
	})
	AddChapter(cross(cur), "The Crystal")
	AddLevel(cross(cur), 1, "First Swing", "The crystal hums. Give it a tap.", 0, 0, 120, 100_000, 0, 0, 0, 0, GoalHandMined, 120_000, 200_000, 260_000, 320_000, 10, "", AnyRace, NeutralBP, NeutralBP, NeutralBP, NeutralBP, 100_000, 0, NoGoal, 0)
	AddLevel(cross(cur), 1, "Pip the Tinkerer", "", 0, 0, 180, 100_000, 1<<1|OpenHeroes, 0, 0, 0, GoalWin, 0, 700_000, 900_000, 1_200_000, 20, "crystal-keeper", AnyRace, NeutralBP, NeutralBP, NeutralBP, NeutralBP, 100_000, 0, NoGoal, 0)
	uassert.Equal(t, 2, Levels())

	uassert.AbortsWithMessage(t, cur, "campaign: a level name holds letters, digits, spaces and ! ? , . - ' : only", func() {
		AddLevel(cross(cur), 1, "Bad \"name\"", "", 0, 0, 120, 0, 0, 0, 0, 0, GoalWin, 0, 1, 2, 3, 0, "", AnyRace, NeutralBP, NeutralBP, NeutralBP, NeutralBP, 0, 0, NoGoal, 0)
	})
	uassert.AbortsWithMessage(t, cur, "campaign: unknown race", func() {
		AddLevel(cross(cur), 1, "Nope", "", 4, 0, 120, 0, 0, 0, 0, 0, GoalWin, 0, 1, 2, 3, 0, "", AnyRace, NeutralBP, NeutralBP, NeutralBP, NeutralBP, 0, 0, NoGoal, 0)
	})
	uassert.AbortsWithMessage(t, cur, "campaign: a level lasts 60 to 900 seconds", func() {
		AddLevel(cross(cur), 1, "Nope", "", 0, 0, 30, 0, 0, 0, 0, 0, GoalWin, 0, 1, 2, 3, 0, "", AnyRace, NeutralBP, NeutralBP, NeutralBP, NeutralBP, 0, 0, NoGoal, 0)
	})
	uassert.AbortsWithMessage(t, cur, "campaign: unknown bits in open", func() {
		AddLevel(cross(cur), 1, "Nope", "", 0, 0, 120, 0, 1<<11, 0, 0, 0, GoalWin, 0, 1, 2, 3, 0, "", AnyRace, NeutralBP, NeutralBP, NeutralBP, NeutralBP, 0, 0, NoGoal, 0)
	})
	uassert.AbortsWithMessage(t, cur, "campaign: unknown attack kinds", func() {
		AddLevel(cross(cur), 1, "Nope", "", 0, 0, 120, 0, 0, 1<<6, 0, 0, GoalWin, 0, 1, 2, 3, 0, "", AnyRace, NeutralBP, NeutralBP, NeutralBP, NeutralBP, 0, 0, NoGoal, 0)
	})
	uassert.AbortsWithMessage(t, cur, "campaign: unknown goal", func() {
		AddLevel(cross(cur), 1, "Nope", "", 0, 0, 120, 0, 0, 0, 0, 0, NumGoals, 0, 1, 2, 3, 0, "", AnyRace, NeutralBP, NeutralBP, NeutralBP, NeutralBP, 0, 0, NoGoal, 0)
	})
	uassert.AbortsWithMessage(t, cur, "campaign: the star thresholds must grow, from above 0", func() {
		AddLevel(cross(cur), 1, "Nope", "", 0, 0, 120, 0, 0, 0, 0, 0, GoalWin, 0, 3, 2, 1, 0, "", AnyRace, NeutralBP, NeutralBP, NeutralBP, NeutralBP, 0, 0, NoGoal, 0)
	})
	uassert.AbortsWithMessage(t, cur, "campaign: a title is 1 to 32 lowercase letters, digits and hyphens", func() {
		AddLevel(cross(cur), 1, "Nope", "", 0, 0, 120, 0, 0, 0, 0, 0, GoalWin, 0, 1, 2, 3, 0, "Bad Title", AnyRace, NeutralBP, NeutralBP, NeutralBP, NeutralBP, 0, 0, NoGoal, 0)
	})

	SetLevel(cross(cur), 1, 1, "First Swing", "Tap it.", 0, 0, 120, 100_000, 0, 0, 0, 0, GoalHandMined, 150_000, 200_000, 260_000, 320_000, 10, "", AnyRace, NeutralBP, NeutralBP, NeutralBP, NeutralBP, 100_000, 0, NoGoal, 0)
	uassert.AbortsWithMessage(t, cur, "campaign: no such level", func() {
		SetLevel(cross(cur), 3, 1, "Nope", "", 0, 0, 120, 0, 0, 0, 0, 0, GoalWin, 0, 1, 2, 3, 0, "", AnyRace, NeutralBP, NeutralBP, NeutralBP, NeutralBP, 0, 0, NoGoal, 0)
	})
	SetChapter(cross(cur), 1, "The Old Crystal")

	j := LevelsJSON()
	uassert.True(t, strings.HasPrefix(j, `{"chapters":["The Old Crystal"],"levels":[{"n":1,"chapter":1,"name":"First Swing","line":"Tap it.","race":0,"bot":0,"seconds":120,"stock":100000,"open":0,`))
	uassert.True(t, strings.Contains(j, `"goal":1,"target":150000,"stars":[200000,260000,320000],"nuggets":10,"title":"","you":-1,"tapBP":10000,"buildBP":10000,"prodBP":10000,"botProdBP":10000,"botStock":100000,"flags":0,"goal2":-1,"target2":0}`))
	uassert.True(t, strings.Contains(j, `"open":1026,`)) // the Prospector and the heroes
	uassert.True(t, strings.Contains(j, `"title":"crystal-keeper","you":-1,`))

	AddLevel(cross(cur), 1, "Squeak", "", 1, 0, 180, 100_000, 0, 0, 1, 0, GoalChase, 8, 500_000, 1_700_000, 2_600_000, 15, "", AnyRace, NeutralBP, NeutralBP, NeutralBP, NeutralBP, 100_000, 0, NoGoal, 0)

	// A level's rules: checked, listed for the server, and written out.
	uassert.AbortsWithMessage(t, cur, "campaign: unknown race", func() {
		AddLevel(cross(cur), 1, "Nope", "", 0, 0, 120, 0, 0, 0, 0, 0, GoalWin, 0, 1, 2, 3, 0, "", 4, NeutralBP, NeutralBP, NeutralBP, NeutralBP, 0, 0, NoGoal, 0)
	})
	uassert.AbortsWithMessage(t, cur, "campaign: a multiplier is 2500 to 40000 basis points", func() {
		AddLevel(cross(cur), 1, "Nope", "", 0, 0, 120, 0, 0, 0, 0, 0, GoalWin, 0, 1, 2, 3, 0, "", AnyRace, NeutralBP, NeutralBP, 2_000, NeutralBP, 0, 0, NoGoal, 0)
	})
	uassert.AbortsWithMessage(t, cur, "campaign: unknown flags", func() {
		AddLevel(cross(cur), 1, "Nope", "", 0, 0, 120, 0, 0, 0, 0, 0, GoalWin, 0, 1, 2, 3, 0, "", AnyRace, NeutralBP, NeutralBP, NeutralBP, NeutralBP, 0, 4, NoGoal, 0)
	})
	uassert.AbortsWithMessage(t, cur, "campaign: the second goal is NoGoal or another goal", func() {
		AddLevel(cross(cur), 1, "Nope", "", 0, 0, 120, 0, 0, 0, 0, 0, GoalWin, 0, 1, 2, 3, 0, "", AnyRace, NeutralBP, NeutralBP, NeutralBP, NeutralBP, 0, 0, GoalWin, 0)
	})
	AddLevel(cross(cur), 1, "Golden Fingers", "", 3, 1, 240, 100_000, 1<<5, 0, 1, 0, GoalWin, 0, 800_000, 2_600_000, 4_100_000, 25, "", 2, 20_000, 12_500, 5_000, 13_000, 300_000, NoTap|NoChase, GoalChase, 12)
	uassert.True(t, strings.Contains(LevelsJSON(), `"title":"","you":2,"tapBP":20000,"buildBP":12500,"prodBP":5000,"botProdBP":13000,"botStock":300000,"flags":3,"goal2":3,"target2":12}]}`))

	r := Render("")
	uassert.True(t, strings.Contains(r, "| 4 | Golden Fingers | Win the duel, and chase 12 rats | Spark Wisps, Normal bot | 4:00 | 800 · 2,600 · 4,100 | 25 nuggets | you play as Rock Golems, taps x2, buildings cost +25%, your production /2, their production +30%, they start with 300, no tapping, no chasing by hand |"))
	uassert.True(t, strings.Contains(r, "| 3 | Squeak | Chase 8 rats | Gem Slimes, Easy bot | 3:00 |"))
	uassert.True(t, strings.Contains(r, "## Chapter 1 · The Old Crystal"))
	uassert.True(t, strings.Contains(r, "| 1 | First Swing | Mine 150 gems by hand | Crystal Growers, Easy bot | 2:00 | 200 · 260 · 320 | 10 nuggets | — |"))
	uassert.True(t, strings.Contains(r, "| 2 | Pip the Tinkerer | Win the duel | Crystal Growers, Easy bot | 3:00 | 700 · 900 · 1,200 | 20 nuggets, title crystal-keeper |"))
}
