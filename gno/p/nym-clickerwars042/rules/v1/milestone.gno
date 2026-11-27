package rules

// Milestones: each copy of a production building
// produces twice as much once 10 copies are active, 4 times at 25 and 8 times
// at 50. The Burrow and the Strongbox have none.
var milestoneCounts = [...]int{10, 25, 50}

func hasMilestones(b Building) bool {
	return b >= Prospector && b <= CrystalForge
}

// Milestone is the production multiplier of each copy of building b when n
// copies of it are active.
func Milestone(b Building, n int) int64 {
	if n < 0 {
		panic("rules: negative building count")
	}
	m := int64(1)
	if !hasMilestones(b) {
		return m
	}
	for _, c := range milestoneCounts {
		if n >= c {
			m *= 2
		}
	}
	return m
}

// NextMilestone is the number of active copies of building b at which its
// next milestone triggers, or 0 when there is none left.
func NextMilestone(b Building, n int) int {
	if !hasMilestones(b) {
		return 0
	}
	for _, c := range milestoneCounts {
		if n < c {
			return c
		}
	}
	return 0
}
