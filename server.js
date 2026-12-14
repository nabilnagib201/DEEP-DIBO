const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const os = require("os");
const { DatabaseSync } = require("node:sqlite");
const { execFile } = require("child_process");
const BASE = __dirname;
const PORT = Number(process.env.PORT || 5000);
const DB_PATH = path.join(BASE, "deep_dibo.db");
const TEMPLATE_DIR = path.join(BASE, "templates");
const STATIC_DIR = path.join(BASE, "static");
const UPLOAD_DIR = path.join(STATIC_DIR, "uploads");
const MAX_UPLOAD = 8 * 1024 * 1024;
const ADMIN_USER = process.env.DEEP_DIBO_ADMIN_USER || "admin";
const ADMIN_PASS = process.env.DEEP_DIBO_ADMIN_PASS || "admin123";
const SESSION_SECRET = process.env.DEEP_DIBO_SECRET || "change-this-local-secret";

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function securityCheck(event) {
    return new Promise((resolve) => {

        const data = JSON.stringify(event);

        const req = http.request({
            hostname: "127.0.0.1",
            port: 5050,
            path: "/event",
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Content-Length": Buffer.byteLength(data)
            },
            timeout: 1500
        }, (res) => {

            let body = "";

            res.on("data", chunk => {
                body += chunk;
            });

            res.on("end", () => {

                try {
                    resolve(JSON.parse(body));
                } catch {
                    resolve({
                        allowed: false,
                        reason: "invalid_security_response"
                    });
                }
            });
        });

        req.on("error", () => {

            resolve({
                allowed: false,
                reason: "security_engine_unavailable"
            });

        });

        req.on("timeout", () => {

            req.destroy();

            resolve({
                allowed: false,
                reason: "security_engine_timeout"
            });
        });

        req.write(data);
        req.end();
    });
}

const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA synchronous=NORMAL;
  PRAGMA foreign_keys=ON;
  PRAGMA busy_timeout=5000;

  CREATE TABLE IF NOT EXISTS people(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    progress INTEGER DEFAULT 0,
    device TEXT DEFAULT '',
    analysis TEXT DEFAULT '',
    location TEXT DEFAULT '',
    image TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS tasks(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    person_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    duration INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    deadline TEXT NOT NULL,
    status TEXT DEFAULT 'pending',
    failed_notified INTEGER DEFAULT 0,
    FOREIGN KEY(person_id) REFERENCES people(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS notes(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    body TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS logs(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL,
    detail TEXT DEFAULT '',
    created_at TEXT NOT NULL
  );
`);

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use(express.static(STATIC_DIR, { maxAge: "1h" }));
// Serve assets through both /style.css and /static/style.css paths.
app.use("/static", express.static(STATIC_DIR, { maxAge: "1h" }));

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: MAX_UPLOAD },
  fileFilter: (_req, file, cb) => {
    const allowed = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp"]);
    cb(null, allowed.has(path.extname(file.originalname).toLowerCase()));
  },
});

const sessions = new Map();
function now() { return new Date().toISOString(); }
function cookie(name, value, maxAge = 86400) {
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`;
}
function parseCookies(req) {
  const raw = req.headers.cookie || "";
  return Object.fromEntries(raw.split(";").filter(Boolean).map(part => {
    const i = part.indexOf("=");
    return [part.slice(0, i).trim(), decodeURIComponent(part.slice(i + 1) || "")];
  }));
}
function isAuth(req) {
  const token = parseCookies(req).deep_dibo_session;
  return !!token && sessions.has(token);
}
function requireAuth(req, res, next) {
  if (!isAuth(req)) return res.status(401).json({ error: "غير مصرح" });
  next();
}
function logAction(action, detail = "") {
  db.prepare("INSERT INTO logs(action,detail,created_at) VALUES(?,?,?)").run(action, detail, now());
}
function sendPage(res, name) {
  const file = path.join(TEMPLATE_DIR, `${name}.html`);
  if (!fs.existsSync(file)) return res.status(404).send("Not found");
  res.type("html").send(fs.readFileSync(file, "utf8"));
}

app.get("/", (req, res) => {
  if (isAuth(req)) return res.redirect("/dashboard");
  sendPage(res, "login");
});

const pages = new Set([
  "dashboard", "people", "tasks", "assets", "analysis", "notes", "logs",
  "tshgi3", "terminal", "network", "archive", "hub", "settings", "files",
  "pass_attack", "editor", "nmap", "profile-dibo", "profiles", "profile-verena",
  "operations", "encryption", "AI", "IDE",
]);
app.get("/:page", (req, res) => {
  const { page } = req.params;
  if (!pages.has(page)) return res.status(404).send("Not found");
  if (!isAuth(req)) return res.redirect("/");
  sendPage(res, page);
});

app.post("/api/login", (req, res) => {
  const { username, password } = req.body || {};
  if (username !== ADMIN_USER || password !== ADMIN_PASS) {
    return res.status(401).json({ ok: false, error: "بيانات الدخول غير صحيحة" });
  }
  const token = crypto.createHmac("sha256", SESSION_SECRET)
    .update(`${crypto.randomUUID()}:${Date.now()}`)
    .digest("hex");
  sessions.set(token, { createdAt: Date.now() });
  res.setHeader("Set-Cookie", cookie("deep_dibo_session", token));
  logAction("LOGIN", "Admin login");
  res.json({ ok: true });
});

app.post("/api/logout", requireAuth, (req, res) => {
  const token = parseCookies(req).deep_dibo_session;
  if (token) sessions.delete(token);
  res.setHeader("Set-Cookie", cookie("deep_dibo_session", "", 0));
  res.json({ ok: true });
});

app.get("/api/data", requireAuth, (_req, res) => {
  const people = db.prepare("SELECT * FROM people ORDER BY id DESC").all();
  const tasks = db.prepare(`SELECT t.*, p.name person_name FROM tasks t JOIN people p ON p.id=t.person_id ORDER BY t.id DESC`).all();
  const notes = db.prepare("SELECT * FROM notes ORDER BY id DESC").all();
  const logs = db.prepare("SELECT * FROM logs ORDER BY id DESC LIMIT 100").all();
  res.json({ people, tasks, notes, logs });
});

app.get("/api/system", requireAuth, (_req, res) => {
  const total = fs.statSync(BASE).size || 0;
  res.json({
    host: os.hostname() || "LOCAL-NODE",
    os: `${os.type()} ${os.release()} ${os.arch()}`,
    node: process.version,
    folder: BASE,
    disk: { note: "Node local runtime" },
    records: {
      people: db.prepare("SELECT COUNT(*) n FROM people").get().n,
      tasks: db.prepare("SELECT COUNT(*) n FROM tasks").get().n,
      logs: db.prepare("SELECT COUNT(*) n FROM logs").get().n,
    },
    projectBytes: total,
    time: now(),
  });
});

app.post("/api/people", requireAuth, upload.single("image"), (req, res) => {
  const name = String(req.body.name || "").trim();
  if (!name) return res.status(400).json({ error: "الاسم مطلوب" });
  const progress = Math.max(0, Math.min(100, Number.parseInt(req.body.progress || "0", 10) || 0));
  const image = req.file ? req.file.filename : "";
  const result = db.prepare(`INSERT INTO people(name,email,phone,progress,device,analysis,location,image) VALUES(?,?,?,?,?,?,?,?)`)
    .run(name, req.body.email?.trim() || "", req.body.phone?.trim() || "", progress,
      req.body.device?.trim() || "", req.body.analysis?.trim() || "", req.body.location?.trim() || "", image);
  logAction("PERSON_CREATED", name);
  res.json({ ok: true, id: Number(result.lastInsertRowid) });
});

app.put("/api/people/:id", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const name = String(req.body.name || "").trim();
  if (!name) return res.status(400).json({ error: "الاسم مطلوب" });
  const progress = Math.max(0, Math.min(100, Number.parseInt(req.body.progress || "0", 10) || 0));
  const result = db.prepare(`UPDATE people SET name=?,email=?,phone=?,progress=?,device=?,analysis=?,location=? WHERE id=?`)
    .run(name, req.body.email || "", req.body.phone || "", progress, req.body.device || "", req.body.analysis || "", req.body.location || "", id);
  if (!result.changes) return res.status(404).json({ error: "الشخص غير موجود" });
  logAction("PERSON_UPDATED", name);
  res.json({ ok: true });
});

app.delete("/api/people/:id", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare("SELECT name,image FROM people WHERE id=?").get(id);
  if (!row) return res.status(404).json({ error: "غير موجود" });
  db.prepare("DELETE FROM people WHERE id=?").run(id);
  if (row.image) {
    try { fs.unlinkSync(path.join(UPLOAD_DIR, row.image)); } catch { }
  }
  logAction("PERSON_DELETED", row.name);
  res.json({ ok: true });
});

app.post("/api/tasks", requireAuth, (req, res) => {
  const personId = Number(req.body.person_id || 0);
  const title = String(req.body.title || "").trim();
  const duration = Number.parseInt(req.body.duration || "0", 10);
  if (!title || duration < 1) return res.status(400).json({ error: "اسم المهمة والمدة مطلوبان" });
  const person = db.prepare("SELECT name FROM people WHERE id=?").get(personId);
  if (!person) return res.status(404).json({ error: "الشخص غير موجود" });
  const created = new Date();
  const deadline = new Date(created.getTime() + duration * 60000);
  const result = db.prepare("INSERT INTO tasks(person_id,title,duration,created_at,deadline) VALUES(?,?,?,?,?)")
    .run(personId, title, duration, created.toISOString(), deadline.toISOString());
  logAction("TASK_CREATED", `${title} -> ${person.name}`);
  res.json({ ok: true, id: Number(result.lastInsertRowid) });
});

app.post("/api/tasks/:id/done", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare("SELECT title FROM tasks WHERE id=?").get(id);
  if (!row) return res.status(404).json({ error: "المهمة غير موجودة" });
  const result = db.prepare(`UPDATE tasks SET status='done' WHERE id=? AND status='pending'`).run(id);
  if (!result.changes) return res.status(409).json({ error: "المهمة ليست قيد التنفيذ" });
  logAction("TASK_DONE", `مهمة ${id}: ${row.title}`);
  res.json({ ok: true });
});

