#!/usr/bin/env node
// A tiny static file server for running the web app on your own machine: `npm start`.
// (Browsers will not load ES modules from file://, so index.html needs to be served over HTTP.)

import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// 5173 on purpose: it is one of the web addresses programs such as FreeLLMAPI already accept requests from,
// so the app can talk to them on this computer without changing anything on their side.
const port = Number(process.env.PORT ?? 5173);
const host = process.env.HOST ?? "127.0.0.1";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

const send = (res, status, body) => res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" }).end(body);

http
  .createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, "http://localhost");
      const relative = decodeURIComponent(pathname);
      if (relative.split("/").some((part) => part.startsWith(".") || part === "node_modules")) return send(res, 404, "Not found");

      let file = path.normalize(path.join(root, relative));
      if (file !== root && !file.startsWith(root + path.sep)) return send(res, 403, "Forbidden");

      let info = await stat(file).catch(() => null);
      if (info?.isDirectory()) {
        file = path.join(file, "index.html");
        info = await stat(file).catch(() => null);
      }
      if (!info?.isFile()) return send(res, 404, "Not found");

      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream", "Cache-Control": "no-store" });
      createReadStream(file).pipe(res);
    } catch {
      send(res, 500, "Server error");
    }
  })
  .listen(port, host, () => {
    console.log(`Round Table Council is running at http://${host === "0.0.0.0" ? "localhost" : host}:${port}`);
  });
