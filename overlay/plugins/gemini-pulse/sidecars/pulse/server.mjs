import { stageUpdates } from './stage-updates.mjs';
import { readTranscript, exportMarkdown, searchCommands } from './conversation-tools.mjs';
import { listConversations } from './telemetry.mjs';
import { createServer } from "node:http";
import { authorizeRequest } from './local-access.mjs';
import { validateWindowsPath, openWindowsFile } from './windows-files.mjs';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildFullTelemetryPayload, normalizeConvParam, saveSettings } from "./telemetry.mjs";

const SELF_PATH = fileURLToPath(import.meta.url);
const SELF_DIR = dirname(SELF_PATH);
const UI_HTML_PATH = join(SELF_DIR, "ui.html");
const DEPLETION_JS_PATH = join(SELF_DIR, "pulse-depletion.js");
const BRAIN_DIR = join(homedir(), ".gemini", "antigravity", "brain");
const APP_ASSET_DIR = join(homedir(), ".gemini", "antigravity", "custom_theme", "app");
const OUTFITS_DIR = join(APP_ASSET_DIR, "outfits");
const KIT_PREFS_PATH = join(APP_ASSET_DIR, "kit_prefs.json");
const PORT = Number(process.env.ANTIGRAVITY_SIDECAR_WEB_PORT || 0);
const LOCAL_PORT_FILE = join(SELF_DIR, "port.txt");

function publishPort(actualPort) {
  try {
    writeFileSync(LOCAL_PORT_FILE, String(actualPort), "utf8");
  } catch {}
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    let len = 0;
    req.on("data", (c) => {
      len += c.length;
      if (len < 65536) chunks.push(c);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        resolve({});
      }
    });
    req.on("error", () => resolve({}));
  });
}

