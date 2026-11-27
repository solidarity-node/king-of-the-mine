// Package rules holds the pure rules of Clicker Wars: units, tables,
// costs and production. It keeps no state and imports nothing but the
// standard library, so every realm and test computes exactly the same thing.
//
// Units: gems are counted in milli-gems (MG) and production rates in
// milli-gems per second. Percentages are basis points (BP), where 10000 BP
// is 100 %. Times and durations are Unix seconds.
package rules

const (
	MG int64 = 1000  // milli-gems in one gem
	BP int64 = 10000 // basis points in 100 %
)

// Format is the team layout of a match.
type Format uint8

const (
	Format1v1 Format = iota
	Format2v2
	NumFormats
)

// Players is the number of seats in a match of this format.
func (f Format) Players() int {
	switch f {
	case Format1v1:
		return 2
	case Format2v2:
		return 4
	}
	panic("rules: unknown format")
}

// Length is the duration of a match.
type Length uint8

const (
	Length5m Length = iota
	Length10m
	Length30m
	NumLengths
)

// Seconds is the playing time of a match of this length.
func (l Length) Seconds() int64 {
	switch l {
	case Length5m:
		return 300
	case Length10m:
		return 600
	case Length30m:
		return 1800
	}
	panic("rules: unknown length")
}

// Race is the faction a player picks for a match.
type Race uint8

const (
	Gnome  Race = iota // Gnome Tinkerers: economy
	Goblin             // Goblin Raiders: attack
	Dwarf              // Dwarf Wardens: defense
	Sprite             // Sprite Swarm: clicks
	NumRaces
)

// Building is a permanent structure. The Burrow is free and owned by every
// player from the start; the Strongbox protects stock and produces nothing.
type Building uint8

const (
	Burrow Building = iota
	Prospector
	MineShaft
	CrystalForge
	Strongbox
	NumBuildings
)

// AttackKind is a kind of attack a player can launch at an opponent.
type AttackKind uint8

const (
	Rats AttackKind = iota
	Raid
	CaveIn
	NumAttackKinds
)

// DefenseKind is a consumable defense a player can buy.
type DefenseKind uint8

const (
	Ferret DefenseKind = iota // cancels the next wave of Rats
	Traps                     // cancel the next CaveIn
	NumDefenseKinds
)