app.post("/api/tasks/check", requireAuth, (_req, res) => {
  const rows = db.prepare("SELECT id,title,deadline FROM tasks WHERE status='pending'").all();
  const failed = [];
  for (const row of rows) {
    if (Date.parse(row.deadline) <= Date.now()) {
      const result = db.prepare("UPDATE tasks SET status='failed',failed_notified=1 WHERE id=? AND status='pending'").run(row.id);
      if (result.changes) failed.push(row.id);
    }
  }
  failed.forEach(id => logAction("TASK_FAILED", `فشلت المهمة رقم ${id}`));
  res.json({ failed });
});

app.delete("/api/tasks/:id", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const result = db.prepare("DELETE FROM tasks WHERE id=?").run(id);
  if (!result.changes) return res.status(404).json({ error: "المهمة غير موجودة" });
  logAction("TASK_DELETED", `مهمة ${id}`);
  res.json({ ok: true });
});

app.post("/api/notes", requireAuth, (req, res) => {
  const title = String(req.body.title || "").trim();
  const body = String(req.body.body || "");
  if (!title) return res.status(400).json({ error: "عنوان المذكرة مطلوب" });
  const t = now();
  const result = db.prepare("INSERT INTO notes(title,body,created_at,updated_at) VALUES(?,?,?,?)").run(title, body, t, t);
  logAction("NOTE_CREATED", title);
  res.json({ ok: true, id: Number(result.lastInsertRowid) });
});

app.delete("/api/notes/:id", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare("DELETE FROM notes WHERE id=?").run(id);
  logAction("NOTE_DELETED", `مذكرة ${id}`);
  res.json({ ok: true });
});

// ================= DEEP DIBO terminal engine =================
// أوامر لينكس + تشغيل node/python محلياً، محصورة داخل مجلد المشروع (بدون shell).
const cp = require("child_process");
const isWin = process.platform === "win32";
const TERM_ROOT = fs.realpathSync(path.resolve(process.env.DD_ROOT || BASE));
const TERM_TIMEOUT = Number(process.env.DD_TIMEOUT || 30) * 1000;
const TERM_MAX_LINES = 2000;
const TERM_MAX_FILE = 2e6;
const TERM_MAX_OUT = 2e6;
const SKIP = new Set(["node_modules", ".git", "__pycache__", ".venv", "venv"]);
const SCRIPT_EXT = { ".py": "python", ".js": "node", ".mjs": "node", ".cjs": "node" };
const EXTERNAL = new Set(["node", "npm", "npx", "git", "python", "python3", "pip", "pip3"]);
const JOBS = new Map();
let jobSeq = 0;
const JOB_DIR = path.join(os.tmpdir(), "dd_jobs");
fs.mkdirSync(JOB_DIR, { recursive: true });
const termCtx = new Map();

