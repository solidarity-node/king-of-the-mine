package rules

// Timings lists every delay of a match, in seconds, for one match length.
type Timings struct {
	Lobby     int64 // time for the lobby to fill before the match is cancelled
	Reveal    int64 // time for every player to reveal their race
	Countdown int64 // countdown between the last reveal and the start

	TravelRats   int64
	TravelRaid   int64
	TravelCaveIn int64 // also the travel time of every masked attack
	MaskedReveal int64 // G: grace period to reveal a masked attack after it arrives

	RatsDuration   int64 // R
	CaveInDuration int64 // S
	AttackCooldown int64 // per attack kind, per attacker
	RushCooldown   int64
	RaidShield     int64 // B: raid immunity after suffering a raid
	HideDuration   int64 // A
	HideCooldown   int64
	SendCooldown   int64 // between two sends to a teammate
	TravelConvoy   int64 // C
	PowerDuration  int64 // P
}

var timings = [NumLengths]Timings{
	Length5m: {
		Lobby: 300, Reveal: 45, Countdown: 10,
		TravelRats: 20, TravelRaid: 25, TravelCaveIn: 30, MaskedReveal: 15,
		RatsDuration: 45, CaveInDuration: 40, AttackCooldown: 30, RushCooldown: 15,
		RaidShield: 30, HideDuration: 20, HideCooldown: 60, SendCooldown: 30,
		TravelConvoy: 25, PowerDuration: 20,
	},
	Length10m: {
		Lobby: 300, Reveal: 45, Countdown: 10,
		TravelRats: 30, TravelRaid: 40, TravelCaveIn: 50, MaskedReveal: 20,
		RatsDuration: 90, CaveInDuration: 75, AttackCooldown: 45, RushCooldown: 20,
		RaidShield: 60, HideDuration: 30, HideCooldown: 90, SendCooldown: 60,
		TravelConvoy: 40, PowerDuration: 40,
	},
	Length30m: {
		Lobby: 600, Reveal: 60, Countdown: 10,
		TravelRats: 60, TravelRaid: 90, TravelCaveIn: 120, MaskedReveal: 40,
		RatsDuration: 180, CaveInDuration: 150, AttackCooldown: 90, RushCooldown: 40,
		RaidShield: 150, HideDuration: 60, HideCooldown: 180, SendCooldown: 120,
		TravelConvoy: 90, PowerDuration: 120,
	},
}

// TimingsFor returns the delays of a match of length l.
func TimingsFor(l Length) Timings {
	if l >= NumLengths {
		panic("rules: unknown length")
	}
	return timings[l]
}

// TravelIntercept is half the convoy travel time, rounded down, so that an
// interception launched in the first half of a convoy's trip can catch it.
func (t Timings) TravelIntercept() int64 {
	return t.TravelConvoy / 2
}
