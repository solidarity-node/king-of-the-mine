// The Gno JS client signs transactions with Node's Buffer. Browsers (and
// React Native) do not have it, so it is provided before anything else loads.
import { Buffer } from "buffer";

const globals = globalThis as unknown as { Buffer?: typeof Buffer };
globals.Buffer ??= Buffer;
