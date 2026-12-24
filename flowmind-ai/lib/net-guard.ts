import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

/**
 * Guard for server-side requests to addresses that users type in (knowledge
 * URLs, workflow HTTP steps). Without it a tenant could make this server read
 * its own localhost, LAN or cloud metadata services.
 */

const blocked = new BlockList();
(
  [
    ["0.0.0.0", 8],
    ["10.0.0.0", 8],
    ["100.64.0.0", 10],
    ["127.0.0.0", 8],
    ["169.254.0.0", 16],
    ["172.16.0.0", 12],
    ["192.0.0.0", 24],
    ["192.168.0.0", 16],
    ["198.18.0.0", 15],
    ["224.0.0.0", 3],
  ] as const
).forEach(([address, prefix]) => blocked.addSubnet(address, prefix, "ipv4"));
(
  [
    ["::", 127],
    ["64:ff9b::", 96],
    ["fc00::", 7],
    ["fe80::", 10],
    ["ff00::", 8],
  ] as const
).forEach(([address, prefix]) => blocked.addSubnet(address, prefix, "ipv6"));

export async function assertPublicUrl(rawUrl: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("Enter a valid URL, including https://.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http and https URLs are allowed.");
  }

  const host = url.hostname.replace(/^\[|\]$/g, "");
  let addresses: string[] = [host];
  if (!isIP(host)) {
    try {
      addresses = (await lookup(host, { all: true })).map((entry) => entry.address);
    } catch {
      throw new Error(`Could not resolve "${host}".`);
    }
  }
  if (addresses.some((address) => blocked.check(address, isIP(address) === 6 ? "ipv6" : "ipv4"))) {
    throw new Error("Private and local network URLs are blocked for security.");
  }
  return url;
}

/** `fetch` that applies the same check to every redirect hop. */
export async function safeFetch(rawUrl: string, init: RequestInit = {}, maxRedirects = 3): Promise<Response> {
  let url = await assertPublicUrl(rawUrl);
  let options = init;

  for (let hop = 0; ; hop += 1) {
    const response = await fetch(url, { ...options, redirect: "manual" });
    const location = response.headers.get("location");
    if (![301, 302, 303, 307, 308].includes(response.status) || !location) return response;
    if (hop >= maxRedirects) throw new Error("The URL redirected too many times.");

    url = await assertPublicUrl(new URL(location, url).toString());
    const posted = (options.method ?? "GET").toUpperCase() === "POST";
    if (response.status === 303 || (posted && (response.status === 301 || response.status === 302))) {
      options = { ...options, method: "GET", body: undefined };
    }
  }
}
