// Package players is the permanent identity registry of Clicker Wars. It maps
// addresses to players and keeps each player's name, ratings and marks.
//
// This realm is deployed once and never redeployed: the game realm is
// versioned (clickerwars/v1, v2…) and reaches players through the authorized
// game realm path, which the admin can change. Keep this file small, and
// discuss any change to its API before making it.
package players

import (
	"chain"
	"strconv"
	"strings"
	"time"

	"gno.land/p/nt/bptree/v0"
)

const (
	// DefaultElo is the rating of a player who has not played a ranked match
	// in a format yet.
	DefaultElo int64 = 1000
	// MaxAddresses bounds the addresses one player can hold.
	MaxAddresses = 16
	// MaxFormats bounds the format ids a rating can be stored under.
	MaxFormats = 16
	MinNameLen = 3
	MaxNameLen = 16
)

// Mark tells what kind of key an address is. The realm cannot tell a key
// generated in a browser from a wallet, so the server marks guest and bot
// addresses when it funds them; every unmarked address counts as a wallet.
type Mark uint8

const (
	Unmarked Mark = iota // a wallet
	Guest                // a guest key funded by the faucet
	Bot                  // a bot key run by the server
)

type player struct {
	id        uint64
	name      string
	addresses []address
	verified  bool    // bound through an email sign-in
	elo       []int64 // indexed by format id; missing entries are DefaultElo
	createdAt int64
}

var (
	admin        address // set at deployment, changed through ProposeAdmin/AcceptAdmin
	pendingAdmin address
	server       address // the server key; empty means none
	gameRealm    string  // package path of the authorized game realm

	// The indexes are B+ trees: each node holds up to 32 entries, so an
	// entry costs a few hundred bytes of storage deposit where an AVL node
	// costs about one kilobyte.
	nextID       uint64
	playersByID  bptree.BPTree // idKey(id) → *player
	playerOfAddr bptree.BPTree // address → uint64
	marks        bptree.BPTree // address → Mark
	pendingKeys  bptree.BPTree // pendingKey(key, id) → true
	names        bptree.BPTree // name → uint64
)

// InitialGameRealm is the game realm authorized at deployment. The admin can
// authorize a later version with SetGameRealm.
const InitialGameRealm = "gno.land/r/nym-clickerwars042/clickerwars/v1"

// init records the deployer as the first admin and authorizes the first game
// realm.
func init(cur realm) {
	admin = cur.Previous().Address()
	gameRealm = InitialGameRealm
}

func idKey(id uint64) string {
	s := strconv.FormatUint(id, 10)
	return strings.Repeat("0", 20-len(s)) + s
}

func pendingKey(key address, id uint64) string {
	return key.String() + "/" + idKey(id)
}

func lookupPlayer(id uint64) (*player, bool) {
	v := playersByID.Get(idKey(id))
	if v == nil {
		return nil, false
	}
	return v.(*player), true
}

func mustPlayer(id uint64) *player {
	p, ok := lookupPlayer(id)
	if !ok {
		panic("players: unknown player")
	}
	return p
}

func playerIDOf(addr address) (uint64, bool) {
	v := playerOfAddr.Get(addr.String())
	if v == nil {
		return 0, false
	}
	return v.(uint64), true
}

func markOf(addr address) Mark {
	v := marks.Get(addr.String())
	if v == nil {
		return Unmarked
	}
	return v.(Mark)
}

func assertValid(addr address) {
	if !addr.IsValid() {
		panic("players: invalid address")
	}
}

// createPlayer makes a new player holding addr. The address must be free.
func createPlayer(addr address) *player {
	assertValid(addr)
	if _, owned := playerIDOf(addr); owned {
		panic("players: address already belongs to a player")
	}
	nextID++
	p := &player{id: nextID, createdAt: time.Now().Unix()}
	playersByID.Set(idKey(p.id), p)
	chain.Emit("PlayerCreated", "id", strconv.FormatUint(p.id, 10))
	bindAddress(p, addr)
	return p
}

// getOrCreate returns the player holding addr, creating one if needed.
func getOrCreate(addr address) *player {
	if id, ok := playerIDOf(addr); ok {
		return mustPlayer(id)
	}
	return createPlayer(addr)
}

func bindAddress(p *player, addr address) {
	assertValid(addr)
	if _, owned := playerIDOf(addr); owned {
		panic("players: address already belongs to a player")
	}
	if len(p.addresses) >= MaxAddresses {
		panic("players: too many addresses for one player")
	}
	p.addresses = append(p.addresses, addr)
	playerOfAddr.Set(addr.String(), p.id)
	chain.Emit("AddressBound", "id", strconv.FormatUint(p.id, 10), "address", addr.String())
}

func unbindAddress(p *player, addr address) {
	for i, a := range p.addresses {
		if a == addr {
			p.addresses = append(p.addresses[:i], p.addresses[i+1:]...)
			playerOfAddr.Remove(addr.String())
			chain.Emit("AddressUnbound", "id", strconv.FormatUint(p.id, 10), "address", addr.String())
			return
		}
	}
	panic("players: address does not belong to this player")
}

// isRanked: a player is ranked if it was verified by email, or holds at least
// one address that is neither a guest nor a bot.
func isRanked(p *player) bool {
	if p.verified {
		return true
	}
	for _, a := range p.addresses {
		if markOf(a) == Unmarked {
			return true
		}
	}
	return false
}

func eloOf(p *player, format uint8) int64 {
	if int(format) < len(p.elo) {
		return p.elo[format]
	}
	return DefaultElo
}

func setElo(p *player, format uint8, value int64) {
	if int(format) >= MaxFormats {
		panic("players: unknown format")
	}
	for len(p.elo) <= int(format) {
		p.elo = append(p.elo, DefaultElo)
	}
	p.elo[format] = value
}

func clearName(p *player) {
	if p.name != "" {
		names.Remove(p.name)
		p.name = ""
	}
}

// ValidateName checks a player name: 3 to 16 characters among a-z, 0-9 and _.
// It returns an empty string when the name is valid, or the reason otherwise.
func ValidateName(name string) string {
	if len(name) < MinNameLen || len(name) > MaxNameLen {
		return "players: a name has 3 to 16 characters"
	}
	for i := 0; i < len(name); i++ {
		c := name[i]
		if !(c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '_') {
			return "players: a name only uses a-z, 0-9 and _"
		}
	}
	return ""
}
