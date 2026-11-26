// Package elo computes Elo rating changes with integer math only. Scores and
// expected scores are basis points (BP): 10000 BP is a win, 5000 a draw.
package elo

const (
	K    int64 = 32    // rating change for a full upset
	Win  int64 = 10000 // score of a win, in BP
	Draw int64 = 5000
	Loss int64 = 0

	step    int64 = 25  // rating difference between two table entries
	maxDiff int64 = 800 // beyond this difference the expected score stops moving
)

// expectedBP[i] is round(10000 / (1 + 10^(-i*25/400))): the expected score of
// the stronger player when the rating difference is i×25.
var expectedBP = [...]int64{
	5000, 5359, 5715, 6063, 6401, 6725, 7034, 7325, 7597, 7850, 8083,
	8296, 8490, 8666, 8823, 8965, 9091, 9203, 9302, 9390, 9468, 9536,
	9595, 9648, 9693, 9733, 9768, 9799, 9825, 9848, 9868, 9886, 9901,
}

// Expected is the expected score, in BP, of a player rated ra against a
// player rated rb. Values between table entries are interpolated linearly.
func Expected(ra, rb int64) int64 {
	d := ra - rb
	negative := d < 0
	if negative {
		d = -d
	}
	var e int64
	if d >= maxDiff {
		e = expectedBP[len(expectedBP)-1]
	} else {
		i := d / step
		lo, hi := expectedBP[i], expectedBP[i+1]
		e = lo + (hi-lo)*(d%step)/step
	}
	if negative {
		return 10000 - e
	}
	return e
}

// Delta is the rating change of a player rated ra who scored `score` (BP)
// against a player rated rb, rounded to the nearest integer.
func Delta(ra, rb, score int64) int64 {
	x := K * (score - Expected(ra, rb))
	if x >= 0 {
		return (x + 5000) / 10000
	}
	return -((-x + 5000) / 10000)
}

// TeamRating is the average rating of a team, rounded down.
func TeamRating(ratings []int64) int64 {
	if len(ratings) == 0 {
		panic("elo: empty team")
	}
	var sum int64
	for _, r := range ratings {
		sum += r
	}
	return sum / int64(len(ratings))
}
