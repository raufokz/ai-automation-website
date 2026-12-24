import "server-only";

/**
 * Showing a sign-in link in an API response hands the account to whoever asked.
 * That is only acceptable while developing locally: `next dev`, or a deliberate
 * ALLOW_DEV_LINKS=1 on a machine nobody else can reach.
 */
export function devLinksAllowed() {
  return process.env.NODE_ENV === "development" || process.env.ALLOW_DEV_LINKS === "1";
}
