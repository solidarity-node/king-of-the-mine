package rules

// StrongboxProtection is the share of a player's stock, in BP, that their Strongboxes
// protect from raids: 30 % for the first Strongbox, then half of the previous
// step for each next one (+15 %, +7.5 %…), capped at 60 %. Dwarves' Strongboxes
// protect 20 % more, capped at 75 %.
func StrongboxProtection(race Race, strongboxes int) int64 {
	if strongboxes < 0 {
		panic("rules: negative strongbox count")
	}
	var protection int64
	step := strongboxFirstBP
	for i := 0; i < strongboxes && step > 0; i++ {
		protection += step
		step /= 2
	}
	limit := strongboxCapBP
	if race == Dwarf {
		protection = protection * dwarfStrongboxBP / BP
		limit = strongboxDwarfCapBP
	}
	if protection > limit {
		return limit
	}
	return protection
}
