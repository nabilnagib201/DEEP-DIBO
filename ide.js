"use strict";
/**
 * ide.js — واجهات التحكم في المشروع (ملفات + صفحات + تشغيل + إعدادات)
 * يُربط من server.js بسطر واحد:  require("./ide")({ ... })
 * كل المسارات تحت /api/ide/* وكلها تحتاج تسجيل دخول، ومحصورة داخل مجلد المشروع.
 */
const fs = require("fs");
const path = require("path");
const cp = require("child_process");
const os = require("os");

const isWin = process.platform === "win32";
const BACKUP_DIR = ".dd_backups";
const TRASH_DIR = ".dd_backups/_trash";
const BIN_EXT = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".ico", ".pdf", ".zip", ".gz", ".7z", ".rar",
  ".db", ".sqlite", ".db-wal", ".db-shm", ".exe", ".dll", ".so", ".woff", ".woff2", ".ttf", ".otf",
  ".mp3", ".mp4", ".wav", ".mov", ".avi", ".bin",
]);
const IMG_EXT = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".ico", ".svg"]);
const CORE_FILES = new Set([
  "server.js", "ide.js", "ide_settings.json", "package.json",
  "deep_dibo.db", "deep_dibo.db-wal", "deep_dibo.db-shm",
]);
const PAGE_RE = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/;
const RESERVED_PAGES = new Set(["api", "static", "login", "logout", "favicon", "index", "uploads"]);

const DEFAULTS = {
  allowWrite: true,      // السماح بالإنشاء والتعديل
  allowDelete: true,     // السماح بالحذف / إعادة التسمية
  allowRun: true,        // السماح بتشغيل node / python من الـ IDE
  protectCore: true,     // منع حذف/إعادة تسمية ملفات النواة (server.js ...)
  backupOnSave: true,    // نسخة احتياطية قبل كل حفظ فوق ملف موجود
  maxBackups: 10,        // عدد النسخ المحفوظة لكل ملف
  showDotfiles: false,   // إظهار الملفات التي تبدأ بنقطة
  maxFileKB: 512,        // أقصى حجم للملف في المحرر (الحد الأقصى الفعلي 700)
  runTimeoutSec: 30,     // مهلة تشغيل أي سكربت
  ignore: ["node_modules", ".git", "__pycache__", ".venv", "venv", ".dd_backups"],
  editor: { fontSize: 14, tabSize: 2, lineNumbers: true, autoSave: false, theme: "dark" },
};

class HttpErr extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}