class CmdError extends Error { }

function getCtx(key) {
  if (!termCtx.has(key)) termCtx.set(key, { cwd: TERM_ROOT, history: [], ok: true });
  return termCtx.get(key);
}
function inRoot(p) { return p === TERM_ROOT || p.startsWith(TERM_ROOT + path.sep); }
function vpath(ctx, p = ctx.cwd) {
  return "/" + path.relative(TERM_ROOT, p).split(path.sep).join("/");
}
function resolveP(ctx, arg) {
  let p;
  if (arg === "" || arg === "~") p = TERM_ROOT;
  else if (arg.startsWith("~/")) p = path.join(TERM_ROOT, arg.slice(2));
  else if (arg.startsWith("/")) p = path.join(TERM_ROOT, arg);
  else p = path.join(ctx.cwd, arg);
  p = path.resolve(p);
  let real = p;
  try { real = fs.realpathSync(p); }
  catch { try { real = path.join(fs.realpathSync(path.dirname(p)), path.basename(p)); } catch { } }
  if (!inRoot(p) || !inRoot(real)) throw new CmdError(`${arg}: خارج مجلد المشروع`);
  return p;
}

// ---------- tokenizer ----------
function tokenize(line) {
  const toks = [];
  let cur = "", has = false, i = 0;
  const push = () => { if (has) { toks.push({ v: cur, op: false }); cur = ""; has = false; } };
  while (i < line.length) {
    const c = line[i];
    if (c === "'") {
      const j = line.indexOf("'", i + 1);
      if (j < 0) throw new CmdError("علامة ' غير مغلقة");
      cur += line.slice(i + 1, j); has = true; i = j + 1; continue;
    }
    if (c === '"') {
      let j = i + 1, s = "";
      while (j < line.length && line[j] !== '"') {
        if (line[j] === "\\" && j + 1 < line.length && '"\\'.includes(line[j + 1])) { s += line[j + 1]; j += 2; }
        else { s += line[j]; j++; }
      }
      if (j >= line.length) throw new CmdError('علامة " غير مغلقة');
      cur += s; has = true; i = j + 1; continue;
    }
    if (c === "\\" && i + 1 < line.length && !isWin) { cur += line[i + 1]; has = true; i += 2; continue; }
    if (/\s/.test(c)) { push(); i++; continue; }
    if (c === "&" && line[i + 1] === "&") { push(); toks.push({ v: "&&", op: true }); i += 2; continue; }
    if (c === ";") { push(); toks.push({ v: ";", op: true }); i++; continue; }
    if (c === "|") { push(); toks.push({ v: "|", op: true }); i++; continue; }
    if (c === ">") {
      push();
      if (line[i + 1] === ">") { toks.push({ v: ">>", op: true }); i += 2; }
      else { toks.push({ v: ">", op: true }); i++; }
      continue;
    }
    if ("<&()".includes(c)) throw new CmdError(`العامل «${c}» غير مدعوم`);
    cur += c; has = true; i++;
  }
  push();
  return toks;
}

