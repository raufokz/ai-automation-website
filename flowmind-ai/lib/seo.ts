import "server-only";

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Real on-page SEO audit.
 *
 * The fetcher is SSRF-hardened: only http(s) URLs are accepted, the hostname is
 * resolved and every address must be public, and redirects are followed
 * manually so each hop is validated again.
 */

export type CheckStatus = "pass" | "warn" | "fail";

export interface SeoCheck {
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
  weight: number;
}

export interface SeoMetrics {
  title: string;
  titleLength: number;
  description: string;
  descriptionLength: number;
  h1Count: number;
  h1s: string[];
  h2Count: number;
  images: number;
  imagesMissingAlt: number;
  internalLinks: number;
  externalLinks: number;
  wordCount: number;
  canonical: string;
  robots: string;
  lang: string;
  viewport: boolean;
  ogTags: number;
  twitterTags: number;
  structuredDataBlocks: number;
  https: boolean;
  responseTimeMs: number;
  htmlBytes: number;
  statusCode: number;
}

export interface SeoAuditResult {
  url: string;
  finalUrl: string;
  fetchedAt: string;
  score: number;
  grade: string;
  summary: { pass: number; warn: number; fail: number };
  checks: SeoCheck[];
  metrics: SeoMetrics;
  recommendations: string[];
}

const MAX_BYTES = 2_000_000;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 4;

const USER_AGENT =
  "AI AutomationSEO/1.0 (+https://ai-automation.local; on-page audit bot)";

function privateIpv4(ip: string) {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part) || part < 0 || part > 255)) {
    return true;
  }
  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  );
}

function privateIpv6(ip: string) {
  const value = ip.toLowerCase();
  if (value === "::" || value === "::1") return true;
  if (value.startsWith("::ffff:")) {
    const mapped = value.slice("::ffff:".length);
    return isIP(mapped) === 4 ? privateIpv4(mapped) : true;
  }
  return (
    value.startsWith("fc") ||
    value.startsWith("fd") ||
    value.startsWith("fe8") ||
    value.startsWith("fe9") ||
    value.startsWith("fea") ||
    value.startsWith("feb") ||
    value.startsWith("ff")
  );
}

function privateAddress(address: string) {
  const version = isIP(address);
  if (version === 4) return privateIpv4(address);
  if (version === 6) return privateIpv6(address);
  return true;
}

async function assertPublicUrl(raw: string): Promise<URL> {
  let candidate = String(raw ?? "").trim();
  if (!candidate) throw new Error("Enter a website URL to audit.");
  if (!/^https?:\/\//i.test(candidate)) candidate = `https://${candidate}`;

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error("That is not a valid URL.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http and https URLs can be audited.");
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".lan")
  ) {
    throw new Error("Private or internal hosts cannot be audited.");
  }

  if (isIP(hostname)) {
    if (privateAddress(hostname)) throw new Error("Private network addresses cannot be audited.");
  } else {
    let addresses: { address: string }[] = [];
    try {
      addresses = await lookup(hostname, { all: true, verbatim: true });
    } catch {
      throw new Error("That domain could not be resolved.");
    }
    if (!addresses.length) throw new Error("That domain could not be resolved.");
    if (addresses.some((entry) => privateAddress(entry.address))) {
      throw new Error("That host resolves to a private network address.");
    }
  }

  return url;
}

async function readLimitedText(response: Response) {
  const body = response.body;
  if (!body) return "";

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    chunks.push(value);
    if (total >= MAX_BYTES) {
      await reader.cancel().catch(() => undefined);
      break;
    }
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder("utf-8", { fatal: false }).decode(merged).slice(0, MAX_BYTES);
}

async function fetchHtml(start: URL) {
  let current = start;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const response = await fetch(current, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "user-agent": USER_AGENT,
        accept: "text/html,application/xhtml+xml",
        "accept-language": "en-US,en;q=0.8",
      },
      cache: "no-store",
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) return { response, finalUrl: current };
      let next: URL;
      try {
        next = new URL(location, current);
      } catch {
        return { response, finalUrl: current };
      }
      current = await assertPublicUrl(next.toString());
      continue;
    }

    return { response, finalUrl: current };
  }

  throw new Error("The site redirected too many times.");
}

function decodeEntities(value: string) {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_match, code: string) => {
      const parsed = Number(code);
      return Number.isFinite(parsed) ? String.fromCodePoint(parsed) : "";
    });
}

function cleanText(value: string) {
  return decodeEntities(value).replace(/\s+/g, " ").trim();
}

function getAttribute(tag: string, name: string) {
  const pattern = new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const match = tag.match(pattern);
  return cleanText(match?.[1] ?? match?.[2] ?? match?.[3] ?? "");
}

function metaMap(html: string) {
  const map = new Map<string, string>();
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    const name = getAttribute(tag, "name") || getAttribute(tag, "property") || getAttribute(tag, "itemprop");
    const content = getAttribute(tag, "content");
    if (name && content) map.set(name.toLowerCase(), content);
  }
  return map;
}

