const env = import.meta.env;

export const config = {
  /** The chain's JSON-RPC, for the wallet sign-in only. */
  rpcUrl: (env.VITE_RPC_URL as string | undefined) ?? `${location.origin}/rpc`,
  /** The chain Adena must be on: "dev" for gnodev, "onyx-1" for the testnet. */
  chainId: (env.VITE_CHAIN_ID as string | undefined) ?? "dev",
  playersPath: (env.VITE_PLAYERS_PATH as string | undefined) ?? "gno.land/r/nym-clickerwars042/players",
  /** ugnot per unit of gas; 0.001 on Onyx. */
  feePerGas: Number(env.VITE_FEE_PER_GAS ?? 0.001),
  /** The game server, which referees the matches. */
  serverUrl: (env.VITE_SERVER_URL as string | undefined) ?? `${location.origin}/api`,
  /** gnoweb, where the results of the matches are on chain. */
  gnowebUrl: (env.VITE_GNOWEB_URL as string | undefined) ?? "http://localhost:8888",
  gamePath: (env.VITE_GAME_PATH as string | undefined) ?? "gno.land/r/nym-clickerwars042/clickerwars/v1",
};
