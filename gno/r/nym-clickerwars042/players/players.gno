// Package players is the permanent identity registry of King of the Mine. It maps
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

	"gno.land/p/nym-clickerwars042/packed/v1"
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
// generated in a browser from a wallet, so the server marks the keys it
// binds (Guest) and AcceptKey marks the game keys a wallet authorized (Key);
// every unmarked address counts as a wallet. Only a wallet authorizes and
// revokes keys: a stolen game key cannot take its player.
type Mark uint8

const (
	Unmarked Mark = iota // a wallet
	Guest                // a guest key, or the key of an email account the server bound
	Bot                  // a bot key run by the server
	Key                  // a game key a wallet authorized, on a device
)

// player is a player as this realm reads it; the state keeps it encoded
// (encodePlayer), and save writes it back after a change. Its ratings are
// kept apart (ratings), as they change at every ranked match.
type player struct {
	id        uint64
	name      string
	addresses []address
	verified  bool // bound through an email sign-in
	createdAt int64
}

var (
	admin        address // set at deployment, changed through ProposeAdmin/AcceptAdmin
	pendingAdmin address
	server       address // the server key; empty means none
	gameRealm    string  // package path of the authorized game realm

	// The registry is packed: many entries share one list, so a player costs
	// the bytes of their entries, not objects of a few hundred bytes each.
	// A ranked match reads and writes only what it
	// needs, with no loop over the characters of an entry: on chain, each
	// character such a loop reads costs ~4,400 gas.
	nextID  uint64
	records packed.Map // idKey(id) → the player (encodePlayer)
	ratings packed.Map // idKey(id) → the ratings by format (encodeRating)
	keys    packed.Map // address → its mark and player (encodeKey)
	names   packed.Map // name → player id
	pending packed.Map // pendingKey(key, id) → ""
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

const zeros = "00000000000000000000"

func idKey(id uint64) string {
	s := strconv.FormatUint(id, 10)
	return zeros[:20-len(s)] + s
}

// atou reads a number written by this realm: digits only. It is cheaper
// than strconv.ParseUint.
func atou(s string) uint64 {
	var v uint64
	for i := 0; i < len(s); i++ {
		v = v*10 + uint64(s[i]-'0')
	}
	return v
}

func pendingKey(key address, id uint64) string {
	return key.String() + "/" + idKey(id)
}

// encodePlayer writes a player on one line:
// "rv|createdAt|name|address,…", r 1 when the player is ranked (isRanked),
// v 1 when verified, each 0 otherwise. IsRanked reads the first character
// alone.
func encodePlayer(p player) string {
	flags := "0"
	if isRanked(p) {
		flags = "1"
	}
	if p.verified {
		flags += "1"
	} else {
		flags += "0"
	}
	addrs := ""
	for i, a := range p.addresses {
		if i > 0 {
			addrs += ","
		}
		addrs += a.String()
	}
	return flags + "|" + strconv.FormatInt(p.createdAt, 10) + "|" + p.name + "|" + addrs
}

// decodePlayer reads a line of encodePlayer; this realm wrote it.
func decodePlayer(id uint64, s string) player {
	f := strings.Split(s, "|")
	p := player{id: id, name: f[2], verified: f[0][1] == '1'}
	p.createdAt, _ = strconv.ParseInt(f[1], 10, 64)
	if f[3] != "" {
		for _, a := range strings.Split(f[3], ",") {
			p.addresses = append(p.addresses, address(a))
		}
	}
	return p
}

func lookupPlayer(id uint64) (player, bool) {
	s, ok := records.Get(idKey(id))
	if !ok {
		return player{}, false
	}
	return decodePlayer(id, s), true
}

func mustPlayer(id uint64) player {
	p, ok := lookupPlayer(id)
	if !ok {
		panic("players: unknown player")
	}
	return p
}

// save writes back a player read with lookupPlayer, mustPlayer or
// getOrCreate, after a change of their name, addresses or marks.
func save(p player) {
	records.Set(idKey(p.id), encodePlayer(p))
}

// rankedFlag reads whether player id is ranked, from the first character
// of their record.
func rankedFlag(id uint64) bool {
	s, ok := records.Get(idKey(id))
	return ok && s[0] == '1'
}

// ratingWidth is the width of a rating in encodeRating, and ratingBase what
// it adds, so that a rating needs no sign.
const (
	ratingWidth       = 7
	ratingBase  int64 = 1_000_000
)

// eloOf is the rating of player id in format.
func eloOf(id uint64, format uint8) int64 {
	s, ok := ratings.Get(idKey(id))
	at := int(format) * ratingWidth
	if !ok || at+ratingWidth > len(s) {
		return DefaultElo
	}
	return int64(atou(s[at:at+ratingWidth])) - ratingBase
}

// setElo sets the rating of player id in format; the ratings of the formats
// before it, if they have none, are DefaultElo.
func setElo(id uint64, format uint8, value int64) {
	if int(format) >= MaxFormats {
		panic("players: unknown format")
	}
	if value <= -ratingBase || value >= 9*ratingBase {
		panic("players: rating out of range")
	}
	s, _ := ratings.Get(idKey(id))
	for len(s) < (int(format)+1)*ratingWidth {
		s += encodeRating(DefaultElo)
	}
	at := int(format) * ratingWidth
	ratings.Set(idKey(id), s[:at]+encodeRating(value)+s[at+ratingWidth:])
}

func encodeRating(value int64) string {
	d := strconv.FormatInt(value+ratingBase, 10)
	return zeros[:ratingWidth-len(d)] + d
}

// encodeKey writes what the realm knows of an address: its mark as one
// digit, then the id of its player, 0 before it belongs to one.
func encodeKey(id uint64, m Mark) string {
	return strconv.Itoa(int(m)) + strconv.FormatUint(id, 10)
}

func keyOf(addr address) (id uint64, m Mark) {
	s, ok := keys.Get(addr.String())
	if !ok {
		return 0, Unmarked
	}
	return atou(s[1:]), Mark(s[0] - '0')
}

func setKey(addr address, id uint64, m Mark) {
	if id == 0 && m == Unmarked {
		keys.Remove(addr.String())
		return
	}
	keys.Set(addr.String(), encodeKey(id, m))
}

func playerIDOf(addr address) (uint64, bool) {
	id, _ := keyOf(addr)
	return id, id != 0
}

func markOf(addr address) Mark {
	_, m := keyOf(addr)
	return m
}

func assertValid(addr address) {
	if !addr.IsValid() {
		panic("players: invalid address")
	}
}

// createPlayer makes and saves a new player holding addr. The address must
// be free.
func createPlayer(addr address) player {
	assertValid(addr)
	if _, owned := playerIDOf(addr); owned {
		panic("players: address already belongs to a player")
	}
	nextID++
	p := player{id: nextID, createdAt: time.Now().Unix()}
	chain.Emit("PlayerCreated", "id", strconv.FormatUint(p.id, 10))
	bindAddress(&p, addr)
	save(p)
	return p
}

// idOrCreate returns the id of the player holding addr, creating the player
// if needed; it reads no record when the player exists.
func idOrCreate(addr address) uint64 {
	if id, ok := playerIDOf(addr); ok {
		return id
	}
	return createPlayer(addr).id
}

// getOrCreate returns the player holding addr, creating one if needed.
func getOrCreate(addr address) player {
	if id, ok := playerIDOf(addr); ok {
		return mustPlayer(id)
	}
	return createPlayer(addr)
}

// bindAddress gives addr to player p; the caller saves p.
func bindAddress(p *player, addr address) {
	assertValid(addr)
	id, m := keyOf(addr)
	if id != 0 {
		panic("players: address already belongs to a player")
	}
	if len(p.addresses) >= MaxAddresses {
		panic("players: too many addresses for one player")
	}
	p.addresses = append(p.addresses, addr)
	setKey(addr, p.id, m)
	chain.Emit(
		"AddressBound",
		"id", strconv.FormatUint(p.id, 10),
		"address", addr.String(),
	)
}

// unbindAddress takes addr from player p, keeping its mark; the caller saves p.
func unbindAddress(p *player, addr address) {
	for i, a := range p.addresses {
		if a == addr {
			p.addresses = append(p.addresses[:i], p.addresses[i+1:]...)
			setKey(addr, 0, markOf(addr))
			chain.Emit(
				"AddressUnbound",
				"id", strconv.FormatUint(p.id, 10),
				"address", addr.String(),
			)
			return
		}
	}
	panic("players: address does not belong to this player")
}

// isRanked: a player is ranked if it was verified by email, or holds a
// wallet.
func isRanked(p player) bool {
	return p.verified || hasWallet(p)
}

// hasWallet tells whether player p holds a wallet: an unmarked address.
func hasWallet(p player) bool {
	for _, a := range p.addresses {
		if markOf(a) == Unmarked {
			return true
		}
	}
	return false
}

// clearName frees the name of p; the caller saves p.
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
