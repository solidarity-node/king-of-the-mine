package rules

// RushGain is what a Rush yields, in MG: 15 gems plus 3 seconds of the
// player's current production rate. Sprites gain 25 % more, Dwarves 30 % less.
func RushGain(race Race, rate int64) int64 {
	if rate < 0 {
		panic("rules: negative production rate")
	}
	gain := rushFlat + rushSeconds*rate
	switch race {
	case Sprite:
		gain = gain * spriteRushBP / BP
	case Dwarf:
		gain = gain * dwarfRushBP / BP
	}
	return gain
}

// RushCooldown is the delay in seconds between two Rushes. Sprites wait half as
// long, rounded down.
func RushCooldown(race Race, l Length) int64 {
	cd := TimingsFor(l).RushCooldown
	if race == Sprite {
		cd /= 2
	}
	return cd
}
