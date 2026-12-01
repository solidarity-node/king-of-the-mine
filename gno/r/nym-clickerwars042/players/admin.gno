package players

import "chain"

func assertAdmin(cur realm) {
	if cur.Previous().Address() != admin {
		panic("players: only the admin can do this")
	}
}

// ProposeAdmin starts handing the admin role to addr. The handover completes
// only when addr calls AcceptAdmin, so a typo cannot lock the realm.
func ProposeAdmin(cur realm, addr address) {
	assertAdmin(cur)
	assertValid(addr)
	pendingAdmin = addr
}

// AcceptAdmin completes a handover started by ProposeAdmin.
func AcceptAdmin(cur realm) {
	caller := cur.Previous().Address()
	if pendingAdmin == "" || caller != pendingAdmin {
		panic("players: no admin handover pending for this address")
	}
	admin = caller
	pendingAdmin = ""
	chain.Emit("AdminChanged", "admin", caller.String())
}

// SetServer designates the server key. An empty address revokes it.
func SetServer(cur realm, addr address) {
	assertAdmin(cur)
	if addr != "" {
		assertValid(addr)
	}
	server = addr
	chain.Emit("ServerChanged", "server", addr.String())
}

// SetGameRealm authorizes the game realm at pkgPath to create players and
// update ratings. An empty path revokes the authorization.
func SetGameRealm(cur realm, pkgPath string) {
	assertAdmin(cur)
	gameRealm = pkgPath
	chain.Emit("GameRealmChanged", "path", pkgPath)
}

// ResetName clears an offensive name.
func ResetName(cur realm, playerID uint64) {
	assertAdmin(cur)
	p := mustPlayer(playerID)
	clearName(&p)
	save(p)
}

// ClearMark removes the guest or bot mark of an address, to repair marks set
// by mistake or by a leaked server key.
func ClearMark(cur realm, addr address) {
	assertAdmin(cur)
	id, _ := keyOf(addr)
	setKey(addr, id, Unmarked)
	if id != 0 {
		save(mustPlayer(id)) // the player may be ranked now
	}
	chain.Emit("MarkCleared", "address", addr.String())
}