// ---------- helpers ----------
function splitFlags(args) {
  const fl = new Set(), rest = [];
  for (const a of args) {
    if (/^-[A-Za-z]+$/.test(a)) for (const c of a.slice(1)) fl.add(c);
    else rest.push(a);
  }
  return { fl, rest };
}
function globToRx(g) {
  return new RegExp("^" + g.replace(/[.+^${}()|\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]") + "$");
}
function expand(ctx, args) {
  const out = [];
  for (const a of args) {
    if (!/[*?]/.test(a) || a.startsWith("/")) { out.push(a); continue; }
    let bases = [""];
    for (const seg of a.split("/")) {
      const next = [];
      for (const b of bases) {
        if (!/[*?]/.test(seg)) { next.push(b ? b + "/" + seg : seg); continue; }
        let names = [];
        try { names = fs.readdirSync(path.join(ctx.cwd, b)).sort(); } catch { }
        const rx = globToRx(seg);
        for (const n of names) {
          if (n.startsWith(".") && !seg.startsWith(".")) continue;
          if (rx.test(n)) next.push(b ? b + "/" + n : n);
        }
      }
      bases = next;
    }
    bases = bases.filter(b => { try { fs.lstatSync(path.join(ctx.cwd, b)); return inRoot(path.resolve(ctx.cwd, b)); } catch { return false; } });
    if (bases.length) out.push(...bases); else out.push(a);
  }
  return out;
}
function readLines(p, name) {
  let st;
  try { st = fs.statSync(p); } catch { throw new CmdError(`${name}: لا يوجد ملف بهذا الاسم`); }
  if (st.isDirectory()) throw new CmdError(`${name}: هذا مجلد`);
  const l = fs.readFileSync(p, "utf8").split(/\r?\n/);
  if (l.length && l[l.length - 1] === "") l.pop();
  return l;
}
function* walkFiles(base) {
  let ents;
  try { ents = fs.readdirSync(base, { withFileTypes: true }); } catch { return; }
  ents.sort((a, b) => a.name.localeCompare(b.name));
  for (const e of ents) {
    const p = path.join(base, e.name);
    if (e.isDirectory()) { if (!SKIP.has(e.name)) yield* walkFiles(p); }
    else if (e.isFile()) yield p;
  }
}
function fmtLong(p) {
  const st = fs.statSync(p), d = st.mtime, pad = n => String(n).padStart(2, "0");
  return `${st.isDirectory() ? "d" : "-"} ${String(st.size).padStart(9)}  ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}  ${path.basename(p)}`;
}
function parseN(args, def = 10) {
  let n = def; const rest = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-n" && i + 1 < args.length) { n = parseInt(args[++i], 10); if (!(n >= 0)) throw new CmdError("-n: رقم غير صحيح"); }
    else if (/^-\d+$/.test(a)) n = parseInt(a.slice(1), 10);
    else rest.push(a);
  }
  return [n, rest];
}
function catLines(ctx, files, stdin, who = "cat") {
  files = expand(ctx, files);
  if (!files.length) {
    if (!stdin) throw new CmdError(`${who}: اكتب اسم ملف`);
    return [...stdin];
  }
  const out = [];
  for (const f of files) for (const l of readLines(resolveP(ctx, f), f)) out.push(l);
  return out;
}
function errMsg(e) {
  const m = { ENOENT: "لا يوجد ملف أو مجلد بهذا الاسم", EEXIST: "موجود بالفعل", ENOTEMPTY: "المجلد غير فارغ", EACCES: "لا توجد صلاحية", EPERM: "لا توجد صلاحية", EISDIR: "هذا مجلد", ENOTDIR: "ليس مجلداً" };
  if (e instanceof CmdError) return e.message;
  return m[e.code] ? `${e.syscall || "error"}: ${m[e.code]}` : `${e.name}: ${e.message}`;
}
const splitLines = t => { const l = t.split(/\r?\n/); if (l.length && l[l.length - 1] === "") l.pop(); return l; };

// ---------- builtins ----------
const B = {
  help: () => [
    "الملفات:  ls [-la]  cd  pwd  cat  head  tail  wc  touch  mkdir [-p]  rm [-rf]  rmdir  cp [-r]  mv",
    "البحث:    grep [-inrv] نمط ملفات  |  find [مسار] [-name نمط] [-type f|d]  |  tree [-L n]",
    "نصوص:     echo نص > ملف  (و >> للإضافة)  |  أنابيب:  cat a.txt | grep x | wc -l  |  &&  ;  *  ?",
    "تشغيل:    node app.js   python script.py   npm install   pip install x   git status",
    "          run ملف.py|ملف.js   أو  ./ملف.py   أو  ملف.js مباشرة",
    "خلفية:    bg node server.js   jobs   logs <id> [n]   kill <id>",
    "نظام:     whoami hostname uname date df ps which env history clear exit",
    "النظام القديم:  status()  time()  files()  people()  tasks()  logs()",
    `المجلد الرئيسي: ${TERM_ROOT}  |  مهلة الأمر العادي: ${TERM_TIMEOUT / 1000} ثانية`,
  ],
  pwd: ctx => [vpath(ctx)],
  cd(ctx, args) {
    const p = resolveP(ctx, args[0] || "~");
    if (!fs.existsSync(p) || !fs.statSync(p).isDirectory()) throw new CmdError(`cd: ${args[0]}: ليس مجلداً`);
    ctx.cwd = p; return [];
  },
  ls(ctx, args) {
    const { fl, rest } = splitFlags(args);
    const targets = expand(ctx, rest); if (!targets.length) targets.push(".");
    const out = [];
    for (const a of targets) {
      const p = resolveP(ctx, a);
      if (!fs.existsSync(p)) throw new CmdError(`ls: ${a}: لا يوجد ملف أو مجلد بهذا الاسم`);
      if (fs.statSync(p).isDirectory()) {
        if (targets.length > 1) out.push(`${a}:`);
        let items = fs.readdirSync(p, { withFileTypes: true })
          .sort((x, y) => (y.isDirectory() - x.isDirectory()) || x.name.localeCompare(y.name));
        if (!fl.has("a")) items = items.filter(x => !x.name.startsWith("."));
        if (fl.has("l")) for (const x of items) out.push(fmtLong(path.join(p, x.name)));
        else if (items.length) out.push(items.map(x => x.name + (x.isDirectory() ? "/" : "")).join("  "));
      } else out.push(fl.has("l") ? fmtLong(p) : a);
    }
    return out;
  },
  cat: (ctx, args, stdin) => catLines(ctx, args, stdin, "cat"),
  head(ctx, args, stdin) { const [n, rest] = parseN(args); return catLines(ctx, rest, stdin, "head").slice(0, n); },
  tail(ctx, args, stdin) { const [n, rest] = parseN(args); const l = catLines(ctx, rest, stdin, "tail"); return n ? l.slice(-n) : []; },
  wc(ctx, args, stdin) {
    const { fl, rest } = splitFlags(args);
    const files = expand(ctx, rest);
    const srcs = files.length ? files.map(f => [f, readLines(resolveP(ctx, f), f)]) : [["", [...(stdin || [])]]];
    return srcs.map(([name, lines]) => {
      const text = lines.join("\n");
      const v = { l: lines.length, w: text.split(/\s+/).filter(Boolean).length, c: Buffer.byteLength(text) };
      const keys = ["l", "w", "c"].filter(k => fl.has(k)); if (!keys.length) keys.push("l", "w", "c");
      return keys.map(k => v[k]).join("  ") + (name ? `  ${name}` : "");
    });
  },
  echo: (ctx, args) => [args.join(" ")],
  touch(ctx, args) {
    if (!args.length) throw new CmdError("touch: اكتب اسم ملف");
    for (const a of args) { const p = resolveP(ctx, a); fs.closeSync(fs.openSync(p, "a")); }
    return [];
  },
  mkdir(ctx, args) {
    const { fl, rest } = splitFlags(args);
    if (!rest.length) throw new CmdError("mkdir: اكتب اسم مجلد");
    for (const a of rest) fs.mkdirSync(resolveP(ctx, a), { recursive: fl.has("p") });
    return [];
  },
  rm(ctx, args) {
    const { fl, rest } = splitFlags(args);
    const files = expand(ctx, rest);
    if (!files.length) throw new CmdError("rm: اكتب اسم ملف");
    for (const a of files) {
      const p = resolveP(ctx, a);
      if (p === TERM_ROOT) throw new CmdError("rm: ممنوع حذف المجلد الرئيسي للمشروع");
      let st; try { st = fs.lstatSync(p); } catch { if (fl.has("f")) continue; throw new CmdError(`rm: ${a}: لا يوجد`); }
      if (st.isDirectory()) {
        if (!fl.has("r") && !fl.has("R")) throw new CmdError(`rm: ${a}: مجلد (استخدم -r)`);
        fs.rmSync(p, { recursive: true, force: true });
      } else fs.unlinkSync(p);
    }
    return [];
  },
  rmdir(ctx, args) {
    for (const a of args) { const p = resolveP(ctx, a); if (p === TERM_ROOT) throw new CmdError("rmdir: ممنوع"); fs.rmdirSync(p); }
    return [];
  },
  cp(ctx, args) {
    const { fl, rest } = splitFlags(args);
    const f = expand(ctx, rest);
    if (f.length < 2) throw new CmdError("cp: الصيغة  cp مصدر هدف");
    const dstArg = f[f.length - 1];
    for (const a of f.slice(0, -1)) {
      const src = resolveP(ctx, a); let dst = resolveP(ctx, dstArg);
      if (fs.existsSync(dst) && fs.statSync(dst).isDirectory()) dst = path.join(dst, path.basename(src));
      if (fs.statSync(src).isDirectory()) {
        if (!fl.has("r") && !fl.has("R")) throw new CmdError(`cp: ${a}: مجلد (استخدم -r)`);
        fs.cpSync(src, dst, { recursive: true });
      } else fs.copyFileSync(src, dst);
    }
    return [];
  },
  mv(ctx, args) {
    const f = expand(ctx, splitFlags(args).rest);
    if (f.length < 2) throw new CmdError("mv: الصيغة  mv مصدر هدف");
    const dstArg = f[f.length - 1];
    for (const a of f.slice(0, -1)) {
      const src = resolveP(ctx, a); let dst = resolveP(ctx, dstArg);
      if (src === TERM_ROOT) throw new CmdError("mv: ممنوع");
      if (fs.existsSync(dst) && fs.statSync(dst).isDirectory()) dst = path.join(dst, path.basename(src));
      try { fs.renameSync(src, dst); } catch { fs.cpSync(src, dst, { recursive: true }); fs.rmSync(src, { recursive: true, force: true }); }
    }
    return [];
  },
  grep(ctx, args, stdin) {
    const { fl, rest } = splitFlags(args);
    if (!rest.length) throw new CmdError("grep: اكتب النمط");
    let rx; try { rx = new RegExp(rest[0], fl.has("i") ? "i" : ""); } catch (e) { throw new CmdError(`grep: نمط غير صالح (${e.message})`); }
    const files = expand(ctx, rest.slice(1));
    const sources = [];
    const addFile = (p, label) => { if (fs.statSync(p).size <= TERM_MAX_FILE) sources.push([label, readLines(p, label)]); };
    if (files.length) {
      for (const f of files) {
        const p = resolveP(ctx, f);
        if (fs.existsSync(p) && fs.statSync(p).isDirectory()) {
          if (!fl.has("r")) throw new CmdError(`grep: ${f}: مجلد (استخدم -r)`);
          for (const x of walkFiles(p)) addFile(x, path.relative(ctx.cwd, x));
        } else sources.push([f, readLines(p, f)]);
      }
    } else if (fl.has("r")) { for (const x of walkFiles(ctx.cwd)) addFile(x, path.relative(ctx.cwd, x)); }
    else if (stdin) sources.push(["", [...stdin]]);
    else throw new CmdError("grep: لا يوجد ملفات ولا مدخلات");
    const multi = sources.length > 1 || fl.has("r"), out = [];
    for (const [label, lines] of sources)
      lines.forEach((line, i) => {
        if (rx.test(line) !== fl.has("v"))
          out.push((multi && label ? `${label}:` : "") + (fl.has("n") ? `${i + 1}:` : "") + line);
      });
    return out;
  },
  find(ctx, args) {
    let base = ".", name = null, typ = null;
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "-name" && i + 1 < args.length) name = args[++i];
      else if (args[i] === "-type" && i + 1 < args.length) typ = args[++i];
      else base = args[i];
    }
    const rx = name ? globToRx(name) : null, out = [];
    const rec = d => {
      let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
      ents.sort((a, b) => a.name.localeCompare(b.name));
      for (const e of ents) {
        const p = path.join(d, e.name), t = e.isDirectory() ? "d" : "f";
        if ((!typ || typ === t) && (!rx || rx.test(e.name))) out.push(path.relative(ctx.cwd, p));
        if (e.isDirectory() && !SKIP.has(e.name)) rec(p);
      }
    };
    rec(resolveP(ctx, base));
    return out;
  },
  tree(ctx, args) {
    let depth = 3, base = ".";
    for (let i = 0; i < args.length; i++) { if (args[i] === "-L" && i + 1 < args.length) depth = parseInt(args[++i], 10) || 3; else base = args[i]; }
    const start = resolveP(ctx, base), out = [vpath(ctx, start)];
    const rec = (d, prefix, lvl) => {
      if (lvl > depth) return;
      const items = fs.readdirSync(d, { withFileTypes: true }).filter(x => !x.name.startsWith("."))
        .sort((x, y) => (y.isDirectory() - x.isDirectory()) || x.name.localeCompare(y.name));
      items.forEach((x, k) => {
        const last = k === items.length - 1;
        out.push(prefix + (last ? "└── " : "├── ") + x.name + (x.isDirectory() ? "/" : ""));
        if (x.isDirectory() && !SKIP.has(x.name)) rec(path.join(d, x.name), prefix + (last ? "    " : "│   "), lvl + 1);
      });
    };
    rec(start, "", 1);
    return out;
  },
  whoami: () => [os.userInfo().username],
  hostname: () => [os.hostname()],
  uname: () => [`${os.type()} ${os.hostname()} ${os.release()} ${os.arch()}`],
  date: () => [new Date().toString()],
  df() {
    try { const s = fs.statfsSync(TERM_ROOT), g = 1024 ** 3; return ["Size      Used      Avail", `${(s.blocks * s.bsize / g).toFixed(1)}G    ${((s.blocks - s.bfree) * s.bsize / g).toFixed(1)}G    ${(s.bavail * s.bsize / g).toFixed(1)}G`]; }
    catch { return ["df: غير متاح"]; }
  },
  env: ctx => [`ROOT=${TERM_ROOT}`, `PWD=${vpath(ctx)}`, `NODE=${process.execPath}`, `NODE_VERSION=${process.version}`],
  which: (ctx, args) => args.map(a => Object.prototype.hasOwnProperty.call(B, a) ? `${a}: builtin` : EXTERNAL.has(a) ? `${a}: external` : `${a} not found`),
  history: ctx => ctx.history.map((h, i) => `${String(i + 1).padStart(4)}  ${h}`),
  clear: () => ["__CLEAR__"],
  exit: () => ["__EXIT__"],
  run(ctx, args, stdin) {
    if (!args.length) throw new CmdError("run: اكتب اسم ملف .py أو .js");
    resolveP(ctx, args[0]);
    return runExternal(ctx, args, stdin);
  },
  bg(ctx, args) {
    if (!args.length) throw new CmdError("bg: الصيغة  bg node server.js");
    const [exe, ...a] = buildArgv(args);
    const id = ++jobSeq, log = path.join(JOB_DIR, `${id}.log`), fd = fs.openSync(log, "w");
    const child = cp.spawn(exe, a, { cwd: ctx.cwd, env: childEnv(), detached: !isWin, shell: needShell(exe), stdio: ["ignore", fd, fd] });
    fs.closeSync(fd);
    const j = { child, cmd: args.join(" "), log, start: Date.now(), code: null };
    child.on("exit", c => { j.code = c === null ? -1 : c; });
    child.on("error", e => { j.code = -1; try { fs.appendFileSync(log, `\n${e.message}\n`); } catch { } });
    JOBS.set(id, j);
    return [`[${id}] pid ${child.pid} بدأ في الخلفية  —  logs ${id}  |  kill ${id}`];
  },
  jobs() {
    if (!JOBS.size) return ["لا توجد عمليات في الخلفية"];
    return [...JOBS].map(([id, j]) => `[${id}] ${(j.code === null ? "running" : `exit ${j.code}`).padEnd(9)} pid ${String(j.child.pid).padEnd(7)} ${Math.round((Date.now() - j.start) / 1000)}s  ${j.cmd}`);
  },
  logs(ctx, args) {
    const j = getJob(args), n = args[1] ? parseInt(args[1], 10) : 40;
    return splitLines(fs.readFileSync(j.log, "utf8")).slice(-n);
  },
  kill(ctx, args) {
    const j = getJob(args);
    if (j.code !== null) return ["العملية منتهية بالفعل"];
    killTree(j.child, "SIGTERM");
    setTimeout(() => { if (j.code === null) killTree(j.child, "SIGKILL"); }, 3000).unref();
    return [`تم إرسال إيقاف للعملية ${args[0]}`];
  },
  ps: () => [`PID ${process.pid}  dd-server`, ...[...JOBS.values()].filter(j => j.code === null).map(j => `PID ${j.child.pid}  ${j.cmd}`)],
};
function getJob(args) {
  const j = JOBS.get(parseInt(args[0], 10));
  if (!j) throw new CmdError("رقم العملية غير صحيح (شوف jobs)");
  return j;
}

