package players

import (
	"chain"
	"strconv"
)

func assertServer(cur realm) {
	if server == "" || cur.Previous().Address() != server {
		panic("players: only the server can do this")
	}
}

func setMark(addr address, m Mark) {
	assertValid(addr)
	if _, owned := playerIDOf(addr); owned {
		panic("players: only a fresh address can be marked")
	}
	setKey(addr, 0, m)
	chain.Emit("MarkSet", "address", addr.String(), "mark", strconv.Itoa(int(m)))
}

// MarkGuest marks a fresh address as a guest key, when the faucet funds it.
// An address that already belongs to a player cannot be marked, so a leaked
// server key cannot unrank existing wallets.
func MarkGuest(cur realm, addr address) {
	assertServer(cur)
	setMark(addr, Guest)
}

// MarkBot marks a fresh address as a bot key.
func MarkBot(cur realm, addr address) {
	assertServer(cur)
	setMark(addr, Bot)
}

// BindAddress attaches addr to a player after an email sign-in, and marks the
// player verified. With playerID 0 it creates a new player and returns its id.
// Email addresses themselves never reach the chain.
func BindAddress(cur realm, playerID uint64, addr address) uint64 {
	assertServer(cur)
	var p player
	if playerID == 0 {
		p = createPlayer(addr)
	} else {
		p = mustPlayer(playerID)
		bindAddress(&p, addr)
	}
	p.verified = true
	save(p)
	return p.id
}

// UnbindAddress detaches addr from a player, when a device signs out.
func UnbindAddress(cur realm, playerID uint64, addr address) {
	assertServer(cur)
	p := mustPlayer(playerID)
	unbindAddress(&p, addr)
	save(p)
}
