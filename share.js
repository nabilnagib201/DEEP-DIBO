"use strict";
/**
 * share.js — مشاركة ملفات سريعة
 * - الرفع: PUT خام (stream مباشر للقرص بدون multipart) => سرعة قصوى وتقدّم حي
 * - التنزيل: رابط عام بتوكن عشوائي طويل /s/<id>/<name> (يدعم Range والاستئناف) بدون تسجيل دخول
 * - الإدارة (رفع/قائمة/حذف): تحتاج تسجيل دخول
 * الملفات تُحفظ في shared_files/ ، والحد الأقصى للملف الواحد: SHARE_MAX_MB (افتراضي 2048)
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const os = require("os");

module.exports = function mountShare({ app, requireAuth, logAction, baseDir, pages, getPorts }) {
  const DIR = path.join(baseDir, "shared_files");
  fs.mkdirSync(DIR, { recursive: true });
  const INDEX = path.join(DIR, "index.json");
  const MAX_MB = Number(process.env.SHARE_MAX_MB) || 2048;
  const MAX = MAX_MB * 1024 * 1024;
  const ID_RE = /^[A-Za-z0-9_-]{20,40}$/;
  const INLINE_OK = {
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
    ".pdf": "application/pdf", ".mp4": "video/mp4", ".webm": "video/webm", ".mp3": "audio/mpeg", ".wav": "audio/wav",
    ".txt": "text/plain; charset=utf-8",
  };

  // ---------- فهرس الملفات ----------
  let items = [];
  try {
    const j = JSON.parse(fs.readFileSync(INDEX, "utf8"));
    if (Array.isArray(j)) items = j.filter(x => x && ID_RE.test(x.id) && fs.existsSync(fileOf(x.id)));
  } catch { /* أول تشغيل */ }
  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { fs.writeFileSync(INDEX + ".tmp", JSON.stringify(items)); fs.renameSync(INDEX + ".tmp", INDEX); }
      catch (e) { console.error("[share] save:", e.message); }
    }, 200);
  }
  function fileOf(id) { return path.join(DIR, id + ".bin"); }
  function cleanName(n) {
    let s = String(n || "");
    try { s = decodeURIComponent(s); } catch { /* keep raw */ }
    s = s.replace(/[\\/\0-\x1f\x7f<>:"|?*]/g, "_").replace(/^\.+/, "").trim().slice(0, 150);
    return s || "file";
  }
  const pub = it => ({ ...it, url: `/s/${it.id}/${encodeURIComponent(it.name)}` });
  const alive = it => !it.expires || it.expires > Date.now();

  function removeItem(it) {
    items = items.filter(x => x.id !== it.id);
    fs.unlink(fileOf(it.id), () => { /* ignore */ });
    save();
  }
  function sweep() {
    for (const it of items.filter(x => !alive(x))) removeItem(it);
    // بقايا رفع مقطوع
    try {
      for (const f of fs.readdirSync(DIR)) {
        if (!f.endsWith(".part")) continue;
        const p = path.join(DIR, f);
        if (Date.now() - fs.statSync(p).mtimeMs > 3600e3) fs.unlinkSync(p);
      }
    } catch { /* ignore */ }
  }
  sweep();
  setInterval(sweep, 60e3).unref();

  // ---------- عناوين الشبكة المحلية ----------
  function lanBases(req) {
    const port = (req.socket && req.socket.localPort) || (getPorts() || [])[0] || 80;
    const out = [];
    for (const list of Object.values(os.networkInterfaces())) {
      for (const n of list || []) if (n.family === "IPv4" && !n.internal) out.push(`http://${n.address}:${port}`);
    }
    out.push(`http://localhost:${port}`);
    return out;
  }

  // ---------- API (تحتاج دخول) ----------
  app.get("/api/share/list", requireAuth, (req, res) => {
    const list = items.filter(alive).sort((a, b) => b.created - a.created).map(pub);
    res.json({ items: list, bases: lanBases(req), maxMB: MAX_MB, now: Date.now() });
  });

  app.put("/api/share/upload", requireAuth, (req, res) => {
    const name = cleanName(req.query.name);
    const ttl = Math.max(0, Math.min(Number(req.query.ttl) || 0, 365 * 86400));
    const len = Number(req.headers["content-length"]);
    if (len > MAX) return res.status(413).json({ error: `الحد الأقصى للملف ${MAX_MB}MB` });
    const id = crypto.randomBytes(16).toString("base64url");
    const part = path.join(DIR, id + ".part");
    const out = fs.createWriteStream(part, { flags: "wx" });
    let size = 0, finished = false;

    const fail = (code, msg) => {
      if (finished) return;
      finished = true;
      req.unpipe(out); out.destroy(); fs.unlink(part, () => { /* ignore */ });
      if (!res.headersSent) { res.setHeader("Connection", "close"); res.status(code).json({ error: msg }); }
      req.resume();
    };
    req.on("data", c => { size += c.length; if (size > MAX) fail(413, `الحد الأقصى للملف ${MAX_MB}MB`); });
    req.on("close", () => { if (!req.complete) fail(499, "تم قطع الرفع"); });
    req.on("error", () => fail(400, "خطأ في الرفع"));
    out.on("error", () => fail(500, "تعذّر الكتابة على القرص"));
    out.on("finish", () => {
      if (finished) return;
      finished = true;
      if (size === 0) { fs.unlink(part, () => { /* ignore */ }); return res.status(400).json({ error: "الملف فارغ" }); }
      try { fs.renameSync(part, fileOf(id)); }
      catch { fs.unlink(part, () => { /* ignore */ }); return res.status(500).json({ error: "تعذّر حفظ الملف" }); }
      const it = { id, name, size, created: Date.now(), expires: ttl ? Date.now() + ttl * 1000 : 0, downloads: 0 };
      items.push(it); save();
      logAction("SHARE_UPLOAD", `${name} (${size}B)`);
      res.json(pub(it));
    });
    req.pipe(out);
  });

  app.delete("/api/share/:id", requireAuth, (req, res) => {
    const it = ID_RE.test(req.params.id) && items.find(x => x.id === req.params.id);
    if (!it) return res.status(404).json({ error: "غير موجود" });
    removeItem(it);
    logAction("SHARE_DELETE", it.name);
    res.json({ ok: true });
  });

  // ---------- تنزيل عام عبر التوكن ----------
  const gone = res => res.status(404).type("text/plain; charset=utf-8").send("الرابط غير موجود أو انتهت صلاحيته");
  app.get("/s/:id", (req, res) => {
    const it = ID_RE.test(req.params.id) && items.find(x => x.id === req.params.id);
    if (!it || !alive(it)) return gone(res);
    res.redirect(`/s/${it.id}/${encodeURIComponent(it.name)}`);
  });
  app.get("/s/:id/:name", (req, res) => {
    const it = ID_RE.test(req.params.id) && items.find(x => x.id === req.params.id);
    if (!it || !alive(it)) return gone(res);
    const inlineType = req.query.inline === "1" ? INLINE_OK[path.extname(it.name).toLowerCase()] : null;
    const ascii = it.name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "'");
    res.setHeader("Content-Type", inlineType || "application/octet-stream");
    res.setHeader("Content-Disposition", `${inlineType ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(it.name)}`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "sandbox");
    res.setHeader("Cache-Control", "private, max-age=0");
    const range = req.headers.range;
    if (!range || /^bytes=0-/.test(range)) { it.downloads = (it.downloads || 0) + 1; save(); }
    res.sendFile(fileOf(it.id), { dotfiles: "allow" }, err => {
      if (err && !res.headersSent) res.status(404).end();
    });
  });

  pages.add("share");
  console.log(`Share ready // max ${MAX_MB}MB per file // dir: ${DIR}`);
};