// ---------- external processes ----------
let PYBIN = null;
function pythonBin() {
  if (PYBIN) return PYBIN;
  for (const c of isWin ? ["python", "py", "python3"] : ["python3", "python"]) {
    const r = cp.spawnSync(c, ["--version"], { stdio: "ignore" });
    if (!r.error && r.status === 0) return (PYBIN = c);
  }
  throw new CmdError("python غير مثبت على الجهاز");
}
function buildArgv(argv) {
  const name = argv[0], ext = path.extname(name).toLowerCase();
  let exe, rest;
  if (EXTERNAL.has(name)) { exe = name; rest = argv.slice(1); }
  else if (SCRIPT_EXT[ext]) { exe = SCRIPT_EXT[ext]; rest = argv; }
  else throw new CmdError(`${name}: الأمر غير موجود. اكتب help`);
  if (exe === "node") return [process.execPath, ...rest];
  if (exe === "python" || exe === "python3") return [pythonBin(), ...rest];
  if (exe === "pip" || exe === "pip3") return [pythonBin(), "-m", "pip", ...rest];
  return [exe, ...rest];
}
const needShell = exe => isWin && /^(npm|npx)$/i.test(exe);
const childEnv = () => ({ ...process.env, PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8", FORCE_COLOR: "0", NO_COLOR: "1" });
function killTree(child, sig = "SIGKILL") {
  try {
    if (isWin) cp.spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
    else process.kill(-child.pid, sig);
  } catch { try { child.kill(sig); } catch { } }
}
function runExternal(ctx, argv, stdin) {
  const [exe, ...a] = buildArgv(argv);
  return new Promise(resolve => {
    let out = "", killed = false, done = false, timer;
    const child = cp.spawn(exe, a, { cwd: ctx.cwd, env: childEnv(), detached: !isWin, shell: needShell(exe), stdio: ["pipe", "pipe", "pipe"] });
    const add = d => { if (out.length < TERM_MAX_OUT) out += d.toString("utf8"); };
    child.stdout.on("data", add); child.stderr.on("data", add);
    child.stdin.on("error", () => { });
    child.on("error", e => {
      if (done) return; done = true; clearTimeout(timer); ctx.ok = false;
      resolve([`${argv[0]}: ${e.code === "ENOENT" ? "غير مثبت على الجهاز" : e.message}`]);
    });
    timer = setTimeout(() => { killed = true; killTree(child); }, TERM_TIMEOUT);
    child.on("close", code => {
      if (done) return; done = true; clearTimeout(timer);
      ctx.ok = code === 0 && !killed;
      const lines = splitLines(out);
      if (killed) lines.push(`⏱ تم إيقاف الأمر بعد ${TERM_TIMEOUT / 1000} ثانية. للأوامر الطويلة استخدم:  bg ${argv.join(" ")}`);
      else if (code !== 0) lines.push(`[exit ${code}]`);
      resolve(lines);
    });
    child.stdin.end(stdin ? stdin.join("\n") + "\n" : "");
  });
}
process.on("exit", () => { for (const j of JOBS.values()) if (j.code === null) killTree(j.child); });

// ---------- engine ----------
async function runOne(ctx, argv, stdin) {
  ctx.ok = true;
  if (Object.prototype.hasOwnProperty.call(B, argv[0])) return await B[argv[0]](ctx, argv.slice(1), stdin);
  return await runExternal(ctx, argv, stdin);
}
async function runPipeline(ctx, toks) {
  let redirect = null;
  const idx = toks.findIndex(t => t.op && (t.v === ">" || t.v === ">>"));
  if (idx >= 0) {
    if (idx + 2 !== toks.length || toks[idx + 1].op) throw new CmdError("صيغة التوجيه:  أمر > ملف");
    redirect = [toks[idx].v, toks[idx + 1].v]; toks = toks.slice(0, idx);
  }
  const cmds = [[]];
  for (const t of toks) {
    if (t.op && t.v === "|") cmds.push([]);
    else cmds[cmds.length - 1].push(t.v);
  }
  let data = null;
  for (const c of cmds) {
    if (!c.length) throw new CmdError("أمر فارغ حول |");
    data = await runOne(ctx, c, data);
  }
  if (redirect) {
    const p = resolveP(ctx, redirect[1]), txt = (data || []).join("\n") + (data && data.length ? "\n" : "");
    redirect[0] === ">>" ? fs.appendFileSync(p, txt) : fs.writeFileSync(p, txt);
    return [];
  }
  return data || [];
}
function termPack(ctx, out) {
  if (out.length > TERM_MAX_LINES) out = [...out.slice(0, TERM_MAX_LINES), `… (تم اقتصاص ${out.length - TERM_MAX_LINES} سطر)`];
  return { output: out, cwd: vpath(ctx) };
}
async function termExecute(line, key) {
  const ctx = getCtx(key), out = [];
  line = (line || "").trim();
  if (!line) return termPack(ctx, out);
  ctx.history = [...ctx.history, line].slice(-200);
  try {
    const seqs = []; let cur = [], conn = ";";
    for (const t of tokenize(line)) {
      if (t.op && (t.v === "&&" || t.v === ";")) { seqs.push([conn, cur]); cur = []; conn = t.v; }
      else cur.push(t);
    }
    seqs.push([conn, cur]);
    let ok = true;
    for (const [c, tk] of seqs) {
      if (!tk.length || (c === "&&" && !ok)) continue;
      try { for (const l of await runPipeline(ctx, tk)) out.push(l); ok = ctx.ok; }
      catch (e) { out.push(errMsg(e)); ok = false; }
    }
  } catch (e) { out.push(errMsg(e)); }
  return termPack(ctx, out);
}
const LEGACY = new Set(["status()", "status", "time()", "time", "files()", "files", "people()", "people", "tasks()", "tasks", "logs()", "logs", "clear()", "exit()"]);
// ================= end terminal engine =================

// الأوامر القديمة بصيغة function() (status() / people() ...)
function legacyTerminal(raw) {
  const command = raw.toLowerCase();

  let output;
  const count = table => db.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n;

  // Simple function-style commands. No arbitrary server-side code execution.
  switch (command) {
    case "help()":
    case "help":
    case "?":
      output = [
        "استخدم أوامر بسيطة بهذا الشكل:",
        "status()   حالة النظام",
        "time()     الوقت",
        "files()    الملفات",
        "people()   عدد الأشخاص",
        "tasks()    ملخص المهام",
        "logs()     آخر السجلات",
        "clear()    مسح الشاشة",
        "exit()     الرجوع",
        "",
        "مثال:",
        "function(value){",
        "  if (value === \"okay\"){",
        "    return \"ok\";",
        "  }",
        "}"
      ];
      break;

    case "status()":
    case "status":
      output = ["LOCAL NODE: ONLINE", `HOST: ${os.hostname()}`, `NODE: ${process.version}`];
      break;

    case "time()":
    case "time":
      output = [new Date().toLocaleString("ar-EG")];
      break;

    case "files()":
    case "files":
      output = fs.readdirSync(BASE)
        .filter(x => !x.startsWith("."))
        .slice(0, 60);
      break;

    case "people()":
    case "people":
      output = [`PEOPLE: ${count("people")}`];
      break;

    case "tasks()":
    case "tasks":
      output = db.prepare("SELECT status,COUNT(*) n FROM tasks GROUP BY status")
        .all()
        .map(x => `${String(x.status).toUpperCase()}: ${x.n}`);
      break;

    case "logs()":
    case "logs":
      output = db.prepare("SELECT action,detail,created_at FROM logs ORDER BY id DESC LIMIT 8")
        .all()
        .map(x => `${x.created_at} | ${x.action} | ${x.detail}`);
      break;

    case "clear()":
    case "clear":
      output = ["__CLEAR__"];
      break;

    case "exit()":
    case "exit":
      output = ["__EXIT__"];
      break;

    default:
      // Educational example syntax:
      if (/^function\s*\(\s*value\s*\)\s*\{[\s\S]*value\s*===\s*["']okay["'][\s\S]*return\s*["']ok["'][\s\S]*\}$/i.test(raw)) {
        output = ["ok"];
      } else {
        output = ["أمر غير معروف. اكتب help() لعرض الأوامر."];
      }
  }

  return output;
}

app.post("/api/terminal", requireAuth, async (req, res) => {
  let raw = String(req.body.command || "").trim();
  const lower = raw.toLowerCase();
  if (lower === "help()" || lower === "?") raw = "help";
  const key = parseCookies(req).deep_dibo_session;
  let result;
  try {
    if (LEGACY.has(raw.toLowerCase()) || /^function\s*\(/i.test(raw) || /^[a-z_]+\(\s*\)$/i.test(raw)) {
      result = { output: legacyTerminal(raw), cwd: vpath(getCtx(key)) };
    } else {
      result = await termExecute(raw, key);
    }
  } catch (e) {
    console.error(e);
    result = { output: ["خطأ داخلي في الطرفية"] };
  }
  logAction("TERMINAL", (raw || "EMPTY").slice(0, 500));
  res.json(result);
});

// ================= مشاركة الملفات السريعة (/share) =================
require("./share")({
  app, requireAuth, logAction, baseDir: BASE, pages,
  getPorts: () => PORTS,
});

// ================= IDE + إعدادات التحكم الكامل في المشروع =================
require("./ide")({
  app, requireAuth, logAction,
  root: TERM_ROOT, baseDir: BASE, templateDir: TEMPLATE_DIR, pages,
  getPorts: () => PORTS, getHost: () => HOST,
  adminPassIsDefault: () => ADMIN_PASS === "admin123",
});

app.use((err, _req, res, _next) => {
  console.error(err);
  if (err.code === "LIMIT_FILE_SIZE") return res.status(413).json({ error: "حجم الصورة أكبر من 8MB" });
  res.status(500).json({ error: "حدث خطأ داخلي في الخادم" });
});

app.post("/api/nmap", requireAuth, (req, res) => {
  const {
    target,
    scanType = "-sT",
    ports = "22,80,443",
    service = false,
    os = false,
    verbose = false,
    reason = false
  } = req.body || {};

  const safeTarget = String(target || "").trim();

  if (!safeTarget) {
    return res.status(400).json({
      success: false,
      error: "Target is required"
    });
  }

  // Localhost and private IPv4 networks only
  const privateTarget =
    safeTarget === "localhost" ||
    safeTarget === "127.0.0.1" ||
    /^10\./.test(safeTarget) ||
    /^192\.168\./.test(safeTarget) ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(safeTarget);

  if (!privateTarget) {
    return res.status(403).json({
      success: false,
      error: "Only localhost/private network targets are allowed."
    });
  }

  const allowedScanTypes = [
    "-sT",
    "-sS",
    "-sU",
    "-sn",
    "-sV"
  ];

  if (!allowedScanTypes.includes(scanType)) {
    return res.status(400).json({
      success: false,
      error: "Invalid scan type"
    });
  }

  const safePorts = String(ports).trim();

  if (!/^[0-9,-]+$/.test(safePorts)) {
    return res.status(400).json({
      success: false,
      error: "Invalid ports"
    });
  }

  const args = [scanType];

  if (scanType !== "-sn") {
    args.push("-p", safePorts);
  }

  if (service && scanType !== "-sn") {
    args.push("-sV");
  }

  if (os && scanType !== "-sn") {
    args.push("-O");
  }

  if (verbose) {
    args.push("-v");
  }

  if (reason) {
    args.push("--reason");
  }

  args.push(safeTarget);

  // Nmap executable
  const nmapExecutable =
    process.platform === "win32"
      ? "C:\\Program Files (x86)\\Nmap\\nmap.exe"
      : "nmap";

  console.log("[NMAP]", nmapExecutable);
  console.log("[NMAP ARGS]", args.join(" "));

  execFile(
    nmapExecutable,
    args,
    {
      windowsHide: true,
      timeout: 120000,
      maxBuffer: 10 * 1024 * 1024
    },
    (error, stdout, stderr) => {
      if (error) {
        console.error(
          "[NMAP ERROR]",
          stderr || error.message
        );

        return res.status(500).json({
          success: false,
          error: stderr || error.message,
          output: stdout || ""
        });
      }

      logAction(
        "NMAP_SCAN",
        `${safeTarget} | ${args.join(" ")}`
      );

      res.json({
        success: true,
        target: safeTarget,
        output: stdout
      });
    }
  );
});

// تلقائي: السيرفر يفتح على الشبكة المحلية كلها (0.0.0.0). لو عايزه محلي بس:  HOST=127.0.0.1
const HOST = process.env.HOST || "0.0.0.0";
// لينكين على نفس الجهاز والشبكة:  PORTS=5000,6000 لتغييرهم
const PORTS = [...new Set(
  (process.env.PORTS || `${PORT},${PORT + 1}`)
    .split(",").map(x => Number(x.trim())).filter(n => Number.isInteger(n) && n > 0 && n < 65536)
)];

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces()))
    for (const i of list || [])
      if (i.family === "IPv4" && !i.internal) out.push(i.address);
  return out;
}

const servers = [];
for (const p of PORTS) {
  const srv = app.listen(p, HOST, () => {
    console.log("===================================");
    console.log(`DEEP DIBO OS // port ${p}`);
    console.log(`Local:    http://localhost:${p}`);
    if (HOST === "0.0.0.0" || HOST === "::") for (const ip of lanAddresses()) console.log(`Network:  http://${ip}:${p}`);
    console.log("===================================");
  });
  srv.on("error", e => console.error(e.code === "EADDRINUSE" ? `البورت ${p} مشغول بالفعل` : e.message));
  servers.push(srv);
}

function shutdown() {
  let left = servers.length;
  const finish = () => { try { db.close(); } catch { } process.exit(0); };
  if (!left) return finish();
  for (const s of servers) s.close(() => { if (--left === 0) finish(); });
  setTimeout(finish, 3000).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

// Security headers
app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';"
    );
    next();
});

