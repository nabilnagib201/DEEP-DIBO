(() => {
  "use strict";

  const STORE_KEY = "deep-dibo-ai-state-v1";
  const DEFAULTS = {
    ollamaUrl: "http://127.0.0.1:11434",
    model: "",
    embeddingModel: "",
    projectAware: true,
    theme: "dark",
    notifications: false,
    memories: [],
    documents: [], // meta only: {name,type,size,chunkCount,embedded,addedAt} — chunk text/vectors live in IndexedDB
    messages: [],
    terminalHistory: [],
  };
  const AGENTS = [
    { id: "research", name: "باحث", icon: "⌕", instruction: "حلل الطلب بعمق، استخرج الحقائق والافتراضات، واقترح مصادر أو خطوات تحقق." },
    { id: "analyst", name: "محلل", icon: "◈", instruction: "حلل الطلب منطقياً، اذكر المخاطر والبدائل، وقدم استنتاجاً موجزاً." },
    { id: "writer", name: "منسق", icon: "✦", instruction: "ادمج التحليلات السابقة في إجابة عربية واضحة وعملية ومنظمة." },
  ];
  const css = `
    .ai-shell{max-width:1500px;margin:0 auto;padding:0 0 48px}
    .ai-head{display:flex;align-items:center;justify-content:space-between;gap:16px;margin:20px 0}
    .ai-head h1{font-size:clamp(24px,3vw,36px);margin:0}.ai-head p{color:var(--muted);margin:5px 0}
    .ai-status{display:flex;align-items:center;gap:8px;color:var(--muted);font-size:13px}
    .ai-dot{width:9px;height:9px;border-radius:50%;background:#e87882;box-shadow:0 0 14px currentColor}
    .ai-dot.online{background:#76c7a0}
    .ai-tabs{display:flex;gap:7px;flex-wrap:wrap;margin:18px 0}
    .ai-tab,.ai-btn{border:1px solid var(--line-strong);background:var(--panel-2);color:var(--text);border-radius:10px;padding:9px 14px;cursor:pointer;transition:.2s}
    .ai-tab:hover,.ai-btn:hover{border-color:var(--accent);transform:translateY(-1px)}.ai-tab.active,.ai-btn.primary{background:var(--accent);color:#08111a;border-color:var(--accent);font-weight:800}
    .ai-grid{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:14px}
    .ai-card{grid-column:span 12;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:18px;box-shadow:var(--shadow);min-width:0}
    .ai-card h2,.ai-card h3{margin:0 0 12px}.ai-card p{color:var(--muted)}
    .ai-stat{grid-column:span 3}.ai-stat strong{display:block;font:700 30px "JetBrains Mono",monospace;color:var(--accent);margin-top:8px}
    .ai-two{grid-column:span 6}.ai-three{grid-column:span 4}
    .ai-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 0;border-bottom:1px solid var(--line)}
    .ai-row:last-child{border-bottom:0}.ai-muted{color:var(--muted);font-size:13px}.ai-stack{display:grid;gap:10px}
    .ai-chat{height:min(54vh,560px);min-height:280px;overflow:auto;display:flex;flex-direction:column;gap:12px;padding:14px;background:var(--bg-soft);border:1px solid var(--line);border-radius:12px}
    .ai-bubble{max-width:min(90%,850px);white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.85;padding:12px 15px;border-radius:14px;background:var(--panel-2);align-self:flex-start}
    .ai-bubble.user{align-self:flex-end;background:rgba(117,185,230,.16);border:1px solid rgba(117,185,230,.2)}
    .ai-bubble.error{border:1px solid rgba(232,120,130,.45);color:#ffc2c7}
    .ai-compose{display:flex;gap:8px;margin-top:12px}.ai-compose textarea{flex:1;min-height:52px;max-height:180px;resize:vertical}
    .ai-input,.ai-select,.ai-textarea{background:var(--bg-soft);color:var(--text);border:1px solid var(--line-strong);border-radius:10px;padding:10px 12px;width:100%}
    .ai-label{display:grid;gap:6px;color:var(--muted);font-size:13px}.ai-inline{display:flex;gap:8px;align-items:center}
    .ai-files{display:grid;gap:8px}.ai-file{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px;border:1px solid var(--line);border-radius:10px}
    .ai-progress{height:7px;border-radius:9px;background:var(--panel-3);overflow:hidden}.ai-progress i{display:block;height:100%;background:var(--accent);transition:width .3s}
    .ai-chart{display:flex;align-items:end;gap:8px;height:150px;padding:12px 4px 0;border-bottom:1px solid var(--line)}
    .ai-bar{flex:1;min-width:12px;background:linear-gradient(180deg,var(--accent),rgba(117,185,230,.22));border-radius:6px 6px 0 0;position:relative}
    .ai-bar span{position:absolute;bottom:-22px;left:50%;transform:translateX(-50%);font-size:10px;color:var(--muted)}
    .ai-terminal{height:260px;overflow:auto;background:#05090e;border:1px solid var(--line);padding:12px;border-radius:10px;font:13px/1.7 "JetBrains Mono",monospace;white-space:pre-wrap}
    .ai-terminal .out{color:#a9d9bd}.ai-terminal .err{color:#f39ba3}
    .ai-toast{position:fixed;z-index:9999;bottom:20px;left:20px;max-width:min(420px,90vw);padding:12px 16px;border-radius:10px;background:var(--panel-3);border:1px solid var(--line-strong);color:var(--text);box-shadow:var(--shadow)}
    .ai-toast.bad{border-color:var(--red)}.ai-toast.good{border-color:var(--green)}
    .ai-pill{display:inline-flex;padding:3px 9px;border:1px solid var(--line);border-radius:30px;color:var(--muted);font-size:12px}
    .ai-empty{text-align:center;color:var(--muted);padding:24px}
    .ai-memory{white-space:pre-wrap;max-height:180px;overflow:auto;padding:10px;border-radius:9px;background:var(--bg-soft)}
    .ai-safe{border-inline-start:3px solid var(--gold);padding:9px 12px;background:rgba(216,189,114,.08);color:var(--muted);font-size:13px}
    [data-ai-theme="light"]{--bg:#eef3f7;--bg-soft:#f7fafc;--panel:#fff;--panel-2:#f1f6fa;--panel-3:#e5eef5;--text:#1b2b39;--muted:#657889;--line:rgba(44,75,99,.14);--line-strong:rgba(44,75,99,.25);--shadow:0 15px 40px rgba(23,52,74,.08)}
    @media(max-width:900px){.ai-stat{grid-column:span 6}.ai-two,.ai-three{grid-column:span 12}.ai-shell{padding-inline:10px}}
    @media(max-width:520px){.ai-stat{grid-column:span 6}.ai-head{align-items:flex-start;flex-direction:column}.ai-compose{flex-wrap:wrap}.ai-compose button{flex:1}}
  `;

  const readState = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
      return { ...DEFAULTS, ...saved };
    } catch {
      return { ...DEFAULTS };
    }
  };
  let state = readState();
  let activeTab = "overview";
  let modelList = [];
  let isBusy = false;
  let connectionPromise = null;
  let toastTimer;
  let folderHandles = new Map();
  const root = document.querySelector("main.main") || document.querySelector("main");
  if (!root) return;

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (error) {
      toast(`تعذر حفظ البيانات محلياً: ${error.message}`, "bad");
    }
  }
  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[ch]);
  }
  function toast(message, kind = "good") {
    let box = document.querySelector(".ai-toast");
    if (!box) {
      box = document.createElement("div");
      box.className = "ai-toast";
      box.setAttribute("role", "status");
      document.body.appendChild(box);
    }
    box.textContent = message;
    box.className = `ai-toast ${kind}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => box.remove(), 4200);
  }
  function applyTheme() {
    document.documentElement.dataset.aiTheme = state.theme === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = state.theme === "light" ? "light" : "";
  }
  function modelOptions() {
    const options = modelList.map(name => `<option value="${esc(name)}" ${name === state.model ? "selected" : ""}>${esc(name)}</option>`).join("");
    return `<option value="">${modelList.length ? "اختر نموذجاً" : "اتصل بـ Ollama لتحميل النماذج"}</option>${options}`;
  }
  function embeddingOptions() {
    const options = modelList.map(name => `<option value="${esc(name)}" ${name === state.embeddingModel ? "selected" : ""}>${esc(name)}</option>`).join("");
    return `<option value="">تعطيل (بحث بالكلمات فقط)</option>${options}`;
  }
  function shell() {
    root.innerHTML = `
      <div class="ai-shell">
        <header class="ai-head">
          <div><div class="eyebrow">DEEP DIBO // PRIVATE AI</div><h1>مركز الذكاء الاصطناعي المحلي</h1><p>مساعد محلي للملفات والمعرفة والمهام — بياناتك تبقى على جهازك.</p></div>
          <div class="ai-status"><i class="ai-dot" id="ollama-dot"></i><span id="ollama-status">جارٍ التحقق من Ollama…</span></div>
        </header>
        <nav class="ai-tabs" aria-label="أقسام المساعد">
          ${[
            ["overview", "▦ نظرة عامة"], ["chat", "✦ الدردشة"], ["files", "▤ RAG والملفات"],
            ["terminal", "⌘ الطرفية الذكية"], ["agents", "◈ الوكلاء"], ["memory", "◉ الذاكرة"],
            ["settings", "⚙ الإعدادات"],
          ].map(([id, title]) => `<button class="ai-tab ${activeTab === id ? "active" : ""}" data-tab="${id}">${title}</button>`).join("")}
        </nav>
        <div id="ai-view"></div>
      </div>`;
    root.querySelectorAll("[data-tab]").forEach(button => button.addEventListener("click", () => {
      activeTab = button.dataset.tab;
      render();
    }));
    render();
  }
  function render() {
    applyTheme();
    root.querySelectorAll("[data-tab]").forEach(button => button.classList.toggle("active", button.dataset.tab === activeTab));
    const view = document.getElementById("ai-view");
    if (!view) return;
    const pages = {
      overview: renderOverview,
      chat: renderChat,
      files: renderFiles,
      terminal: renderTerminal,
      agents: renderAgents,
      memory: renderMemory,
      settings: renderSettings,
    };
    view.innerHTML = (pages[activeTab] || renderOverview)();
    bindView();
    setStatus(modelList.length > 0, modelList.length ? `Ollama متصل • ${modelList.length} نموذج` : "جارٍ التحقق من Ollama…");
  }
  function renderOverview() {
    const dayCount = state.messages.filter(item => Date.now() - item.time < 86400000).length;
    const counts = Array.from({ length: 7 }, (_, index) => {
      const day = new Date();
      day.setHours(0, 0, 0, 0);
      day.setDate(day.getDate() - (6 - index));
      return state.messages.filter(item => new Date(item.time).toDateString() === day.toDateString()).length;
    });
    const peak = Math.max(1, ...counts);
    return `<div class="ai-grid">
      <article class="ai-card ai-stat"><span class="ai-muted">النماذج المتاحة</span><strong id="ai-model-count">${modelList.length}</strong><small class="ai-muted" id="ai-active-model">${esc(state.model || "لم يتم العثور على نموذج")}</small></article>
      <article class="ai-card ai-stat"><span class="ai-muted">ملفات قاعدة المعرفة</span><strong>${state.documents.length}</strong><small class="ai-muted">محفوظة محلياً (IndexedDB)</small></article>
      <article class="ai-card ai-stat"><span class="ai-muted">رسائل اليوم</span><strong>${dayCount}</strong><small class="ai-muted">سجل محادثاتك المحلية</small></article>
      <article class="ai-card ai-stat"><span class="ai-muted">ذكريات محفوظة</span><strong>${state.memories.length}</strong><small class="ai-muted">يمكن حذفها في أي وقت</small></article>
      <article class="ai-card ai-two"><h2>نشاط المحادثات — آخر 7 أيام</h2><div class="ai-chart">${counts.map((n, i) => `<div class="ai-bar" style="height:${Math.max(5, n / peak * 100)}%"><span>${new Date(Date.now() - (6 - i) * 86400000).toLocaleDateString("ar", { weekday: "short" })}</span></div>`).join("")}</div></article>
      <article class="ai-card ai-two"><h2>حالة النظام</h2>
        <div class="ai-row"><span>Ollama</span><span class="ai-pill">${modelList.length ? "متصل" : "غير متصل"}</span></div>
        <div class="ai-row"><span>النموذج النشط</span><b id="ai-overview-model">${esc(state.model || "لم يتم العثور على نموذج")}</b></div>
        <div class="ai-row"><span>قاعدة المعرفة</span><b>${state.documents.reduce((n, d) => n + (d.chunkCount || 0), 0)} مقطع</b></div>
        <div class="ai-row"><span>بحث RAG</span><span class="ai-pill">${state.embeddingModel ? "دلالي (embeddings)" : "بالكلمات"}</span></div>
        <div class="ai-row"><span>وعي المساعد بمشروع DEEP DIBO</span><span class="ai-pill">${state.projectAware !== false ? "مفعّل — يقرأ /api/data و/api/terminal" : "متوقف"}</span></div>
        <div class="ai-row"><span>التخزين</span><span class="ai-pill">LocalStorage + IndexedDB — هذا المتصفح</span></div>
      </article>
      <article class="ai-card"><h2>ابدأ بسرعة</h2><div class="ai-inline">
        <button class="ai-btn primary" data-action="go-chat">ابدأ محادثة</button><button class="ai-btn" data-action="go-files">أضف ملفات إلى RAG</button><button class="ai-btn" data-action="go-settings">إعداد Ollama</button>
      </div><p class="ai-safe">الربط مع Ollama يتم من المتصفح إلى عنوان الخدمة المحلية الذي تحدده. وعي المشروع يتم عبر نفس الخادم المحلي لـ DEEP DIBO (قراءة فقط). لم تتم إضافة أي خدمة سحابية.</p></article>
    </div>`;
  }
  function renderChat() {
    const messages = state.messages.slice(-100).map(message => `<div class="ai-bubble ${message.role === "user" ? "user" : ""}">${esc(message.text)}</div>`).join("");
    return `<div class="ai-grid"><section class="ai-card">
      <div class="ai-row"><div><h2>محادثة محلية</h2><span class="ai-muted">السياق يسترجع المقاطع ذات الصلة من ملفاتك، وبيانات مشروع DEEP DIBO الحية عند الحاجة.</span></div>
      <div class="ai-inline"><select class="ai-select" id="chat-model" aria-label="النموذج" style="min-width:190px">${modelOptions()}</select><button class="ai-btn" data-action="voice-input" title="إملاء صوتي">🎙</button><button class="ai-btn" data-action="speak-last" title="قراءة آخر رد">🔊</button></div></div>
      <div class="ai-chat" id="chat-messages">${messages || '<div class="ai-empty">ابدأ بكتابة رسالة — لا تُرسل المحادثة إلى الإنترنت.</div>'}</div>
      <form class="ai-compose" id="chat-compose"><textarea class="ai-textarea" id="chat-prompt" required placeholder="اكتب سؤالك… (Ctrl + Enter للإرسال)"></textarea><button class="ai-btn" type="submit">إرسال</button><button class="ai-btn" type="button" data-action="clear-chat">مسح المحادثة</button></form>
      <div class="ai-muted" style="margin-top:8px">الذاكرة: ${state.memories.length} • مستندات RAG: ${state.documents.length} • وعي المشروع: ${state.projectAware !== false ? "مفعّل" : "متوقف"} • لا يعمل دون تشغيل Ollama محلياً.</div>
    </section></div>`;
  }
  function renderFiles() {
    return `<div class="ai-grid">
      <section class="ai-card ai-two"><h2>إضافة ملفات إلى RAG</h2><p>تُقرأ الملفات في متصفحك وتُخزن المقاطع (ونواقل التضمين إن فُعّلت) في IndexedDB على جهازك. الأنواع المدعومة: TXT, MD, CSV, JSON, HTML وPDF.</p>
        <label class="ai-label">اختر ملفات<input class="ai-input" id="rag-files" type="file" multiple accept=".txt,.md,.csv,.json,.html,.htm,.pdf,text/plain,text/markdown,text/csv,application/json,application/pdf"></label>
        <div class="ai-inline" style="margin-top:12px"><button class="ai-btn primary" data-action="index-files">فهرسة الملفات المحددة</button><button class="ai-btn" data-action="clear-documents">حذف قاعدة المعرفة</button></div>
        <p class="ai-safe">PDF: تُستخدم مكتبة pdf.js لاستخراج النص عند توفر الاتصال بها؛ وإلا يُستخدم استخراج احتياطي بسيط قد لا يقرأ ملفات PDF الممسوحة ضوئياً أو المضغوطة بالكامل. لتفعيل البحث الدلالي (المعنى لا الكلمات فقط) اختر نموذج تضمين في الإعدادات.</p>
      </section>
      <section class="ai-card ai-two"><h2>بحث RAG محلي</h2><form class="ai-inline" id="rag-search"><input class="ai-input" id="rag-query" placeholder="ابحث في محتوى المستندات"><button class="ai-btn" type="submit">بحث</button></form><div id="rag-results" class="ai-files" style="margin-top:12px"></div></section>
      <section class="ai-card"><h2>المستندات المفهرسة (${state.documents.length})</h2><div class="ai-files">${state.documents.map((doc, index) => `<div class="ai-file"><div><b>${esc(doc.name)}</b><div class="ai-muted">${esc(doc.type)} • ${doc.chunkCount || 0} مقطع • ${doc.embedded ? "بحث دلالي" : "بحث بالكلمات"} • ${new Date(doc.addedAt).toLocaleString("ar")}</div></div><button class="ai-btn" data-remove-doc="${index}" aria-label="حذف ${esc(doc.name)}">حذف</button></div>`).join("") || '<div class="ai-empty">لا توجد ملفات مضافة بعد.</div>'}</div></section>
      <section class="ai-card"><h2>مستكشف الملفات</h2><p>يستخدم منتقي المجلدات المدمج في المتصفح. اختر مجلداً ثم أضف أي ملف مباشرة إلى RAG بضغطة زر.</p><button class="ai-btn" data-action="pick-folder">اختيار مجلد لعرض الملفات</button><div id="folder-list" class="ai-files" style="margin-top:12px"></div></section>
    </div>`;
  }
  function renderTerminal() {
    return `<div class="ai-grid"><section class="ai-card">
      <h2>الطرفية بمساعدة الذكاء الاصطناعي</h2><p>اكتب ما تريد فعله بلغة طبيعية؛ يقترح النموذج أمراً، ويمكنك مراجعته قبل إرساله للطرفية المحلية المقيدة في الخادم.</p>
      <label class="ai-label">طلبك<input class="ai-input" id="terminal-request" placeholder="مثال: اعرض حالة المهام"></label>
      <div class="ai-inline" style="margin:10px 0"><button class="ai-btn primary" data-action="suggest-command">اقترح أمراً باستخدام Ollama</button><button class="ai-btn" data-action="run-terminal">تشغيل الأمر المكتوب</button></div>
      <label class="ai-label">الأمر المراد تشغيله<textarea class="ai-textarea" id="terminal-command" rows="2" placeholder="راجعه قبل التشغيل"></textarea></label>
      <div class="ai-safe">التشغيل يستخدم واجهة /api/terminal الموجودة والمحمية بتسجيل الدخول، وليس shell جديداً. راجع الأمر ومخرجاته قبل المتابعة. (منفصل عن وعي المشروع في الدردشة، الذي يُقيَّد تلقائياً بأوامر قراءة فقط.)</div>
      <h3 style="margin-top:18px">المخرجات</h3><div class="ai-terminal" id="terminal-output">جاهز — لم يتم تشغيل أي أمر.</div>
    </section></div>`;
  }
  function renderAgents() {
    return `<div class="ai-grid"><section class="ai-card ai-two"><h2>نظام الوكلاء المتعددين</h2><p>تعاون محلي متتابع: باحث ← محلل ← منسق. كل وكيل يستخدم النموذج المحلي المحدد، ويطّلع على لمحة من بيانات مشروع DEEP DIBO الحية إن كان وعي المشروع مفعّلاً.</p>
      <label class="ai-label">المهمة<textarea class="ai-textarea" id="agent-task" rows="4" placeholder="اكتب المهمة التي تريد تحليلها"></textarea></label>
      <button class="ai-btn primary" data-action="run-agents" style="margin-top:10px">تشغيل الوكلاء</button><div id="agent-results" class="ai-stack" style="margin-top:14px"></div>
    </section><section class="ai-card ai-two"><h2>الوكلاء</h2>${AGENTS.map(agent => `<div class="ai-row"><b>${agent.icon} ${agent.name}</b><span class="ai-pill">Ollama محلي</span></div>`).join("")}<p class="ai-safe">الوكلاء أدوار استدلالية داخل نموذج واحد، وليست عمليات خلفية مستقلة.</p></section></div>`;
  }
  function renderMemory() {
    return `<div class="ai-grid"><section class="ai-card ai-two"><h2>الذاكرة المحلية</h2><p>أضف ملاحظات تختارها بنفسك ليستفيد منها المساعد في المحادثات القادمة. لا يتم حفظ رسائلك تلقائياً كذكريات.</p>
      <form id="memory-form" class="ai-stack"><input class="ai-input" id="memory-title" placeholder="عنوان الذكرى" required><textarea class="ai-textarea" id="memory-content" rows="4" placeholder="معلومة تريد تذكرها" required></textarea><button class="ai-btn primary" type="submit">حفظ على هذا الجهاز</button></form>
      </section><section class="ai-card ai-two"><h2>الذكريات (${state.memories.length})</h2><div class="ai-files">${state.memories.map((memory, index) => `<article class="ai-file"><div><b>${esc(memory.title)}</b><div class="ai-memory">${esc(memory.content)}</div><small class="ai-muted">${new Date(memory.createdAt).toLocaleString("ar")}</small></div><button class="ai-btn" data-remove-memory="${index}">حذف</button></article>`).join("") || '<div class="ai-empty">لا توجد ذكريات محفوظة.</div>'}</div>
      <button class="ai-btn" data-action="clear-memory" style="margin-top:12px">مسح جميع الذكريات</button></section></div>`;
  }
  function renderSettings() {
    return `<div class="ai-grid"><section class="ai-card ai-two"><h2>إعدادات Ollama</h2>
      <form id="settings-form" class="ai-stack">
        <label class="ai-label">عنوان Ollama المحلي<input class="ai-input" id="ollama-url" type="url" value="${esc(state.ollamaUrl)}" placeholder="http://127.0.0.1:11434" required></label>
        <label class="ai-label">نموذج الدردشة<select class="ai-select" id="settings-model">${modelOptions()}</select></label>
        <label class="ai-label">نموذج التضمين (Embeddings) للبحث الدلالي في RAG — مثل nomic-embed-text<select class="ai-select" id="settings-embedding-model">${embeddingOptions()}</select></label>
        <div class="ai-inline"><button class="ai-btn primary" type="submit">حفظ الإعدادات</button><button class="ai-btn" type="button" data-action="load-models">فحص الاتصال / تحديث النماذج</button></div>
      </form><p class="ai-safe">يحتاج المتصفح إلى السماح بالاتصال من عنوان هذه الصفحة في إعداد OLLAMA_ORIGINS. تعذر الاتصال سيظهر هنا برسالة واضحة.</p>
    </section><section class="ai-card ai-two"><h2>وعي المشروع والتخصيص</h2>
      <div class="ai-row"><span>وعي المساعد بمشروع DEEP DIBO</span><button class="ai-btn" data-action="toggle-project-aware">${state.projectAware !== false ? "إيقاف" : "تفعيل"}</button></div>
      <p class="ai-muted">عند التفعيل، يمكن للمساعد في تبويب الدردشة والوكلاء استدعاء أدوات تقرأ /api/data (الأشخاص/المهام/المذكرات/السجلات) و/api/terminal (أوامر قراءة فقط مثل ls, cat, grep, tree) من خادم DEEP DIBO نفسه ليجيب بدقة عن حالة المشروع الفعلية بدل التخمين. لا يستطيع تعديل أو حذف أي شيء.</p>
      <label class="ai-label">المظهر<select class="ai-select" id="theme-choice"><option value="dark" ${state.theme !== "light" ? "selected" : ""}>داكن</option><option value="light" ${state.theme === "light" ? "selected" : ""}>فاتح</option></select></label>
      <div class="ai-row"><span>إشعارات المتصفح</span><button class="ai-btn" data-action="notifications">${state.notifications ? "إيقاف الإشعارات" : "تفعيل الإشعارات"}</button></div>
      <div class="ai-row"><span>قراءة الردود صوتياً</span><button class="ai-btn" data-action="speak-last">قراءة آخر رد</button></div>
      <div class="ai-row"><span>مسح البيانات المحلية</span><button class="ai-btn" data-action="wipe-local">حذف جميع بيانات المساعد</button></div>
    </section></div>`;
  }

  function bindView() {
    const chatForm = document.getElementById("chat-compose");
    chatForm?.addEventListener("submit", sendChat);
    document.getElementById("chat-prompt")?.addEventListener("keydown", event => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        chatForm.requestSubmit();
      }
    });
    document.getElementById("chat-model")?.addEventListener("change", event => {
      state.model = event.target.value;
      save();
    });
    document.getElementById("memory-form")?.addEventListener("submit", event => {
      event.preventDefault();
      state.memories.unshift({
        title: document.getElementById("memory-title").value.trim(),
        content: document.getElementById("memory-content").value.trim(),
        createdAt: Date.now(),
      });
      save();
      render();
      toast("حُفظت الذكرى على هذا الجهاز.");
    });
    document.getElementById("settings-form")?.addEventListener("submit", event => {
      event.preventDefault();
      state.ollamaUrl = document.getElementById("ollama-url").value.trim().replace(/\/+$/, "");
      state.model = document.getElementById("settings-model").value;
      state.embeddingModel = document.getElementById("settings-embedding-model").value;
      save();
      checkOllama();
    });
    document.getElementById("theme-choice")?.addEventListener("change", event => {
      state.theme = event.target.value;
      save();
      applyTheme();
    });
    document.getElementById("rag-search")?.addEventListener("submit", event => {
      event.preventDefault();
      searchDocuments(document.getElementById("rag-query").value);
    });
    root.querySelectorAll("[data-action]").forEach(button => button.addEventListener("click", () => action(button.dataset.action)));
    root.querySelectorAll("[data-remove-doc]").forEach(button => button.addEventListener("click", async () => {
      const index = Number(button.dataset.removeDoc);
      const doc = state.documents[index];
      state.documents.splice(index, 1);
      save();
      render();
      if (doc) { try { await idbDeleteDoc(doc.name); } catch { } }
    }));
    root.querySelectorAll("[data-remove-memory]").forEach(button => button.addEventListener("click", () => {
      state.memories.splice(Number(button.dataset.removeMemory), 1);
      save();
      render();
    }));
  }

  async function ollama(path, body, timeoutMs = 120000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`${state.ollamaUrl.replace(/\/+$/, "")}${path}`, {
        method: body ? "POST" : "GET",
        headers: body ? { "Content-Type": "application/json" } : {},
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
        mode: "cors",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `Ollama أعاد HTTP ${response.status}`);
      return data;
    } finally {
      clearTimeout(timer);
    }
  }
  async function chatCompletion(messages, model = state.model) {
    if (!model) throw new Error("اختر نموذجاً أولاً من الإعدادات.");
    const response = await ollama("/api/chat", { model, messages, stream: false, options: { temperature: 0.4 } });
    if (!response.message?.content) throw new Error("لم يُرجع النموذج رداً. تحقق من النموذج وحالته في Ollama.");
    return response.message.content;
  }
  async function chatCompletionStream(messages, model, onDelta) {
    if (!model) throw new Error("اختر نموذجاً أولاً من الإعدادات.");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 180000);
    try {
      const response = await fetch(`${state.ollamaUrl.replace(/\/+$/, "")}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages, stream: true, options: { temperature: 0.4 } }),
        signal: controller.signal,
        mode: "cors",
      });
      if (!response.ok || !response.body) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || `Ollama أعاد HTTP ${response.status}`);
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let full = "", buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.trim()) continue;
          let obj;
          try { obj = JSON.parse(line); } catch { continue; }
          if (obj.message?.content) { full += obj.message.content; onDelta(full); }
          if (obj.done) return full;
        }
      }
      return full;
    } finally {
      clearTimeout(timer);
    }
  }
  function setStatus(online, text) {
    const dot = document.getElementById("ollama-dot");
    const label = document.getElementById("ollama-status");
    if (dot) dot.classList.toggle("online", online);
    if (label) label.textContent = text;
  }
  async function checkOllama() {
    if (connectionPromise) return connectionPromise;
    connectionPromise = (async () => {
      try {
        const data = await ollama("/api/tags", undefined, 6000);
        modelList = (data.models || []).map(item => item.name).filter(Boolean);
        if (!modelList.includes(state.model)) state.model = modelList[0] || "";
        save();
        setStatus(modelList.length > 0, modelList.length
          ? `متصل تلقائياً • ${state.model}`
          : "Ollama يعمل، لكن لا توجد نماذج مثبتة");
        syncModelControls();
        if (activeTab === "overview") {
          const count = document.getElementById("ai-model-count");
          const model = document.getElementById("ai-active-model");
          const overviewModel = document.getElementById("ai-overview-model");
          if (count) count.textContent = String(modelList.length);
          if (model) model.textContent = state.model || "لم يتم العثور على نموذج";
          if (overviewModel) overviewModel.textContent = state.model || "لم يتم العثور على نموذج";
        }
        return modelList;
      } catch (error) {
        modelList = [];
        setStatus(false, error.name === "AbortError"
          ? "Ollama لم يرد خلال 6 ثوانٍ — سيعاد الاتصال تلقائياً"
          : "تعذر الاتصال بـ Ollama — تحقق من تشغيله وإعداد OLLAMA_ORIGINS");
        syncModelControls();
        return [];
      } finally {
        connectionPromise = null;
      }
    })();
    return connectionPromise;
  }
  function syncModelControls() {
    for (const select of [document.getElementById("chat-model"), document.getElementById("settings-model")]) {
      if (!select) continue;
      select.innerHTML = modelOptions();
    }
    const embedSelect = document.getElementById("settings-embedding-model");
    if (embedSelect) embedSelect.innerHTML = embeddingOptions();
  }
  async function ensureConnectedModel() {
    if (!modelList.length || !modelList.includes(state.model)) await checkOllama();
    if (!modelList.length) {
      throw new Error("تعذر الاتصال بـ Ollama أو لا توجد نماذج مثبتة. شغّل Ollama وثبّت نموذجاً مثل llama3.2 ثم أعد المحاولة.");
    }
    if (!state.model || !modelList.includes(state.model)) {
      state.model = modelList[0];
      save();
      syncModelControls();
    }
    return state.model;
  }

  /* ===== IndexedDB: chunk + embedding storage for RAG ===== */
  const IDB_NAME = "deep-dibo-ai-db";
  const IDB_VERSION = 1;
  const IDB_STORE = "chunks";
  let dbPromise = null;
  function openDB() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) { reject(new Error("IndexedDB غير مدعوم في هذا المتصفح")); return; }
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const idb = req.result;
        if (!idb.objectStoreNames.contains(IDB_STORE)) {
          const store = idb.createObjectStore(IDB_STORE, { keyPath: "id", autoIncrement: true });
          store.createIndex("doc", "doc");
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("تعذر فتح قاعدة بيانات المتصفح"));
    });
  }
  function getDB() { return dbPromise || (dbPromise = openDB()); }
  async function idbAddChunks(docName, chunks) {
    const idb = await getDB();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, "readwrite");
      const store = tx.objectStore(IDB_STORE);
      for (const c of chunks) store.add({ doc: docName, text: c.text, embedding: c.embedding || null });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  async function idbDeleteDoc(docName) {
    const idb = await getDB();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, "readwrite");
      const index = tx.objectStore(IDB_STORE).index("doc");
      const req = index.openCursor(IDBKeyRange.only(docName));
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) { cursor.delete(); cursor.continue(); }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  async function idbAllChunks() {
    const idb = await getDB();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }
  async function idbClear() {
    const idb = await getDB();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /* ===== Embeddings (semantic RAG) ===== */
  async function embed(text) {
    if (!state.embeddingModel) return null;
    try {
      const data = await ollama("/api/embeddings", { model: state.embeddingModel, prompt: text }, 30000);
      return Array.isArray(data.embedding) ? data.embedding : null;
    } catch {
      return null;
    }
  }
  function cosine(a, b) {
    if (!a || !b || a.length !== b.length) return 0;
    let dot = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
    if (!na || !nb) return 0;
    return dot / (Math.sqrt(na) * Math.sqrt(nb));
  }

  /* ===== Project awareness: DEEP DIBO talks to its own server ===== */
  async function fetchProjectData() {
    const response = await fetch("/api/data", { credentials: "same-origin" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }
  async function fetchProjectSystem() {
    const response = await fetch("/api/system", { credentials: "same-origin" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }
  function summarizeProject(data, sys) {
    const pending = data.tasks.filter(t => t.status === "pending").length;
    const done = data.tasks.filter(t => t.status === "done").length;
    const failed = data.tasks.filter(t => t.status === "failed").length;
    const recentLogs = data.logs.slice(0, 5).map(l => `${l.created_at} | ${l.action} | ${l.detail}`).join("\n");
    return [
      `النظام: ${sys.host} • Node ${sys.node} • الوقت ${sys.time}`,
      `الأشخاص: ${data.people.length}`,
      `المهام: ${data.tasks.length} (قيد التنفيذ ${pending} • مكتملة ${done} • فاشلة ${failed})`,
      `المذكرات: ${data.notes.length}`,
      `آخر 5 سجلات:\n${recentLogs || "لا يوجد"}`,
    ].join("\n");
  }
  async function getProjectContext() {
    try {
      const [data, sys] = await Promise.all([fetchProjectData(), fetchProjectSystem()]);
      return summarizeProject(data, sys);
    } catch (error) {
      return `تعذر الاتصال ببيانات المشروع الحية الآن: ${error.message}`;
    }
  }
  const TOOLS = [
    {
      type: "function",
      function: {
        name: "get_project_data",
        description: "اجلب بيانات مشروع DEEP DIBO الحية الآن من قاعدة البيانات: الأشخاص والمهام والمذكرات وآخر السجلات.",
        parameters: { type: "object", properties: {} },
      },
    },
    {
      type: "function",
      function: {
        name: "run_terminal",
        description: "شغّل أمر قراءة فقط في طرفية مشروع DEEP DIBO لاستكشاف الملفات والكود الفعلي، مثل: ls, cat, head, tail, grep, find, tree, pwd, wc. ممنوع أي أمر يعدّل أو يحذف أو يشغّل كوداً أو يستخدم التوجيه (>) .",
        parameters: {
          type: "object",
          properties: { command: { type: "string", description: "الأمر الكامل، مثال: cat server.js أو ls static أو tree -L 2" } },
          required: ["command"],
        },
      },
    },
  ];
  const SAFE_TERMINAL_NAMES = new Set([
    "ls", "cat", "head", "tail", "wc", "pwd", "grep", "find", "tree",
    "whoami", "hostname", "uname", "date", "df", "ps", "which", "history", "help",
    "status()", "status", "time()", "time", "files()", "files",
    "people()", "people", "tasks()", "tasks", "logs()", "logs",
  ]);
  function isSafeAutoCommand(command) {
    if (!command || /[><&]/.test(command)) return false;
    const segments = command.split(/\s*(?:\|\||\||;|&&)\s*/).filter(Boolean);
    if (!segments.length) return false;
    return segments.every(segment => {
      const parts = segment.match(/"[^"]*"|'[^']*'|\S+/g) || [];
      const name = (parts.shift() || "").toLowerCase();
      if (name === "git") return ["status", "log", "diff"].includes((parts[0] || "").toLowerCase());
      return SAFE_TERMINAL_NAMES.has(name);
    });
  }
  async function callTool(name, args) {
    if (name === "get_project_data") {
      try {
        const data = await fetchProjectData();
        return JSON.stringify({
          people_count: data.people.length,
          tasks: data.tasks.slice(0, 50).map(t => ({ id: t.id, title: t.title, status: t.status, person: t.person_name })),
          notes: data.notes.slice(0, 50).map(n => ({ id: n.id, title: n.title })),
          recent_logs: data.logs.slice(0, 15),
        });
      } catch (error) {
        return JSON.stringify({ error: error.message });
      }
    }
    if (name === "run_terminal") {
      const command = String((args && args.command) || "").trim();
      if (!isSafeAutoCommand(command)) {
        return JSON.stringify({ error: "هذا الأمر غير مسموح به للمساعد تلقائياً. المسموح: قراءة فقط (ls, cat, head, tail, grep, find, tree, pwd, wc, …) بلا توجيه أو تعديل." });
      }
      try {
        const response = await fetch("/api/terminal", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ command }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) return JSON.stringify({ error: data.error || `HTTP ${response.status}` });
        return JSON.stringify({ output: data.output });
      } catch (error) {
        return JSON.stringify({ error: error.message });
      }
    }
    return JSON.stringify({ error: "أداة غير معروفة" });
  }
  async function chatWithTools(messages, model, { maxSteps = 4 } = {}) {
    let convo = [...messages];
    let supportsTools = true;
    for (let step = 0; step < maxSteps; step++) {
      let response;
      try {
        response = await ollama("/api/chat", { model, messages: convo, tools: TOOLS, stream: false, options: { temperature: 0.3 } });
      } catch (error) {
        if (step === 0) { supportsTools = false; break; }
        throw error;
      }
      const message = response.message || {};
      const toolCalls = message.tool_calls || [];
      if (!toolCalls.length) return message.content || "";
      convo.push({ role: "assistant", content: message.content || "", tool_calls: toolCalls });
      for (const call of toolCalls) {
        const fn = call.function || {};
        let args = fn.arguments;
        if (typeof args === "string") { try { args = JSON.parse(args); } catch { args = {}; } }
        const result = await callTool(fn.name, args || {});
        convo.push({ role: "tool", content: result });
      }
    }
    if (!supportsTools) return chatCompletion(convo, model);
    const last = await ollama("/api/chat", { model, messages: convo, stream: false, options: { temperature: 0.3 } });
    return last.message?.content || "";
  }

  async function sendChat(event) {
    event.preventDefault();
    const input = document.getElementById("chat-prompt");
    const text = input.value.trim();
    if (!text || isBusy) return;
    const selectedModel = document.getElementById("chat-model")?.value || state.model;
    state.model = selectedModel;
    const userMessage = { role: "user", text, time: Date.now() };
    state.messages.push(userMessage);
    input.value = "";
    save();
    render();
    const chat = document.getElementById("chat-messages");
    const pending = document.createElement("div");
    pending.className = "ai-bubble";
    pending.textContent = "يفكر النموذج المحلي…";
    chat.appendChild(pending);
    chat.scrollTop = chat.scrollHeight;
    isBusy = true;
    try {
      const retrieved = await retrieve(text, 5);
      const memoryContext = state.memories.map(item => `- ${item.title}: ${item.content}`).join("\n");
      const ragContext = retrieved.map(item => `[${item.name}]\n${item.text}`).join("\n\n");
      const projectAware = state.projectAware !== false;
      const projectContext = projectAware ? await getProjectContext() : "";
      const system = [
        "أنت DEEP DIBO AI، مساعد عربي يعمل محلياً بالكامل عبر Ollama.",
        projectAware ? "لديك أداتان: get_project_data و run_terminal، تتيحان لك الاطلاع الفعلي والمباشر (قراءة فقط) على بيانات ومشروع DEEP DIBO الحقيقي على هذا الخادم. استخدمهما كلما سُئلت عن حالة المشروع أو محتوى ملفاته أو كوده، بدل التخمين." : "",
        memoryContext ? `ذكريات المستخدم التي اختار حفظها:\n${memoryContext}` : "",
        ragContext ? `مقاطع مسترجعة من ملفات المستخدم (استخدمها كسياق واذكر اسم الملف عند الاستشهاد):\n${ragContext}` : "",
        projectContext ? `لمحة سريعة عن حالة مشروع DEEP DIBO الآن:\n${projectContext}` : "",
      ].filter(Boolean).join("\n\n");
      const prior = state.messages.slice(-20).map(item => ({ role: item.role, content: item.text }));
      const convo = [{ role: "system", content: system }, ...prior];
      let answer;
      if (projectAware) {
        pending.textContent = "يفكر النموذج المحلي، وقد يطّلع على بيانات المشروع…";
        answer = await chatWithTools(convo, selectedModel);
      } else {
        answer = await chatCompletionStream(convo, selectedModel, partial => {
          pending.textContent = partial || "…";
          chat.scrollTop = chat.scrollHeight;
        });
      }
      state.messages.push({ role: "assistant", text: answer, time: Date.now() });
      save();
      if (state.notifications && "Notification" in window && Notification.permission === "granted" && document.hidden) {
        new Notification("وصل رد المساعد المحلي", { body: answer.slice(0, 120) });
      }
      render();
    } catch (error) {
      pending.className = "ai-bubble error";
      pending.textContent = `تعذر إكمال الطلب: ${error.name === "AbortError" ? "انتهت مهلة Ollama" : error.message}`;
    } finally {
      isBusy = false;
    }
  }

  function splitChunks(text, size = 900, overlap = 140) {
    const normalized = text.replace(/\u0000/g, "").replace(/\r\n/g, "\n").trim();
    const chunks = [];
    for (let start = 0; start < normalized.length; start += size - overlap) {
      const chunk = normalized.slice(start, start + size).trim();
      if (chunk) chunks.push(chunk);
      if (start + size >= normalized.length) break;
    }
    return chunks;
  }
  function decodePdfLiteral(value) {
    return value.replace(/\\([nrtbf()\\])/g, (_, char) => ({
      n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "(": "(", ")": ")", "\\": "\\",
    })[char] ?? char).replace(/\\([0-7]{1,3})/g, (_, octal) => String.fromCharCode(parseInt(octal, 8)));
  }
  async function extractPdfFallback(file) {
    const raw = new TextDecoder("latin1").decode(await file.arrayBuffer());
    const strings = [];
    const textBlocks = raw.match(/BT[\s\S]*?ET/g) || [];
    for (const block of textBlocks) {
      for (const match of block.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj|\[((?:[\s\S]*?))\]\s*TJ/g)) {
        const content = match[1] ?? match[2] ?? "";
        if (match[1] !== undefined) strings.push(decodePdfLiteral(content));
        else {
          for (const part of content.matchAll(/\(((?:\\.|[^\\)])*)\)/g)) strings.push(decodePdfLiteral(part[1]));
        }
      }
    }
    const output = strings.join(" ").replace(/[^\x09\x0a\x0d\x20-\x7e\u00a0-\uffff]/g, " ").trim();
    if (!output) throw new Error("لم يتم العثور على نص قابل للاستخراج. قد يكون PDF ممسوحاً ضوئياً أو مشفراً/مضغوطاً.");
    return output;
  }
  async function extractPdf(file) {
    if (window.pdfjsLib) {
      try {
        const buffer = await file.arrayBuffer();
        const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
        let text = "";
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const content = await page.getTextContent();
          text += content.items.map(item => item.str).join(" ") + "\n";
        }
        text = text.trim();
        if (text) return text;
      } catch {
        // تابع للاستخراج الاحتياطي
      }
    }
    return extractPdfFallback(file);
  }
  async function indexOneFile(file) {
    const ext = file.name.split(".").pop().toLowerCase();
    const text = ext === "pdf" ? await extractPdf(file) : await file.text();
    if (!text.trim()) throw new Error("الملف لا يحتوي على نص.");
    const rawChunks = splitChunks(text);
    const chunks = [];
    for (const t of rawChunks) {
      const embedding = state.embeddingModel ? await embed(t) : null;
      chunks.push({ text: t, embedding });
    }
    await idbDeleteDoc(file.name);
    await idbAddChunks(file.name, chunks);
    state.documents = state.documents.filter(doc => doc.name !== file.name);
    state.documents.push({
      name: file.name, type: ext.toUpperCase(), size: file.size,
      chunkCount: chunks.length, embedded: chunks.some(c => c.embedding), addedAt: Date.now(),
    });
  }
  async function indexFiles() {
    const input = document.getElementById("rag-files");
    const files = Array.from(input?.files || []);
    if (!files.length) return toast("اختر ملفاً واحداً على الأقل.", "bad");
    let added = 0;
    for (const file of files) {
      try {
        await indexOneFile(file);
        added += 1;
      } catch (error) {
        toast(`تعذر فهرسة ${file.name}: ${error.message}`, "bad");
      }
    }
    save();
    render();
    if (added) toast(`تمت فهرسة ${added} ملف محلياً${state.embeddingModel ? " (بحث دلالي)" : " (بحث بالكلمات)"}.`);
  }
  function tokenize(text) {
    return String(text).toLowerCase().match(/[\p{L}\p{N}_-]+/gu) || [];
  }
  async function retrieve(query, limit = 5) {
    const terms = tokenize(query);
    if (!terms.length) return [];
    let chunks = [];
    try { chunks = await idbAllChunks(); } catch { chunks = []; }
    if (!chunks.length) return [];
    const queryEmbedding = state.embeddingModel ? await embed(query) : null;
    const results = chunks.map(chunk => {
      let score;
      if (queryEmbedding && chunk.embedding) {
        score = cosine(queryEmbedding, chunk.embedding);
      } else {
        const words = tokenize(chunk.text);
        const counts = new Map();
        for (const word of words) counts.set(word, (counts.get(word) || 0) + 1);
        score = terms.reduce((total, term) => total + Math.log1p(counts.get(term) || 0), 0) / Math.sqrt(Math.max(words.length, 1));
      }
      return { name: chunk.doc, text: chunk.text, score };
    });
    return results.filter(item => item.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
  }
  async function searchDocuments(query) {
    const target = document.getElementById("rag-results");
    if (!target) return;
    target.innerHTML = '<div class="ai-empty">جارٍ البحث…</div>';
    const results = await retrieve(query, 8);
    target.innerHTML = results.map(item => `<article class="ai-file"><div><b>${esc(item.name)}</b><div class="ai-muted">ملاءمة ${item.score.toFixed(3)}</div><p>${esc(item.text.slice(0, 420))}${item.text.length > 420 ? "…" : ""}</p></div></article>`).join("") || '<div class="ai-empty">لا توجد مقاطع مطابقة. أضف ملفات أو جرّب كلمات أخرى.</div>';
  }
  async function pickFolder() {
    if (!("showDirectoryPicker" in window)) return toast("منتقي المجلدات غير مدعوم في هذا المتصفح. استخدم Chrome أو Edge عبر localhost/HTTPS.", "bad");
    try {
      const handle = await window.showDirectoryPicker({ mode: "read" });
      folderHandles = new Map();
      const files = [];
      for await (const entry of handle.values()) {
        files.push({ name: entry.name, kind: entry.kind });
        if (entry.kind === "file") folderHandles.set(entry.name, entry);
      }
      const list = document.getElementById("folder-list");
      if (list) {
        list.innerHTML = files.map(file => `<div class="ai-file"><span>${file.kind === "directory" ? "📁" : "📄"} ${esc(file.name)}</span>${file.kind === "file" ? `<button class="ai-btn" data-index-folder-file="${esc(file.name)}">أضف لـ RAG</button>` : '<span class="ai-pill">مجلد</span>'}</div>`).join("") || '<div class="ai-empty">المجلد فارغ.</div>';
        list.querySelectorAll("[data-index-folder-file]").forEach(button => button.addEventListener("click", () => indexFolderFile(button.dataset.indexFolderFile)));
      }
    } catch (error) {
      if (error.name !== "AbortError") toast(`تعذر فتح المجلد: ${error.message}`, "bad");
    }
  }
  async function indexFolderFile(name) {
    const handle = folderHandles.get(name);
    if (!handle) return toast("انتهت صلاحية مرجع الملف، أعد اختيار المجلد.", "bad");
    try {
      const file = await handle.getFile();
      await indexOneFile(file);
      save();
      render();
      toast(`تمت إضافة ${name} إلى RAG.`);
    } catch (error) {
      toast(`تعذر فهرسة ${name}: ${error.message}`, "bad");
    }
  }
  async function runAgents() {
    const task = document.getElementById("agent-task").value.trim();
    const resultBox = document.getElementById("agent-results");
    if (!task) return toast("اكتب المهمة أولاً.", "bad");
    if (isBusy) return;
    if (!state.model) return toast("اختر نموذج Ollama أولاً في الإعدادات.", "bad");
    isBusy = true;
    resultBox.innerHTML = "";
    let previous = "";
    try {
      const projectContext = state.projectAware !== false ? await getProjectContext() : "";
      for (const agent of AGENTS) {
        const card = document.createElement("article");
        card.className = "ai-card";
        card.innerHTML = `<h3>${agent.icon} ${esc(agent.name)}</h3><div class="ai-muted">جارٍ العمل…</div>`;
        resultBox.appendChild(card);
        const prompt = `${agent.instruction}\n\n${projectContext ? `بيانات مشروع DEEP DIBO الحالية:\n${projectContext}\n\n` : ""}المهمة:\n${task}${previous ? `\n\nنتائج الوكلاء السابقين:\n${previous}` : ""}`;
        previous += `\n\n${agent.name}:\n${await chatCompletion([{ role: "user", content: prompt }])}`;
        card.querySelector("div").textContent = previous.split(`${agent.name}:\n`).pop();
      }
      toast("اكتمل تنسيق إجابة الوكلاء.");
    } catch (error) {
      const message = document.createElement("p");
      message.className = "ai-bubble error";
      message.textContent = `توقف سير الوكلاء: ${error.message}`;
      resultBox.appendChild(message);
    } finally {
      isBusy = false;
    }
  }
  async function suggestCommand() {
    const request = document.getElementById("terminal-request").value.trim();
    if (!request) return toast("اكتب وصفاً للعملية أولاً.", "bad");
    try {
      const model = await ensureConnectedModel();
      const answer = await chatCompletion([{
        role: "system",
        content: [
          "أنت مساعد أوامر لتطبيق DEEP DIBO OS. أخرج الأمر فقط في سطر واحد، بلا Markdown أو شرح.",
          "المسموح: help, pwd, ls [مسار], cat <ملف>, head <ملف>, tail <ملف>, wc <ملف>, grep <نمط> <ملف>, find [مسار] -name <نمط>, tree [مسار], whoami, hostname, uname, date, df, ps, status(), time(), files(), people(), tasks(), logs().",
          "يسمح أيضاً git status أو git log أو git diff فقط. لا تستخدم أي أمر آخر أو خيارات مدمرة، ولا تستخدم الأنابيب أو الفواصل أو إعادة التوجيه أو أوامر shell.",
          "إذا لم يناسب الطلب هذه القائمة، أخرج فقط: غير مدعوم",
          "أمثلة: اعرض الملفات -> ls | حالة النظام -> status() | اعرض المهام -> tasks() | اعرض مجلد static -> ls static",
        ].join("\n"),
      }, { role: "user", content: `اختر الأمر المطابق لهذا الطلب: ${request}` }], model);
      const candidates = answer
        .replace(/```(?:[a-z]+)?/gi, "")
        .split(/\r?\n/)
        .map(line => line
          .replace(/^\s*(?:(?:الأمر|command)\s*:\s*)?/, "")
          .replace(/^[`"'*•\-\s]+|[`"'*•\-\s]+$/g, "")
          .trim());
      const command = candidates.find(line => isSafeSuggestedCommand(line)) || candidates[0] || "";
      if (!isSafeSuggestedCommand(command)) {
        throw new Error(command === "غير مدعوم"
          ? "الطلب لا يقابله أمر آمن ومدعوم في الطرفية."
          : `النموذج اقترح أمراً خارج قائمة الأمان: ${command || "(إجابة فارغة)"}`);
      }
      document.getElementById("terminal-command").value = command;
      toast(`تم الاتصال بـ ${model}. راجع الأمر المقترح قبل تشغيله.`);
    } catch (error) {
      toast(`تعذر اقتراح أمر: ${error.message}`, "bad");
    }
  }
  function isSafeSuggestedCommand(command) {
    if (!command || /[;|&><`$\\\n\r]/.test(command)) return false;
    const parts = command.match(/"[^"]*"|'[^']*'|\S+/g) || [];
    const name = (parts.shift() || "").toLowerCase();
    const readOnly = new Set([
      "help", "pwd", "ls", "cat", "head", "tail", "wc", "grep", "find",
      "tree", "whoami", "hostname", "uname", "date", "df", "ps",
      "status()", "time()", "files()", "people()", "tasks()", "logs()",
    ]);
    if (readOnly.has(name)) return true;
    return name === "git" && ["status", "log", "diff"].includes((parts[0] || "").toLowerCase());
  }
  async function runTerminal() {
    const command = document.getElementById("terminal-command").value.trim();
    const output = document.getElementById("terminal-output");
    if (!command) return toast("لا يوجد أمر للتشغيل.", "bad");
    if (!window.confirm(`هل تريد إرسال هذا الأمر إلى الطرفية المحلية؟\n\n${command}`)) return;
    output.textContent = `> ${command}\nجارٍ التنفيذ…`;
    try {
      const response = await fetch("/api/terminal", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
      output.textContent = `> ${command}\n${(Array.isArray(data.output) ? data.output : [data.output]).map(String).join("\n")}`;
      state.terminalHistory.unshift({ command, time: Date.now() });
      state.terminalHistory = state.terminalHistory.slice(0, 30);
      save();
    } catch (error) {
      output.textContent = `> ${command}\n${error.message}`;
      output.classList.add("err");
    }
  }
  function voiceInput() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) return toast("الإملاء الصوتي غير مدعوم في هذا المتصفح.", "bad");
    const recognition = new Recognition();
    recognition.lang = document.documentElement.lang === "ar" ? "ar-SA" : "en-US";
    recognition.onresult = event => {
      const transcript = event.results[0][0].transcript;
      const input = document.getElementById("chat-prompt");
      if (input) {
        input.value = `${input.value}${input.value ? " " : ""}${transcript}`;
        input.focus();
      }
    };
    recognition.onerror = event => toast(`تعذر التعرف على الصوت: ${event.error}`, "bad");
    recognition.start();
  }
  function speakLast() {
    const last = [...state.messages].reverse().find(message => message.role === "assistant");
    if (!last) return toast("لا يوجد رد لقراءته.", "bad");
    if (!("speechSynthesis" in window)) return toast("القراءة الصوتية غير مدعومة في هذا المتصفح.", "bad");
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(last.text);
    utterance.lang = "ar-SA";
    window.speechSynthesis.speak(utterance);
  }
  async function toggleNotifications() {
    if (!("Notification" in window)) return toast("إشعارات المتصفح غير مدعومة.", "bad");
    if (state.notifications) {
      state.notifications = false;
      toast("تم إيقاف إشعارات الردود.");
    } else {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return toast("لم يمنح المتصفح إذن الإشعارات.", "bad");
      state.notifications = true;
      toast("سيظهر إشعار عند وصول رد أثناء إخفاء الصفحة.");
    }
    save();
    render();
  }
  async function action(name) {
    switch (name) {
      case "go-chat": activeTab = "chat"; render(); break;
      case "go-files": activeTab = "files"; render(); break;
      case "go-settings": activeTab = "settings"; render(); break;
      case "load-models": await checkOllama(); if (activeTab === "settings") render(); break;
      case "index-files": await indexFiles(); break;
      case "clear-documents":
        if (window.confirm("حذف جميع الملفات المفهرسة محلياً؟")) {
          state.documents = [];
          save();
          render();
          try { await idbClear(); } catch { }
        }
        break;
      case "pick-folder": await pickFolder(); break;
      case "run-agents": await runAgents(); break;
      case "suggest-command": await suggestCommand(); break;
      case "run-terminal": await runTerminal(); break;
      case "voice-input": voiceInput(); break;
      case "speak-last": speakLast(); break;
      case "clear-chat":
        if (window.confirm("مسح سجل المحادثة المحلي؟")) { state.messages = []; save(); render(); }
        break;
      case "clear-memory":
        if (window.confirm("حذف جميع الذكريات المحلية؟")) { state.memories = []; save(); render(); }
        break;
      case "notifications": await toggleNotifications(); break;
      case "toggle-project-aware":
        state.projectAware = state.projectAware === false;
        save();
        render();
        toast(state.projectAware !== false ? "تم تفعيل وعي المساعد بالمشروع." : "تم إيقاف وعي المساعد بالمشروع.");
        break;
      case "wipe-local":
        if (window.confirm("سيحذف هذا المحادثات والملفات والذكريات والإعدادات المحفوظة في هذا المتصفح. متابعة؟")) {
          localStorage.removeItem(STORE_KEY);
          try { await idbClear(); } catch { }
          state = { ...DEFAULTS };
          render();
          toast("حُذفت بيانات المساعد المحلية.");
        }
        break;
      default: break;
    }
  }
  function bindLogout() {
    document.getElementById("logout")?.addEventListener("click", async () => {
      try {
        const response = await fetch("/api/logout", { method: "POST", credentials: "same-origin" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        location.href = "/";
      } catch (error) {
        toast(`تعذر تسجيل الخروج: ${error.message}`, "bad");
      }
    });
  }
  function init() {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.appendChild(style);
    bindLogout();
    shell();
    checkOllama();
    window.setInterval(() => {
      if (!modelList.length && !connectionPromise) checkOllama();
    }, 10000);
  }
  init();
})();