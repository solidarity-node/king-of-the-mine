// The game's pages on gnoweb, where the chain shows players, matches and rankings.
import { config } from "./config.ts";

/** A page of the game's realm on gnoweb, by its path after the colon: "player/7", "match/12", "ranking". */
export function realmPageUrl(page: string, gnowebUrl = config.gnowebUrl, gamePath = config.gamePath): string {
  return `${gnowebUrl}${gamePath.replace(/^gno\.land/, "")}:${page}`;
}

/** The page of a player on gnoweb. */
export const playerPage = (playerId: number) => realmPageUrl(`player/${playerId}`);

/** The page of a match's result on gnoweb. */
export const matchPage = (matchId: number) => realmPageUrl(`match/${matchId}`);

/** The rankings on gnoweb. */
export const rankingPage = () => realmPageUrl("ranking");
