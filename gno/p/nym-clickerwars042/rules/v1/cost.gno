package rules

// BuildingCost is the price in MG of the next copy of building b for a player
// of the given race who already owns `owned` copies. Each copy costs 15 % more
// than the previous one (50 % for Strongboxes), Sprites pay 20 % more and the
// Engineer's passive takes 10 to 20 % off.
func BuildingCost(b Building, owned int, race Race, heroes Heroes) int64 {
	if b == Burrow {
		panic("rules: the Burrow cannot be built")
	}
	if b >= NumBuildings {
		panic("rules: unknown building")
	}
	if owned < 0 {
		panic("rules: negative building count")
	}
	s := buildingSpecs[b]
	cost := s.baseCost
	for i := 0; i < owned; i++ {
		cost = cost * s.growth / BP
		if cost >= MaxCost {
			return MaxCost
		}
	}
	if race == Sprite {
		cost = cost * spriteBuildingCostBP / BP
	}
	if d := HeroPassive(Engineer, heroes[Engineer]); d > 0 {
		cost = cost * (BP - d) / BP
	}
	return capCost(cost)
}

// AttackCost is the price in MG of launching a visible attack, given the
// attacker's current production rate in MG per second. Gnomes pay 25 % more.
func AttackCost(k AttackKind, race Race, rate int64) int64 {
	if k >= NumAttackKinds {
		panic("rules: unknown attack kind")
	}
	cost := priced(attackCosts[k], rate)
	if race == Gnome {
		cost = cost * gnomeAttackCostBP / BP
	}
	return capCost(cost)
}

// DefenseCost is the price in MG of a consumable defense, given the buyer's
// current production rate in MG per second. The Ferret Breeder's passive
// takes 50 to 70 % off Ferrets.
func DefenseCost(k DefenseKind, rate int64, heroes Heroes) int64 {
	if k >= NumDefenseKinds {
		panic("rules: unknown defense kind")
	}
	cost := priced(defenseCosts[k], rate)
	if d := HeroPassive(FerretBreeder, heroes[FerretBreeder]); k == Ferret && d > 0 {
		cost = applyBP(cost, BP-d)
	}
	return capCost(cost)
}

func priced(c costSpec, rate int64) int64 {
	if rate < 0 {
		panic("rules: negative production rate")
	}
	if rate > MaxCost/c.seconds {
		return MaxCost
	}
	return c.base + c.seconds*rate
}

func capCost(cost int64) int64 {
	if cost > MaxCost {
		return MaxCost
	}
	return cost
}
