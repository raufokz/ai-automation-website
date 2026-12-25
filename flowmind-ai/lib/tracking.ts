import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Open and click tracking for campaign email.
 *
 * Click links carry a signature over the destination, so the redirect route can
 * only send people to addresses that were really in one of our emails.
 */

const secret = () =>
  process.env.TOOLS_ENCRYPTION_KEY?.trim() || process.env.CRON_SECRET?.trim() || "ai-automation-local-dev-key-change-me";

export function signLink(sendId: string, url: string) {
  return createHmac("sha256", secret()).update(`${sendId}\n${url}`).digest("base64url").slice(0, 32);
}

export function validLink(sendId: string, url: string, signature: string) {
  const expected = Buffer.from(signLink(sendId, url));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Route links through the click counter and add the open pixel. */
export function addTracking(html: string, sendId: string, appUrl: string) {
  const base = appUrl.replace(/\/+$/, "");
  const linked = html.replace(/href=("|')(https?:\/\/[^"']+)\1/gi, (match, quote: string, raw: string) => {
    const url = raw.replace(/&amp;/g, "&");
    if (url.startsWith(`${base}/api/public/`)) return match;
    const query = new URLSearchParams({ u: url, s: signLink(sendId, url) }).toString();
    return `href=${quote}${base}/api/public/track/click/${sendId}?${query}${quote}`;
  });
  return `${linked}<img src="${base}/api/public/track/open/${sendId}" width="1" height="1" alt="" style="border:0">`;
}
