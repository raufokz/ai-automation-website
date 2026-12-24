"use strict";

/**
 * Starts an uploaded release away from the live site and asks it for a few
 * pages, so a build this server cannot run never replaces the working one.
 *
 *   node boot-check.js <release folder> <release id> <domain>
 *
 * It listens on a Unix socket because Hostinger blocks local ports.
 */

const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const [releaseDir, releaseId, domain] = process.argv.slice(2);
if (!releaseDir || !releaseId || !domain) {
  console.error("usage: node boot-check.js <release folder> <release id> <domain>");
  process.exit(2);
}

const START_LIMIT_MS = 90_000;
const PAGE_LIMIT_MS = 30_000;

// Short path on purpose: a Unix socket path may not exceed 107 characters.
const socketPath = path.join(os.homedir(), `.boot-check-${process.pid}.sock`);
process.on("exit", () => fs.rmSync(socketPath, { force: true }));

const startTimer = setTimeout(() => {
  console.error(`Boot check failed: the app did not start within ${START_LIMIT_MS / 1000} seconds.`);
  process.exit(1);
}, START_LIMIT_MS);

const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function (...args) {
  const callback = args.find((arg) => typeof arg === "function");
  this.once("listening", () => {
    clearTimeout(startTimer);
    check()
      .then(() => process.exit(0))
      .catch((error) => {
        console.error(`Boot check failed: ${error.message}`);
        process.exit(1);
      });
  });
  return listen.call(this, socketPath, callback);
};

/** Asks the way LiteSpeed will: with the /nodeapp prefix. */
function ask(url, { method = "GET", body } = {}) {
  return new Promise((resolve, reject) => {
    const headers = { host: domain, "x-forwarded-proto": "https" };
    if (body) Object.assign(headers, { "content-type": "application/json", "content-length": Buffer.byteLength(body) });
    const request = http.request(
      { socketPath, method, path: `/nodeapp${url}`, headers, timeout: PAGE_LIMIT_MS },
      (response) => {
        let text = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => (text += chunk));
        response.on("end", () =>
          resolve({ status: response.statusCode, location: response.headers.location || "", body: text }),
        );
      },
    );
    request.on("timeout", () => request.destroy(new Error(`${url} did not answer in time`)));
    request.on("error", reject);
    request.end(body);
  });
}

async function expect(url, status, options) {
  const answer = await ask(url, options);
  if (answer.status !== status) throw new Error(`${url} answered ${answer.status}, expected ${status}`);
  return answer;
}

async function check() {
  const id = await expect("/deploy-id.txt", 200);
  if (id.body.trim() !== releaseId) throw new Error("/deploy-id.txt belongs to another release");

  await expect("/", 200);
  await expect("/login", 200);
  await expect("/embed.js", 200);
  // Redirects have to stay on the visitor's domain.
  const { location } = await expect("/dashboard", 307);
  if (!location.startsWith(`https://${domain}/login`) && !location.startsWith("/login")) {
    throw new Error(`/dashboard redirects to ${location}`);
  }
  // An unknown account must be refused. Any other answer means the database
  // is not configured (503) or cannot be read (500).
  await expect("/api/auth/login", 401, {
    method: "POST",
    body: JSON.stringify({ email: "boot-check@invalid.example", password: "not-a-real-password" }),
  });

  console.log(`Boot check passed on Node.js ${process.version}.`);
}

require(path.join(path.resolve(releaseDir), "app.js"));