// ===============================
// CONFIG
// ===============================

const SALT_SIZE = 16;
const IV_SIZE = 12;
const KEY_SIZE = 32;
const TAG_SIZE = 16;

const SCRYPT_OPTIONS = {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024
};

// ===============================
// KEY DERIVATION
// ===============================

function deriveKey(password, salt) {
    return new Promise((resolve, reject) => {
        crypto.scrypt(
            password,
            salt,
            KEY_SIZE,
            SCRYPT_OPTIONS,
            (err, key) => {
                if (err) reject(err);
                else resolve(key);
            }
        );
    });
}

// ===============================
// ENCRYPT
// ===============================

app.post("/encrypt", async (req, res) => {
    try {
        const { text, password } = req.body;

        if (
            typeof text !== "string" ||
            typeof password !== "string"
        ) {
            return res.status(400).json({
                error: "Invalid input"
            });
        }

        if (!text || !password) {
            return res.status(400).json({
                error: "Text and password are required"
            });
        }

        const salt = crypto.randomBytes(SALT_SIZE);
        const iv = crypto.randomBytes(IV_SIZE);

        const key = await deriveKey(password, salt);

        const cipher = crypto.createCipheriv(
            "aes-256-gcm",
            key,
            iv
        );

        const encrypted = Buffer.concat([
            cipher.update(
                Buffer.from(text, "utf8")
            ),
            cipher.final()
        ]);

        const tag = cipher.getAuthTag();

        // Format:
        // DEEP1.SALT.IV.TAG.DATA
        const result = [
            "DEEP1",
            salt.toString("base64"),
            iv.toString("base64"),
            tag.toString("base64"),
            encrypted.toString("base64")
        ].join(".");

        key.fill(0);

        res.json({
            success: true,
            result
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            error: "Encryption failed"
        });
    }
});

