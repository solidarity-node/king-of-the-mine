package clickerwars

import (
	"strconv"
	"strings"

	"gno.land/p/nt/avl/v0"
	"gno.land/r/nym-clickerwars042/players"
)

// The rankings: the ranked players, those who
// signed in by email or with a wallet, by rating in each format and by
// experience. A player enters or moves in a ranking when the server records
// one of their matches: the rating of a format after a ranked match of that
// format, the level after any match. Guests and bots stay out, and a player
// who is no longer ranked leaves every ranking at their next match.
//
// Each ranking is an AVL tree whose keys sort the best player first, so the
// position of a key is the rank. A ranking keeps the root node rather than
// an avl.Tree: only the node tells the position of a key.

const (
	numBoards  = numFormats + 1 // the rating of each format, then the level
	levelBoard = numFormats
	// maxRankingListed bounds the rows of one read.
	maxRankingListed = 50
	rankedOnPage     = 20
	// rankTop bounds the values a ranking sorts; ratings and experience stay far below.
	rankTop int64 = 1 << 62
)

var boards [numBoards]*avl.Node // rankKey(value, player) → player id

// rankKey sorts the highest value first, then the oldest player.
func rankKey(value int64, id uint64) string {
	if value > rankTop {
		value = rankTop
	} else if value < -rankTop {
		value = -rankTop
	}
	return idKey(uint64(rankTop-value)) + "/" + idKey(id)
}

// place moves player id to value in board b, or takes it out of the board.
func place(p *profile, id uint64, b int, value int64, in bool) {
	if p.boardKeys[b] != "" {
		boards[b], _, _, _ = boards[b].Remove(p.boardKeys[b])
		p.boardKeys[b] = ""
	}
	if in {
		key := rankKey(value, id)
		boards[b], _ = boards[b].Set(key, id)
		p.boardKeys[b] = key
	}
}

// rerank updates the rankings of player id, of profile p, after a match of
// format, which changed the ratings when it was ranked; isRanked tells
// whether the player can be in the rankings. The caller stores p.
func rerank(p *profile, id uint64, format int, ranked, isRanked bool) {
	if !isRanked {
		for b := range boards {
			place(p, id, b, 0, false)
		}
		return
	}
	if ranked {
		place(p, id, format, players.Elo(id, uint8(format)), true)
	}
	place(p, id, levelBoard, p.xp, true)
}

// rankOf is the rank of a player in board b, 0 outside it.
func rankOf(p profile, b int) int {
	if p.boardKeys[b] == "" {
		return 0
	}
	i, _, ok := boards[b].Get(p.boardKeys[b])
	if !ok {
		return 0
	}
	return i + 1
}

// RankingJSON lists ranking board from rank offset+1: board 0 ranks the
// rating in 1v1, 1 in 2v2, and 2 the level. It returns "total", the number
// of players in the ranking, and "players", limit of them at most (50), each
// with "rank" and the fields of playerFields.
func RankingJSON(board, offset, limit int) string {
	if board < 0 || board >= numBoards {
		panic("clickerwars: unknown ranking")
	}
	if offset < 0 {
		offset = 0
	}
	if limit > maxRankingListed {
		limit = maxRankingListed
	}
	var rows []string
	boards[board].TraverseByOffset(offset, limit, true, true, func(n *avl.Node) bool {
		id := n.Value().(uint64)
		rows = append(rows, jObj(append([]string{jField("rank", strconv.Itoa(offset+len(rows)+1))}, playerFields(id)...)...))
		return false
	})
	return jObj(
		jField("board", strconv.Itoa(board)),
		jField("total", strconv.Itoa(boards[board].Size())),
		jField("players", jArr(rows)),
	)
}

// CardJSON is a player's card: "ranks", their
// rank in each board as in RankingJSON, 0 outside a ranking; "ranked",
// whether they can enter the rankings and choose a name and an avatar;
// "since", when the chain first saw them; then the fields of a row of
// RankingJSON.
func CardJSON(playerID uint64) string {
	p := profileOf(playerID)
	ranks := make([]string, numBoards)
	for b := range boards {
		ranks[b] = strconv.Itoa(rankOf(p, b))
	}
	info, _ := players.Player(playerID)
	fields := []string{
		jField("ranks", jArr(ranks)),
		jField("ranked", jBool(players.IsRanked(playerID))),
		jField("since", jInt(info.CreatedAt)),
	}
	return jObj(append(fields, playerFields(playerID)...)...)
}

// playerFields describe a player: "playerId", "name", "ratings" by format,
// "xp", "level", "levelXp", "nextLevelXp", "title", "frame", "avatar" (-1
// before they choose one), "race" (that of their last match, -1 before
// any), "matches" and "wins".
func playerFields(id uint64) []string {
	p := profileOf(id)
	level, into, next := progress(p.xp)
	ratings := make([]string, numFormats)
	for f := range ratings {
		ratings[f] = jInt(players.Elo(id, uint8(f)))
	}
	return []string{
		jField("playerId", jUint(id)),
		jField("name", jStr(playerName(id))),
		jField("ratings", jArr(ratings)),
		jField("xp", jInt(p.xp)),
		jField("level", jInt(level)),
		jField("levelXp", jInt(into)),
		jField("nextLevelXp", jInt(next)),
		jField("title", jStr(titleOf(level))),
		jField("frame", jStr(frameOf(level))),
		jField("avatar", strconv.Itoa(avatarOf(p))),
		jField("race", strconv.Itoa(lastRace(id))),
		jField("matches", jInt(p.matches)),
		jField("wins", jInt(p.wins)),
	}
}

// lastRace is the race a player held in their last match, -1 before any.
func lastRace(id uint64) int {
	race := -1
	prefix := idKey(id) + "/"
	playerResults.ReverseIterate(prefix, prefix+"~", func(key string, _ any) bool {
		mid, _ := strconv.ParseUint(strings.TrimPrefix(key, prefix), 10, 64)
		r, _ := getResult(mid)
		for _, p := range r.players {
			if p.playerID == id {
				race = p.race
			}
		}
		return true
	})
	return race
}

func renderRanking() string {
	var b strings.Builder
	b.WriteString("# Ranking\n\n")
	b.WriteString("Players who signed in, by email or with a wallet, are ranked; guests and bots are not. A ranked match needs level 5 for every player.\n\n")
	for board := 0; board < numBoards; board++ {
		b.WriteString("## " + boardName(board) + "\n\n")
		if boards[board].Size() == 0 {
			b.WriteString("Nobody yet.\n\n")
			continue
		}
		b.WriteString(podium(board))
		if board == levelBoard {
			b.WriteString("| # | Player | Level | XP |\n|---|---|---|---|\n")
		} else {
			b.WriteString("| # | Player | Rating | Level |\n|---|---|---|---|\n")
		}
		n := 0
		boards[board].TraverseByOffset(0, rankedOnPage, true, true, func(node *avl.Node) bool {
			n++
			id := node.Value().(uint64)
			level := strconv.FormatInt(levelOf(profileOf(id).xp), 10)
			row := "| " + strconv.Itoa(n) + " | " + playerLink(id) + " | "
			if board == levelBoard {
				row += level + " | " + strconv.FormatInt(profileOf(id).xp, 10)
			} else {
				row += strconv.FormatInt(players.Elo(id, uint8(board)), 10) + " | " + level
			}
			b.WriteString(row + " |\n")
			return false
		})
		b.WriteString("\n")
	}
	return b.String()
}

func boardName(board int) string {
	if board == levelBoard {
		return "Level"
	}
	return formatName(board) + " rating"
}
