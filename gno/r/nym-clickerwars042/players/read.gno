package players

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
		Ranked:    isRanked(p),
		CreatedAt: p.createdAt,
	}, true
}

// PlayerIDOf returns the id of the player holding addr.
func PlayerIDOf(addr address) (uint64, bool) {
	return playerIDOf(addr)
}

// Elo returns the rating of player id in a format.
func Elo(id uint64, format uint8) int64 {
	p, ok := lookupPlayer(id)
	if !ok {
		return DefaultElo
	}
	return eloOf(p, format)
}

// IsRanked reports whether player id can play ranked matches.
func IsRanked(id uint64) bool {
	p, ok := lookupPlayer(id)
	return ok && isRanked(p)
}

// MarkOf returns the mark of addr.
func MarkOf(addr address) Mark {
	return markOf(addr)
}

// IsPendingKey reports whether key waits for AcceptKey(playerID).
func IsPendingKey(key address, playerID uint64) bool {
	return pendingKeys.Has(pendingKey(key, playerID))
}

// NameOwner returns the id of the player using name.
func NameOwner(name string) (uint64, bool) {
	v := names.Get(name)
	if v == nil {
		return 0, false
	}
	return v.(uint64), true
}

func PlayerCount() int      { return playersByID.Size() }
func Admin() address        { return admin }
func PendingAdmin() address { return pendingAdmin }
func Server() address       { return server }
func GameRealm() string     { return gameRealm }
