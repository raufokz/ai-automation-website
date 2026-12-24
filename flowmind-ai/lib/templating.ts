/**
 * Outreach templating shared by the browser preview and the send API.
 *
 * Supported syntax:
 *   {Hi|Hello|Hey}          spintax — one option is chosen per recipient
 *   {{name}} {{firstName}}  recipient merge tags
 *   {{company}} {{city}} {{email}}
 *
 * Spintax is seeded by the recipient email, so the preview the user sees is
 * exactly the copy that will be delivered to that recipient.
 */

export interface TemplateRecipient {
  email: string;
  name?: string;
  company?: string;
  city?: string;
}

const SPINTAX_RE = /\{((?:[^{}]|\{[^{}]*\})*\|(?:[^{}]|\{[^{}]*\})*)\}/g;

function hashString(value: string) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}

export function spinText(text: string, seed = ""): string {
  let output = String(text ?? "");
  let counter = hashString(seed) || 1;

  // One level of nesting is supported; repeated passes collapse deeper levels.
  for (let pass = 0; pass < 5; pass += 1) {
    const next = output.replace(SPINTAX_RE, (_match, group: string) => {
      const options = group.split("|");
      counter = (counter * 1103515245 + 12345) & 0x7fffffff;
      return options[counter % options.length] ?? "";
    });
    if (next === output) break;
    output = next;
  }

  return output;
}

function cleanSpaces(text: string) {
  return text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/^[,\s]+/, "")
    .trim();
}

function firstName(recipient: TemplateRecipient) {
  const name = String(recipient.name ?? "").trim();
  if (!name) return "there";
  return name.split(/\s+/)[0] ?? "there";
}

export function renderTemplate(template: string, recipient: TemplateRecipient): string {
  const spun = spinText(template, recipient.email);
  const values: Record<string, string> = {
    name: String(recipient.name ?? "").trim() || "there",
    firstName: firstName(recipient),
    company: String(recipient.company ?? "").trim() || "your team",
    city: String(recipient.city ?? "").trim() || "your area",
    email: recipient.email,
  };

  return spun.replace(/\{\{\s*([a-zA-Z]+)\s*\}\}/g, (match, key: string) => values[key] ?? match);
}

export function renderSubject(template: string, recipient: TemplateRecipient): string {
  return cleanSpaces(renderTemplate(template, recipient));
}

/** Parse one recipient per line: `email`, `Name <email>` or `Name, email`. */
export function parseRecipients(raw: string): TemplateRecipient[] {
  const seen = new Set<string>();
  const recipients: TemplateRecipient[] = [];

  for (const line of String(raw ?? "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    let name = "";
    let company = "";
    let city = "";
    let email = "";

    const angle = trimmed.match(/^(.*?)<([^>]+)>$/);
    if (angle) {
      name = angle[1].replace(/["']/g, "").trim();
      email = angle[2].trim();
    } else {
      const parts = trimmed.split(/[,;\t]/).map((part) => part.trim()).filter(Boolean);
      const emailIndex = parts.findIndex((part) => part.includes("@"));
      if (emailIndex === -1) continue;
      email = parts[emailIndex];
      const details = parts.filter((_, index) => index !== emailIndex);
      name = details[0] ?? "";
      company = details[1] ?? "";
      city = details[2] ?? "";
    }

    email = email.toLowerCase();
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(email)) continue;
    if (seen.has(email)) continue;
    seen.add(email);
    recipients.push({ email, name, company, city });
  }

  return recipients;
}

export const OUTREACH_SAMPLE = `Hi {{firstName}},

I hope you're doing well. I help teams like {{company}} turn manual follow-up into automated pipelines — without hiring another ops person.

Would you be open to a quick 15-minute call this week?

Best,
Your name`;

export const OUTREACH_SAMPLE_RECIPIENT: TemplateRecipient = {
  email: "jordan@example.com",
  name: "Jordan Blake",
  company: "Blake Realty",
  city: "Austin",
};
