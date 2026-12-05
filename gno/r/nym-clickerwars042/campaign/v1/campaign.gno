// Package campaign keeps the levels of the King of the Mine story mode: what each level asks, allows and gives. Only the settings
// live here. The game server reads them and plays the levels against its
// bots; the matches, the stars and the rewards stay in the game, so playing a
// level writes nothing on chain. Only the admin adds or tunes a level.
package campaign

import (
	"chain"
	"strconv"
)

const (
	// MaxChapters and MaxLevels bound the campaign, and so the state.
	MaxChapters = 16
	MaxLevels   = 64
	maxNameLen  = 32
	maxLineLen  = 96
	maxTitleLen = 32
	// MinSeconds and MaxSeconds bound a level's length.
	MinSeconds = 60
	MaxSeconds = 900
	// MaxGems bounds a starting stock, a goal and a star threshold, in
	// milli-gems: a million gems.
	MaxGems int64 = 1_000_000_000
	// MaxNuggets bounds the nuggets of a first clear.
	MaxNuggets int64 = 1_000
	// MaxTrolls bounds the trolls of a level.
	MaxTrolls = 2
	numRaces  = 4 // Gnome, Goblin, Dwarf, Sprite
	numBots   = 3 // Easy, Normal, Hard
)

// What a level opens, for both players, as bits of `open`: a building by its
// number in the game (Prospector 1 to Guard post 5), then the click upgrades
// and the heroes.
const (
	OpenPickaxe  int64 = 1 << 8
	OpenInstinct int64 = 1 << 9
	OpenHeroes   int64 = 1 << 10
	openAll      int64 = 1<<11 - 1
	// The attacks a player may send, as bits of `attacks` and `botAttacks`:
	// an attack kind by its number in the game (Rats 0 to Trap 5).
	attacksAll int64 = 1<<6 - 1
)

// The goals that clear a level; `target` says how much.
const (
	GoalWin         = iota // win the duel
	GoalHandMined          // mine target milli-gems by hand
	GoalProspectors        // own target Prospectors at the end
	GoalChase              // chase target intruders out of your mine
	GoalRaidLoss           // lose less than target milli-gems to raids
	GoalTrolls             // knock out target trolls
	GoalWinWithHero        // win with at least one hero hired
	NumGoals
)

// A level's rules beyond the above: the player's
// race, multipliers in basis points (NeutralBP leaves a thing as it is),
// the bot's starting stock, what the level closes, and a second goal.
const (
	AnyRace         = -1 // `you`: the player chooses their race
	NoGoal          = -1 // `goal2`: no second goal
	NeutralBP int64 = 10_000
	ModMinBP  int64 = 2_500
	ModMaxBP  int64 = 40_000
	// Bits of `flags`, for the player only: tapping the crystal is closed
	// (the buildings mine alone), chasing by hand is closed (only Guard
	// posts chase).
	NoTap    int64 = 1 << 0
	NoChase  int64 = 1 << 1
	flagsAll int64 = 1<<2 - 1
)

type level struct {
	chapter    int // 1-based
	name, line string
	race, bot  int // the bot's race and level
	seconds    int
	stock      int64 // milli-gems each player starts with
	open       int64
	attacks    int64 // what the player may send
	botAttacks int64 // what the bot may send
	trolls     int
	goal       int
	target     int64
	stars      [3]int64 // the hoard at the end, in milli-gems, for 1, 2 and 3 stars
	nuggets    int64    // given by the first clear
	title      string   // a title look given by the first clear, "" for none
	rules      rules
}

// rules are what a level adds to a plain duel (see AnyRace).
type rules struct {
	you       int   // the race the player must play, AnyRace for their choice
	tapBP     int64 // what the player's taps on the crystal mine
	buildBP   int64 // the price of the player's buildings
	prodBP    int64 // what the player's buildings produce
	botProdBP int64 // what the bot's buildings produce
	botStock  int64 // the bot's starting milli-gems
	flags     int64 // NoTap, NoChase
	goal2     int   // a second goal to reach as well, NoGoal for none
	target2   int64
}