// ===============================
// DECRYPT
// ===============================

app.post("/decrypt", async (req, res) => {
    let key = null;

    try {
        const { encrypted, password } = req.body;

        if (
            typeof encrypted !== "string" ||
            typeof password !== "string"
        ) {
            return res.status(400).json({
                error: "Invalid input"
            });
        }

        const parts = encrypted.split(".");

        if (parts.length !== 5 || parts[0] !== "DEEP1") {
            return res.status(400).json({
                error: "Invalid encrypted format"
            });
        }

        const salt = Buffer.from(parts[1], "base64");
        const iv = Buffer.from(parts[2], "base64");
        const tag = Buffer.from(parts[3], "base64");
        const data = Buffer.from(parts[4], "base64");

        if (
            salt.length !== SALT_SIZE ||
            iv.length !== IV_SIZE ||
            tag.length !== TAG_SIZE
        ) {
            return res.status(400).json({
                error: "Invalid encryption parameters"
            });
        }

        key = await deriveKey(password, salt);

        const decipher = crypto.createDecipheriv(
            "aes-256-gcm",
            key,
            iv
        );

        decipher.setAuthTag(tag);

        const decrypted = Buffer.concat([
            decipher.update(data),
            decipher.final()
        ]);

        res.json({
            success: true,
            result: decrypted.toString("utf8")
        });

    } catch (error) {

        res.status(400).json({
            error: "Invalid password or corrupted data"
        });

    } finally {

        if (key) {
            key.fill(0);
        }
    }
});