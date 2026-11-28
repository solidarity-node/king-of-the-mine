// Package clickerwars is the game realm of Clicker Wars: lobbies, matches,
// actions, settlement and the read API used by the app and the bot.
//
// The realm is the only oracle of the rules: clients read GetMatchJSON and
// extrapolate between blocks, they never reimplement the rules. Production is
// never written continuously; it is integrated on demand, from the last
// update to the current block time, whenever someone acts.
package clickerwars

import (
	"strconv"
	"strings"
	"time"

	"gno.land/p/nt/avl/v0"
	rules "gno.land/p/nym-clickerwars042/rules/v1"
	"gno.land/r/nym-clickerwars042/players"
)

// StartingStock is what every player owns when a match starts, in MG.
const StartingStock = 100 * rules.MG

// Status is the state of a match. Apart from Settled and an explicit
// cancellation, it is never stored: it is deduced from the block time.
type Status uint8

const (
	StatusLobby     Status = iota // waiting for players
	StatusReveal                  // full; players reveal their race
	StatusStarting                // every race is known; countdown before the start
	StatusRunning                 // the match is being played
	StatusEnded                   // time is up; waiting for Settle
	StatusSettled                 // scores frozen and ratings updated
	StatusCancelled               // the lobby did not fill in time, or emptied
)

func (s Status) String() string {
	switch s {
	case StatusLobby:
		return "lobby"
	case StatusReveal:
		return "reveal"
	case StatusStarting:
		return "starting"
	case StatusRunning:
		return "running"
	case StatusEnded:
		return "ended"
	case StatusSettled:
		return "settled"
	case StatusCancelled:
		return "cancelled"
	}
	return "unknown"
}

// Actions with a cooldown.
const (
	actionRats = iota
	actionRaid
	actionHide
	numActions
)

// maxLog bounds the match journal shown by the app and gnoweb.
const maxLog = 20

// event is an attack travelling towards its target. Seats are fixed once the
// lobby is full, so seat indexes identify players.
type event struct {
	id       uint64
	kind     rules.AttackKind
	from     int // attacker seat
	to       int // target seat
	cost     int64
	launched int64
	arrive   int64
	wallwalk bool // a raid that ignores Strongboxes (the Pilferer's active)
}

// logEntry records what happened, for the journal.
type logEntry struct {
	at     int64
	what   string // rats, rats_blocked, raid, raid_blocked, returned, hunt, surrender
	from   int
	to     int
	amount int64 // MG per second for rats and a hunt, MG for a raid
}

type seat struct {
	playerID  uint64
	joinAddr  address // the address that joined; part of the race commitment
	team      int
	raceHash  string // hex sha256 of "race|salt|joinAddr"
	race      rules.Race
	revealed  bool
	defaulted bool // did not reveal in time: plays Gnome

	stock      int64 // MG, at lastUpdate
	lastUpdate int64 // 0 until the first update after the start
	produced   int64 // MG produced during the match (tie-break)
	buildings  [rules.NumBuildings]int
	effects    []rules.Effect
	cooldowns  [numActions]int64 // time each action is available again

	ferrets         int   // consumable defenses against Rats
	hideUntil       int64 // stock fully protected from raids, and no spending, until then
	raidShieldUntil int64 // immune to raids until then, after suffering one
	inFlight        int   // attacks launched and not arrived yet
	surrendered     bool

	upgrades [rules.NumUpgrades]int // click upgrade levels
	mineBank int64                  // milliseconds of clicking in hand at minedAt
	minedAt  int64                  // last time the mine bank was updated (Mine)

	heroes      rules.Heroes           // level of each hero, 0 if not hired
	heroRank    [rules.NumHeroes]int   // hiring order, 1 to 3: it prices the levels
	heroReadyAt [rules.NumHeroes]int64 // time each hero's active is ready again
	heroUntil   [rules.NumHeroes]int64 // end of a running active: Overtime, Automaton, Return to Sender
	wallwalk    bool                   // the Pilferer's active is armed for the next raid
}

type summaryPlayer struct {
	playerID uint64
	team     int
	race     rules.Race
	score    int64
	produced int64
	eloDelta int64
}