var (
	admin    address // the deployer
	chapters []string
	levels   []level // a level's number is its place, from 1
)

func init(cur realm) {
	admin = cur.Previous().Address()
}

func assertAdmin(cur realm) {
	if cur.Previous().Address() != admin {
		panic("campaign: only the admin can do this")
	}
}

// AddChapter adds a chapter at the end of the campaign.
func AddChapter(cur realm, name string) {
	assertAdmin(cur)
	if len(chapters) >= MaxChapters {
		panic("campaign: at most " + strconv.Itoa(MaxChapters) + " chapters")
	}
	assertText(name, maxNameLen, "a chapter name")
	chapters = append(chapters, name)
	chain.Emit("ChapterAdded", "chapter", strconv.Itoa(len(chapters)))
}

// SetChapter renames chapter n.
func SetChapter(cur realm, n int, name string) {
	assertAdmin(cur)
	if n < 1 || n > len(chapters) {
		panic("campaign: no such chapter")
	}
	assertText(name, maxNameLen, "a chapter name")
	chapters[n-1] = name
	chain.Emit("ChapterSet", "chapter", strconv.Itoa(n))
}

// AddLevel adds a level at the end of the campaign. Gems are in
// milli-gems; open, attacks and botAttacks are bit sets (see OpenPickaxe);
// the rules from you to target2 are neutral with AnyRace, NeutralBP (four
// times), the starting stock, 0, NoGoal and 0.
func AddLevel(cur realm, chapter int, name, line string, race, bot, seconds int, stock, open, attacks, botAttacks int64, trolls, goal int, target, star1, star2, star3, nuggets int64, title string, you int, tapBP, buildBP, prodBP, botProdBP, botStock, flags int64, goal2 int, target2 int64) {
	assertAdmin(cur)
	if len(levels) >= MaxLevels {
		panic("campaign: at most " + strconv.Itoa(MaxLevels) + " levels")
	}
	l := makeLevel(chapter, name, line, race, bot, seconds, stock, open, attacks, botAttacks, trolls, goal, target, star1, star2, star3, nuggets, title, you, tapBP, buildBP, prodBP, botProdBP, botStock, flags, goal2, target2)
	levels = append(levels, l)
	chain.Emit("LevelAdded", "level", strconv.Itoa(len(levels)))
}

// SetLevel replaces the settings of level n, to tune it.
func SetLevel(cur realm, n int, chapter int, name, line string, race, bot, seconds int, stock, open, attacks, botAttacks int64, trolls, goal int, target, star1, star2, star3, nuggets int64, title string, you int, tapBP, buildBP, prodBP, botProdBP, botStock, flags int64, goal2 int, target2 int64) {
	assertAdmin(cur)
	if n < 1 || n > len(levels) {
		panic("campaign: no such level")
	}
	levels[n-1] = makeLevel(chapter, name, line, race, bot, seconds, stock, open, attacks, botAttacks, trolls, goal, target, star1, star2, star3, nuggets, title, you, tapBP, buildBP, prodBP, botProdBP, botStock, flags, goal2, target2)
	chain.Emit("LevelSet", "level", strconv.Itoa(n))
}

