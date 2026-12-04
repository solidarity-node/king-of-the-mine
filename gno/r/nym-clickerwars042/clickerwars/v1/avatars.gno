package clickerwars

import (
	"chain"
	"strconv"

	"gno.land/r/nym-clickerwars042/players"
)

// Avatars: the face of a player on their card and
// in the rankings. A player who signed in, by email or with a wallet,
// chooses one with SetAvatar, in a transaction signed by their own key, as
// they choose their name with SetName in r/players. An avatar unlocks at a
// level, like the races and the heroes: the four race mascots, the six
// heroes, then the level avatars, tinted for the titles of levels 10, 25,
// 50 and 100. The app draws them (avatarArt in packages/core); the chain
// keeps only the number.

const numAvatars = 14

// avatarLevels is the level each avatar needs. The game server gives the
// same list to the app (progression.ts): change both together.
var avatarLevels = [numAvatars]int64{1, 1, 3, 5, 1, 2, 1, 4, 1, 5, 10, 25, 50, 100}

var avatarNames = [numAvatars]string{
	"Grower", "Slime", "Golem", "Wisps", "Foreman", "Engineer", "Rat Tamer", "Pilferer", "Sentinel", "Ferret Breeder",
	"Bronze Grower", "Silver Golem", "Gold Slime", "Crystal Wisps",
}

// SetAvatar sets the avatar of the caller's player: a ranked player, at the
// avatar's level at least.
func SetAvatar(cur realm, avatar int) {
	if avatar < 0 || avatar >= numAvatars {
		panic("clickerwars: unknown avatar")
	}
	id, ok := players.PlayerIDOf(cur.Previous().Address())
	if !ok || !players.IsRanked(id) {
		panic("clickerwars: sign in to choose an avatar")
	}
	if need := avatarLevels[avatar]; levelOf(profileOf(id).xp) < need {
		panic("clickerwars: reach level " + strconv.FormatInt(need, 10) + " for this avatar")
	}
	p := profileOf(id)
	p.avatar = avatar + 1
	saveProfile(id, p)
	chain.Emit(
		"AvatarChanged",
		"id", strconv.FormatUint(id, 10),
		"avatar", strconv.Itoa(avatar),
	)
}

// avatarOf is the avatar a player chose, -1 before any.
func avatarOf(p profile) int {
	return p.avatar - 1
}