type match struct {
	id             uint64
	format         rules.Format
	length         rules.Length
	createdAt      int64
	lobbyDeadline  int64
	revealDeadline int64 // set when the lobby fills
	startAt        int64 // set when the last race is revealed, or lazily after the deadline
	ranked         bool  // set when the lobby fills
	cancelled      bool
	settled        bool
	winner         int   // winning team after Settle, -1 for a draw
	endedAt        int64 // set when a team surrenders
	forfeitTeam    int   // the team that surrendered, -1 for none
	seats          []*seat
	events         []*event // attacks in flight, sorted by (arrive, id)
	nextEventID    uint64
	log            []logEntry
	summary        []summaryPlayer // replaces the seats after Settle
}

var (
	nextMatchID   uint64
	matches       avl.Tree // idKey(match) → *match
	openMatches   avl.Tree // idKey(match) → true, for lobbies
	playerMatches avl.Tree // idKey(player) + "/" + idKey(match) → true
)

func (m *match) record(t int64, what string, from, to int, amount int64) {
	m.log = append(m.log, logEntry{at: t, what: what, from: from, to: to, amount: amount})
	if len(m.log) > maxLog {
		m.log = m.log[len(m.log)-maxLog:]
	}
}

func idKey(id uint64) string {
	s := strconv.FormatUint(id, 10)
	return strings.Repeat("0", 20-len(s)) + s
}

func getMatch(id uint64) *match {
	v := matches.Get(idKey(id))
	if v == nil {
		panic("clickerwars: unknown match")
	}
	return v.(*match)
}

func now() int64 {
	return time.Now().Unix()
}

func (m *match) timings() rules.Timings {
	return rules.TimingsFor(m.length)
}

func (m *match) full() bool {
	return len(m.seats) == m.format.Players()
}

// start is the start time of the match, or 0 while it is unknown.
func (m *match) start(t int64) int64 {
	if m.startAt != 0 {
		return m.startAt
	}
	if m.full() && t >= m.revealDeadline {
		return m.revealDeadline + m.timings().Countdown
	}
	return 0
}

func (m *match) end(t int64) int64 {
	if m.endedAt != 0 {
		return m.endedAt
	}
	s := m.start(t)
	if s == 0 {
		return 0
	}
	return s + m.length.Seconds()
}

// settleableAt is when Settle may run: once the end is MineGrace seconds
// past, so that the last gems mined by hand can still be saved.
func (m *match) settleableAt(t int64) int64 {
	return m.end(t) + rules.MineGrace
}

func (m *match) status(t int64) Status {
	switch {
	case m.settled:
		return StatusSettled
	case m.cancelled:
		return StatusCancelled
	case !m.full():
		if t < m.lobbyDeadline {
			return StatusLobby
		}
		return StatusCancelled
	case m.endedAt != 0:
		return StatusEnded
	}
	start := m.start(t)
	switch {
	case start == 0:
		return StatusReveal
	case t < start:
		return StatusStarting
	case t < start+m.length.Seconds():
		return StatusRunning
	}
	return StatusEnded
}

func (m *match) seatOf(playerID uint64) *seat {
	for _, s := range m.seats {
		if s.playerID == playerID {
			return s
		}
	}
	return nil
}

// callerSeat returns the seat of the player acting through addr.
func (m *match) callerSeat(addr address) *seat {
	if id, ok := players.PlayerIDOf(addr); ok {
		if s := m.seatOf(id); s != nil {
			return s
		}
	}
	panic("clickerwars: the caller does not play in this match")
}

func (m *match) indexOf(s *seat) int {
	for i, other := range m.seats {
		if other == s {
			return i
		}
	}
	panic("clickerwars: unknown seat")
}

func (m *match) teamSize(team int) int {
	n := 0
	for _, s := range m.seats {
		if s.team == team {
			n++
		}
	}
	return n
}

// effectiveRace is the race a seat plays with at time t, and whether it is
// public yet. A player who did not reveal in time plays Gnome.
func (m *match) effectiveRace(s *seat, t int64) (rules.Race, bool) {
	if s.revealed {
		return s.race, true
	}
	if m.start(t) != 0 {
		return rules.Gnome, true
	}
	return 0, false
}