// makeLevel checks a level's settings and returns it.
func makeLevel(chapter int, name, line string, race, bot, seconds int, stock, open, attacks, botAttacks int64, trolls, goal int, target, star1, star2, star3, nuggets int64, title string, you int, tapBP, buildBP, prodBP, botProdBP, botStock, flags int64, goal2 int, target2 int64) level {
	if chapter < 1 || chapter > len(chapters) {
		panic("campaign: no such chapter")
	}
	assertText(name, maxNameLen, "a level name")
	if line != "" {
		assertText(line, maxLineLen, "a level line")
	}
	if race < 0 || race >= numRaces {
		panic("campaign: unknown race")
	}
	if bot < 0 || bot >= numBots {
		panic("campaign: unknown bot level")
	}
	if seconds < MinSeconds || seconds > MaxSeconds {
		panic("campaign: a level lasts " + strconv.Itoa(MinSeconds) + " to " + strconv.Itoa(MaxSeconds) + " seconds")
	}
	assertGems(stock, "the starting stock")
	if open < 0 || open&^openAll != 0 {
		panic("campaign: unknown bits in open")
	}
	if attacks < 0 || attacks&^attacksAll != 0 || botAttacks < 0 || botAttacks&^attacksAll != 0 {
		panic("campaign: unknown attack kinds")
	}
	if trolls < 0 || trolls > MaxTrolls {
		panic("campaign: at most " + strconv.Itoa(MaxTrolls) + " trolls")
	}
	if goal < 0 || goal >= NumGoals {
		panic("campaign: unknown goal")
	}
	assertGems(target, "the goal")
	if star1 <= 0 || star1 >= star2 || star2 >= star3 {
		panic("campaign: the star thresholds must grow, from above 0")
	}
	assertGems(star3, "a star threshold")
	if nuggets < 0 || nuggets > MaxNuggets {
		panic("campaign: a level gives 0 to " + strconv.FormatInt(MaxNuggets, 10) + " nuggets")
	}
	if title != "" && !isID(title) {
		panic("campaign: a title is 1 to 32 lowercase letters, digits and hyphens")
	}
	if you < AnyRace || you >= numRaces {
		panic("campaign: unknown race")
	}
	for _, bp := range [4]int64{tapBP, buildBP, prodBP, botProdBP} {
		if bp < ModMinBP || bp > ModMaxBP {
			panic("campaign: a multiplier is " + strconv.FormatInt(ModMinBP, 10) + " to " + strconv.FormatInt(ModMaxBP, 10) + " basis points")
		}
	}
	assertGems(botStock, "the bot's starting stock")
	if flags < 0 || flags&^flagsAll != 0 {
		panic("campaign: unknown flags")
	}
	if goal2 != NoGoal && (goal2 < 0 || goal2 >= NumGoals || goal2 == goal) {
		panic("campaign: the second goal is NoGoal or another goal")
	}
	assertGems(target2, "the second goal")
	return level{
		chapter: chapter, name: name, line: line, race: race, bot: bot, seconds: seconds,
		stock: stock, open: open, attacks: attacks, botAttacks: botAttacks, trolls: trolls,
		goal: goal, target: target, stars: [3]int64{star1, star2, star3}, nuggets: nuggets, title: title,
		rules: rules{you: you, tapBP: tapBP, buildBP: buildBP, prodBP: prodBP, botProdBP: botProdBP, botStock: botStock, flags: flags, goal2: goal2, target2: target2},
	}
}

func assertGems(v int64, what string) {
	if v < 0 || v > MaxGems {
		panic("campaign: " + what + " is 0 to " + strconv.FormatInt(MaxGems, 10) + " milli-gems")
	}
}

// assertText accepts plain text: ASCII letters, digits, spaces and a few
// signs, so that a name needs no escaping in JSON.
func assertText(s string, max int, what string) {
	if len(s) == 0 || len(s) > max {
		panic("campaign: " + what + " is 1 to " + strconv.Itoa(max) + " characters")
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		ok := c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9'
		switch c {
		case ' ', '!', '?', ',', '.', '-', '\'', ':':
			ok = true
		}
		if !ok {
			panic("campaign: " + what + " holds letters, digits, spaces and ! ? , . - ' : only")
		}
	}
}

func isID(s string) bool {
	if len(s) == 0 || len(s) > maxTitleLen {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		if !(c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '-') {
			return false
		}
	}
	return true
}

// Admin is the address that manages the campaign.
func Admin() address { return admin }