module.exports = function mountIDE(opts) {
  const { app, requireAuth, logAction, root, baseDir, templateDir, pages } = opts;
  const getPorts = opts.getPorts || (() => []);
  const getHost = opts.getHost || (() => "");
  const adminPassIsDefault = opts.adminPassIsDefault || (() => false);

  const ROOT = fs.realpathSync(root);
  const SETTINGS_FILE = path.join(baseDir, "ide_settings.json");
  const CORE_PAGES = new Set(pages);
  CORE_PAGES.add("IDE");
  CORE_PAGES.add("settings");

  // ---------- settings ----------
  function sanitize(inp, base) {
    const o = JSON.parse(JSON.stringify(base));
    inp = inp && typeof inp === "object" ? inp : {};
    const bool = (v, d) => (typeof v === "boolean" ? v : d);
    const num = (v, lo, hi, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d; };
    for (const k of ["allowWrite", "allowDelete", "allowRun", "protectCore", "backupOnSave", "showDotfiles"]) o[k] = bool(inp[k], o[k]);
    o.maxBackups = num(inp.maxBackups, 0, 50, o.maxBackups);
    o.maxFileKB = num(inp.maxFileKB, 16, 700, o.maxFileKB);
    o.runTimeoutSec = num(inp.runTimeoutSec, 1, 600, o.runTimeoutSec);
    if (Array.isArray(inp.ignore)) {
      o.ignore = [...new Set(inp.ignore.map(s => String(s).trim()).filter(s => s && !/[\\/]/.test(s)).slice(0, 60))];
    }
    if (!o.ignore.includes(BACKUP_DIR)) o.ignore.push(BACKUP_DIR);
    const e = inp.editor && typeof inp.editor === "object" ? inp.editor : {};
    o.editor.fontSize = num(e.fontSize, 10, 28, o.editor.fontSize);
    o.editor.tabSize = num(e.tabSize, 1, 8, o.editor.tabSize);
    o.editor.lineNumbers = bool(e.lineNumbers, o.editor.lineNumbers);
    o.editor.autoSave = bool(e.autoSave, o.editor.autoSave);
    o.editor.theme = ["dark", "light", "hc"].includes(e.theme) ? e.theme : o.editor.theme;
    return o;
  }
  function loadSettings() {
    try { return sanitize(JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8")), DEFAULTS); }
    catch { return sanitize({}, DEFAULTS); }
  }
  let S = loadSettings();

  // ---------- helpers ----------
  const inRoot = p => p === ROOT || p.startsWith(ROOT + path.sep);
  const rel = p => path.relative(ROOT, p).split(path.sep).join("/");
  function safe(r = "") {
    r = String(r || "").replace(/\0/g, "").replace(/^[\\/]+/, "");
    const p = path.resolve(ROOT, r);
    let real = p;
    try { real = fs.realpathSync(p); }
    catch { try { real = path.join(fs.realpathSync(path.dirname(p)), path.basename(p)); } catch { /* مسار جديد */ } }
    if (!inRoot(p) || !inRoot(real)) throw new HttpErr(403, "المسار خارج مجلد المشروع");
    return p;
  }
  const isCore = p => CORE_FILES.has(rel(p).toLowerCase());
  const isDbFile = p => /deep_dibo\.db(-wal|-shm)?$/i.test(p);
  const need = (flag, msg) => { if (!flag) throw new HttpErr(403, msg); };
  function fsErr(e) {
    if (e instanceof HttpErr) return e;
    const m = { ENOENT: [404, "غير موجود"], EACCES: [403, "لا توجد صلاحية على النظام"], EPERM: [403, "العملية غير مسموحة"],
      EEXIST: [409, "موجود بالفعل"], ENOTDIR: [400, "المسار ليس مجلداً"], EISDIR: [400, "المسار مجلد وليس ملفاً"],
      ENOTEMPTY: [409, "المجلد غير فارغ"], EBUSY: [409, "الملف مستخدم الآن"] }[e && e.code];
    if (m) return new HttpErr(m[0], m[1]);
    console.error("[ide]", e);
    return new HttpErr(500, "خطأ داخلي");
  }
  const h = fn => async (req, res) => {
    try { await fn(req, res); }
    catch (e) { const x = fsErr(e); res.status(x.status).json({ error: x.message, ...(x.extra || {}) }); }
  };
  function looksBinary(p, buf) {
    if (BIN_EXT.has(path.extname(p).toLowerCase())) return true;
    const n = Math.min(buf.length, 8000);
    for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
    return false;
  }
  function skipName(name) {
    if (S.ignore.includes(name)) return true;
    return !S.showDotfiles && name.startsWith(".");
  }
  function walk(startDir, visit, limit = 20000) {
    let count = 0;
    const stack = [startDir];
    while (stack.length) {
      const dir = stack.pop();
      let ents;
      try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
      for (const e of ents) {
        if (skipName(e.name) || e.isSymbolicLink()) continue;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) stack.push(full);
        else if (e.isFile()) { if (++count > limit) return count; if (visit(full) === false) return count; }
      }
    }
    return count;
  }
  function stamp() { return new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14); }
  function backup(p) {
    if (!S.backupOnSave || S.maxBackups < 1) return;
    const dir = path.join(ROOT, BACKUP_DIR, rel(p));
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(p, path.join(dir, `${stamp()}.bak`));
    const all = fs.readdirSync(dir).filter(f => f.endsWith(".bak")).sort();
    for (const f of all.slice(0, Math.max(0, all.length - S.maxBackups))) { try { fs.unlinkSync(path.join(dir, f)); } catch { /* ignore */ } }
  }
  function writeAtomic(p, content) {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    const tmp = `${p}.dd_tmp`;
    fs.writeFileSync(tmp, content, "utf8");
    fs.renameSync(tmp, p);
  }

  // ---------- pages registry ----------
  function pageExists(name) {
    try { return fs.readdirSync(templateDir).some(f => f.toLowerCase() === `${name.toLowerCase()}.html`); } catch { return false; }
  }
  try {
    for (const f of fs.readdirSync(templateDir)) {
      const m = /^([A-Za-z][A-Za-z0-9_-]{0,39})\.html$/.exec(f);
      if (m && m[1].toLowerCase() !== "login") pages.add(m[1]);
    }
  } catch { /* templates غير موجود */ }
  pages.add("settings");
  if (pageExists("IDE")) pages.add("IDE");

  const NAV = `    <nav class="os-unified-nav">
        <a class="nav" href="/"><span>⌂</span><span>الرئيسية</span></a>
        <a class="nav" href="/dashboard"><span>▦</span><span>لوحة التحكم</span></a>
        <a class="nav" href="/terminal"><span>⌘</span><span>الطرفية</span></a>
        <a class="nav" href="/files"><span>▣</span><span>الملفات</span></a>
        <a class="nav" href="/IDE"><span>❮❯</span><span>IDE</span></a>
        <a class="nav" href="/settings"><span>⚙</span><span>الإعدادات</span></a>
    </nav>`;
  function pageTemplate(name, kind) {
    if (kind === "empty") return `<!doctype html>\n<html lang="ar" dir="rtl">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>${name}</title>\n</head>\n<body>\n\n</body>\n</html>\n`;
    return `<!doctype html>
<html lang="ar" dir="rtl">

<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${name} - DEEP OS</title>
    <link rel="stylesheet" href="/static/style.css?v=2">
</head>

<body>
${NAV}
    <main class="main">
        <header class="topbar">
            <h2>${name}</h2>
        </header>
        <section class="panel">
            <h3>صفحة جديدة</h3>
            <p>عدّل هذا الملف من الـ IDE ثم اضغط تشغيل لمعاينته.</p>
        </section>
    </main>
    <script src="/static/app.js?v=2"></script>
</body>

</html>
`;
  }

  // =====================================================
  //                       الإعدادات
  // =====================================================
  app.get("/api/ide/settings", requireAuth, h((_req, res) => res.json({ settings: S, defaults: DEFAULTS })));

  app.put("/api/ide/settings", requireAuth, h((req, res) => {
    S = sanitize(req.body, S);
    writeAtomic(SETTINGS_FILE, JSON.stringify(S, null, 2));
    logAction("IDE_SETTINGS", "تحديث إعدادات IDE");
    res.json({ ok: true, settings: S });
  }));

  app.get("/api/ide/info", requireAuth, h((req, res) => {
    let files = 0, bytes = 0;
    const byExt = {};
    const capped = walk(ROOT, f => {
      try {
        const st = fs.statSync(f);
        files++; bytes += st.size;
        const x = path.extname(f).toLowerCase() || "(بدون)";
        byExt[x] = (byExt[x] || 0) + 1;
      } catch { /* ignore */ }
    }) > 20000;
    const list = [...pages].sort().map(name => ({ name, core: CORE_PAGES.has(name), exists: pageExists(name) }));
    res.json({
      root: ROOT, platform: `${os.type()} ${os.release()} ${os.arch()}`, node: process.version,
      pid: process.pid, uptime: Math.round(process.uptime()), port: req.socket.localPort,
      ports: getPorts(), host: getHost(),
      warnings: { defaultPassword: adminPassIsDefault(), lanExposed: ["0.0.0.0", "::"].includes(getHost()) },
      stats: { files, bytes, capped, byExt }, pages: list,
    });
  }));

  // =====================================================
  //                       الملفات
  // =====================================================
  app.get("/api/ide/tree", requireAuth, h((req, res) => {
    const p = safe(req.query.path || "");
    if (!fs.statSync(p).isDirectory()) throw new HttpErr(400, "ليس مجلداً");
    const out = [];
    for (const e of fs.readdirSync(p, { withFileTypes: true })) {
      if (skipName(e.name)) continue;
      const full = path.join(p, e.name);
      let st;
      try { st = fs.statSync(full); if (!inRoot(fs.realpathSync(full))) continue; } catch { continue; }
      out.push({ name: e.name, path: rel(full), type: st.isDirectory() ? "dir" : "file", size: st.size, mtime: st.mtimeMs, core: isCore(full) });
    }
    out.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) : a.type === "dir" ? -1 : 1));
    res.json({ path: rel(p), entries: out });
  }));

  app.get("/api/ide/files", requireAuth, h((_req, res) => {
    const list = [];
    walk(ROOT, f => { list.push(rel(f)); return list.length < 8000; });
    list.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    res.json({ files: list });
  }));

  app.get("/api/ide/file", requireAuth, h((req, res) => {
    const p = safe(req.query.path);
    const st = fs.statSync(p);
    if (st.isDirectory()) throw new HttpErr(400, "هذا مجلد");
    const base = { path: rel(p), size: st.size, mtime: st.mtimeMs, core: isCore(p), readOnly: isDbFile(p) };
    if (st.size > S.maxFileKB * 1024) return res.json({ ...base, tooLarge: true, limitKB: S.maxFileKB });
    const buf = fs.readFileSync(p);
    if (looksBinary(p, buf)) return res.json({ ...base, binary: true, image: IMG_EXT.has(path.extname(p).toLowerCase()) });
    const text = buf.toString("utf8").replace(/^\uFEFF/, "");
    res.json({ ...base, content: text, eol: text.includes("\r\n") ? "CRLF" : "LF" });
  }));

  app.get("/api/ide/raw", requireAuth, h((req, res) => {
    const p = safe(req.query.path);
    if (!fs.statSync(p).isFile()) throw new HttpErr(400, "ليس ملفاً");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (/\.html?$/i.test(p)) res.type("text/plain");
    res.sendFile(path.basename(p), { root: path.dirname(p), dotfiles: "allow" });
  }));

  app.put("/api/ide/file", requireAuth, h((req, res) => {
    need(S.allowWrite, "الكتابة معطّلة من الإعدادات");
    const { content, eol, mtime, force } = req.body || {};
    const p = safe(req.body && req.body.path);
    if (typeof content !== "string") throw new HttpErr(400, "المحتوى غير صالح");
    if (isDbFile(p) || BIN_EXT.has(path.extname(p).toLowerCase())) throw new HttpErr(403, "لا يمكن تعديل ملف ثنائي");
    if (Buffer.byteLength(content) > S.maxFileKB * 1024) throw new HttpErr(413, `الملف أكبر من ${S.maxFileKB}KB`);
    let exists = false;
    try {
      const st = fs.statSync(p);
      if (st.isDirectory()) throw new HttpErr(400, "هذا مجلد");
      exists = true;
      if (!force && mtime && Math.abs(st.mtimeMs - Number(mtime)) > 2) {
        throw new HttpErr(409, "الملف تغيّر على القرص بعد فتحه", { conflict: true, mtime: st.mtimeMs });
      }
    } catch (e) { if (e instanceof HttpErr) throw e; if (e.code !== "ENOENT") throw e; }
    if (exists) backup(p);
    writeAtomic(p, eol === "CRLF" ? content.replace(/\r?\n/g, "\r\n") : content);
    const st = fs.statSync(p);
    logAction("IDE_SAVE", rel(p));
    res.json({ ok: true, mtime: st.mtimeMs, size: st.size });
  }));

  app.post("/api/ide/create", requireAuth, h((req, res) => {
    need(S.allowWrite, "الكتابة معطّلة من الإعدادات");
    const { type, content } = req.body || {};
    const p = safe(req.body && req.body.path);
    if (p === ROOT) throw new HttpErr(400, "مسار غير صالح");
    if (fs.existsSync(p)) throw new HttpErr(409, "موجود بالفعل");
    if (type === "dir") fs.mkdirSync(p, { recursive: true });
    else writeAtomic(p, typeof content === "string" ? content : "");
    logAction("IDE_CREATE", rel(p));
    res.json({ ok: true, path: rel(p) });
  }));

  app.post("/api/ide/rename", requireAuth, h((req, res) => {
    need(S.allowDelete, "إعادة التسمية/النقل معطّلة من الإعدادات");
    const from = safe(req.body && req.body.from), to = safe(req.body && req.body.to);
    if (from === ROOT) throw new HttpErr(400, "مسار غير صالح");
    if (S.protectCore && (isCore(from) || isCore(to))) throw new HttpErr(403, "ملف نواة محمي (غيّر الحماية من الإعدادات)");
    if (!fs.existsSync(from)) throw new HttpErr(404, "غير موجود");
    if (fs.existsSync(to)) throw new HttpErr(409, "الاسم الجديد موجود بالفعل");
    if (to.startsWith(from + path.sep)) throw new HttpErr(400, "لا يمكن نقل المجلد داخل نفسه");
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(from, to);
    logAction("IDE_RENAME", `${rel(from)} -> ${rel(to)}`);
    res.json({ ok: true, path: rel(to) });
  }));

  function removePath(p) {
    if (p === ROOT) throw new HttpErr(400, "لا يمكن حذف مجلد المشروع");
    if (S.protectCore && isCore(p)) throw new HttpErr(403, "ملف نواة محمي (غيّر الحماية من الإعدادات)");
    if (isDbFile(p)) throw new HttpErr(403, "لا يمكن حذف قاعدة البيانات من هنا");
    const r = rel(p);
    if (r === BACKUP_DIR || r.startsWith(BACKUP_DIR + "/")) { fs.rmSync(p, { recursive: true, force: true }); return "permanent"; }
    const dest = path.join(ROOT, TRASH_DIR, `${stamp()}_${path.basename(p)}`);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.renameSync(p, dest);
    return "trash";
  }
  app.delete("/api/ide/file", requireAuth, h((req, res) => {
    need(S.allowDelete, "الحذف معطّل من الإعدادات");
    const p = safe(req.query.path);
    if (!fs.existsSync(p)) throw new HttpErr(404, "غير موجود");
    const how = removePath(p);
    logAction("IDE_DELETE", rel(p));
    res.json({ ok: true, how });
  }));

  app.get("/api/ide/backups", requireAuth, h((req, res) => {
    const p = safe(req.query.path);
    const dir = path.join(ROOT, BACKUP_DIR, rel(p));
    let list = [];
    try { list = fs.readdirSync(dir).filter(f => f.endsWith(".bak")).sort().reverse().map(f => ({ name: f, path: `${BACKUP_DIR}/${rel(p)}/${f}` })); } catch { /* لا نسخ */ }
    res.json({ backups: list });
  }));

  app.get("/api/ide/search", requireAuth, h((req, res) => {
    const q = String(req.query.q || "");
    if (!q) return res.json({ results: [], truncated: false });
    if (q.length > 200) throw new HttpErr(400, "نص البحث طويل");
    let rx;
    try {
      const src = req.query.regex === "1" ? q : q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      rx = new RegExp(src, req.query.case === "1" ? "" : "i");
    } catch { throw new HttpErr(400, "تعبير نمطي غير صالح"); }
    const results = [];
    let truncated = false;
    walk(ROOT, f => {
      let st;
      try { st = fs.statSync(f); } catch { return; }
      if (st.size > 1e6 || BIN_EXT.has(path.extname(f).toLowerCase())) return;
      let buf;
      try { buf = fs.readFileSync(f); } catch { return; }
      if (looksBinary(f, buf)) return;
      const lines = buf.toString("utf8").split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const m = rx.exec(lines[i]);
        if (m) {
          results.push({ path: rel(f), line: i + 1, col: m.index + 1, text: lines[i].trim().slice(0, 200) });
          if (results.length >= 300) { truncated = true; return false; }
        }
      }
    });
    res.json({ results, truncated });
  }));

  // =====================================================
  //                       التشغيل
  // =====================================================
  function execOnce(cmd, args, cwd, timeoutMs) {
    return new Promise(resolve => {
      const env = { ...process.env };
      for (const k of ["DEEP_DIBO_ADMIN_PASS", "DEEP_DIBO_ADMIN_USER", "DEEP_DIBO_SECRET"]) delete env[k];
      const t0 = Date.now();
      const child = cp.execFile(cmd, args, { cwd, timeout: timeoutMs, maxBuffer: 2e6, windowsHide: true, env, killSignal: "SIGKILL" },
        (err, stdout, stderr) => resolve({ err, stdout: String(stdout || ""), stderr: String(stderr || ""), ms: Date.now() - t0 }));
      if (child.stdin) child.stdin.end();
    });
  }
  app.post("/api/ide/run", requireAuth, h(async (req, res) => {
    need(S.allowRun, "التشغيل معطّل من الإعدادات");
    const p = safe(req.body && req.body.path);
    if (!fs.statSync(p).isFile()) throw new HttpErr(400, "ليس ملفاً");
    const ext = path.extname(p).toLowerCase();
    let cands;
    if ([".js", ".mjs", ".cjs"].includes(ext)) cands = [process.execPath];
    else if (ext === ".py") cands = isWin ? ["python", "py"] : ["python3", "python"];
    else throw new HttpErr(400, "النوع غير قابل للتشغيل (js / mjs / cjs / py فقط)");
    let args = Array.isArray(req.body.args) ? req.body.args.slice(0, 20).map(a => String(a).slice(0, 200)) : [];
    let r;
    for (const c of cands) {
      r = await execOnce(c, [p, ...args], path.dirname(p), S.runTimeoutSec * 1000);
      if (!(r.err && r.err.code === "ENOENT")) { r.cmd = path.basename(c); break; }
    }
    if (r.err && r.err.code === "ENOENT") throw new HttpErr(404, "المفسّر غير مثبّت على الجهاز (python)");
    logAction("IDE_RUN", rel(p));
    const timedOut = !!(r.err && r.err.killed);
    res.json({
      ok: !r.err, code: r.err ? (typeof r.err.code === "number" ? r.err.code : 1) : 0, timedOut,
      stdout: r.stdout, stderr: r.stderr, ms: r.ms, cmd: r.cmd, timeoutSec: S.runTimeoutSec,
    });
  }));

  // معاينة الصفحات: مسار حقيقي حتى تعمل الروابط النسبية (css/js/صور)
  app.use("/api/ide/preview", requireAuth, (req, res) => {
    try {
      let r = decodeURIComponent(req.path || "/");
      let p = safe(r);
      if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, "index.html");
      if (!fs.existsSync(p) || !fs.statSync(p).isFile()) return res.status(404).send("Not found");
      res.setHeader("Cache-Control", "no-store");
      res.sendFile(path.basename(p), { root: path.dirname(p), dotfiles: "allow" });
    } catch (e) {
      const x = fsErr(e);
      res.status(x.status).send(x.message);
    }
  });

  // =====================================================
  //                       الصفحات
  // =====================================================
  app.get("/api/ide/pages", requireAuth, h((_req, res) => {
    res.json({ pages: [...pages].sort().map(name => ({ name, core: CORE_PAGES.has(name), exists: pageExists(name), file: `templates/${name}.html` })) });
  }));

  app.post("/api/ide/page", requireAuth, h((req, res) => {
    need(S.allowWrite, "الكتابة معطّلة من الإعدادات");
    const name = String((req.body && req.body.name) || "").replace(/\.html$/i, "").trim();
    if (!PAGE_RE.test(name)) throw new HttpErr(400, "اسم غير صالح: حروف إنجليزية وأرقام و - _ فقط (حتى 40)");
    if (RESERVED_PAGES.has(name.toLowerCase())) throw new HttpErr(400, "اسم محجوز");
    if ([...pages].some(x => x.toLowerCase() === name.toLowerCase()) || pageExists(name)) throw new HttpErr(409, "الصفحة موجودة بالفعل");
    const file = path.join(templateDir, `${name}.html`);
    writeAtomic(file, pageTemplate(name, req.body.template === "empty" ? "empty" : "os"));
    pages.add(name);
    logAction("IDE_PAGE_ADDED", name);
    res.json({ ok: true, name, url: `/${name}`, file: rel(file) });
  }));

  app.delete("/api/ide/page/:name", requireAuth, h((req, res) => {
    need(S.allowDelete, "الحذف معطّل من الإعدادات");
    const name = String(req.params.name || "");
    if (!pages.has(name)) throw new HttpErr(404, "الصفحة غير مسجّلة");
    if (CORE_PAGES.has(name)) throw new HttpErr(403, "صفحة أساسية في المشروع (لا تُحذف من هنا)");
    const file = path.join(templateDir, `${name}.html`);
    if (fs.existsSync(file)) removePath(file);
    pages.delete(name);
    logAction("IDE_PAGE_REMOVED", name);
    res.json({ ok: true });
  }));

  console.log(`IDE API ready // root: ${ROOT}`);
};
