"use strict";

const fs = require("node:fs");

/** KEY=value lines. Quotes are removed; `#` starts a comment only after a space. */
function readEnvFile(file) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return {};
  }
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z0-9_]+)\s*=(.*)$/.exec(line);
    if (!match) continue;
    const raw = match[2].trim();
    const quoted = /^(["'])(.*?)\1/.exec(raw);
    values[match[1]] = quoted ? quoted[2] : raw.replace(/(^|\s)#.*$/, "").trim();
  }
  return values;
}

/** Variables already set on the process win over the file. */
function loadEnvFile(file) {
  for (const [key, value] of Object.entries(readEnvFile(file))) {
    if (value && !process.env[key]) process.env[key] = value;
  }
}

module.exports = { readEnvFile, loadEnvFile };
