(() => {
  "use strict";
  const api = window.installer;
  const APP_NAME = "PRO SALES";
  const $ = sel => document.querySelector(sel);
  const $$ = sel => Array.from(document.querySelectorAll(sel));
  const STEPS = ["copy", "shortcuts", "register"];
  const PHASE_TEXT = {
    copy: "جارٍ نسخ ملفات البرنامج…",
    shortcuts: "جارٍ إنشاء الاختصارات…",
    register: "جارٍ تسجيل البرنامج في Windows…",
    done: "اكتمل التثبيت",
  };
  const slides = $$(".slide");
  const state = { page: null, slide: 0, slideTimer: null, splashTimer: null, parent: "", desktop: true, startMenu: true, mode: "install" };

  // تمييز خطوة الشريط الجانبي الحالية والخطوات المنتهية
  const SIDE_ORDER = ["options", "progress", "splash2"];
  function updateSide(name) {
    const index = SIDE_ORDER.indexOf(name);
    for (const el of $$(".side-step")) {
      const at = SIDE_ORDER.indexOf(el.dataset.s);
      el.classList.toggle("active", at === index);
      el.classList.toggle("done", index > at);
    }
  }

  // ينتقل إلى شاشة بالاسم (يستخدمه وضع CI أيضاً)
  function go(name) {
    if (state.page === name) return;
    state.page = name;
    document.body.dataset.page = name;
    updateSide(name);
    for (const page of $$(".page")) {
      const on = page.dataset.page === name;
      page.classList.toggle("active", on);
      page.setAttribute("aria-hidden", on ? "false" : "true");
    }
    clearTimeout(state.splashTimer);
    if (name === "welcome") startSlides();
    else stopSlides();
    if (name === "splash1") {
      state.splashTimer = setTimeout(() => {
        if (state.page === "splash1") go("welcome");
      }, 2800);
    }
    if (name === "options") refreshPath();
    const primary = document.querySelector(`.page[data-page="${name}"] .btn-primary`);
    if (primary) primary.focus({ preventScroll: true });
  }
  window.__goto = go;

  // ---- الشرائح ----
  function showSlide(index) {
    state.slide = (index + slides.length) % slides.length;
    slides.forEach((slide, i) => slide.classList.toggle("on", i === state.slide));
    $$(".dot").forEach((dot, i) => dot.classList.toggle("on", i === state.slide));
    $("#slide-next").textContent = state.slide === slides.length - 1 ? "متابعة" : "التالي";
  }
  function restartSlideTimer() {
    clearInterval(state.slideTimer);
    state.slideTimer = setInterval(() => {
      if (state.slide >= slides.length - 1) {
        clearInterval(state.slideTimer);
        return;
      }
      showSlide(state.slide + 1);
    }, 4200);
  }
  function startSlides() {
    showSlide(0);
    restartSlideTimer();
  }
  function stopSlides() {
    clearInterval(state.slideTimer);
  }
  $("#slide-next").addEventListener("click", () => {
    if (state.slide === slides.length - 1) {
      go("options");
      return;
    }
    showSlide(state.slide + 1);
    restartSlideTimer();
  });
  $$(".dot").forEach((dot, i) => dot.addEventListener("click", () => {
    showSlide(i);
    restartSlideTimer();
  }));

  // ---- الخيارات ----
  function refreshPath() {
    $("#path-text").textContent = state.parent ? `${state.parent}\\${APP_NAME}` : "";
  }
  function bindSwitch(selector, key) {
    const el = $(selector);
    const set = value => {
      state[key] = value;
      el.setAttribute("aria-checked", String(value));
    };
    set(state[key]);
    el.addEventListener("click", () => set(!state[key]));
  }
  bindSwitch("#sw-desktop", "desktop");
  bindSwitch("#sw-startmenu", "startMenu");
  $("#btn-pick").addEventListener("click", async () => {
    const picked = await api.pickFolder();
    if (picked) {
      state.parent = picked;
      refreshPath();
    }
  });
  $("#btn-back").addEventListener("click", () => go("welcome"));
  $("#btn-install").addEventListener("click", startInstall);

  // ---- التثبيت والتقدم ----
  function setProgress(p) {
    const pct = Math.max(0, Math.min(100, Math.round(p.pct || 0)));
    $("#pct").textContent = `${pct}%`;
    $("#bar").style.setProperty("--p", String(pct / 100));
    $("#status").textContent = PHASE_TEXT[p.phase] || "";
    $("#counter").textContent = p.total ? `${p.done} من ${p.total} ملف` : "";
    const index = STEPS.indexOf(p.phase);
    $$(".step").forEach((el, i) => {
      el.classList.toggle("done", p.phase === "done" || i < index);
      el.classList.toggle("active", p.phase !== "done" && i === index);
    });
  }
  api.onProgress(setProgress);

  async function startInstall() {
    setProgress({ phase: "copy", pct: 0, done: 0, total: 0 });
    go("progress");
    const res = await api.install({ parent: state.parent, desktop: state.desktop, startMenu: state.startMenu, register: true });
    if (res && res.ok) {
      setTimeout(() => go("splash2"), 700);
    } else {
      $("#error-text").textContent = (res && res.error) || "حدث خطأ غير متوقع.";
      go("error");
    }
  }
  $("#btn-retry").addEventListener("click", () => go(state.mode === "uninstall" ? "uninstall" : "options"));
  $("#btn-err-close").addEventListener("click", () => api.close());

  // ---- الختام ----
  $("#btn-launch").addEventListener("click", () => api.finish({ launch: true }));
  $("#btn-done").addEventListener("click", () => api.finish({ launch: false }));

  // ---- الإزالة ----
  $("#btn-un-cancel").addEventListener("click", () => api.close());
  $("#btn-un-go").addEventListener("click", async () => {
    const res = await api.uninstall();
    if (res && res.ok) {
      go("uninstalled");
    } else {
      $("#error-text").textContent = (res && res.error) || "تعذّرت الإزالة.";
      go("error");
    }
  });
  $("#btn-un-done").addEventListener("click", () => api.close());

  // ---- أدوات النافذة ----
  $("#btn-min").addEventListener("click", () => api.minimize());
  $("#btn-close").addEventListener("click", () => api.close());
  document.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.target.tagName === "BUTTON") return;
    const primary = document.querySelector(`.page[data-page="${state.page}"] .btn-primary`);
    if (primary && !primary.disabled) primary.click();
  });

  // ---- البداية ----
  (async () => {
    const info = await api.info();
    state.parent = info.parent;
    state.mode = info.mode;
    for (const el of $$(".ver")) el.textContent = info.version;
    if (info.existing) $("#existing-note").hidden = false;
    if (!info.payloadOk && info.mode !== "uninstall") {
      $("#error-text").textContent = "ملفات البرنامج غير موجودة داخل المثبّت. أعد تنزيل المثبّت.";
      go("error");
      return;
    }
    go(info.mode === "uninstall" ? "uninstall" : "splash1");
  })();
})();
