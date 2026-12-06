import { describe, expect, test } from "vitest";
import type { Request } from "express";
import { isLocalUrl } from "../../src/config/config.ts";
import { ipOf } from "../../src/http/clientIp.ts";

const request = (remote: string, forwarded?: string) =>
  ({
    socket: { remoteAddress: remote },
    headers: forwarded === undefined ? {} : { "x-forwarded-for": forwarded },
  }) as unknown as Request;

describe("who is asking", () => {
  test("without a proxy, the client's own X-Forwarded-For is ignored", () => {
    expect(ipOf(request("203.0.113.7", "1.2.3.4"), 0)).toBe("203.0.113.7");
  });

  test("behind trusted proxies, the client is that many entries from the end", () => {
    // The client wrote "1.2.3.4" itself; the proxy added the address it saw.
    expect(ipOf(request("10.0.0.2", "1.2.3.4, 203.0.113.7"), 1)).toBe("203.0.113.7");
    expect(ipOf(request("10.0.0.2", "1.2.3.4, 203.0.113.7, 198.51.100.1"), 2)).toBe("203.0.113.7");
    // A header shorter than the proxies said: the connection's address.
    expect(ipOf(request("10.0.0.2"), 1)).toBe("10.0.0.2");
  });

  test("DEV=1 is only for a chain on this machine", () => {
    expect(isLocalUrl("http://127.0.0.1:26657")).toBe(true);
    expect(isLocalUrl("http://localhost:26657")).toBe(true);
    expect(isLocalUrl("http://host.docker.internal:26657")).toBe(true);
    expect(isLocalUrl("https://rpc.onyx.gno.land:443")).toBe(false);
    expect(isLocalUrl("http://127.0.0.1.example.com")).toBe(false);
    expect(isLocalUrl("not a url")).toBe(false);
  });
});
