const env = import.meta.env;

export const config = {
  rpcUrl: (env.VITE_RPC_URL as string | undefined) ?? `${location.origin}/rpc`,
  serverUrl: (env.VITE_SERVER_URL as string | undefined) ?? `${location.origin}/api`,
  gamePath: (env.VITE_GAME_PATH as string | undefined) ?? "gno.land/r/nym-clickerwars042/clickerwars/v1",
  playersPath: (env.VITE_PLAYERS_PATH as string | undefined) ?? "gno.land/r/nym-clickerwars042/players",
  /** ugnot per unit of gas; 0.001 on Onyx. */
  feePerGas: Number(env.VITE_FEE_PER_GAS ?? 0.001),
  /** Below this balance, in ugnot, the app asks the faucet for more. */
  topUpBelow: 500_000,
};
