"use strict";

/**
 * Startup file for Hostinger (PassengerStartupFile). Each deploy copies it to
 * the root of the release, next to the server.js that Next.js generates.
 *
 * public_html/.htaccess hands every request over as /nodeapp/<path>, so the
 * prefix is taken off again before Next.js sees the URL. Secrets come from
 * <site>/app/.env, which lives on the server only.
 */

const http = require("node:http");
const path = require("node:path");
const { loadEnvFile } = require("./env-file");

// Keep in step with the rewrite in server.sh.
const PREFIX = "/nodeapp";

process.env.NODE_ENV = "production";
process.env.HOSTNAME = "127.0.0.1";

// <site>/app/releases/<id>/app.js
loadEnvFile(path.resolve(__dirname, "../../.env"));

/** "/nodeapp/login?x=1" -> "/login?x=1". Anything else is left alone. */
function visitorUrl(url) {
  const next = url[PREFIX.length];
  if (!url.startsWith(PREFIX) || (next !== undefined && next !== "/" && next !== "?")) return url;
  const rest = url.slice(PREFIX.length);
  return rest.startsWith("/") ? rest : `/${rest}`;
}

const createServer = http.createServer;
http.createServer = function (...args) {
  const server = createServer.apply(this, args);
  server.prependListener("request", (request) => {
    request.url = visitorUrl(request.url);
  });
  return server;
};

require("./server.js");
