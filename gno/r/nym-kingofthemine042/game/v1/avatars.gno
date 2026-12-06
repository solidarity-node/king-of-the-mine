package game

import (
	"chain"
	"strconv"

	"gno.land/r/nym-kingofthemine042/players"
)

// Avatars: the face of a player on their card and
// in the rankings. A player who signed in, by email or with a wallet,
// chooses one with SetAvatar, in a transaction signed by their own key, as
// they choose their name with SetName in r/players. An avatar unlocks at a
// level, like the races and the heroes: the four race mascots, the six
// heroes, then the level avatars, tinted for the titles of levels 10, 25,
// 50 and 100. The app draws them; the chain keeps only the number.

const numAvatars = 14

// avatarInfo is an avatar: its name, its drawing in the art package, and
// the level it needs.
type avatarInfo struct {
	name    string
	drawing string
	level   int64
}

// avatars lists the avatars by the number the chain keeps; the level
// avatars reuse the drawing of their race, tinted in the app. The app keeps
// the names and drawings in avatarArt (packages/core/src/art.ts), whose
// test reads this list; the game server gives the levels to the app
// (avatarLevels in apps/server/src/game/unlocks.ts): change them together.
var avatars = [numAvatars]avatarInfo{
	{"Grower", "gnome-tinkerer", 1},
	{"Slime", "goblin-raider", 1},
	{"Golem", "dwarf-warden", 3},
	{"Wisps", "sprite-swarm", 5},
	{"Foreman", "hero-foreman", 1},
	{"Engineer", "hero-engineer", 2},
	{"Rat Tamer", "hero-rat-tamer", 1},
	{"Pilferer", "hero-pilferer", 4},
	{"Sentinel", "hero-sentinel", 1},
	{"Ferret Breeder", "hero-ferret-breeder", 5},
	{"Bronze Grower", "gnome-tinkerer", 10},
	{"Silver Golem", "dwarf-warden", 25},
	{"Gold Slime", "goblin-raider", 50},
	{"Crystal Wisps", "sprite-swarm", 100},
}

// SetAvatar sets the avatar of the caller's player: a ranked player, at the
// avatar's level at least.
func SetAvatar(cur realm, avatar int) {
	if avatar < 0 || avatar >= numAvatars {
		panic("game: unknown avatar")
	}
	id, ok := players.PlayerIDOf(cur.Previous().Address())
	if !ok || !players.IsRanked(id) {
		panic("game: sign in to choose an avatar")
	}
	playerProfile := profileOf(id)
	if need := avatars[avatar].level; levelOf(playerProfile.xp) < need {
		panic("game: reach level " + strconv.FormatInt(need, 10) + " for this avatar")
	}
	playerProfile.avatar = avatar + 1
	saveProfile(id, playerProfile)
	chain.Emit(
		"AvatarChanged",
		"id", strconv.FormatUint(id, 10),
		"avatar", strconv.Itoa(avatar),
	)
}

// avatarOf is the avatar a player chose, -1 before any.
func avatarOf(playerProfile profile) int {
	return playerProfile.avatar - 1
}
