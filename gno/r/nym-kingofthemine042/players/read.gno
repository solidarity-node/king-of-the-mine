package players

import "gno.land/p/nym-kingofthemine042/codec/v1"

// PlayerInfo is a read-only copy of a player.
type PlayerInfo struct {
	ID        uint64
	Name      string
	Addresses []address
	Verified  bool
	Ranked    bool
	CreatedAt int64
}

// Player returns a copy of player id.
func Player(id uint64) (PlayerInfo, bool) {
	p, ok := lookupPlayer(id)
	if !ok {
		return PlayerInfo{}, false
	}
	addrs := make([]address, len(p.addresses))
	copy(addrs, p.addresses)
	return PlayerInfo{
		ID:        p.id,
		Name:      p.name,
		Addresses: addrs,
		Verified:  p.verified,
		Ranked:    rankedFlag(id),
		CreatedAt: p.createdAt,
	}, true
}

// PlayerIDOf returns the id of the player holding addr.
func PlayerIDOf(addr address) (uint64, bool) {
	return playerIDOf(addr)
}

// Elo returns the rating of player id in a format.
func Elo(id uint64, format uint8) int64 {
	return eloOf(id, format)
}

// IsRanked reports whether player id can play ranked matches.
func IsRanked(id uint64) bool {
	return rankedFlag(id)
}

// MarkOf returns the mark of addr.
func MarkOf(addr address) Mark {
	return markOf(addr)
}

// IsPendingKey reports whether key waits for AcceptKey(playerID).
func IsPendingKey(key address, playerID uint64) bool {
	return pending.Has(pendingKey(key, playerID))
}

// NameOwner returns the id of the player using name.
func NameOwner(name string) (uint64, bool) {
	return nameOwner(name)
}

func nameOwner(name string) (uint64, bool) {
	s, ok := names.Get(name)
	if !ok {
		return 0, false
	}
	return codec.Atou(s), true
}

// PlayerCount is the number of players.
func PlayerCount() int { return records.Size() }

// Admin is the address that manages this realm.
func Admin() address { return admin }

// PendingAdmin is the address ProposeAdmin named, until it calls AcceptAdmin;
// empty when no handover is pending.
func PendingAdmin() address { return pendingAdmin }

// Server is the game server's key; empty when there is none.
func Server() address { return server }

// GameRealm is the package path of the authorized game realm; empty when
// none is authorized.
func GameRealm() string { return gameRealm }
