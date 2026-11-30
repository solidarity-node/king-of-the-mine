package campaign

import (
	"strconv"
	"strings"
)

// LevelsJSON lists the chapters and the levels, in order, for the game
// server. Gems are in milli-gems.
//
//	{"chapters":["The Crystal"],"levels":[{"n":1,"chapter":1,"name":"First Swing",
//	 "line":"…","race":0,"bot":0,"seconds":120,"stock":100000,"open":256,"attacks":0,
//	 "botAttacks":0,"trolls":0,"goal":1,"target":120000,"stars":[200000,260000,320000],
//	 "nuggets":10,"title":""}]}
func LevelsJSON() string {
	names := make([]string, 0, len(chapters))
	for _, c := range chapters {
		names = append(names, jStr(c))
	}
	rows := make([]string, 0, len(levels))
	for i, l := range levels {
		rows = append(rows, "{"+strings.Join([]string{
			jField("n", strconv.Itoa(i+1)),
			jField("chapter", strconv.Itoa(l.chapter)),
			jField("name", jStr(l.name)),
			jField("line", jStr(l.line)),
			jField("race", strconv.Itoa(l.race)),
			jField("bot", strconv.Itoa(l.bot)),
			jField("seconds", strconv.Itoa(l.seconds)),
			jField("stock", strconv.FormatInt(l.stock, 10)),
			jField("open", strconv.FormatInt(l.open, 10)),
			jField("attacks", strconv.FormatInt(l.attacks, 10)),
			jField("botAttacks", strconv.FormatInt(l.botAttacks, 10)),
			jField("trolls", strconv.Itoa(l.trolls)),
			jField("goal", strconv.Itoa(l.goal)),
			jField("target", strconv.FormatInt(l.target, 10)),
			jField("stars", "["+strconv.FormatInt(l.stars[0], 10)+","+strconv.FormatInt(l.stars[1], 10)+","+strconv.FormatInt(l.stars[2], 10)+"]"),
			jField("nuggets", strconv.FormatInt(l.nuggets, 10)),
			jField("title", jStr(l.title)),
		}, ",")+"}")
	}
	return "{" + jField("chapters", "["+strings.Join(names, ",")+"]") + "," + jField("levels", "["+strings.Join(rows, ",")+"]") + "}"
}

// Levels is how many levels the campaign has.
func Levels() int { return len(levels) }

func jField(key, raw string) string { return jStr(key) + ":" + raw }

// jStr quotes a key or a text: names and lines hold no quote and no
// backslash (assertText), ids only letters, digits and hyphens.
func jStr(s string) string { return "\"" + s + "\"" }
