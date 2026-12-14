let state = {
  data: { people: [], tasks: [], notes: [], logs: [] },
  taskSignature: "",
};
const $ = (id) => document.getElementById(id);
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

async function api(url, options = {}) {
  const r = await fetch(url, { credentials: "same-origin", ...options });
  let d = {};
  try {
    d = await r.json();
  } catch {}
  if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
  return d;
}
function toast(message, type = "ok") {
  const box = $("toast");
  if (!box) {
    alert(message);
    return;
  }
  box.textContent = message;
  box.className = `toast show ${type}`;
  clearTimeout(window.__toast);
  window.__toast = setTimeout(() => (box.className = "toast"), 3200);
}
function fmtDate(v) {
  if (!v) return "";
  const d = new Date(v);
  return Number.isNaN(d.getTime())
    ? esc(v)
    : d.toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" });
}

async function load(silent = false) {
  try {
    const d = await api("/api/data");
    state.data = d;
    render();
  } catch (e) {
    if (!silent) toast(e.message, "error");
  }
}
function render() {
  const d = state.data;
  if ($("peopleN")) $("peopleN").textContent = d.people.length;
  if ($("tasksN")) $("tasksN").textContent = d.tasks.length;
  if ($("doneN"))
    $("doneN").textContent = d.tasks.filter((x) => x.status === "done").length;
  if ($("failN"))
    $("failN").textContent = d.tasks.filter(
      (x) => x.status === "failed",
    ).length;
  if ($("dashRows"))
    $("dashRows").innerHTML =
      `<div class="row"><span>الخادم المحلي</span><b class="ok-text">ONLINE</b></div><div class="row"><span>المهام النشطة</span><b>${d.tasks.filter((x) => x.status === "pending").length}</b></div><div class="row"><span>آخر تحديث</span><b>${new Date().toLocaleTimeString("ar-EG")}</b></div>`;
  if ($("peopleGrid")) renderPeople();
  if ($("taskList")) renderTasks();
  if ($("assetList"))
    $("assetList").innerHTML =
      d.people
        .map(
          (p) =>
            `<div class="row reveal"><div><b>${esc(p.name)}</b><small class="muted">${esc(p.email || "لا يوجد بريد")}</small></div><span>▣ ${esc(p.device || "غير محدد")}</span></div>`,
        )
        .join("") || empty("لا توجد أصول مسجلة.");
  if ($("analysisList"))
    $("analysisList").innerHTML =
      d.people
        .map(
          (p) =>
            `<div class="row reveal"><div><b>${esc(p.name)}</b><small class="muted">التقدم ${p.progress}%</small></div><span>${esc(p.analysis || "لا توجد ملاحظات")}</span></div>`,
        )
        .join("") || empty("لا توجد بيانات للتحليل.");
  if ($("notesList"))
    $("notesList").innerHTML =
      d.notes
        .map(
          (n) =>
            `<article class="note reveal"><div class="note-head"><div><h3>${esc(n.title)}</h3><small class="muted">${fmtDate(n.created_at)}</small></div><button class="icon-btn danger" onclick="delNote(${n.id})" title="حذف">×</button></div><p>${esc(n.body).replace(/\n/g, "<br>")}</p></article>`,
        )
        .join("") || empty("لا توجد مذكرات.");
  if ($("logList"))
    $("logList").innerHTML =
      d.logs
        .map(
          (x) =>
            `<div class="row log-row reveal"><span class="log-action">${esc(x.action)}</span><span>${esc(x.detail)}</span><small class="muted">${fmtDate(x.created_at)}</small></div>`,
        )
        .join("") || empty("السجل فارغ.");
  updateSidebarCounts();
}
function empty(text) {
  return `<div class="empty">◈ ${esc(text)}</div>`;
}
function updateSidebarCounts() {
  const d = state.data;
  const map = {
    people: d.people.length,
    tasks: d.tasks.filter((x) => x.status === "pending").length,
    logs: d.logs.length,
  };
  Object.entries(map).forEach(([k, v]) => {
    const el = $(`side-${k}`);
    if (el) el.textContent = v;
  });
}
function renderPeople() {
  const q = ($("search")?.value || "").trim().toLowerCase();
  const list = state.data.people.filter((p) =>
    `${p.name} ${p.email} ${p.phone} ${p.device}`.toLowerCase().includes(q),
  );
  $("peopleGrid").innerHTML =
    list
      .map((p) => {
        const avatar = p.image
          ? `/static/uploads/${encodeURIComponent(p.image)}`
          : `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80'%3E%3Crect width='100%25' height='100%25' rx='18' fill='%23131d28'/%3E%3Ctext x='50%25' y='58%25' text-anchor='middle' fill='%23ffd34d' font-size='34' font-family='Arial'%3E${encodeURIComponent((p.name || "?").trim()[0] || "?")}%3C/text%3E%3C/svg%3E`;
        return `<article class="person reveal"><div class="person-head"><img class="avatar" src="${avatar}" alt=""><div><h3>${esc(p.name)}</h3><div class="muted">${esc(p.email || "لا يوجد بريد")}</div></div><span class="record-id">#${p.id}</span></div><div class="bar"><i style="width:${Math.max(0, Math.min(100, p.progress))}%"></i></div><div class="person-meta"><span>التقدم ${p.progress}%</span><span>${esc(p.device || "لا يوجد جهاز")}</span></div><div class="actions"><button onclick="viewPerson(${p.id})">عرض</button><button class="secondary" onclick="editPerson(${p.id})">تعديل</button><button class="del" onclick="delPerson(${p.id})">حذف</button></div></article>`;
      })
      .join("") || empty("لا توجد نتائج مطابقة.");
}
function viewPerson(id) {
  const p = state.data.people.find((x) => x.id === id);
  if (!p) return;
  toast(`ملف #${p.id}: ${p.name}`, "ok");
}
function openPerson() {
  const m = $("personModal");
  if (!m) return;
  $("personForm")?.reset();
  m.classList.remove("hidden");
  requestAnimationFrame(() => m.classList.add("modal-open"));
  $("personForm")?.querySelector("[name=name]")?.focus();
}
function closeModal() {
  const m = $("personModal");
  if (!m) return;
  m.classList.remove("modal-open");
  setTimeout(() => m.classList.add("hidden"), 180);
}
if ($("personModal"))
  $("personModal").addEventListener("click", (e) => {
    if (e.target.id === "personModal") closeModal();
  });