function textFromHtml(html: string) {
  return cleanText(
    html
      .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<svg\b[\s\S]*?<\/svg>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  );
}

function collectLinks(html: string, base: URL) {
  let internal = 0;
  let external = 0;

  for (const match of html.matchAll(/<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
    const href = (match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (!href || href.startsWith("#") || /^(mailto:|tel:|javascript:)/i.test(href)) continue;
    try {
      const resolved = new URL(href, base);
      if (resolved.hostname === base.hostname) internal += 1;
      else external += 1;
    } catch {
      // Ignore malformed hrefs.
    }
  }

  return { internal, external };
}

function gradeFor(score: number) {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 60) return "D";
  return "F";
}

export async function auditUrl(rawUrl: string): Promise<SeoAuditResult> {
  const requested = await assertPublicUrl(rawUrl);
  const startedAt = Date.now();
  const { response, finalUrl } = await fetchHtml(requested);
  const responseTimeMs = Date.now() - startedAt;

  const contentType = response.headers.get("content-type") ?? "";
  if (contentType && !/text\/html|application\/xhtml\+xml/i.test(contentType)) {
    throw new Error(`That URL returned ${contentType} instead of an HTML page.`);
  }

  const html = await readLimitedText(response);
  const statusCode = response.status;
  const https = finalUrl.protocol === "https:";

  const titleRaw = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  const title = cleanText(titleRaw);
  const metas = metaMap(html);
  const description = cleanText(metas.get("description") ?? "");

  const h1s = Array.from(html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)).map((match) =>
    cleanText(match[1]),
  ).filter(Boolean);
  const h2Count = Array.from(html.matchAll(/<h2\b[^>]*>[\s\S]*?<\/h2>/gi)).length;

  const imageTags = Array.from(html.matchAll(/<img\b[^>]*>/gi)).map((match) => match[0]);
  const images = imageTags.length;
  const imagesMissingAlt = imageTags.filter((tag) => {
    const alt = tag.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    return !alt || !(alt[1] ?? alt[2] ?? alt[3] ?? "").trim();
  }).length;

  const { internal, external } = collectLinks(html, finalUrl);
  const bodyText = textFromHtml(html);
  const wordCount = bodyText ? bodyText.split(/\s+/).filter(Boolean).length : 0;

  const canonical =
    getAttribute(html.match(/<link\b[^>]*rel\s*=\s*["']?canonical["']?[^>]*>/i)?.[0] ?? "", "href") ||
    Array.from(html.matchAll(/<link\b[^>]*>/gi))
      .map((match) => match[0])
      .filter((tag) => /rel\s*=\s*["']?canonical["']?/i.test(tag))
      .map((tag) => getAttribute(tag, "href"))
      .find(Boolean) ||
    "";

  const robots = cleanText(metas.get("robots") ?? "");
  const viewport = Boolean(metas.get("viewport"));
  const ogTags = Array.from(metas.keys()).filter((key) => key.startsWith("og:")).length;
  const twitterTags = Array.from(metas.keys()).filter((key) => key.startsWith("twitter:")).length;
  const structuredDataBlocks = Array.from(
    html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi),
  ).length;
  const lang = cleanText(html.match(/<html\b[^>]*\blang\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)?.[1] ?? "");

  const checks: SeoCheck[] = [];
  const add = (id: string, label: string, status: CheckStatus, detail: string, weight: number) =>
    checks.push({ id, label, status, detail, weight });

  add(
    "https",
    "HTTPS",
    https ? "pass" : "fail",
    https ? "The page is served over HTTPS." : "The final page is served over plain HTTP.",
    8,
  );

  add(
    "status",
    "HTTP status",
    statusCode >= 200 && statusCode < 300 ? "pass" : "fail",
    `Server responded with HTTP ${statusCode}.`,
    8,
  );

  if (!title) {
    add("title", "Page title", "fail", "No <title> tag was found.", 10);
  } else if (title.length < 30) {
    add("title", "Page title", "warn", `Title is short (${title.length} chars). Aim for 30–60.`, 10);
  } else if (title.length > 65) {
    add("title", "Page title", "warn", `Title is long (${title.length} chars) and may be truncated.`, 10);
  } else {
    add("title", "Page title", "pass", `Title is ${title.length} characters.`, 10);
  }

  if (!description) {
    add("description", "Meta description", "fail", "No meta description was found.", 8);
  } else if (description.length < 70) {
    add("description", "Meta description", "warn", `Description is short (${description.length} chars). Aim for 70–160.`, 8);
  } else if (description.length > 160) {
    add("description", "Meta description", "warn", `Description is long (${description.length} chars) and may be truncated.`, 8);
  } else {
    add("description", "Meta description", "pass", `Description is ${description.length} characters.`, 8);
  }

  if (h1s.length === 1) {
    add("h1", "Primary heading", "pass", "Exactly one H1 was found.", 8);
  } else if (h1s.length === 0) {
    add("h1", "Primary heading", "fail", "No H1 was found on the page.", 8);
  } else {
    add("h1", "Primary heading", "warn", `${h1s.length} H1 tags were found. Use one primary heading.`, 8);
  }

  add(
    "h2",
    "Section headings",
    h2Count > 0 ? "pass" : "warn",
    h2Count > 0 ? `${h2Count} H2 sections found.` : "No H2 sections were found.",
    4,
  );

  if (images === 0) {
    add("alt", "Image alt text", "pass", "The page has no images.", 6);
  } else if (imagesMissingAlt === 0) {
    add("alt", "Image alt text", "pass", `All ${images} images have alt text.`, 6);
  } else if (imagesMissingAlt / images <= 0.2) {
    add("alt", "Image alt text", "warn", `${imagesMissingAlt} of ${images} images are missing alt text.`, 6);
  } else {
    add("alt", "Image alt text", "fail", `${imagesMissingAlt} of ${images} images are missing alt text.`, 6);
  }

  add(
    "canonical",
    "Canonical URL",
    canonical ? "pass" : "warn",
    canonical ? "A canonical link is declared." : "No canonical link was found.",
    4,
  );

  add(
    "viewport",
    "Mobile viewport",
    viewport ? "pass" : "fail",
    viewport ? "A responsive viewport meta tag is present." : "No viewport meta tag — mobile rendering will be poor.",
    6,
  );

  add(
    "lang",
    "Language",
    lang ? "pass" : "warn",
    lang ? `The document language is "${lang}".` : "No lang attribute on the <html> element.",
    3,
  );

  if (ogTags >= 3) {
    add("og", "Open Graph", "pass", `${ogTags} Open Graph tags found.`, 5);
  } else if (ogTags > 0) {
    add("og", "Open Graph", "warn", `Only ${ogTags} Open Graph tags found. Add og:title, og:description and og:image.`, 5);
  } else {
    add("og", "Open Graph", "fail", "No Open Graph tags found — social previews will be blank.", 5);
  }

  add(
    "schema",
    "Structured data",
    structuredDataBlocks > 0 ? "pass" : "warn",
    structuredDataBlocks > 0
      ? `${structuredDataBlocks} JSON-LD block(s) found.`
      : "No JSON-LD structured data found.",
    4,
  );

  if (wordCount >= 300) {
    add("content", "Content depth", "pass", `${wordCount.toLocaleString("en-US")} words on the page.`, 6);
  } else if (wordCount >= 100) {
    add("content", "Content depth", "warn", `Only ${wordCount} words. Aim for 300+ on key pages.`, 6);
  } else {
    add("content", "Content depth", "fail", `Only ${wordCount} words — thin content.`, 6);
  }

  add(
    "links",
    "Internal linking",
    internal >= 3 ? "pass" : "warn",
    `${internal} internal and ${external} external links found.`,
    5,
  );

  const noindex = /noindex/i.test(robots);
  add(
    "robots",
    "Indexability",
    noindex ? "fail" : "pass",
    noindex ? `The robots meta tag is "${robots}" — search engines are told not to index.` : "No noindex directive found.",
    6,
  );

  if (responseTimeMs <= 1_500) {
    add("speed", "Server response", "pass", `Responded in ${responseTimeMs} ms.`, 5);
  } else if (responseTimeMs <= 3_000) {
    add("speed", "Server response", "warn", `Responded in ${responseTimeMs} ms. Aim for under 1.5 s.`, 5);
  } else {
    add("speed", "Server response", "fail", `Responded in ${responseTimeMs} ms — too slow.`, 5);
  }

  const totalWeight = checks.reduce((sum, check) => sum + check.weight, 0) || 1;
  const earned = checks.reduce(
    (sum, check) => sum + check.weight * (check.status === "pass" ? 1 : check.status === "warn" ? 0.5 : 0),
    0,
  );
  const score = Math.round((earned / totalWeight) * 100);

  const recommendations = checks
    .filter((check) => check.status !== "pass")
    .sort((a, b) => b.weight - a.weight)
    .map((check) => check.detail);

  return {
    url: requested.toString(),
    finalUrl: finalUrl.toString(),
    fetchedAt: new Date().toISOString(),
    score,
    grade: gradeFor(score),
    summary: {
      pass: checks.filter((check) => check.status === "pass").length,
      warn: checks.filter((check) => check.status === "warn").length,
      fail: checks.filter((check) => check.status === "fail").length,
    },
    checks,
    metrics: {
      title,
      titleLength: title.length,
      description,
      descriptionLength: description.length,
      h1Count: h1s.length,
      h1s: h1s.slice(0, 5),
      h2Count,
      images,
      imagesMissingAlt,
      internalLinks: internal,
      externalLinks: external,
      wordCount,
      canonical,
      robots,
      lang,
      viewport,
      ogTags,
      twitterTags,
      structuredDataBlocks,
      https,
      responseTimeMs,
      htmlBytes: Buffer.byteLength(html, "utf8"),
      statusCode,
    },
    recommendations,
  };
}
