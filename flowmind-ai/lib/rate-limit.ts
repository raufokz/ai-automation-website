import "server-only";

/**
 * Small in-memory fixed-window rate limiter.
 *
 * Counters live in this Node process, which matches how the app is run (one
 * server). Put a shared limiter in front if you scale to several instances.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimited(key: string, limit: number, windowSeconds: number): boolean {
  const now = Date.now();
  if (buckets.size > 5_000) {
    buckets.forEach((value, name) => {
      if (value.resetAt <= now) buckets.delete(name);
    });
  }

  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return false;
  }
  bucket.count += 1;
  return bucket.count > limit;
}

/** Best-effort caller address. Never rely on it alone for account protection. */
export function callerIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
