// One JSON-RPC request to a Gno node: the reads (vm/qeval), the gas
// simulation and the broadcast of a transaction all go through it.
import { ChainError } from "./errors.ts";

/**
 * Posts a JSON-RPC request and returns its result, undefined when the node
 * gave none. A refused request throws the node's message.
 */
export async function rpcRequest<T>(
  rpcUrl: string,
  method: string,
  params: unknown,
  fetchFn: typeof fetch = (...args) => fetch(...args),
): Promise<T | undefined> {
  const response = await fetchFn(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!response.ok) throw new ChainError(`node answered ${response.status}`);
  const answer = (await response.json().catch(() => {
    throw new ChainError(`the node answered ${method} with something else than JSON`);
  })) as { result?: T; error?: { message?: string; data?: string } };
  if (answer.error) throw new ChainError(answer.error.data || answer.error.message || `${method} failed`);
  return answer.result;
}