function normalizeLocalFilePath(raw) {
  if (!raw || typeof raw !== "string") return "";
  let s = raw.trim().replace(/^["'`]+|["'`]+$/g, "");
  if (!s) return "";
  if (/^file:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      if (u.hostname) return "";
      s = decodeURIComponent(u.pathname || "");
      if (process.platform === "win32" && /^\/[A-Za-z]:/.test(s)) s = s.slice(1);
    } catch {
      s = s.replace(/^file:\/\/\/?/i, "");
      try { s = decodeURIComponent(s); } catch {}
    }
  }
  // Strip optional line range suffix like #L12-L40 or :12:5
  s = s.replace(/#L?\d+(?:-L?\d+)?$/i, "").replace(/#.*$/, "");
  s = s.replace(/:(\d+)(?::\d+)?$/, "");
  if (process.platform === "win32") {
    s = s.replace(/\//g, "\\");
  }
  return normalize(s);
}

function slugKey(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/\.[a-z0-9]{1,8}$/i, "")
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
}

function resolveArtifactInBrain(title, convId) {
  if (!title || !existsSync(BRAIN_DIR)) return "";
  const targetSlug = slugKey(title);
  if (!targetSlug) return "";

  const dirsToScan = [];
  if (convId && /^[a-z0-9-]{8,64}$/i.test(convId)) {
    const exact = join(BRAIN_DIR, convId);
    if (existsSync(exact)) dirsToScan.push(exact);
  }

  try {
    const entries = readdirSync(BRAIN_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith("."))
      .map((d) => {
        const full = join(BRAIN_DIR, d.name);
        let mtime = 0;
        try { mtime = statSync(full).mtimeMs; } catch {}
        return { full, mtime };
      })
      .sort((a, b) => b.mtime - a.mtime)
      .slice(0, 24);
    for (const e of entries) {
      if (!dirsToScan.includes(e.full)) dirsToScan.push(e.full);
    }
  } catch {}

  for (const dir of dirsToScan) {
    let files = [];
    try { files = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const f of files) {
      if (!f.isFile()) continue;
      if (f.name.endsWith(".metadata.json")) continue;
      if (slugKey(f.name) === targetSlug) {
        return join(dir, f.name);
      }
    }
    // Secondary pass: check .metadata.json summary or artifact stem
    for (const f of files) {
      if (!f.isFile() || !f.name.endsWith(".metadata.json")) continue;
      const baseFile = join(dir, f.name.replace(/\.metadata\.json$/i, ""));
      if (!existsSync(baseFile)) continue;
      try {
        const meta = JSON.parse(readFileSync(join(dir, f.name), "utf8"));
        const combined = slugKey(meta.title || "") + "|" + slugKey(meta.summary || "");
        if (combined.includes(targetSlug)) return baseFile;
      } catch {}
    }
  }
  return "";
}

export function buildTelemetrySignature(payload, compact = false) {
  const m = payload?.metrics || null;
  const ap = payload?.quota?.activePool || null;
  const stepsSig = !compact && Array.isArray(m?.recentSteps)
    ? m.recentSteps.map((s) => [
        s.step,
        s.model,
        s.inputTokens,
        s.cacheReadTokens,
        s.outputTokens,
        s.contextTokens,
        s.cacheHitPct,
        s.durationSec,
        s.tokPerSec,
        s.createdAt
      ])
    : null;
  const convListSig = !compact && Array.isArray(payload?.conversations)
    ? payload.conversations.map((c) => [c.id, c.title, c.mtimeMs, c.size])
    : null;
  const poolsSig = !compact && Array.isArray(payload?.quota?.pools)
    ? payload.quota.pools.map((p) => [
        p.key,
        p.window5h?.remainingPct ?? null,
        p.window5h?.resetInSec ?? null,
        p.windowWeekly?.remainingPct ?? null,
        p.windowWeekly?.resetInSec ?? null
      ])
    : null;

  return JSON.stringify([
    payload?.requestedConv || "auto",
    payload?.conversationState || "empty",
    payload?.activeConversationId || null,
    payload?.activeTitle || "",
    payload?.mode || "",
    m
      ? [
          m.steps,
          m.turns,
          m.activeModel,
          m.totalInput,
          m.totalCacheRead,
          m.totalOutput,
          m.cumulativeTokens,
          m.latestContextTokens,
          m.latestInputTokens,
          m.latestCacheTokens,
          m.latestOutputTokens,
          m.avgCacheHitPct,
          m.latestCacheHitPct,
          m.avgTokPerSec,
          m.latestStepTokPerSec,
          m.contextLimit,
          m.contextPct,
          m.remainingPct,
          stepsSig
        ]
      : null,
    payload?.settings?.capMode || "compact",
    payload?.quota?.fetchedAt || null,
    payload?.quota?.account || "",
    payload?.quota?.stale ?? false,
    payload?.quota?.error || null,
    ap?.key || null,
    ap?.window5h?.remainingPct ?? null,
    ap?.windowWeekly?.remainingPct ?? null,
    poolsSig,
    compact
      ? 1
      : [
          payload?.trend7d?.totals?.tokens || 0,
          payload?.trend7d?.totals?.output || 0,
          payload?.trend7d?.totals?.cacheHitPct || 0
        ],
    convListSig
  ]);
}

export async function handleRequest(req, res, options = {}) {
  const url = authorizeRequest(req, res);
  if (!url) return;

  if (url.pathname === "/healthz") {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end("ok");
    return;
  }

  if (url.pathname === "/pulse-depletion.js" && req.method === "GET") {
    try {
      const code = existsSync(DEPLETION_JS_PATH) ? readFileSync(DEPLETION_JS_PATH, "utf8") : "";
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-store" });
      res.end(code);
    } catch (err) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(String(err?.message || err));
    }
    return;
  }

  // Lazy-load external character outfit frames (WebP/PNG) from custom_theme/app/outfits/<skin>/<pose>.webp
  const outfitMatch = url.pathname.match(/^\/outfits\/([a-z0-9_-]{2,24})\/([a-z0-9_-]{2,32}\.(?:webp|png))$/i);
  if (outfitMatch && req.method === "GET") {
    const [, skinDir, fileName] = outfitMatch;
    const fp = join(OUTFITS_DIR, skinDir, fileName);
    if (!existsSync(fp)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      res.end("not found");
      return;
    }
    try {
      const buf = readFileSync(fp);
      const mime = fileName.toLowerCase().endsWith(".webp") ? "image/webp" : "image/png";
      res.writeHead(200, { "Content-Type": mime, "Cache-Control": "public, max-age=3600" });
      res.end(buf);
    } catch {
      res.writeHead(500);
      res.end();
    }
    return;
  }

  if (url.pathname === "/api/local-open" && req.method === "POST") {
    const body = await readJsonBody(req);
    const action = String(body.action || "resolve");
    let targetPath = validateWindowsPath(normalizeLocalFilePath(body.path || ""));
    if ((!targetPath || !existsSync(targetPath)) && body.artifactTitle) {
      targetPath = validateWindowsPath(resolveArtifactInBrain(String(body.artifactTitle), String(body.convId || "")));
    }
    const exists = Boolean(targetPath && existsSync(targetPath));
    let isDirectory = false;
    if (exists) {
      try { isDirectory = statSync(targetPath).isDirectory(); } catch {}
    }

    if (action === "resolve") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify({
        ok: exists,
        exists,
        isDirectory,
        path: targetPath,
        name: targetPath ? basename(targetPath) : ""
      }));
      return;
    }

    if (!["reveal", "open", "open-with"].includes(action)) {
      res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: "invalid_action" }));
      return;
    }

    const result = await openWindowsFile(action, targetPath);
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ ...result, name: targetPath ? basename(targetPath) : "", isDirectory }));
    return;
  }

  if (req.method === "GET" && ["/api/conversation-markdown", "/api/command-search"].includes(url.pathname)) {
    const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
    if (url.pathname === "/api/command-search") {
      const q = (url.searchParams.get('q') || '').trim().toLowerCase();
      if (q.length < 2 || q.length > 120) { res.writeHead(400, headers); res.end('{}'); return; }
      const matches = await searchCommands(q);
      res.writeHead(200, headers);
      res.end(JSON.stringify(matches));
      return;
    }
    const id = url.searchParams.get('id');
    const steps = await readTranscript(id);
    const title = listConversations(100).find(conv => conv.id === id)?.title || '反重力会话';
    const markdown = steps ? exportMarkdown(steps, title) : '';
    res.writeHead(markdown ? 200 : 404, headers);
    res.end(JSON.stringify(markdown ? { title, markdown } : {}));
    return;
  }

  if (url.pathname === "/api/stage-updates" && (req.method === "GET" || req.method === "POST")) {
    const body = req.method === "POST" ? await readJsonBody(req) : null;
    const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
    if (req.method === "POST" && typeof body?.enabled !== "boolean") {
      res.writeHead(400, headers);
      res.end(JSON.stringify({ ok: false }));
      return;
    }
    try {
      const enabled = stageUpdates(body?.enabled);
      res.writeHead(200, headers);
      res.end(JSON.stringify({ enabled }));
    } catch {
      res.writeHead(500, headers);
      res.end(JSON.stringify({ ok: false }));
    }
    return;
  }

  if (url.pathname === "/api/kit-prefs" && req.method === "GET") {
    let data = {};
    try {
      if (existsSync(KIT_PREFS_PATH)) {
        const parsed = JSON.parse(readFileSync(KIT_PREFS_PATH, "utf8"));
        if (parsed && typeof parsed === "object") data = parsed;
      }
    } catch {}
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ ok: true, data }));
    return;
  }

  if (url.pathname === "/api/kit-prefs" && req.method === "POST") {
    const body = await readJsonBody(req);
    let cur = {};
    try {
      if (existsSync(KIT_PREFS_PATH)) {
        const parsed = JSON.parse(readFileSync(KIT_PREFS_PATH, "utf8"));
        if (parsed && typeof parsed === "object") cur = parsed;
      }
    } catch {}
    const next = { ...cur };
    if (typeof body.theme === "string" && body.theme) next.theme = body.theme;
    if (body.prefs && typeof body.prefs === "object") {
      next.prefs = { ...(cur.prefs && typeof cur.prefs === "object" ? cur.prefs : {}), ...body.prefs };
    }
    if (typeof body.museCollapsed === "boolean") next.museCollapsed = body.museCollapsed;
    next.updatedAt = Date.now();
    try {
      writeFileSync(KIT_PREFS_PATH, JSON.stringify(next, null, 2) + "\n", "utf8");
    } catch {}
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ ok: true, data: next }));
    return;
  }

  if (url.pathname === "/api/settings" && req.method === "POST") {
    const body = await readJsonBody(req);
    const saved = saveSettings(body);
    const parsedConv = normalizeConvParam(body.conv || "auto");
    const payload = await buildFullTelemetryPayload({ convId: parsedConv.convId, forceQuota: false, compact: false });
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ ok: true, settings: saved, payload }));
    return;
  }

  if (url.pathname === "/api/metrics") {
    const parsedConv = normalizeConvParam(url.searchParams.get("conv") || "auto");
    const forceQuota = url.searchParams.get("refresh") === "1";
    const compact = url.searchParams.get("view") === "compact";
    const payload = await buildFullTelemetryPayload({ convId: parsedConv.convId, forceQuota, compact });
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(payload));
    return;
  }

  if (url.pathname === "/api/events") {
    const parsedConv = normalizeConvParam(url.searchParams.get("conv") || "auto");
    const compact = url.searchParams.get("view") === "compact";
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-store",
      "Connection": "keep-alive"
    });

    let closed = false;
    let lastSig = "";

    const pushUpdate = async () => {
      if (closed) return;
      try {
        const payload = await buildFullTelemetryPayload({ convId: parsedConv.convId, forceQuota: false, compact });
        if (closed) return;
        const sig = buildTelemetrySignature(payload, compact);
        if (sig !== lastSig) {
          lastSig = sig;
          res.write("data: " + JSON.stringify(payload) + "\n\n");
        }
      } catch {}
    };

    const defaultMs = compact ? 1800 : 1500;
    const pollMs = Number.isFinite(options.pollIntervalMs) && options.pollIntervalMs >= 20
      ? options.pollIntervalMs
      : defaultMs;

    void pushUpdate();
    const timer = setInterval(() => { void pushUpdate(); }, pollMs);
    req.on("close", () => {
      closed = true;
      clearInterval(timer);
    });
    return;
  }

  // Serve UI HTML fresh from disk for zero-restart UI iteration
  try {
    if (url.pathname !== '/' || req.method !== 'GET') {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'self' https://127.0.0.1:* http://127.0.0.1:* https://localhost:* http://localhost:*");
    const html = existsSync(UI_HTML_PATH) ? readFileSync(UI_HTML_PATH, "utf8") : "<h1>UI missing</h1>";
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    res.end(html);
  } catch (err) {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(String(err?.message || err));
  }
}

export function createPulseServer(options = {}) {
  return createServer((req, res) => {
    void handleRequest(req, res, options).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
}

const isDirectEntry = process.argv[1] && resolve(process.argv[1]) === resolve(SELF_PATH);
if (isDirectEntry) {
  const server = createPulseServer();
  server.listen(PORT, "127.0.0.1", () => {
    const addr = server.address();
    const actualPort = typeof addr === "object" && addr ? addr.port : PORT;
    if (process.env.ANTIGRAVITY_PULSE_NO_PORT_FILE !== "1") {
      publishPort(actualPort);
    }
    console.log(`[gemini-pulse] listening on http://127.0.0.1:${actualPort}`);
  });
}
