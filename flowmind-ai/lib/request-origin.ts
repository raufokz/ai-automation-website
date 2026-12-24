/**
 * The origin the visitor used. A self-hosted Next.js server builds request.url
 * from the address it listens on, so behind a web server such as Hostinger's a
 * redirect based on it would send people to "localhost". Safe in middleware.
 */
export function requestOrigin(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (!host) return url.origin;
  const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0].trim() || url.protocol.slice(0, -1);
  return `${protocol}://${host}`;
}