if ($("personForm"))
  $("personForm").onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button[type=submit],button.primary");
    try {
      btn?.setAttribute("disabled", "disabled");
      await api("/api/people", {
        method: "POST",
        body: new FormData(e.target),
      });
      closeModal();
      toast("تمت إضافة الشخص بنجاح");
      await load();
    } catch (x) {
      toast(x.message, "error");
    } finally {
      btn?.removeAttribute("disabled");
    }
  };
if ($("search")) $("search").oninput = renderPeople;
async function delPerson(id) {
  if (!confirm("هل تريد حذف هذا الشخص؟")) return;
  try {
    await api("/api/people/" + id, { method: "DELETE" });
    toast("تم حذف السجل");
    await load();
  } catch (e) {
    toast(e.message, "error");
  }
}
function editPerson(id) {
  const p = state.data.people.find((x) => x.id === id);
  if (!p) return;
  const name = prompt("الاسم", p.name);
  if (name === null) return;
  const progress = prompt("نسبة التقدم 0-100", p.progress);
  if (progress === null) return;
  const payload = {
    name,
    email: p.email || "",
    phone: p.phone || "",
    device: p.device || "",
    analysis: p.analysis || "",
    location: p.location || "",
    progress: Number(progress),
  };
  api("/api/people/" + id, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  })
    .then(() => {
      toast("تم تحديث الملف");
      load();
    })
    .catch((e) => toast(e.message, "error"));
}
function renderTasks() {
  const sel = $("taskPerson");
  if (sel) {
    sel.innerHTML = state.data.people
      .map((p) => `<option value="${p.id}">${esc(p.name)}</option>`)
      .join("");
    if (!state.data.people.length)
      sel.innerHTML = '<option value="">أضف شخصًا أولًا</option>';
  }
  $("taskList").innerHTML =
    state.data.tasks
      .map((t) => {
        const rem =
          t.status === "pending"
            ? Math.max(0, new Date(t.deadline).getTime() - Date.now())
            : 0;
        const m = Math.floor(rem / 60000),
          s = Math.floor(rem / 1000) % 60;
        const timer =
          t.status === "pending"
            ? `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
            : t.status === "failed"
              ? `فشلت المهمة رقم ${t.id}`
              : "تمت المهمة";
        return `<article class="task ${t.status} reveal"><div class="task-top"><div><b>مهمة رقم ${t.id}</b><h3>${esc(t.title)}</h3></div><span class="status ${t.status}">${t.status === "pending" ? "قيد التنفيذ" : t.status === "done" ? "مكتملة" : "فاشلة"}</span></div><p class="muted">الشخص: ${esc(t.person_name)} • المدة: ${t.duration} دقيقة</p><div class="timer">${timer}</div><div class="actions">${t.status === "pending" ? `<button onclick="doneTask(${t.id})">✓ إنهاء المهمة</button>` : ""}<button class="del" onclick="delTask(${t.id})">حذف</button></div></article>`;
      })
      .join("") || empty("لا توجد مهام حتى الآن.");
}
async function addTask() {
  if (!$("taskPerson")?.value) {
    toast("أضف شخصًا أولًا", "error");
    return;
  }
  try {
    await api("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        person_id: +$("taskPerson").value,
        title: $("taskTitle").value,
        duration: +$("taskDuration").value,
      }),
    });
    $("taskTitle").value = "";
    $("taskDuration").value = "";
    toast("تم إنشاء المهمة");
    await load();
  } catch (e) {
    toast(e.message, "error");
  }
}
async function doneTask(id) {
  try {
    await api("/api/tasks/" + id + "/done", { method: "POST" });
    toast(`تم إنهاء المهمة رقم ${id}`);
    await load();
  } catch (e) {
    toast(e.message, "error");
  }
}
async function delTask(id) {
  if (!confirm("حذف المهمة؟")) return;
  try {
    await api("/api/tasks/" + id, { method: "DELETE" });
    toast("تم حذف المهمة");
    await load();
  } catch (e) {
    toast(e.message, "error");
  }
}
async function addNote() {
  try {
    await api("/api/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: $("noteTitle").value,
        body: $("noteBody").value,
      }),
    });
    $("noteTitle").value = "";
    $("noteBody").value = "";
    toast("تم حفظ المذكرة");
    await load();
  } catch (e) {
    toast(e.message, "error");
  }
}
async function delNote(id) {
  if (!confirm("حذف المذكرة؟")) return;
  try {
    await api("/api/notes/" + id, { method: "DELETE" });
    toast("تم حذف المذكرة");
    await load();
  } catch (e) {
    toast(e.message, "error");
  }
}
if ($("logout"))
  $("logout").onclick = async () => {
    try {
      await api("/api/logout", { method: "POST" });
      location = "/";
    } catch (e) {
      toast(e.message, "error");
    }
  };

document.querySelectorAll("button").forEach((btn) =>
  btn.addEventListener("click", () => {
    btn.classList.remove("pulse");
    void btn.offsetWidth;
    btn.classList.add("pulse");
  }),
);
load();
setInterval(async () => {
  try {
    const d = await api("/api/tasks/check");
    if (d.failed?.length) {
      toast("🔴 فشلت المهمة رقم " + d.failed.join(" و "), "error");
      await load(true);
    } else if (state.data.tasks.some((x) => x.status === "pending"))
      await load(true);
  } catch {}
}, 2500);

setInterval(() => load(true), 7000);

document.querySelectorAll(".os-unified-nav .nav").forEach((n) => {
  if (n.getAttribute("href") === location.pathname) n.classList.add("active");
});

/* ===== Node.js OS layer ===== */
(() => {
  const path = location.pathname.replace(/^\//, "") || "home";
  document.querySelectorAll(".nav[href]").forEach((link) => {
    const href = link.getAttribute("href") || "";
    const target = href.replace(/^\//, "") || "home";
    if (target === path) link.classList.add("active");
  });

  const savedTheme = localStorage.getItem("deep-os-theme");
  if (savedTheme) document.documentElement.dataset.theme = savedTheme;

  document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next =
        document.documentElement.dataset.theme === "light" ? "dark" : "light";
      document.documentElement.dataset.theme = next;
      localStorage.setItem("deep-os-theme", next);
    });
  });
})();