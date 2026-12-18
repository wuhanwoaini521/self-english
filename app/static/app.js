const PAGES = [
  { id: "today", label: "今天", icon: "home" },
  { id: "vocab", label: "词汇", icon: "sparkle" },
  { id: "reading", label: "阅读", icon: "book" },
  { id: "talk", label: "对话", icon: "talk" },
  { id: "progress", label: "进度", icon: "chart" },
];

const state = {
  page: "today",
  loading: true,
  error: "",
  today: null,
  lesson: null,
  dialogue: null,
  overview: null,
  due: [],
  readings: [],
  reading: null,
  readingIndex: 0,
  readingArticleId: "",
  vocabQueue: [],
  vocabScrollKey: "",
  talkTopics: [],
  flipped: false,
  hideZh: false,
  talkDraft: "",
  talkLessonId: "",
  talkJustSubmitted: false,
  openLessonId: "",
  aimRecap: false,
  grammarExplain: {},
  vocabIndex: 0,
  vocabPhase: "learn",
  recallDraft: "",
  recallDraftKey: "",
  recallCard: null,
  offline: false,
  pendingSync: 0,
  syncing: false,
  syncError: "",
  notice: "",
  conflict: null,
  shell: false,
  serverBase: "",
  paidSync: "",
  allowPaid: false,
  focusMode: "",
  renderedRouteKey: "",
  routeKey: "",
  shadowOn: false,
  shadowRouteKey: "",
};

const view = document.querySelector("#view");
const focusBar = document.querySelector("#focus-bar");
const focusBack = document.querySelector("#focus-back");
const focusTitle = document.querySelector("#focus-title");
const focusProgress = document.querySelector("#focus-progress");
const focusFill = document.querySelector("#focus-progress-fill");
const zhToggle = document.querySelector("#zh-toggle");
const themeToggle = document.querySelector("#theme-toggle");
const themeColor = document.querySelector("#theme-color");
const themeMedia = window.matchMedia("(prefers-color-scheme: dark)");
const THEME_STORAGE_KEY = "self-english-theme";

function readThemePreference() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === "dark" || saved === "light" ? saved : "";
  } catch {
    return "";
  }
}

let savedTheme = readThemePreference();

function applyTheme(theme) {
  const dark = theme === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  if (themeColor) themeColor.content = dark ? "#171512" : "#FDFCF7";
  if (!themeToggle) return;
  const action = `切换到${dark ? "亮色" : "暗色"}模式`;
  themeToggle.setAttribute("aria-pressed", String(dark));
  themeToggle.setAttribute("aria-label", action);
  themeToggle.title = action;
  themeToggle.querySelector(".theme-toggle-icon").textContent = dark ? "☀" : "☾";
  themeToggle.querySelector(".theme-toggle-label").textContent = dark ? "亮色" : "暗色";
}

applyTheme(savedTheme || (themeMedia.matches ? "dark" : "light"));
themeToggle?.addEventListener("click", () => {
  savedTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(savedTheme);
  try { localStorage.setItem(THEME_STORAGE_KEY, savedTheme); } catch { /* theme still applies for this page */ }
});
themeMedia.addEventListener("change", (event) => {
  if (!savedTheme) applyTheme(event.matches ? "dark" : "light");
});
window.addEventListener("storage", (event) => {
  if (event.key !== THEME_STORAGE_KEY) return;
  savedTheme = readThemePreference();
  applyTheme(savedTheme || (themeMedia.matches ? "dark" : "light"));
});

function pageId() {
  const raw = (location.hash || "#/today").replace(/^#\/?/, "");
  const [page, extra] = raw.split("/");
  return {
    page: PAGES.some((item) => item.id === page) ? page : "today",
    itemId: extra || "",
  };
}

function go(page, extra) {
  location.hash = extra ? `#/${page}/${extra}` : `#/${page}`;
}

function setError(message) {
  state.error = message || "";
  render();
}

function joinBase(path) {
  if (!state.serverBase) return path;
  return `${state.serverBase.replace(/\/$/, "")}${path}`;
}

function fetchWithTimeout(input, options = {}, timeoutMs = 8000) {
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      if (controller) controller.abort();
      reject(new Error("请求超时。"));
    }, timeoutMs);
  });
  const request = fetch(input, controller ? { ...options, signal: controller.signal } : options);
  return Promise.race([request, timeout]).finally(() => clearTimeout(timer));
}

function offlineMessage(path) {
  const value = String(path || "");
  if (value.includes("/explain")) return "回家后再解释。";
  if (value.startsWith("/api/words") || value.startsWith("/api/sentences") || value.startsWith("/api/feed")) {
    return "词句库要连上家里的电脑才能搜。";
  }
  return "还没有离线内容，请先在家里打开一次。";
}

async function rememberGet(path, body) {
  const snaps = await Offline.allSnapshots();
  snaps[path] = body;
  const ops = await Offline.listOps();
  const applied = ops.reduce((current, op) => Offline.applyOptimistic(current, op).snapshots, snaps);
  await Offline.putSnapshots(applied);
  return applied[path] == null ? body : applied[path];
}

async function api(path, options = {}) {
  const method = String(options.method || "GET").toUpperCase();
  const kind = Offline.queueKind(method, path);
  let payload = null;
  if (options.body) {
    try { payload = JSON.parse(options.body); } catch { payload = null; }
  }
  if (kind && payload && typeof payload === "object" && !payload.operation_id) {
    payload.operation_id = Offline.newOperationId();
  }
  if (kind === "grade" && payload && state.lesson?.id && !payload.lesson_id) payload.lesson_id = state.lesson.id;
  const bodyText = payload ? JSON.stringify(payload) : options.body;
  if (method === "GET" && state.offline) {
    const cached = await Offline.getSnapshot(path);
    if (cached) return JSON.parse(JSON.stringify(cached));
    const missing = new Error(offlineMessage(path));
    missing.offline = true;
    throw missing;
  }
  try {
    const response = await fetchWithTimeout(joinBase(path), {
      ...options,
      method,
      body: method === "GET" ? undefined : bodyText,
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    }, method === "GET" ? 8000 : 30000);
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = body.detail;
      const message = typeof detail === "string" ? detail : detail?.message || "请求失败。";
      const error = new Error(message);
      error.status = response.status;
      error.body = body;
      throw error;
    }
    if (method === "GET") {
      if (!state.pendingSync) state.offline = false;
      return rememberGet(path, body);
    }
    if (!state.conflict) state.offline = false;
    return body;
  } catch (error) {
    if (error.status) throw error;
    if (method === "GET") {
      const snap = await Offline.getSnapshot(path);
      if (snap) {
        state.offline = true;
        return JSON.parse(JSON.stringify(snap));
      }
      const missing = new Error(offlineMessage(path));
      missing.offline = true;
      throw missing;
    }
    if (!kind || !payload) {
      const failed = new Error(offlineMessage(path));
      failed.offline = true;
      throw failed;
    }
    const entry = await Offline.enqueue({ method, path, body: payload, kind });
    const applied = Offline.applyOptimistic(await Offline.allSnapshots(), entry);
    await Offline.putSnapshots(applied.snapshots);
    state.offline = true;
    state.pendingSync = await Offline.pendingCount();
    state.notice = "已记下，回家后写入。";
    return applied.response;
  }
}

function paintSync() {
  const button = document.querySelector("#sync-button");
  const note = document.querySelector("#sync-note");
  const home = document.querySelector("#home-base");
  if (!button || !note) return;
  const pendingCount = Math.max(0, Number(state.pendingSync) || 0);
  let label = "已同步";
  let iconName = "check";
  if (state.syncing) {
    label = "同步中";
    iconName = "sync";
  } else if (state.syncError) {
    label = "同步失败";
    iconName = "warning";
  } else if (pendingCount) {
    label = `待同步 ${pendingCount}`;
    iconName = "clock";
  } else if (state.offline) {
    label = "离线";
    iconName = "wifiOff";
  }
  const icon = heroIcon(iconName);
  icon.classList.add("sync-status-icon");
  button.replaceChildren(icon);
  button.setAttribute("aria-label", label);
  button.title = label;
  button.classList.toggle("is-syncing", Boolean(state.syncing));
  button.classList.toggle("has-pending", pendingCount > 0);
  button.classList.toggle("is-error", Boolean(state.syncError));
  button.classList.toggle("is-offline", Boolean(state.offline));
  if (pendingCount) {
    const count = document.createElement("span");
    count.className = "sync-toggle-count";
    count.setAttribute("aria-hidden", "true");
    count.textContent = pendingCount > 99 ? "99+" : String(pendingCount);
    button.append(count);
  }
  button.disabled = state.syncing;
  button.setAttribute("aria-busy", state.syncing ? "true" : "false");
  const bits = [];
  if (state.paidSync) bits.push(state.paidSync);
  if (state.notice) bits.push(state.notice);
  if (state.syncError) bits.push(state.syncError);
  if (state.pendingSync && state.shell) bits.push("卸载应用会丢掉还没写回电脑的记录。");
  note.textContent = bits.join(" ");
  note.hidden = !note.textContent;
  if (home) home.hidden = !state.shell;
}

async function pullSnapshots() {
  const readings = await (await fetchWithTimeout(joinBase("/api/readings"))).json();
  const topics = await (await fetchWithTimeout(joinBase("/api/talk/topics"))).json();
  const paths = Offline.lessonPaths(readings.items || [], topics.items || []);
  for (const path of paths) {
    const response = await fetchWithTimeout(joinBase(path));
    if (!response.ok) throw new Error("同步后刷新失败。");
    await Offline.putSnapshot(path, await response.json());
  }
}

async function flushQueue() {
  if (state.syncing) return;
  state.syncing = true;
  state.syncError = "";
  paintSync();
  try {
    const ops = await Offline.listOps();
    for (const op of ops) {
      if (op.status === "blocked") {
        state.conflict = op;
        break;
      }
      let response;
      try {
        response = await fetchWithTimeout(joinBase(op.path), {
          method: op.method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(op.body),
        }, 30000);
      } catch {
        state.offline = true;
        state.syncError = "网络中断，队列还在。连上家里后再同步。";
        break;
      }
      const body = await response.json().catch(() => ({}));
      if (response.ok || (response.status === 409 && Offline.sameIntent(body, op))) {
        await Offline.removeOp(op.seq);
        continue;
      }
      if (response.status === 409) {
        op.status = "blocked";
        op.error = body;
        await Offline.updateOp(op);
        state.conflict = op;
        break;
      }
      const detail = body.detail;
      state.syncError = (typeof detail === "string" ? detail : detail?.message) || "同步停住了，队列还在。";
      break;
    }
    state.pendingSync = await Offline.pendingCount();
    if (!state.conflict && !state.syncError && !state.pendingSync) {
      await pullSnapshots();
      state.offline = false;
      state.notice = "";
      state.paidSync = "";
      state.allowPaid = false;
    }
  } catch (error) {
    state.syncError = error.message || "同步失败。";
  } finally {
    state.syncing = false;
    state.pendingSync = await Offline.pendingCount();
    paintSync();
  }
}

async function paidPending() {
  const ops = await Offline.listOps();
  const snaps = await Offline.allSnapshots();
  return Offline.paidOrderCount(ops, snaps);
}

async function considerSync() {
  state.pendingSync = await Offline.pendingCount();
  if (!state.pendingSync) {
    if (!state.offline) pullSnapshots().catch(() => {});
    paintSync();
    return;
  }
  const paid = await paidPending();
  if (paid && !state.allowPaid) {
    state.paidSync = `有 ${paid} 条对话将按现有配置请求模型，同一句不会请求两次。`;
    paintSync();
    return;
  }
  try {
    const probe = await fetchWithTimeout(joinBase("/api/today"), {}, 5000);
    if (!probe.ok) throw new Error("家里的电脑没有应答。");
  } catch {
    state.offline = true;
    paintSync();
    return;
  }
  await flushQueue();
  if (!state.conflict && !state.syncError) await loadCore();
}

async function onSyncClick() {
  if (state.syncing) return;
  const paid = await paidPending();
  if (paid && !state.allowPaid) {
    state.allowPaid = true;
    state.paidSync = `有 ${paid} 条对话将按现有配置请求模型，同一句不会请求两次。再点一次同步。`;
    paintSync();
    return;
  }
  state.allowPaid = true;
  await flushQueue();
  if (!state.conflict && !state.syncError) await loadCore();
  else render();
}

async function acceptServer() {
  const op = state.conflict;
  if (!op) return;
  await Offline.removeOp(op.seq);
  state.conflict = null;
  await flushQueue();
  await loadCore();
}

async function keepPhone() {
  const op = state.conflict;
  if (!op) return;
  op.body = { ...(op.body || {}), accept_client: true };
  if (op.body.progress) op.body.progress = { ...op.body.progress, accept_client: true };
  op.status = "pending";
  op.error = null;
  await Offline.updateOp(op);
  state.conflict = null;
  await flushQueue();
  if (!state.conflict) await loadCore();
  else render();
}

function renderConflict() {
  const op = state.conflict;
  const box = document.createElement("section");
  box.className = "card conflict-card";
  const title = document.createElement("h2");
  title.textContent = "两边改了同一处";
  const detail = document.createElement("p");
  const lines = Offline.conflictLines(op.error);
  const message = op.error?.detail?.message || (typeof op.error?.detail === "string" ? op.error.detail : "另一端已经更新。");
  detail.textContent = lines.length ? lines.join(" ") : message;
  const actions = document.createElement("div");
  actions.className = "row";
  const drop = document.createElement("button");
  drop.type = "button";
  drop.className = "ghost";
  drop.textContent = "采用电脑的";
  drop.addEventListener("click", () => { acceptServer().catch((error) => setError(error.message)); });
  actions.append(drop);
  if (lines.length) {
    const keep = document.createElement("button");
    keep.type = "button";
    keep.className = "primary";
    keep.textContent = "保留手机的";
    keep.addEventListener("click", () => { keepPhone().catch((error) => setError(error.message)); });
    actions.append(keep);
  }
  box.append(title, detail, actions);
  return box;
}

function openHomeBase() {
  const dialog = document.querySelector("#home-base-dialog");
  const input = document.querySelector("#home-base-input");
  const warn = document.querySelector("#home-base-warn");
  const allow = document.querySelector("#home-base-allow");
  if (!dialog || !input) return;
  input.value = state.serverBase || "";
  warn.textContent = "";
  allow.checked = false;
  allow.parentElement.hidden = true;
  dialog.showModal();
}

async function saveHomeBase(event) {
  event.preventDefault();
  const input = document.querySelector("#home-base-input");
  const warn = document.querySelector("#home-base-warn");
  const allow = document.querySelector("#home-base-allow");
  const parsed = Offline.classifyBase(input.value);
  if (!parsed.ok) {
    warn.textContent = parsed.reason;
    return;
  }
  if (!parsed.private && !allow.checked) {
    warn.textContent = parsed.reason;
    allow.parentElement.hidden = false;
    return;
  }
  await Offline.metaSet("serverBase", parsed.origin);
  state.serverBase = parsed.origin;
  document.querySelector("#home-base-dialog").close();
  state.allowPaid = false;
  await considerSync();
}

let spokenUtterance = null;
let speakTimer = 0;
let cachedVoices = [];

function refreshVoices() {
  if (!window.speechSynthesis || typeof window.speechSynthesis.getVoices !== "function") return [];
  cachedVoices = window.speechSynthesis.getVoices() || [];
  return cachedVoices;
}

function englishVoice() {
  const voices = cachedVoices.length ? cachedVoices : refreshVoices();
  const english = voices.filter((voice) => /^en\b/i.test(voice.lang) || /english/i.test(voice.name));
  return (
    english.find((voice) => /en-US/i.test(voice.lang)) ||
    english.find((voice) => /en-GB/i.test(voice.lang)) ||
    english[0] ||
    null
  );
}

function canSpeak() {
  return Boolean(window.speechSynthesis);
}

function speakHint() {
  if (!window.speechSynthesis) return "这台设备没有系统朗读。英文仍可以看、可以练。";
  if (cachedVoices.length && !englishVoice()) {
    return "手机里还没有英文语音。打开系统设置里的「文字转语音」，选用 Google 文字转语音并下载英语，媒体音量也要打开。页面上的英文仍可以看、可以练。";
  }
  return "现在读不出来。把媒体音量打开，并在系统设置里确认文字转语音可用。英文仍可以看、可以练。";
}

function speak(text, rate) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return;
  if (!window.speechSynthesis) {
    setError(speakHint());
    return;
  }
  refreshVoices();
  window.clearTimeout(speakTimer);
  try {
    window.speechSynthesis.resume();
    window.speechSynthesis.cancel();
  } catch {
    setError(speakHint());
    return;
  }
  const utterance = new SpeechSynthesisUtterance(clean);
  const voice = englishVoice();
  utterance.lang = voice && voice.lang ? voice.lang : "en-US";
  const spokenRate = Number(rate);
  utterance.rate = Number.isFinite(spokenRate) && spokenRate > 0 ? spokenRate : 0.84;
  if (voice) utterance.voice = voice;
  utterance.onerror = (event) => {
    if (event.error === "interrupted" || event.error === "canceled") return;
    setError(speakHint());
  };
  spokenUtterance = utterance;
  const start = () => {
    try {
      window.speechSynthesis.resume();
      window.speechSynthesis.speak(utterance);
    } catch {
      setError(speakHint());
    }
  };
  if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
    speakTimer = window.setTimeout(start, 80);
  } else {
    start();
  }
}

if (window.speechSynthesis) {
  refreshVoices();
  window.speechSynthesis.addEventListener("voiceschanged", refreshVoices);
}

function paintNav() {
  document.querySelectorAll("[data-nav]").forEach((root) => {
    root.replaceChildren(
      ...PAGES.map((item) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "nav-btn" + (item.id === state.page ? " is-on" : "");
        button.setAttribute("aria-label", item.label);
        const icon = document.createElement("span");
        icon.className = "nav-ico";
        icon.setAttribute("aria-hidden", "true");
        icon.append(heroIcon(item.icon));
        const label = document.createElement("span");
        label.className = "nav-label";
        label.textContent = item.label;
        button.append(icon, label);
        button.addEventListener("click", () => go(item.id));
        return button;
      })
    );
  });
  zhToggle.setAttribute("aria-checked", state.hideZh ? "false" : "true");
  document.body.classList.toggle("hide-zh", state.hideZh);
  paintSync();
}

function progress() {
  return state.lesson?.progress || null;
}

function applyProgress(saved) {
  if (!state.lesson || !saved) return;
  if (saved.lesson_id && saved.lesson_id !== state.lesson.id) return;
  const incoming = Number(saved.revision);
  const current = Number(state.lesson.progress?.revision);
  if (Number.isFinite(incoming) && Number.isFinite(current) && incoming < current) return;
  state.lesson.progress = saved;
  state.hideZh = Boolean(saved.hide_zh);
}

function sameProgressValue(left, right) {
  if (Object.is(left, right)) return true;
  if (typeof left === "boolean" || typeof right === "boolean") return Boolean(left) === Boolean(right);
  if (typeof left === "number" || typeof right === "number") return Number(left) === Number(right);
  return JSON.stringify(left) === JSON.stringify(right);
}

function progressMatches(remote, patch) {
  return Object.entries(patch).every(([key, value]) => {
    if (key === "expected_revision") return true;
    if (!Object.prototype.hasOwnProperty.call(remote, key)) return true;
    return sameProgressValue(remote[key], value);
  });
}

function currentRevision() {
  const value = Number(state.lesson?.progress?.revision);
  return Number.isFinite(value) ? value : 0;
}

let progressTail = Promise.resolve();

function enqueueProgress(task) {
  const run = progressTail.then(task, task);
  progressTail = run.then(() => {}, () => {});
  return run;
}

async function saveProgress(patch) {
  return enqueueProgress(() => saveProgressNow(patch));
}

async function saveProgressNow(patch) {
  const lessonId = state.lesson?.id;
  if (!lessonId) throw new Error("还没有课程。");
  const body = { ...patch, expected_revision: currentRevision() };
  try {
    const saved = await api(`/api/lessons/${lessonId}/progress`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    applyProgress(saved);
    if (state.error) {
      state.error = "";
      render();
    }
    return saved;
  } catch (error) {
    const remote = error.status === 409 ? error.body?.detail?.progress : null;
    if (remote) {
      state.flipped = false;
      applyProgress(remote);
      if (progressMatches(remote, patch)) {
        if (state.error) state.error = "";
        render();
        return remote;
      }
      error.message = "另一端已经更新，已同步学习位置。请重新确认本次操作。";
    }
    setError(error.message);
    throw error;
  }
}

let coreRequest = 0;
async function loadCore() {
  const request = ++coreRequest;
  const page = state.page;
  const keepNotice = state.notice;
  state.loading = true;
  state.error = "";
  render();
  try {
    const route = pageId();
    const today = await api("/api/today");
    const overview = page === "progress" ? await api("/api/progress") : null;
    const due = page === "today" ? (await api("/api/review/due")).items : [];
    const readings = page === "reading" || page === "today" ? (await api("/api/readings")).items : state.readings;
    const vocabQueue = page === "vocab" ? (await api("/api/vocab/queue")).items : [];
    const talkTopics = page === "talk" ? (await api("/api/talk/topics")).items : [];
    const itemId = route.itemId || "";
    let lesson = state.lesson;
    let dialogue = null;
    let reading = null;
    if (page === "talk" && itemId) {
      lesson = await api(`/api/lessons/${itemId}`);
      if (!lesson.scene_only) dialogue = await api(`/api/dialogue/${itemId}`);
    } else if (page === "reading" && itemId) {
      reading = await api(`/api/readings/${itemId}`);
      lesson = reading;
    } else if (today.lesson_id) {
      try {
        lesson = await api(`/api/lessons/${state.openLessonId || today.lesson_id}`);
      } catch (error) {
        lesson = lesson || null;
      }
    }
    if (request !== coreRequest) return;
    const sameLesson = state.lesson?.id === lesson?.id;
    const localRev = sameLesson ? currentRevision() : 0;
    const remoteRev = Number(lesson?.progress?.revision);
    if (lesson && sameLesson && Number.isFinite(remoteRev) && localRev > remoteRev) {
      lesson.progress = state.lesson.progress;
    }
    Object.assign(state, {
      today, lesson, dialogue, overview, due, readings, reading, vocabQueue, talkTopics,
      hideZh: Boolean(lesson?.progress?.hide_zh),
    });
  } catch (error) {
    if (request === coreRequest) state.error = error.message;
  } finally {
    if (request === coreRequest) {
      state.loading = false;
      if (keepNotice && state.pendingSync) state.notice = keepNotice;
      render();
    }
  }
}

let grading = false;
async function submitGrade(card, result, patch) {
  if (grading) return;
  grading = true;
  try {
    await enqueueProgress(() => submitGradeNow(card, result, patch));
  } finally {
    grading = false;
  }
}

async function submitGradeNow(card, result, patch) {
  const lesson = state.lesson;
  const expressionId = card.expression_id || card.id;
  const version = patch ? currentRevision() : card.due_at;
  const key = `grade:${expressionId}:${version}`;
  try {
    let body = JSON.parse(sessionStorage.getItem(key) || "null");
    if (body && body.result !== result) {
      const names = { forgot: "忘了", fuzzy: "模糊", remembered: "记得" };
      setError(`上次“${names[body.result]}”的保存结果待确认，请再次点击该评分。`);
      return;
    }
    if (!body) {
      const operationId = Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
      body = { operation_id: operationId, result };
      if (patch) body.progress = { ...patch, expected_revision: version };
      else body.expected_due = version;
      sessionStorage.setItem(key, JSON.stringify(body));
    }
    view.querySelectorAll("button.grade").forEach(button => {
      button.disabled = true;
      if (button.classList.contains(result)) button.textContent = "保存中…";
    });
    const saved = await api(`/api/review/cards/${expressionId}/result`, {
      method: "POST", body: JSON.stringify(body),
    });
    sessionStorage.removeItem(key);
    if (saved.pending_sync) {
      state.notice = "已记下，回家后写入。";
      state.flipped = false;
      if (saved.progress) applyProgress(saved.progress);
      await loadCore();
      return;
    }
    if (lesson !== state.lesson) return;
    state.error = "";
    state.flipped = false;
    if (saved.progress) {
      applyProgress(saved.progress);
      render();
    } else await loadCore();
  } catch (error) {
    if (error.status === 409) {
      sessionStorage.removeItem(key);
      await loadCore();
    }
    setError(error.message);
  }
}

function banner(kind, text, retry) {
  const box = document.createElement("div");
  box.className = kind;
  if (kind === "empty") {
    const icon = document.createElement("span");
    icon.className = "empty-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.append(heroIcon("book"));
    const copy = document.createElement("p");
    copy.textContent = text;
    box.append(icon, copy);
  } else {
    box.textContent = text;
  }
  if (retry) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ghost";
    button.textContent = "重试";
    button.style.marginTop = "0.7rem";
    button.addEventListener("click", retry);
    box.append(document.createElement("br"), button);
  }
  return box;
}

function skeletonLine(width) {
  const line = document.createElement("span");
  line.className = "skeleton-line";
  if (width) line.style.width = width;
  return line;
}

function renderSkeleton() {
  const page = document.createElement("div");
  page.className = "loading skeleton-page";
  page.setAttribute("role", "status");
  page.setAttribute("aria-label", "正在打开…");
  const sr = document.createElement("span");
  sr.className = "sr-only";
  sr.textContent = "正在打开…";
  page.append(sr);
  const hero = document.createElement("div");
  hero.className = "skeleton-card skeleton-hero";
  hero.append(skeletonLine("34%"), skeletonLine("72%"), skeletonLine("48%"));
  hero.lastElementChild.classList.add("skeleton-pill");
  const list = document.createElement("div");
  list.className = "skeleton-card";
  for (let i = 0; i < 4; i += 1) {
    const row = document.createElement("div");
    row.className = "skeleton-row";
    const dot = document.createElement("span");
    dot.className = "skeleton-dot";
    const copy = document.createElement("span");
    copy.className = "skeleton-copy";
    copy.append(skeletonLine(i === 1 ? "64%" : "52%"), skeletonLine("34%"));
    row.append(dot, copy);
    list.append(row);
  }
  page.append(hero, list);
  return page;
}

function markIcon(kind) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("teach-mark-icon");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "2.6");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  path.setAttribute("d", kind === "yes" ? "M5 12.5 10 17.5 19 7" : "M7 7l10 10M17 7 7 17");
  svg.append(path);
  return svg;
}

function replyMarkKind(zh) {
  if (zh === "是") return "yes";
  if (zh === "不是") return "no";
  return "";
}

function speakIcon() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("speak-icon");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("fill", "currentColor");
  path.setAttribute(
    "d",
    "M3.4 9h3.3L11 5.1v13.8L6.7 15H3.4V9zm9.8.2v5.6c1-.6 1.6-1.7 1.6-2.8s-.6-2.2-1.6-2.8zM11.5 4.3v2.1c2.4.8 4.1 3.1 4.1 5.6s-1.7 4.8-4.1 5.6v2.1c3.6-.9 6.2-4.1 6.2-7.7s-2.6-6.8-6.2-7.7z"
  );
  svg.append(path);
  return svg;
}

function strokeIcon(pathD) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("teach-ai-icon");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "2");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  path.setAttribute("d", pathD);
  svg.append(path);
  return svg;
}

function speakButton(text) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "speak";
  const available = canSpeak();
  button.setAttribute("aria-label", available ? "用设备语音朗读" : "这台设备不能朗读");
  button.title = available
    ? "用这台设备的系统语音朗读，不是录音"
    : "这台设备没有系统朗读。英文仍可以看、可以练。";
  if (!available) button.disabled = true;
  button.append(speakIcon());
  button.dataset.speak = text;
  button.addEventListener("click", () => speak(button.dataset.speak || text));
  return button;
}

const SHADOW_DONE_KEY = "self-english-shadow-done";
const SHADOW_SLOW_RATE = 0.7;
const SHADOW_NORMAL_RATE = 0.95;
const SHADOW_ABBREVIATIONS = new Set([
  "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "vs", "etc", "mt", "ft",
  "fig", "vol", "pp", "inc", "ltd", "co", "corp", "dept", "univ", "approx",
  "gen", "col", "lt", "capt", "sgt", "rev", "hon", "pres", "gov", "sen", "rep",
  "e.g", "i.e", "a.m", "p.m", "u.s", "u.k", "u.s.a", "ph.d",
  "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
]);
let shadowRate = SHADOW_NORMAL_RATE;
const shadowMedia = {
  recording: null,
  recordRequest: 0,
  urls: new Map(),
  player: null,
  micError: "",
  notice: "",
};

function splitEnglishSentences(text) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const out = [];
  let start = 0;
  const isAbbreviationPeriod = (index) => {
    let tokenStart = index;
    while (tokenStart > 0 && /[A-Za-z0-9.]/.test(clean[tokenStart - 1])) tokenStart -= 1;
    const raw = clean.slice(tokenStart, index);
    if (!raw) return false;
    const lower = raw.toLowerCase();
    if (/^[A-Z]$/.test(raw)) return true;
    if (/^(?:[A-Z]\.)+[A-Z]$/.test(raw)) return true;
    if (/^(?:[A-Za-z]\.)+[A-Za-z]$/.test(raw) && SHADOW_ABBREVIATIONS.has(lower)) return true;
    if (!SHADOW_ABBREVIATIONS.has(lower)) return false;
    if (lower === "etc") {
      let next = index + 1;
      while (next < clean.length && /\s/.test(clean[next])) next += 1;
      return !(next < clean.length && /[A-Z0-9"“'‘(\[]/.test(clean[next]));
    }
    return true;
  };
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (!/[.!?]/.test(ch)) continue;
    if (ch === "." && isAbbreviationPeriod(i)) continue;
    let runEnd = i;
    while (runEnd < clean.length && /[.!?]/.test(clean[runEnd])) runEnd += 1;
    let end = runEnd;
    while (end < clean.length && /["'”’»)\]}»]/.test(clean[end])) end += 1;
    if (end < clean.length && !/\s/.test(clean[end])) {
      i = runEnd - 1;
      continue;
    }
    let next = end;
    while (next < clean.length && /\s/.test(clean[next])) next += 1;
    if (next < clean.length && !/[A-Z0-9"“'‘(\[]/.test(clean[next])) {
      i = runEnd - 1;
      continue;
    }
    const piece = clean.slice(start, end).trim();
    if (piece) out.push(piece);
    start = end;
    i = Math.max(i, end - 1);
  }
  const tail = clean.slice(start).trim();
  if (tail) out.push(tail);
  return out;
}

function splitChineseSentences(text) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const out = [];
  let buffer = "";
  for (let i = 0; i < clean.length; i += 1) {
    buffer += clean[i];
    if (/[。！？!?]/.test(clean[i])) {
      while (i + 1 < clean.length && /[”’」』）】》]/.test(clean[i + 1])) {
        i += 1;
        buffer += clean[i];
      }
      const piece = buffer.trim();
      if (piece) out.push(piece);
      buffer = "";
    }
  }
  if (buffer.trim()) out.push(buffer.trim());
  return out;
}

function shadowArticleSentences(article) {
  const paragraphs = article?.passage?.paragraphs || [];
  const items = [];
  paragraphs.forEach((para, paragraphIndex) => {
    const english = splitEnglishSentences(para.english || "");
    if (!english.length) return;
    const chinese = splitChineseSentences(para.chinese || "");
    const aligned = chinese.length === english.length;
    english.forEach((sentence, sentenceIndex) => {
      items.push({
        english: sentence,
        chinese: aligned ? chinese[sentenceIndex] : sentenceIndex === 0 ? para.chinese || "" : "",
        paragraphIndex,
      });
    });
  });
  return items;
}

function readShadowDone(lessonId) {
  try {
    const all = JSON.parse(localStorage.getItem(SHADOW_DONE_KEY) || "{}");
    const list = all && typeof all === "object" && Array.isArray(all[lessonId]) ? all[lessonId] : [];
    return new Set(list.map(Number).filter((index) => Number.isInteger(index) && index >= 0));
  } catch {
    return new Set();
  }
}

function writeShadowDone(lessonId, doneSet) {
  let all = {};
  try {
    const parsed = JSON.parse(localStorage.getItem(SHADOW_DONE_KEY) || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) all = parsed;
  } catch {
    all = {};
  }
  all[lessonId] = Array.from(doneSet).sort((a, b) => a - b);
  try {
    localStorage.setItem(SHADOW_DONE_KEY, JSON.stringify(all));
  } catch {
    /* the page still works when storage is unavailable */
  }
}

function shadowDoneCount(doneSet, total) {
  let count = 0;
  doneSet.forEach((index) => {
    if (index >= 0 && index < total) count += 1;
  });
  return count;
}

function shadowRecorderSupport() {
  const hasMedia = navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === "function";
  const hasRecorder = typeof window.MediaRecorder !== "undefined";
  if (hasMedia && hasRecorder) return "";
  if (!hasMedia && location.protocol === "http:" && !/^(localhost|127\.|\[::1\])$/i.test(location.hostname)) {
    return "当前地址不是安全连接，浏览器不允许使用麦克风。仍可听原音跟读。";
  }
  return "这台设备或浏览器不支持录音（需要麦克风和 MediaRecorder）。仍可听原音跟读。";
}

function shadowMicMessage() {
  return shadowMedia.micError || shadowRecorderSupport();
}

function shadowNoteText() {
  const warning = shadowMicMessage();
  if (warning) return warning;
  if (shadowMedia.notice) return shadowMedia.notice;
  return "录音只保存在当前页面的内存里，不会上传。";
}

function shadowNoteIsWarning() {
  return Boolean(shadowMicMessage() || shadowMedia.notice);
}

function paintShadowNotes() {
  document.querySelectorAll(".shadow-mic-note").forEach((note) => {
    note.textContent = shadowNoteText();
    note.classList.toggle("is-warning", shadowNoteIsWarning());
  });
}

function shadowMicErrorText(error) {
  const name = error && error.name ? error.name : "";
  if (["NotAllowedError", "PermissionDeniedError", "SecurityError"].includes(name)) {
    return "浏览器没有允许使用麦克风。仍可听原音跟读；要录音请在地址栏或系统设置里允许麦克风。";
  }
  if (["NotFoundError", "DevicesNotFoundError"].includes(name)) {
    return "没有找到可用的麦克风。仍可听原音跟读。";
  }
  if (["NotReadableError", "TrackStartError"].includes(name)) {
    return "麦克风正被别的程序占用。仍可听原音跟读。";
  }
  if (name === "OverconstrainedError") return "没有符合条件的麦克风。仍可听原音跟读。";
  return "没能打开麦克风。仍可听原音跟读。";
}

function setShadowMicError(message) {
  shadowMedia.micError = message;
  shadowMedia.notice = "";
  paintShadowNotes();
  document.querySelectorAll(".shadow-rec").forEach((button) => {
    const row = button.closest(".shadow-row");
    if (row && row.classList.contains("is-recording")) return;
    button.disabled = true;
    button.title = message;
    button.setAttribute("aria-label", `录音不可用：${message}`);
  });
}

function setShadowNotice(message) {
  shadowMedia.notice = message;
  paintShadowNotes();
}

function shadowMimeType() {
  if (typeof window.MediaRecorder === "undefined" || typeof window.MediaRecorder.isTypeSupported !== "function") return "";
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  return candidates.find((type) => window.MediaRecorder.isTypeSupported(type)) || "";
}

function paintShadowRowIdle(row, options = {}) {
  if (!row) return;
  row.classList.remove("is-recording");
  const record = row.querySelector(".shadow-rec");
  const support = shadowMicMessage();
  if (record) {
    record.classList.remove("is-recording");
    record.textContent = "● 录音";
    record.title = support || "用麦克风录下这一句，只在本页内存回放";
    record.setAttribute("aria-label", support ? `录音不可用：${support}` : "录音：录下这一句");
    record.disabled = Boolean(support);
  }
  const mine = row.querySelector(".shadow-mine");
  if (mine) {
    const index = Number(row.dataset.shadowIndex);
    const hasMine = options.hasMine !== undefined ? options.hasMine : shadowMedia.urls.has(index);
    mine.disabled = !hasMine;
    mine.classList.remove("is-playing");
    mine.setAttribute("aria-label", hasMine ? "我的：播放我的录音" : "我的：还没有录音");
    mine.title = hasMine ? "播放刚才的录音（只在本页内存，不上传）" : "录完这一句后可回放";
  }
}

function stopShadowMedia() {
  shadowMedia.recordRequest += 1;
  const current = shadowMedia.recording;
  shadowMedia.recording = null;
  if (current) {
    current.cancelled = true;
    current.finished = true;
    try {
      if (current.recorder && current.recorder.state !== "inactive") current.recorder.stop();
    } catch { /* already stopped */ }
    try {
      current.stream && current.stream.getTracks().forEach((track) => track.stop());
    } catch { /* already stopped */ }
    if (current.row && current.row.isConnected) paintShadowRowIdle(current.row);
  }
  if (shadowMedia.player) {
    try { shadowMedia.player.pause(); } catch { /* already stopped */ }
    try { shadowMedia.player.currentTime = 0; } catch { /* already stopped */ }
  }
  shadowMedia.player = null;
  shadowMedia.urls.forEach((url) => {
    try { URL.revokeObjectURL(url); } catch { /* already revoked */ }
  });
  shadowMedia.urls.clear();
}

function stopShadowRecordingFor(index, row) {
  const recording = shadowMedia.recording;
  if (!recording || recording.index !== index) {
    if (row) paintShadowRowIdle(row);
    return;
  }
  if (recording.finished) return;
  recording.finished = true;
  if (row) {
    row.classList.remove("is-recording");
    const record = row.querySelector(".shadow-rec");
    if (record) {
      record.classList.remove("is-recording");
      record.disabled = true;
      record.textContent = "… 保存";
      record.setAttribute("aria-label", "正在保存录音");
    }
  }
  try {
    if (recording.recorder && recording.recorder.state !== "inactive") recording.recorder.stop();
  } catch { /* already stopped */ }
  try {
    recording.stream && recording.stream.getTracks().forEach((track) => track.stop());
  } catch { /* already stopped */ }
}

async function startShadowRecording({ index, row, record }) {
  const support = shadowMicMessage();
  if (support) {
    if (!shadowMedia.micError) setShadowMicError(shadowRecorderSupport());
    return;
  }
  if (shadowMedia.recording) {
    const previous = shadowMedia.recording;
    shadowMedia.recording = null;
    previous.cancelled = true;
    previous.finished = true;
    try {
      if (previous.recorder && previous.recorder.state !== "inactive") previous.recorder.stop();
    } catch { /* already stopped */ }
    try {
      previous.stream && previous.stream.getTracks().forEach((track) => track.stop());
    } catch { /* already stopped */ }
    if (previous.row && previous.row.isConnected) paintShadowRowIdle(previous.row);
  }
  shadowMedia.notice = "";
  paintShadowNotes();
  const request = ++shadowMedia.recordRequest;
  record.disabled = true;
  record.textContent = "… 打开麦克风";
  record.setAttribute("aria-label", "正在打开麦克风");
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    if (request !== shadowMedia.recordRequest) return;
    if (row && row.isConnected) paintShadowRowIdle(row);
    setShadowMicError(shadowMicErrorText(error));
    return;
  }
  if (request !== shadowMedia.recordRequest || !row.isConnected) {
    stream.getTracks().forEach((track) => track.stop());
    return;
  }
  const mime = shadowMimeType();
  let recorder;
  try {
    recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  } catch {
    try {
      recorder = new MediaRecorder(stream);
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      paintShadowRowIdle(row);
      setShadowMicError("这个浏览器无法开始录音。仍可听原音跟读。");
      return;
    }
  }
  const recording = {
    index,
    row,
    stream,
    recorder,
    chunks: [],
    cancelled: false,
    finished: false,
  };
  shadowMedia.recording = recording;
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) recording.chunks.push(event.data);
  };
  recorder.onerror = () => {
    if (recording.cancelled) return;
    recording.cancelled = true;
    recording.finished = true;
    if (shadowMedia.recording === recording) shadowMedia.recording = null;
    try { stream.getTracks().forEach((track) => track.stop()); } catch { /* already stopped */ }
    if (row.isConnected) paintShadowRowIdle(row);
    setShadowNotice("录音中断了。可以再点录音试一次，或继续听原音跟读。");
  };
  recorder.onstop = () => {
    try { stream.getTracks().forEach((track) => track.stop()); } catch { /* already stopped */ }
    if (shadowMedia.recording === recording) shadowMedia.recording = null;
    if (recording.cancelled) {
      if (row.isConnected) paintShadowRowIdle(row);
      return;
    }
    const type = recorder.mimeType || (recording.chunks[0] && recording.chunks[0].type) || "audio/webm";
    const blob = new Blob(recording.chunks, { type });
    if (!blob.size) {
      if (row.isConnected) paintShadowRowIdle(row);
      setShadowNotice("这段录音是空的。请再录一次。");
      return;
    }
    const previousUrl = shadowMedia.urls.get(index);
    if (previousUrl) {
      try { URL.revokeObjectURL(previousUrl); } catch { /* already revoked */ }
    }
    const url = URL.createObjectURL(blob);
    shadowMedia.urls.set(index, url);
    if (row.isConnected) paintShadowRowIdle(row, { hasMine: true });
  };
  try {
    recorder.start();
  } catch {
    shadowMedia.recording = null;
    stream.getTracks().forEach((track) => track.stop());
    paintShadowRowIdle(row);
    setShadowMicError("这个浏览器无法开始录音。仍可听原音跟读。");
    return;
  }
  row.classList.add("is-recording");
  record.disabled = false;
  record.classList.add("is-recording");
  record.textContent = "■ 停止";
  record.setAttribute("aria-label", "停止录音");
  record.title = "停止录音并保存到本页内存回放";
}

function playShadowMine(index, row, button) {
  const url = shadowMedia.urls.get(index);
  if (!url) return;
  if (shadowMedia.player) {
    try { shadowMedia.player.pause(); } catch { /* already stopped */ }
    try { shadowMedia.player.currentTime = 0; } catch { /* already stopped */ }
    shadowMedia.player = null;
  }
  document.querySelectorAll(".shadow-mine.is-playing").forEach((item) => item.classList.remove("is-playing"));
  const audio = new Audio(url);
  shadowMedia.player = audio;
  button.classList.add("is-playing");
  const finish = () => {
    if (shadowMedia.player === audio) shadowMedia.player = null;
    button.classList.remove("is-playing");
  };
  audio.addEventListener("ended", finish);
  audio.addEventListener("error", () => {
    finish();
    setShadowNotice("这段录音在这台设备上放不出来。可以再录一次。");
  });
  const promise = audio.play();
  if (promise && typeof promise.catch === "function") {
    promise.catch(() => finish());
  }
}

function shadowRateButton(rate, label) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "shadow-rate-btn";
  button.textContent = label;
  button.dataset.shadowRate = String(rate);
  button.setAttribute("aria-pressed", String(Math.abs(shadowRate - rate) < 0.001));
  button.setAttribute("aria-label", `朗读语速：${label}`);
  button.addEventListener("click", () => {
    shadowRate = rate;
    document.querySelectorAll(".shadow-rate-btn").forEach((item) => {
      item.setAttribute("aria-pressed", String(Math.abs(Number(item.dataset.shadowRate) - shadowRate) < 0.001));
    });
  });
  return button;
}

function shadowRateGroup() {
  const group = document.createElement("div");
  group.className = "shadow-rate";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "朗读语速");
  group.append(
    shadowRateButton(SHADOW_SLOW_RATE, "慢速"),
    shadowRateButton(SHADOW_NORMAL_RATE, "正常")
  );
  return group;
}

function shadowProgressText(doneSet, total) {
  return `已跟读 ${shadowDoneCount(doneSet, total)} / ${total}`;
}

function shadowMicNote() {
  const note = document.createElement("p");
  note.className = "audio-tag shadow-mic-note";
  note.setAttribute("role", "status");
  note.setAttribute("aria-live", "polite");
  note.textContent = shadowNoteText();
  note.classList.toggle("is-warning", shadowNoteIsWarning());
  return note;
}

function shadowToggleButton() {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "shadow-toggle" + (state.shadowOn ? " is-on" : "");
  button.textContent = "跟读";
  button.setAttribute("aria-pressed", String(Boolean(state.shadowOn)));
  button.setAttribute("aria-label", "跟读");
  button.title = state.shadowOn ? "关闭跟读" : "打开跟读";
  button.addEventListener("click", () => {
    state.shadowOn = !state.shadowOn;
    if (!state.shadowOn) stopShadowMedia();
    render();
  });
  return button;
}

function shadowRowElement({
  index,
  sentence,
  chinese,
  lessonId,
  doneSet,
  doneTarget,
  progressEl,
  total,
  showSentence,
}) {
  const row = document.createElement("div");
  row.className = "shadow-row";
  row.dataset.shadowIndex = String(index);
  if (showSentence) {
    const body = document.createElement("div");
    body.className = "shadow-sentence";
    const en = document.createElement("p");
    en.className = "english shadow-sentence-en";
    en.textContent = sentence;
    body.append(en);
    if (chinese) {
      const zh = document.createElement("p");
      zh.className = "zh shadow-zh can-hide";
      zh.textContent = chinese;
      body.append(zh);
    }
    row.append(body);
  }
  const controls = document.createElement("div");
  controls.className = "shadow-controls";

  const original = document.createElement("button");
  original.type = "button";
  original.className = "shadow-btn shadow-orig";
  original.textContent = "▶ 原音";
  if (canSpeak()) {
    original.setAttribute("aria-label", `原音：用系统语音朗读这一句，${sentence}`);
    original.title = "用这台设备的系统语音朗读这一句，不是录音";
    original.addEventListener("click", () => speak(sentence, shadowRate));
  } else {
    original.disabled = true;
    original.setAttribute("aria-label", "原音：这台设备不能朗读");
    original.title = "这台设备没有系统朗读。英文仍可以看、可以练。";
  }

  const record = document.createElement("button");
  record.type = "button";
  record.className = "shadow-btn shadow-rec";
  record.textContent = "● 录音";
  const support = shadowMicMessage();
  if (support) {
    record.disabled = true;
    record.title = support;
    record.setAttribute("aria-label", `录音不可用：${support}`);
  } else {
    record.title = "用麦克风录下这一句，只在本页内存回放";
    record.setAttribute("aria-label", "录音：录下这一句");
  }
  record.addEventListener("click", () => {
    if (record.classList.contains("is-recording") || (shadowMedia.recording && shadowMedia.recording.index === index)) {
      stopShadowRecordingFor(index, row);
    } else {
      startShadowRecording({ index, row, record }).catch(() => {});
    }
  });

  const mine = document.createElement("button");
  mine.type = "button";
  mine.className = "shadow-btn shadow-mine";
  mine.textContent = "▶ 我的";
  mine.disabled = true;
  mine.setAttribute("aria-label", "我的：还没有录音");
  mine.title = "录完这一句后可回放";
  mine.addEventListener("click", () => playShadowMine(index, row, mine));

  const done = document.createElement("button");
  done.type = "button";
  done.className = "shadow-btn shadow-done";
  const check = document.createElement("span");
  check.className = "shadow-check";
  check.setAttribute("aria-hidden", "true");
  check.textContent = "✓";
  done.append(check, document.createTextNode(" 过"));
  const applyDone = () => {
    const isDone = doneSet.has(index);
    row.classList.toggle("is-done", isDone);
    if (doneTarget) doneTarget.classList.toggle("is-shadow-done", isDone);
    done.classList.toggle("is-done", isDone);
    done.setAttribute("aria-pressed", String(isDone));
    done.setAttribute("aria-label", isDone ? "过：取消这一句的已跟读标记" : "过：标记这一句为已跟读");
    done.title = isDone ? "已跟读，再点一次取消" : "标记这一句为已跟读";
    if (progressEl) progressEl.textContent = shadowProgressText(doneSet, total);
  };
  applyDone();
  done.addEventListener("click", () => {
    if (doneSet.has(index)) doneSet.delete(index);
    else doneSet.add(index);
    writeShadowDone(lessonId, doneSet);
    applyDone();
  });

  controls.append(original, record, mine, done);
  row.append(controls);
  return row;
}

function shadowBarElement(toggle) {
  const bar = document.createElement("div");
  bar.className = "shadow-bar";
  bar.append(toggle);
  return bar;
}

let gloss = null;

function closeGloss() {
  if (!gloss) return;
  document.removeEventListener("keydown", onGlossKey);
  document.removeEventListener("pointerdown", onGlossPointer, true);
  window.removeEventListener("resize", closeGloss);
  window.removeEventListener("scroll", closeGloss, true);
  gloss.anchor.classList.remove("is-open");
  gloss.anchor.setAttribute("aria-expanded", "false");
  gloss.backdrop.remove();
  gloss.card.remove();
  gloss = null;
}

function onGlossKey(event) {
  if (event.key === "Escape") closeGloss();
}

function onGlossPointer(event) {
  if (!gloss) return;
  if (gloss.card.contains(event.target) || gloss.anchor.contains(event.target)) return;
  closeGloss();
}

function placeGlossCard(anchor, card) {
  const rect = anchor.getBoundingClientRect();
  const pad = 12;
  const width = card.offsetWidth;
  const height = card.offsetHeight;
  let left = rect.left;
  let top = rect.bottom + 8;
  if (left + width > window.innerWidth - pad) left = window.innerWidth - pad - width;
  if (left < pad) left = pad;
  if (top + height > window.innerHeight - pad) top = rect.top - 8 - height;
  if (top < pad) top = pad;
  card.style.left = `${Math.round(left)}px`;
  card.style.top = `${Math.round(top)}px`;
}

function openGloss(anchor, mark) {
  if (gloss && gloss.anchor === anchor) {
    closeGloss();
    return;
  }
  closeGloss();
  anchor.classList.add("is-open");
  anchor.setAttribute("aria-expanded", "true");
  const mobile = window.matchMedia("(max-width: 859px)").matches;
  const backdrop = document.createElement("div");
  backdrop.className = "gloss-backdrop" + (mobile ? " is-center" : "");
  const card = document.createElement("div");
  card.className = "gloss-card" + (mobile ? " is-center" : "");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", mark.headword || "词卡");
  const kind = document.createElement("p");
  kind.className = "kicker";
  kind.textContent = mark.kind === "grammar" ? "语法" : mark.kind === "phrase" ? "短句" : "词汇";
  const word = document.createElement("p");
  word.className = "gloss-word";
  word.textContent = mark.headword || "";
  const row = document.createElement("div");
  row.className = "gloss-phonetic";
  if (mark.phonetic) {
    const ipa = document.createElement("span");
    ipa.className = "gloss-ipa";
    ipa.textContent = mark.phonetic;
    row.append(ipa);
  }
  const speakBtn = document.createElement("button");
  speakBtn.type = "button";
  speakBtn.className = "gloss-speak";
  speakBtn.setAttribute("aria-label", canSpeak() ? "朗读" : "这台设备不能朗读");
  speakBtn.title = canSpeak()
    ? "用这台设备的系统语音朗读，不是录音"
    : "这台设备没有系统朗读。英文仍可以看、可以练。";
  if (!canSpeak()) speakBtn.disabled = true;
  speakBtn.append(speakIcon());
  speakBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    speak(mark.headword || anchor.textContent);
  });
  row.append(speakBtn);
  const meta = document.createElement("div");
  meta.className = "gloss-meta";
  if (mark.pos) {
    const pos = document.createElement("span");
    pos.className = "gloss-pos " + glossPosClass(mark.pos);
    pos.textContent = mark.pos;
    meta.append(pos);
  }
  if (mark.sense_zh) {
    const meaning = document.createElement("p");
    meaning.className = "gloss-meaning";
    meaning.textContent = mark.sense_zh;
    meta.append(meaning);
  }
  const actions = document.createElement("div");
  actions.className = "gloss-mark-actions";
  appendKnowButtons(actions, mark.status, async (result) => {
    try {
      await api(`/api/headwords/${encodeURIComponent(mark.headword || mark.headword_id || "")}/mark`, {
        method: "POST",
        body: JSON.stringify({ result }),
      });
      closeGloss();
      const articleId = state.reading?.id;
      if (articleId && state.page === "reading" && pageId().itemId === articleId) {
        await refreshReadingInPlace(articleId);
      }
    } catch (error) {
      setError(error.message);
    }
  }, { alwaysShowUnknown: true });
  card.append(kind, word, row, meta, actions);
  document.body.append(backdrop, card);
  if (mobile) backdrop.addEventListener("click", closeGloss);
  else {
    placeGlossCard(anchor, card);
    document.addEventListener("pointerdown", onGlossPointer, true);
  }
  document.addEventListener("keydown", onGlossKey);
  window.addEventListener("resize", closeGloss);
  gloss = { anchor, card, backdrop };
  requestAnimationFrame(() => {
    if (gloss?.anchor === anchor) window.addEventListener("scroll", closeGloss, true);
  });
}

async function refreshReadingInPlace(articleId) {
  const current = state.reading;
  const updated = await api(`/api/readings/${encodeURIComponent(articleId)}`);
  if (
    current !== state.reading ||
    state.page !== "reading" ||
    pageId().itemId !== articleId ||
    !updated.passage
  ) return;

  current.passage = updated.passage;
  if (state.lesson === current) state.lesson.passage = updated.passage;
  const paragraphs = current.passage.paragraphs || [];
  if (!paragraphs.length) return;
  const index = Math.min(Math.max(0, state.readingIndex || 0), paragraphs.length - 1);
  state.readingIndex = index;
  const sentence = view.querySelector(".passage-card .passage-block .sentence");
  if (sentence) {
    const para = paragraphs[index];
    sentence.replaceWith(renderAnnotated(para.english, para.marks, "english sentence"));
  }
}

function appendKnowButtons(root, status, onPick, { alwaysShowUnknown = false } = {}) {
  const known = status === "known" || status === "due";
  const buttons = alwaysShowUnknown ? [["不会", "unknown"], ["会", "known"]] : [["会", "known"]];
  if (known && !alwaysShowUnknown) buttons.push(["还不会", "unknown"]);
  buttons.forEach(([label, result]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "gloss-mark-btn" + (result === "known" && known ? " is-on" : "");
    if (result === "known") button.classList.add("is-know");
    button.textContent = label;
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      onPick(result);
    });
    root.append(button);
  });
}

function glossPosClass(pos) {
  if (pos === "名词") return "is-noun";
  if (pos === "动词" || pos === "助动词" || pos === "动词短语") return "is-verb";
  if (pos === "短语") return "is-phrase";
  if (pos === "副词") return "is-adverb";
  return "is-grammar";
}

function usableMarks(english, marks) {
  if (!english || !marks || !marks.length) return [];
  const out = [];
  let lastEnd = 0;
  marks.forEach((item) => {
    const start = Number(item.start);
    const end = Number(item.end);
    if (!Number.isInteger(start) || !Number.isInteger(end)) return;
    if (start < lastEnd || end <= start || end > english.length) return;
    if (item.kind !== "vocab" && item.kind !== "grammar" && item.kind !== "phrase") return;
    out.push(item);
    lastEnd = end;
  });
  return out;
}

function markButton(text, mark) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "mark mark-" + mark.kind;
  button.textContent = text;
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-haspopup", "dialog");
  const kindLabel = mark.kind === "grammar" ? "语法" : mark.kind === "phrase" ? "短句" : "生词";
  button.setAttribute("aria-label", `${kindLabel} ${mark.headword || text}`);
  if (mark.status === "due") button.classList.add("is-due");
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    openGloss(button, mark);
  });
  return button;
}

function wordButton(surface) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "word-token";
  button.textContent = surface;
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-haspopup", "dialog");
  button.setAttribute("aria-label", `单词 ${surface}`);
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    openPlainWord(button, surface);
  });
  return button;
}

function plainTextPieces(text) {
  const pieces = [];
  const pattern = /[A-Za-z]+(?:['’-][A-Za-z]+)*/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) pieces.push({ type: "text", text: text.slice(last, match.index) });
    pieces.push({ type: "word", text: match[0] });
    last = match.index + match[0].length;
  }
  if (last < text.length) pieces.push({ type: "text", text: text.slice(last) });
  return pieces;
}

async function openPlainWord(button, surface) {
  if (gloss && gloss.anchor === button) {
    closeGloss();
    return;
  }
  try {
    const mark = await api(`/api/headwords/${encodeURIComponent(surface)}`);
    if (!button.isConnected) return;
    openGloss(button, mark);
  } catch (error) {
    setError(error.message);
  }
}

function renderAnnotated(english, marks, className) {
  const line = document.createElement("p");
  line.className = className || "english";
  const pieces = [];
  const list = usableMarks(english, marks);
  let cursor = 0;
  list.forEach((mark) => {
    if (mark.start > cursor) pieces.push(...plainTextPieces(english.slice(cursor, mark.start)));
    pieces.push({ type: "mark", text: english.slice(mark.start, mark.end), mark });
    cursor = mark.end;
  });
  if (cursor < english.length) pieces.push(...plainTextPieces(english.slice(cursor)));

  let cluster = [];
  const flushCluster = () => {
    if (!cluster.length) return;
    const unit = document.createElement("span");
    unit.className = "word-unit";
    unit.append(...cluster);
    line.append(unit);
    cluster = [];
  };
  pieces.forEach((piece) => {
    if (piece.type === "word") {
      cluster.push(wordButton(piece.text));
      return;
    }
    if (piece.type === "mark") {
      cluster.push(markButton(piece.text, piece.mark));
      return;
    }
    piece.text.split(/(\s+)/).forEach((chunk) => {
      if (!chunk) return;
      if (/^\s+$/.test(chunk)) {
        flushCluster();
        line.append(chunk);
      } else {
        cluster.push(document.createTextNode(chunk));
      }
    });
  });
  flushCluster();
  return line;
}

function renderScriptLine(line) {
  const block = document.createElement("div");
  block.className = "script";
  const who = document.createElement("p");
  who.className = "kicker";
  who.textContent = line.speaker_zh;
  const en = renderAnnotated(line.english, line.marks, "english sentence");
  const zh = document.createElement("p");
  zh.className = "zh can-hide";
  zh.textContent = line.chinese;
  block.append(who, en, zh, speakButton(line.english));
  return block;
}

const STEP_ORDER = ["vocab", "listen", "talk", "recap", "done"];

function stepIndex(step) {
  const index = STEP_ORDER.indexOf(step || "vocab");
  return index < 0 ? 0 : index;
}

function reached(step) {
  return stepIndex(progress()?.step) >= stepIndex(step);
}

function visitStep(step) {
  if (step === "listen") go("reading");
  else if (step === "talk") go("talk");
  else if (step === "recap" || step === "done") {
    state.aimRecap = true;
    if (state.page === "today") {
      render();
    } else go("today");
  } else go("vocab");
}

async function advanceTo(step) {
  if (!reached(step)) await saveProgress({ step });
  visitStep(step);
}

async function finishLesson() {
  if (progress()?.step === "done") {
    state.openLessonId = "";
    await loadCore();
    return;
  }
  await saveProgress({ step: "done" });
  state.openLessonId = "";
  await loadCore();
}

function continueLesson() {
  go("reading", state.today?.lesson_id);
}

async function openLesson(lessonId) {
  state.openLessonId = lessonId;
  state.flipped = false;
  try {
    state.lesson = await api(`/api/lessons/${lessonId}`);
    if (state.page === "talk") state.dialogue = await api(`/api/dialogue/${lessonId}`);
    visitStep(progress()?.step || "vocab");
    if (state.page === "today") render();
  } catch (error) {
    setError(error.message);
  }
}

function renderStepNav() {
  const nav = document.createElement("nav");
  nav.className = "step-nav";
  nav.setAttribute("aria-label", "本课步骤");
  const recapOn = state.page === "today" && reached("recap");
  [
    { id: "vocab", page: "vocab", label: "词汇" },
    { id: "listen", page: "reading", label: "听读" },
    { id: "talk", page: "talk", label: "对话" },
    { id: "recap", page: "today", label: "复盘" },
  ].forEach((item) => {
    const button = document.createElement("button");
    button.type = "button";
    const isOn = item.id === "recap" ? recapOn : state.page === item.page;
    button.className = "step-nav-btn" + (isOn ? " is-on" : "");
    button.textContent = item.label;
    if (!reached(item.id)) {
      button.disabled = true;
      button.title = "还没走到这一步";
    } else {
      button.addEventListener("click", () => visitStep(item.id));
    }
    nav.append(button);
  });
  return nav;
}

function todayDoneCount(queue) {
  return (queue || []).filter((item) => item.status === "done").length;
}

function lessonStatusNode(lessonNo, status) {
  const node = document.createElement("span");
  node.className = `today-index-no is-${status || "unread"}`;
  node.setAttribute("aria-hidden", "true");
  if (status === "done") node.append(heroIcon("check"));
  else node.textContent = String(lessonNo).padStart(2, "0");
  return node;
}

function lessonStatusTag(status) {
  if (status === "done") {
    const tag = document.createElement("span");
    tag.className = "today-index-status is-done";
    tag.setAttribute("aria-hidden", "true");
    tag.append(heroIcon("check"));
    return tag;
  }
  if (status === "current") {
    const tag = document.createElement("span");
    tag.className = "today-index-status is-current";
    tag.textContent = "正在读";
    return tag;
  }
  return null;
}

function lessonStatusText(status) {
  return status === "done" ? "已读完" : status === "current" ? "正在读" : "未开始";
}

const HERO_ICON_PATHS = {
  cap: "M3 9.5 12 5l9 4.5-9 4.5L3 9.5Zm2.2 2.2v3.1c0 1.7 3 3.2 6.8 3.2s6.8-1.5 6.8-3.2v-3.1",
  book: "M3 5.5A2.5 2.5 0 0 1 5.5 3H21v17H5.5A2.5 2.5 0 0 0 3 22V5.5Zm0 0A2.5 2.5 0 0 0 5.5 8H21",
  home: "m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1V10Z",
  sparkle: "m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Zm7 12 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z",
  talk: "M21 11.5a8.4 8.4 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.9-4.8a8.2 8.2 0 0 1-.9-4.2A8.4 8.4 0 0 1 12.5 4h.5a8.4 8.4 0 0 1 8 7.5Z",
  chart: "M3 3h6v18H3zM10 11h5v10h-5zM16 6h5v15h-5z",
  calendar: "M7 3v4m10-4v4M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z",
  clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  check: "M20 6 9 17l-5-5",
  info: "M12 10v6M12 7h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  sync: "M20 7v5h-5M4 17v-5h5m9-2a7 7 0 0 0-12-3M7 16a7 7 0 0 0 12-3",
  warning: "M12 9v4m0 4h.01M10.3 3.6 2.7 17a2 2 0 0 0 1.7 3h15.2a2 2 0 0 0 1.7-3L13.7 3.6a2 2 0 0 0-3.4 0Z",
  wifiOff: "M2 2l20 20M8.5 8.5A10 10 0 0 1 20 12.5M3.5 12.5A10 10 0 0 0 3 13m5.5 3.5A5 5 0 0 1 12 16m0 4h.01",
  arrow: "M5 12h14M13 6l6 6-6 6",
  chevronDown: "m6 9 6 6 6-6",
  star: "m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.4l6.1-.9L12 3Z",
};

function heroIcon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("hero-icon");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.9");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  path.setAttribute("d", HERO_ICON_PATHS[name] || HERO_ICON_PATHS.info);
  svg.append(path);
  return svg;
}

function todayStage(done, total) {
  if (!total) return "准备开始";
  if (done >= total) return "全部通关";
  if (done >= Math.ceil(total * 0.75)) return "最后冲刺";
  if (done >= Math.ceil(total * 0.4)) return "稳步进阶";
  if (done > 0) return "已经起步";
  return "准备开始";
}

function todayRing(queue) {
  const total = queue.length;
  if (!total) return "conic-gradient(var(--ring-track), var(--ring-track))";
  const step = 360 / total;
  const gap = Math.min(2.4, step * 0.16);
  const parts = [];
  queue.forEach((item, index) => {
    const start = index * step;
    const end = start + step - gap;
    const color = item.status === "done"
      ? "var(--ring-done)"
      : item.status === "current"
        ? "var(--ring-current)"
        : "var(--ring-unread)";
    parts.push(`${color} ${start}deg ${end}deg`, `transparent ${end}deg ${start + step}deg`);
  });
  return `conic-gradient(from -90deg, ${parts.join(", ")})`;
}

function todayStatusNode(due) {
  const hasCards = (due || []).length > 0;
  const status = document.createElement(hasCards ? "button" : "p");
  status.className = `today-status${hasCards ? " is-due is-action" : " is-clear"}`;
  const text = document.createElement("span");
  text.textContent = hasCards ? `待复习 ${due.length} 张` : "复习已清空";
  status.append(heroIcon(hasCards ? "clock" : "check"), text);
  if (hasCards) {
    status.type = "button";
    status.setAttribute("aria-label", `今天有 ${due.length} 张卡待复习，去复习`);
    status.title = "打开到期复习卡";
    status.append(heroIcon("chevronDown"));
    status.addEventListener("click", () => openReviewPopup());
  }
  return status;
}

function renderToday() {
  const root = document.createDocumentFragment();
  const due = state.due || [];
  const dueCount = due.length;
  const queue = state.today.lessons || [];
  const total = queue.length || Number(state.today.lesson_total) || 0;
  const doneCount = todayDoneCount(queue);
  const lesson = document.createElement("section");
  lesson.className = "card today-task";
  const viewingOther = Boolean(state.lesson && state.lesson.id !== state.today.lesson_id);
  const shownNo = viewingOther
    ? (queue.find((item) => item.id === state.lesson.id)?.lesson_no || state.today.lesson_no)
    : state.today.lesson_no;
  const cover = document.createElement("div");
  cover.className = "today-cover";
  const mark = document.createElement("div");
  mark.className = "today-mark is-current";
  mark.setAttribute("aria-hidden", "true");
  const markNo = document.createElement("span");
  markNo.className = "today-mark-no";
  markNo.textContent = String(shownNo).padStart(2, "0");
  mark.append(markNo);
  const body = document.createElement("div");
  body.className = "today-cover-body";
  const meta = document.createElement("div");
  meta.className = "today-meta";
  const levelPill = document.createElement("span");
  levelPill.className = "today-pill";
  levelPill.append(
    heroIcon("cap"),
    document.createTextNode(viewingOther ? (state.lesson.level || "CET-4") : state.today.level),
  );
  const indexPill = document.createElement("span");
  indexPill.className = "today-pill is-soft";
  indexPill.append(
    heroIcon("book"),
    document.createTextNode(
      viewingOther
        ? "回去看"
        : `第 ${state.today.lesson_no} / ${state.today.lesson_total || queue.length} 篇`,
    ),
  );
  meta.append(levelPill, indexPill);
  const title = document.createElement("h1");
  title.textContent = state.lesson?.title || "";
  const subtitle = document.createElement("p");
  subtitle.className = "today-zh-title";
  subtitle.textContent = viewingOther ? state.lesson.title_zh : state.today.title_zh;
  const sourceText = document.createElement("span");
  sourceText.textContent = state.lesson?.source_note || "原创种子课。朗读为系统朗读。";
  const source = document.createElement("p");
  source.className = "audio-tag today-source";
  source.append(heroIcon("info"), sourceText);
  body.append(meta, title, subtitle);
  const foot = document.createElement("div");
  foot.className = "today-foot";
  const action = document.createElement("button");
  action.type = "button";
  action.className = "primary";
  const actionText = document.createElement("span");
  if (viewingOther) {
    actionText.textContent = "回到正在学的课";
    action.addEventListener("click", async () => {
      state.openLessonId = "";
      await loadCore();
    });
  } else {
    actionText.textContent = state.today.action;
    action.addEventListener("click", continueLesson);
  }
  action.append(actionText, heroIcon("arrow"));
  foot.append(action);
  cover.append(mark, body, foot);
  lesson.append(cover);

  const energy = document.createElement("div");
  energy.className = "today-stats";
  const progressPanel = document.createElement("section");
  progressPanel.className = "card today-progress-panel";
  const ring = document.createElement("div");
  ring.className = "energy-ring";
  ring.style.background = todayRing(queue);
  ring.setAttribute("role", "img");
  ring.setAttribute("aria-label", `已读完 ${doneCount} 篇，共 ${total} 篇`);
  const ringCenter = document.createElement("div");
  ringCenter.className = "energy-ring-center";
  const ringValue = document.createElement("strong");
  ringValue.className = "energy-ring-value";
  ringValue.textContent = String(doneCount);
  const ringTotal = document.createElement("span");
  ringTotal.className = "energy-ring-total";
  ringTotal.textContent = `/ ${total}`;
  ringCenter.append(ringValue, ringTotal);
  ring.append(ringCenter);
  const energyCopy = document.createElement("div");
  energyCopy.className = "energy-copy";
  const energyKicker = document.createElement("p");
  energyKicker.className = "kicker";
  energyKicker.textContent = "本阶段进度";
  const energyTitle = document.createElement("h2");
  energyTitle.textContent = `已读完 ${doneCount} 篇`;
  const energyNote = document.createElement("p");
  energyNote.className = "audio-tag energy-note";
  energyTitle.textContent = `已读完 ${doneCount} 篇`;
  energyNote.textContent = `共 ${total} 篇 · ${todayStage(doneCount, total)}`;
  energyCopy.append(energyKicker, energyTitle, energyNote);
  progressPanel.append(ring, energyCopy);

  const reviewPanel = document.createElement("section");
  reviewPanel.className = "card today-review-panel";
  const reviewStatus = todayStatusNode(due);
  const reviewNote = document.createElement("p");
  reviewNote.className = "today-review-note";
  reviewNote.textContent = dueCount ? `有 ${dueCount} 张卡片待复习` : "今天没有到期卡片";
  reviewPanel.append(reviewStatus, reviewNote);
  energy.append(progressPanel, reviewPanel);

  source.classList.add("today-source-note");

  const page = document.createElement("div");
  page.className = "today-page";
  page.append(lesson, energy, source);
  if (queue.length) page.append(renderTodayShelf(queue));
  root.append(page);
  return root;
}

function renderTodayShelf(queue) {
  const shelf = document.createElement("section");
  shelf.className = "card today-shelf";
  const head = document.createElement("div");
  head.className = "today-shelf-head";
  const intro = document.createElement("div");
  const monthTitle = document.createElement("h2");
  monthTitle.textContent = "阅读";
  const monthHelp = document.createElement("p");
  monthHelp.className = "audio-tag";
  monthHelp.textContent = "每篇都是完整短文。点开就能读，不必按顺序。";
  intro.append(monthTitle, monthHelp);
  const done = queue.filter((item) => item.status === "done").length;
  const count = document.createElement("p");
  count.className = "today-count";
  count.textContent = `${done} / ${queue.length} 已读完`;
  head.append(intro, count);
  shelf.append(head);
  const titles = { 1: "校园", 2: "工作与出国", 3: "产品界面协作" };
  const groups = [];
  queue.forEach((item) => {
    const key = titles[item.month] ? item.month : 0;
    let group = groups.find((entry) => entry.key === key);
    if (!group) {
      group = { key, title: titles[key] || "其他", items: [] };
      groups.push(group);
    }
    group.items.push(item);
  });
  groups.forEach((group) => {
    const block = document.createElement("div");
    block.className = "shelf-group";
    const groupHead = document.createElement("div");
    groupHead.className = "shelf-group-head";
    const label = document.createElement("p");
    label.className = "shelf-label";
    label.textContent = group.title;
    const groupDone = group.items.filter((item) => item.status === "done").length;
    const groupCount = document.createElement("span");
    groupCount.className = "shelf-count";
    groupCount.textContent = `${groupDone}/${group.items.length}`;
    groupHead.append(label, groupCount);
    const list = document.createElement("ul");
    list.className = "today-index";
    group.items.forEach((item) => {
      const row = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "today-lesson-btn is-" + item.status;
      btn.setAttribute("aria-label", `${item.lesson_no}. ${item.title_zh}，${lessonStatusText(item.status)}`);
      const no = lessonStatusNode(item.lesson_no, item.status);
      const copy = document.createElement("span");
      copy.className = "today-index-copy";
      const name = document.createElement("p");
      name.className = "english";
      const reading = state.readings.find((entry) => entry.id === item.id);
      name.textContent = reading?.title || item.title_zh;
      copy.append(name);
      const subtitle = document.createElement("p");
      subtitle.className = "today-index-subtitle";
      subtitle.textContent = item.title_zh;
      copy.append(subtitle);
      const status = lessonStatusTag(item.status);
      if (status) btn.append(no, copy, status);
      else btn.append(no, copy);
      btn.addEventListener("click", () => go("reading", item.id));
      row.append(btn);
      list.append(row);
    });
    block.append(groupHead, list);
    shelf.append(block);
  });
  return shelf;
}

const REVIEW_IDLE_MS = 30000;
let reviewDialog = null;
let reviewCards = [];
let reviewTotal = 0;
let reviewDone = 0;
let reviewFlipped = false;
let reviewBusy = false;
let reviewError = "";
let reviewAutoShown = false;
let reviewIdleTimer = null;

function reviewKindLabel(kind) {
  return { word: "单词", phrase: "短语", grammar: "语法" }[kind] || "复习";
}

function clearReviewIdleTimer() {
  if (reviewIdleTimer !== null) {
    clearTimeout(reviewIdleTimer);
    reviewIdleTimer = null;
  }
}

function canAutoReview() {
  return state.page === "today"
    && !state.loading
    && !state.error
    && !state.conflict
    && !reviewAutoShown
    && !reviewDialog?.open
    && !document.querySelector("dialog[open]")
    && document.visibilityState === "visible"
    && (state.due || []).length > 0
    && !document.activeElement?.matches("input, textarea");
}

function scheduleReviewPopup() {
  clearReviewIdleTimer();
  if (!canAutoReview()) return;
  reviewIdleTimer = setTimeout(() => {
    reviewIdleTimer = null;
    if (!canAutoReview()) return;
    openReviewPopup();
  }, REVIEW_IDLE_MS);
}

function ensureReviewDialog() {
  if (reviewDialog) return reviewDialog;
  reviewDialog = document.createElement("dialog");
  reviewDialog.className = "review-dialog";
  reviewDialog.setAttribute("aria-labelledby", "review-dialog-title");
  reviewDialog.innerHTML = `
    <div class="review-dialog-head">
      <div>
        <p class="kicker">到期复习</p>
        <h2 id="review-dialog-title">翻牌复习</h2>
      </div>
      <button type="button" class="review-close" aria-label="关闭复习">×</button>
    </div>
    <p class="review-progress"></p>
    <div class="review-dialog-body"></div>
  `;
  reviewDialog.querySelector(".review-close").addEventListener("click", closeReviewPopup);
  reviewDialog.addEventListener("click", (event) => {
    if (event.target === reviewDialog) closeReviewPopup();
  });
  reviewDialog.addEventListener("close", () => {
    reviewFlipped = false;
    reviewBusy = false;
    reviewError = "";
  });
  document.body.append(reviewDialog);
  return reviewDialog;
}

function openReviewPopup() {
  const due = state.due || [];
  if (!due.length || reviewDialog?.open) return;
  reviewCards = due.slice();
  reviewTotal = reviewCards.length;
  reviewDone = 0;
  reviewFlipped = false;
  reviewBusy = false;
  reviewError = "";
  reviewAutoShown = true;
  clearReviewIdleTimer();
  const dialog = ensureReviewDialog();
  dialog.showModal();
  renderReviewPopup();
}

function closeReviewPopup() {
  if (reviewDialog?.open) reviewDialog.close();
  reviewFlipped = false;
  reviewBusy = false;
  reviewError = "";
}

function reviewFaceFront(card) {
  const face = document.createElement("div");
  face.className = "review-face review-front";
  const kind = document.createElement("span");
  kind.className = "review-kind";
  kind.textContent = reviewKindLabel(card.kind);
  const word = document.createElement("p");
  word.className = "review-word";
  word.textContent = card.english || "";
  face.append(kind, word);
  if (card.phonetic) {
    const phonetic = document.createElement("p");
    phonetic.className = "review-phonetic";
    phonetic.textContent = card.phonetic;
    face.append(phonetic);
  }
  const hint = document.createElement("p");
  hint.className = "review-front-hint";
  hint.textContent = "点一下，看看它的意思和例句";
  face.append(hint);
  return face;
}

function reviewFaceBack(card) {
  const face = document.createElement("div");
  face.className = "review-face review-back";
  const meaning = document.createElement("p");
  meaning.className = "review-meaning";
  meaning.textContent = card.chinese || "";
  face.append(meaning);
  if (card.note_zh) {
    const note = document.createElement("p");
    note.className = "review-note";
    note.textContent = card.note_zh;
    face.append(note);
  }
  if (card.example_en || card.example_zh) {
    const example = document.createElement("div");
    example.className = "review-example";
    if (card.example_en) {
      const en = document.createElement("p");
      en.className = "review-example-en";
      en.textContent = card.example_en;
      example.append(en);
    }
    if (card.example_zh) {
      const zh = document.createElement("p");
      zh.className = "review-example-zh";
      zh.textContent = card.example_zh;
      example.append(zh);
    }
    face.append(example);
  }
  if (card.lesson_title_zh) {
    const source = document.createElement("p");
    source.className = "review-source";
    source.textContent = `来自：${card.lesson_title_zh}`;
    face.append(source);
  }
  return face;
}

function renderReviewPopup() {
  if (!reviewDialog || !reviewDialog.open) return;
  const progress = reviewDialog.querySelector(".review-progress");
  const body = reviewDialog.querySelector(".review-dialog-body");
  body.replaceChildren();
  if (!reviewCards.length) {
    progress.textContent = `${reviewTotal} / ${reviewTotal} 张`;
    const done = document.createElement("div");
    done.className = "review-done";
    const icon = document.createElement("span");
    icon.className = "review-done-icon";
    icon.append(heroIcon("check"));
    const title = document.createElement("h3");
    title.textContent = reviewTotal ? "今天要复习的卡都过完了" : "今天没有到期复习卡";
    const note = document.createElement("p");
    note.textContent = reviewTotal ? "明天再来看看，或者去阅读下一篇。" : "先继续读今天的内容。";
    const close = document.createElement("button");
    close.type = "button";
    close.className = "primary";
    close.textContent = "关闭";
    close.addEventListener("click", closeReviewPopup);
    done.append(icon, title, note, close);
    body.append(done);
    return;
  }
  const card = reviewCards[0];
  progress.textContent = `第 ${reviewDone + 1} / ${reviewTotal} 张`;
  const flip = document.createElement("button");
  flip.type = "button";
  flip.className = "review-flip" + (reviewFlipped ? " is-flipped" : "");
  flip.setAttribute("aria-label", reviewFlipped ? "返回英文面" : "翻开看解释");
  const inner = document.createElement("div");
  inner.className = "review-flip-inner";
  inner.append(reviewFaceFront(card), reviewFaceBack(card));
  flip.append(inner);
  flip.addEventListener("click", () => {
    if (reviewBusy) return;
    reviewFlipped = !reviewFlipped;
    renderReviewPopup();
  });
  body.append(flip);
  if (reviewFlipped) {
    const actions = document.createElement("div");
    actions.className = "review-actions";
    [
      ["forgot", "忘了"],
      ["fuzzy", "模糊"],
      ["remembered", "记得"],
    ].forEach(([id, label]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "grade " + id;
      button.textContent = label;
      button.disabled = reviewBusy;
      button.addEventListener("click", () => gradeReviewPopup(id, button));
      actions.append(button);
    });
    body.append(actions);
  } else {
    const hint = document.createElement("p");
    hint.className = "review-hint";
    hint.textContent = "先想一想，再点卡片翻开。";
    body.append(hint);
  }
  if (reviewError) {
    const error = document.createElement("p");
    error.className = "review-error";
    error.textContent = reviewError;
    body.append(error);
  }
}

async function gradeReviewPopup(result, button) {
  if (reviewBusy || !reviewCards.length) return;
  const card = reviewCards[0];
  const expressionId = card.expression_id || card.id;
  reviewBusy = true;
  reviewError = "";
  reviewDialog.querySelectorAll(".review-actions .grade").forEach((item) => {
    item.disabled = true;
  });
  if (button) button.textContent = "保存中…";
  try {
    const saved = await api(`/api/review/cards/${encodeURIComponent(expressionId)}/result`, {
      method: "POST",
      body: JSON.stringify({
        result,
        operation_id: Offline.newOperationId(),
        expected_due: card.due_at,
      }),
    });
    if (saved.pending_sync) state.notice = "已记下，回家后写入。";
    state.due = (state.due || []).filter((item) => (item.expression_id || item.id) !== expressionId);
    if (state.today) state.today.due_count = state.due.length;
    reviewCards.shift();
    reviewDone += 1;
    reviewFlipped = false;
    reviewBusy = false;
    paintTodayReviewStatus();
    paintSync();
    renderReviewPopup();
  } catch (error) {
    reviewBusy = false;
    reviewError = error.message || "保存失败，请重试。";
    renderReviewPopup();
  }
}

function paintTodayReviewStatus() {
  const due = state.due || [];
  if (state.today) state.today.due_count = due.length;
  const status = document.querySelector(".today-status");
  if (status) status.replaceWith(todayStatusNode(due));
  const dueChip = document.querySelector(".energy-chip.is-due");
  if (dueChip) {
    dueChip.replaceChildren(
      heroIcon(due.length ? "clock" : "check"),
      document.createTextNode(due.length ? `待复习 ${due.length} 张` : "复习已清空"),
    );
  }
  const energyNote = document.querySelector(".energy-note");
  if (energyNote) {
    energyNote.textContent = due.length
      ? `还有 ${due.length} 张卡到期，先复习再继续。`
      : "今天没有到期复习，按自己的节奏继续。";
  }
}

function renderRecap() {
  const panel = document.createElement("section");
  panel.className = "card";
  panel.id = "lesson-recap";
  const kicker = document.createElement("p");
  kicker.className = "kicker";
  kicker.textContent = "复盘";
  const title = document.createElement("h2");
  title.textContent = "本课表达";
  const help = document.createElement("p");
  help.className = "audio-tag";
  help.textContent = "对照一下刚学的词。学词汇时评过的已经在复习里。要回去改对话，点返回。";
  const list = document.createElement("ul");
  list.className = "list";
  (state.lesson.expressions || []).forEach((item) => {
    const row = document.createElement("li");
    const en = document.createElement("p");
    en.className = "english";
    en.style.fontSize = "1.2rem";
    en.textContent = item.english;
    const zh = document.createElement("p");
    zh.className = "zh can-hide";
    zh.textContent = item.chinese;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ghost";
    button.textContent = "加入复习";
    button.addEventListener("click", async () => {
      const card = await api("/api/review/cards", {
        method: "POST",
        body: JSON.stringify({ expression_id: item.id }),
      });
      button.textContent = card.created ? "已加入" : "已有这张卡";
    });
    row.append(en, zh, button);
    list.append(row);
  });
  const actions = document.createElement("div");
  actions.className = "talk-actions";
  const back = document.createElement("button");
  back.type = "button";
  back.className = "ghost";
  back.textContent = "返回对话";
  back.addEventListener("click", () => visitStep("talk"));
  const done = document.createElement("button");
  done.type = "button";
  done.className = "primary";
  const already = progress()?.step === "done";
  const viewingOther = Boolean(state.openLessonId && state.openLessonId !== state.today.lesson_id);
  const hasNext = Boolean(state.today?.has_next);
  if (already) {
    done.textContent = viewingOther ? "回到正在学的课" : "这一课已经完成";
    done.disabled = !viewingOther;
    if (viewingOther) {
      done.addEventListener("click", async () => {
        state.openLessonId = "";
        await loadCore();
      });
    }
  } else {
    done.textContent = hasNext ? "完成本课，接着下一课" : "完成本课";
    done.addEventListener("click", () => finishLesson());
  }
  actions.append(back, done);
  panel.append(kicker, title, help, list, actions);
  return panel;
}

function vocabItemKey(item) {
  return String(item?.headword_id || item?.id || item?.english || "");
}

function vocabVisibleKey() {
  const items = state.vocabQueue || [];
  if (!items.length) return "";
  const index = Math.min(Math.max(0, state.vocabIndex || 0), items.length - 1);
  return `${vocabItemKey(items[index])}#${index}`;
}

function normalizeRecallAnswer(text) {
  return String(text || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/[.!?。！？…]+$/u, "")
    .trim();
}

function recallKindLabel(item) {
  if (item?.pos) return String(item.pos);
  if (item?.kind === "grammar") return "语法";
  if (item?.kind === "phrase") return "短语";
  return "单词";
}

function renderVocab() {
  const root = document.createDocumentFragment();
  const items = state.vocabQueue || [];
  if (state.recallCard) {
    const feedback = state.recallCard;
    const card = renderVocabRecallCard(feedback.item, feedback.index, feedback.total, feedback);
    root.append(cardDeck(card, feedback.index, feedback.total, async next => {
      if (state.recallCard?.saving) return;
      state.recallCard = null;
      state.recallDraft = "";
      state.recallDraftKey = "";
      const queue = state.vocabQueue || [];
      state.vocabIndex = queue.length ? Math.min(Math.max(0, next), queue.length - 1) : 0;
      state.flipped = false;
      render();
    }, "生词", { onlyPrev: true }));
    return root;
  }
  if (!items.length) {
    root.append(banner("empty", "这些词都标过会了。到期漏出时会再出现。"));
    return root;
  }
  const index = Math.min(Math.max(0, state.vocabIndex || 0), items.length - 1);
  state.vocabIndex = index;
  const item = items[index];
  const isRecall = item.status === "due";
  const card = isRecall ? renderVocabRecallCard(item, index, items.length, null) : renderTeachCard(item, index, items.length);
  root.append(cardDeck(card, index, items.length, async next => {
    if (state.recallCard?.saving) return;
    state.recallCard = null;
    state.recallDraft = "";
    state.recallDraftKey = "";
    state.vocabIndex = next;
    state.flipped = false;
    render();
  }, "生词", isRecall ? { onlyPrev: true } : {}));
  return root;
}

async function markQueueItem(item, result) {
  try {
    await api(`/api/headwords/${encodeURIComponent(item.headword_id || item.english)}/mark`, {
      method: "POST",
      body: JSON.stringify({ result }),
    });
    state.flipped = false;
    await loadCore();
    return true;
  } catch (error) {
    setError(error.message);
    return false;
  }
}

async function submitVocabRecall(item, rawAnswer, index, total) {
  const key = vocabItemKey(item);
  if (state.recallCard && state.recallCard.key === key) return;
  const answer = String(rawAnswer || "").trim();
  const normalized = normalizeRecallAnswer(answer);
  if (!normalized) {
    const input = view.querySelector(".recall-input");
    if (input) {
      input.setAttribute("aria-invalid", "true");
      input.focus();
    }
    return;
  }
  const correct = normalized === normalizeRecallAnswer(item.english);
  state.recallCard = {
    key,
    item,
    answer,
    correct,
    marked: false,
    saving: true,
    index,
    total,
  };
  state.recallDraft = "";
  state.recallDraftKey = "";
  render();
  const ok = await markQueueItem(item, correct ? "known" : "unknown");
  if (state.recallCard && state.recallCard.key === key) {
    state.recallCard.saving = false;
    state.recallCard.marked = ok;
    render();
  }
}

async function advanceVocabRecall() {
  const feedback = state.recallCard;
  if (!feedback || feedback.saving) return;
  const key = feedback.key;
  if (!feedback.marked) {
    feedback.saving = true;
    render();
    const ok = await markQueueItem(feedback.item, feedback.correct ? "known" : "unknown");
    if (!state.recallCard || state.recallCard.key !== key) return;
    feedback.saving = false;
    feedback.marked = ok;
    if (!ok) {
      render();
      return;
    }
  }
  if (!state.recallCard || state.recallCard.key !== key) return;
  const items = state.vocabQueue || [];
  const currentIndex = Math.min(Math.max(0, state.vocabIndex || 0), Math.max(0, items.length - 1));
  const itemIndex = items.findIndex(item => vocabItemKey(item) === key);
  let nextIndex = currentIndex;
  if (itemIndex === currentIndex) nextIndex = currentIndex + 1;
  state.recallCard = null;
  state.recallDraft = "";
  state.recallDraftKey = "";
  state.flipped = false;
  state.vocabIndex = items.length ? Math.min(Math.max(0, nextIndex), items.length - 1) : 0;
  render();
}

function vocabDots(index, total) {
  const bar = document.createElement("div");
  bar.className = "vocab-bar";
  bar.setAttribute("aria-hidden", "true");
  const fill = document.createElement("span");
  fill.className = "vocab-bar-fill";
  fill.style.width = `${total ? Math.max(8, ((index + 1) / total) * 100) : 0}%`;
  bar.append(fill);
  return bar;
}

async function showVocabCard(index, phase) {
  state.flipped = false;
  state.vocabIndex = index;
  state.vocabPhase = phase || "learn";
  render();
}

let recallPreview = null;

function cardDeck(card, index, total, changePage, label, options = {}) {
  const deck = document.createElement("section");
  deck.className = "study-deck";
  deck.tabIndex = 0;
  deck.setAttribute("aria-label", `${label}，第 ${index + 1} 页，共 ${total} 页`);
  deck.append(card);
  let busy = false;
  async function move(delta) {
    if (busy || index + delta < 0 || index + delta >= total) return;
    if (options.onlyPrev && !card.querySelector("[data-deck-next]") && delta > 0) return;
    busy = true;
    const keepFocus = deck.contains(document.activeElement);
    try {
      await changePage(index + delta);
      const next = view.querySelector(".study-deck");
      if (next && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        next.firstElementChild.animate([{ transform: `translateX(${delta * 12}px)`, opacity: .85 }, {}], { duration: 160 });
      }
      if (keepFocus) next?.focus({ preventScroll: true });
    } catch (error) {
      setError(error.message);
    } finally {
      busy = false;
    }
  }
  const nextControl = card.querySelector("[data-deck-next]");
  const controlsNext = Boolean(nextControl || options.onlyPrev);
  for (const delta of controlsNext ? [-1] : [-1, 1]) {
    const arrow = document.createElement("button");
    arrow.type = "button";
    arrow.className = "deck-arrow " + (delta < 0 ? "prev" : "next");
    if (controlsNext && delta < 0) {
      arrow.setAttribute("aria-label", "上一个");
      arrow.textContent = "‹ 上一个";
    } else {
      arrow.setAttribute("aria-label", delta < 0 ? "上一页" : "下一页");
      arrow.textContent = delta < 0 ? "‹" : "›";
    }
    arrow.disabled = index + delta < 0 || index + delta >= total;
    arrow.onclick = () => move(delta);
    deck.append(arrow);
  }
  if (nextControl) {
    nextControl.disabled = index + 1 >= total;
    nextControl.addEventListener("click", (event) => {
      event.stopPropagation();
      move(1);
    });
  }
  deck.onkeydown = event => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key) || event.altKey || event.ctrlKey || event.shiftKey) return;
    if (options.onlyPrev && event.key === "ArrowRight" && !card.querySelector("[data-deck-next]")) return;
    event.preventDefault();
    move(event.key === "ArrowRight" ? 1 : -1);
  };
  let start = null;
  let suppressClick = false;
  deck.onpointerdown = event => {
    start = null;
    suppressClick = false;
    if (!event.isPrimary || event.button !== 0 || event.target.closest("button:not(.vocab-flip), input, textarea, a")) return;
    start = { x: event.clientX, y: event.clientY, id: event.pointerId };
  };
  deck.onpointercancel = () => { start = null; };
  deck.onpointerup = event => {
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    start = null;
    if (Math.abs(dx) < 42 || Math.abs(dx) < Math.abs(dy) * 1.5 || window.getSelection()?.toString()) return;
    suppressClick = true;
    move(dx < 0 ? 1 : -1);
  };
  deck.addEventListener("click", event => {
    if (suppressClick) { event.preventDefault(); event.stopPropagation(); }
  }, true);
  return deck;
}

function vocabHead(label, index, total) {
  const head = document.createElement("div");
  head.className = "vocab-head";
  const kicker = document.createElement("p");
  kicker.className = "kicker";
  kicker.textContent = `${label} ${index + 1}/${total}`;
  head.append(kicker, vocabDots(index, total));
  return head;
}

function hasGrammarTeach(item) {
  const teach = item && item.teach;
  if (!teach) return false;
  return Boolean(
    teach.ask ||
    teach.ask_en ||
    (teach.replies && teach.replies.length) ||
    (teach.swaps && teach.swaps.length) ||
    teach.why_title
  );
}

function fillAsk(template, fallback, swap) {
  if (!template) return fallback || "";
  if (!swap) return fallback || template.replaceAll("{en}", "").replaceAll("{zh}", "").trim();
  return template.replaceAll("{en}", swap.en || "").replaceAll("{zh}", swap.zh || "");
}

function exampleKind(kind) {
  if (kind === "grammar") return "grammar";
  if (kind === "phrase") return "phrase";
  return "vocab";
}

function fillExample(node, sentence, terms, kind) {
  node.replaceChildren();
  const text = sentence || "";
  const needles = [...new Set((terms || []).map((term) => String(term || "").trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  if (!text || !needles.length) {
    node.textContent = text;
    return;
  }
  const lower = text.toLowerCase();
  let cursor = 0;
  while (cursor < text.length) {
    let best = null;
    needles.forEach((needle) => {
      const target = needle.toLowerCase();
      let from = cursor;
      while (from < text.length) {
        const at = lower.indexOf(target, from);
        if (at < 0) break;
        const before = at === 0 || /[^a-z0-9]/i.test(text[at - 1]);
        const afterAt = at + needle.length;
        const after = afterAt >= text.length || /[^a-z0-9]/i.test(text[afterAt]);
        if (before && after && (!best || at < best.at || (at === best.at && needle.length > best.needle.length))) {
          best = { at, needle };
          break;
        }
        from = at + 1;
      }
    });
    if (!best) {
      node.append(text.slice(cursor));
      break;
    }
    if (best.at > cursor) node.append(text.slice(cursor, best.at));
    const hit = document.createElement("span");
    hit.className = "example-hit example-hit-" + exampleKind(kind);
    hit.textContent = text.slice(best.at, best.at + best.needle.length);
    node.append(hit);
    cursor = best.at + best.needle.length;
  }
}

function teachLabel(text) {
  const label = document.createElement("p");
  label.className = "teach-label";
  label.textContent = text;
  return label;
}

function renderGrammarTeach(item) {
  const teach = item.teach || {};
  const block = document.createElement("div");
  block.className = "teach-block grammar-teach";
  const swaps = teach.swaps || [];
  let selected = swaps.find((itemSwap) => item.example_en && item.example_en.includes(itemSwap.en)) || swaps[0] || null;

  const askEn = () => fillAsk(teach.ask_en, item.example_en, selected);
  const askZh = () => fillAsk(teach.ask_zh, item.example_zh, selected);

  const ask = document.createElement("section");
  ask.className = "teach-section";
  const line = document.createElement("div");
  line.className = "teach-ask-line";
  const en = document.createElement("p");
  en.className = "teach-example";
  const zh = document.createElement("p");
  zh.className = "zh can-hide";
  const speak = speakButton(askEn());
  line.append(en, speak);
  ask.append(teachLabel(teach.ask || "怎么问"), line, zh);

  const replyBox = document.createElement("section");
  replyBox.className = "teach-section";
  if (teach.replies && teach.replies.length) {
    replyBox.append(teachLabel("怎么回答"));
    teach.replies.forEach((reply) => {
      const row = document.createElement("p");
      row.className = "teach-reply";
      const label = document.createElement("span");
      const mark = replyMarkKind(reply.zh);
      if (mark) {
        label.className = "teach-reply-mark teach-reply-mark-" + mark;
        label.setAttribute("aria-label", reply.zh);
        label.append(markIcon(mark));
      } else {
        label.className = "teach-reply-zh can-hide";
        label.textContent = reply.zh;
      }
      const english = document.createElement("span");
      english.className = "teach-reply-en";
      english.textContent = reply.en;
      row.append(label, english);
      replyBox.append(row);
    });
  }

  const swapBox = document.createElement("section");
  swapBox.className = "teach-section";
  const swapButtons = [];
  if (swaps.length) {
    swapBox.append(teachLabel("换个词试试"));
    const row = document.createElement("div");
    row.className = "teach-swaps";
    swaps.forEach((swap) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "teach-swap";
      button.dataset.en = swap.en;
      const zhPart = document.createElement("span");
      zhPart.className = "can-hide";
      zhPart.textContent = swap.zh;
      const enPart = document.createElement("span");
      enPart.textContent = swap.en;
      button.append(zhPart, enPart);
      button.addEventListener("click", () => {
        selected = swap;
        refreshAsk();
      });
      swapButtons.push(button);
      row.append(button);
    });
    swapBox.append(row);
  }

  function refreshAsk() {
    const english = askEn();
    fillExample(en, english, [item.english, selected && selected.en], item.kind);
    zh.textContent = askZh();
    speak.dataset.speak = english;
    swapButtons.forEach((button) => {
      const on = button.dataset.en === (selected && selected.en);
      button.classList.toggle("is-on", on);
      button.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  refreshAsk();

  block.append(ask);
  if (teach.replies && teach.replies.length) block.append(replyBox);
  if (swaps.length) block.append(swapBox);
  if (teach.why_title || (teach.why_lines && teach.why_lines.length)) {
    const why = document.createElement("section");
    why.className = "teach-why";
    const title = document.createElement("p");
    title.className = "teach-why-title";
    title.textContent = teach.why_title || "为什么？";
    why.append(title);
    (teach.why_lines || []).forEach((lineText) => {
      const p = document.createElement("p");
      p.className = "teach-why-line";
      p.textContent = lineText;
      why.append(p);
    });
    block.append(why);
  }
  block.append(renderGrammarMore(item, true));
  return block;
}

function grammarExplainEntry(id) {
  return state.grammarExplain[id] || { status: "", text: "", message: "", question: "" };
}

function renderGrammarMore(item, autoExplain) {
  const box = document.createElement("div");
  box.className = "teach-more";
  const start = document.createElement("button");
  start.type = "button";
  start.className = "teach-more-btn";
  start.setAttribute("aria-label", "更详细一点");
  start.title = "更详细一点";
  start.append(strokeIcon("M4 7h16M4 12h16M4 17h10"));
  const out = document.createElement("div");
  let askOpen = false;

  function paint() {
    const current = grammarExplainEntry(item.id);
    const busy = current.status === "loading";
    out.replaceChildren();
    start.hidden = Boolean(current.text);
    start.disabled = busy;
    row.hidden = start.hidden && !row.querySelector(".speak");
    if (autoExplain && busy && !current.text) {
      out.append(banner("loading", "正在对照讲解…"));
    }
    if (current.text) {
      out.append(renderAiPanel(item, current, busy));
    }
    if (current.status === "error") {
      out.append(
        banner("empty", current.message || "讲解失败。", () => {
          requestExplain(current.question || "");
        })
      );
    }
  }

  function renderAiPanel(card, current, busy) {
    const panel = document.createElement("section");
    panel.className = "teach-ai";
    const kicker = document.createElement("p");
    kicker.className = "kicker";
    kicker.textContent = "DeepSeek 讲解";
    const note = document.createElement("p");
    note.className = "teach-explain";
    note.textContent = current.text;
    if (current.question) {
      const asked = document.createElement("p");
      asked.className = "teach-ask-q";
      asked.textContent = "问：" + current.question;
      panel.append(kicker, asked, note);
    } else {
      panel.append(kicker, note);
    }
    const foot = document.createElement("div");
    foot.className = "teach-ai-foot";
    const askBtn = document.createElement("button");
    askBtn.type = "button";
    askBtn.className = "teach-ai-tool";
    askBtn.setAttribute("aria-expanded", askOpen ? "true" : "false");
    askBtn.setAttribute("aria-label", "问 DeepSeek");
    askBtn.title = "问一句";
    askBtn.disabled = busy;
    askBtn.append(strokeIcon("M21 15a2 2 0 0 1-2 2H8l-4 4V5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2z"));
    askBtn.addEventListener("click", () => {
      askOpen = !askOpen;
      paint();
      if (askOpen) {
        const field = box.querySelector(".teach-ask-input");
        field?.focus();
      }
    });
    const refresh = document.createElement("button");
    refresh.type = "button";
    refresh.className = "teach-ai-tool";
    refresh.setAttribute("aria-label", "重新讲解");
    refresh.title = "重新讲解";
    refresh.disabled = busy;
    refresh.append(strokeIcon("M21 12a9 9 0 1 1-3-6.7M21 3v6h-6"));
    refresh.addEventListener("click", () => {
      askOpen = false;
      requestExplain("").catch(() => {});
    });
    foot.append(askBtn, refresh);
    if (askOpen) {
      const form = document.createElement("form");
      form.className = "teach-ask";
      const field = document.createElement("input");
      field.className = "teach-ask-input";
      field.type = "text";
      field.maxLength = 200;
      field.setAttribute("aria-label", "向 DeepSeek 提问");
      field.placeholder = "例如：为什么不能说 Yes, I'm?";
      const send = document.createElement("button");
      send.type = "submit";
      send.className = "ghost";
      send.textContent = "问";
      send.disabled = busy;
      form.append(field, send);
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const question = field.value.trim();
        if (!question) {
          field.focus();
          return;
        }
        askOpen = false;
        requestExplain(question).catch(() => {});
      });
      panel.append(form);
    }
    panel.append(foot);
    return panel;
  }

  async function requestExplain(question) {
    const lessonId = item.lesson_id || state.lesson?.id;
    if (!item.id || !lessonId) return;
    const previous = grammarExplainEntry(item.id);
    state.grammarExplain[item.id] = {
      status: "loading",
      text: previous.text || "",
      message: "",
      question: question || "",
    };
    paint();
    try {
      const result = await api(
        `/api/lessons/${encodeURIComponent(lessonId)}/expressions/${encodeURIComponent(item.id)}/explain`,
        { method: "POST", body: JSON.stringify({ question: question || "" }) }
      );
      state.grammarExplain[item.id] = {
        status: "ok",
        text: result.explain_zh || "这一条暂时没有更多说明。",
        message: "",
        question: question || "",
      };
    } catch (error) {
      state.grammarExplain[item.id] = {
        status: "error",
        text: previous.text || "",
        message: error.message,
        question: question || "",
      };
    }
    paint();
    const target = box.querySelector(".teach-ai") || box;
    target.scrollIntoView({ block: "end", behavior: "smooth" });
  }

  start.addEventListener("click", () => {
    requestExplain("").catch(() => {});
  });
  if (autoExplain && !grammarExplainEntry(item.id).status) {
    queueMicrotask(() => {
      if (!grammarExplainEntry(item.id).status) requestExplain("").catch(() => {});
    });
  }
  const row = document.createElement("div");
  row.className = "teach-more-row";
  row.append(start);
  if (!autoExplain && item.example_en) row.append(speakButton(item.example_en));
  box.append(row, out);
  paint();
  return box;
}

function renderVocabRecallCard(item, index, total, feedback) {
  const card = document.createElement("section");
  card.className = "card vocab-card teach-card recall-spell-card"
    + (feedback ? (feedback.correct ? " is-correct" : " is-wrong") : "");
  const face = document.createElement("div");
  face.className = "vocab-face recall-face";
  if (!feedback) {
    const hint = document.createElement("p");
    hint.className = "kicker recall-kind";
    hint.textContent = `${recallKindLabel(item)} · 看中文拼英文`;
    const meaning = document.createElement("p");
    meaning.className = "teach-meaning recall-meaning";
    meaning.textContent = item.chinese;
    face.append(hint, meaning);
    if (item.example_zh) {
      const zh = document.createElement("p");
      zh.className = "zh recall-example-zh";
      zh.textContent = item.example_zh;
      face.append(zh);
    }
    const actions = document.createElement("div");
    actions.className = "vocab-actions";
    const form = document.createElement("form");
    form.className = "recall-form";
    const input = document.createElement("input");
    input.type = "text";
    input.className = "recall-input";
    input.name = "recall-answer";
    input.placeholder = item.kind === "phrase" || item.kind === "grammar" ? "输入完整英文" : "输入英文";
    input.autocomplete = "off";
    input.autocapitalize = "off";
    input.spellcheck = false;
    input.setAttribute("aria-label", "拼写英文");
    const key = vocabItemKey(item);
    if (state.recallDraftKey === key) input.value = state.recallDraft || "";
    input.addEventListener("input", () => {
      state.recallDraftKey = key;
      state.recallDraft = input.value;
      input.removeAttribute("aria-invalid");
    });
    const check = document.createElement("button");
    check.type = "submit";
    check.className = "primary recall-check-btn";
    check.textContent = "检查";
    form.append(input, check);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submitVocabRecall(item, input.value, index, total).catch(error => setError(error.message));
    });
    actions.append(form);
    card.append(vocabHead("回忆", index, total), face, actions);
    return card;
  }
  const verdict = document.createElement("p");
  verdict.className = "recall-verdict " + (feedback.correct ? "is-correct" : "is-wrong");
  verdict.setAttribute("role", "status");
  const mark = document.createElement("span");
  mark.className = "recall-verdict-mark";
  mark.setAttribute("aria-hidden", "true");
  mark.textContent = feedback.correct ? "✓" : "×";
  const verdictText = document.createElement("span");
  verdictText.textContent = feedback.correct ? "拼对了" : "再记一下";
  verdict.append(mark, verdictText);
  const wordLine = document.createElement("div");
  wordLine.className = "teach-word-line recall-answer-line";
  const english = document.createElement("p");
  english.className = "english vocab-word recall-answer-word";
  english.textContent = item.english;
  const speak = speakButton(item.english);
  speak.setAttribute("aria-label", `朗读 ${item.english}`);
  wordLine.append(english, speak);
  face.append(verdict, wordLine);
  if (item.phonetic) {
    const ipa = document.createElement("p");
    ipa.className = "teach-ipa";
    ipa.textContent = item.phonetic;
    face.append(ipa);
  }
  if (!feedback.correct && feedback.answer) {
    const yours = document.createElement("p");
    yours.className = "recall-yours";
    yours.textContent = `你写的是：${feedback.answer}`;
    face.append(yours);
  }
  if (item.example_en) {
    const example = document.createElement("div");
    example.className = "teach-block";
    const title = document.createElement("p");
    title.className = "kicker";
    title.textContent = "例句";
    const en = document.createElement("p");
    en.className = "teach-example";
    fillExample(en, item.example_en, [item.english], item.kind);
    example.append(title, en);
    if (item.example_zh) {
      const zh = document.createElement("p");
      zh.className = "zh can-hide";
      zh.textContent = item.example_zh;
      example.append(zh);
    }
    face.append(example);
  }
  const actions = document.createElement("div");
  actions.className = "vocab-actions";
  const next = document.createElement("button");
  next.type = "button";
  next.className = "primary vocab-recall-next";
  next.textContent = "下一个";
  next.disabled = Boolean(feedback.saving);
  next.addEventListener("click", () => {
    advanceVocabRecall().catch(error => setError(error.message));
  });
  actions.append(next);
  card.append(vocabHead("回忆", index, total), face, actions);
  return card;
}

function renderTeachCard(item, index, total) {
  const card = document.createElement("section");
  card.className = "card vocab-card teach-card";
  const face = document.createElement("div");
  face.className = "vocab-face";
  const visual = document.createElement("div");
  visual.className = "teach-visual";
  visual.setAttribute("aria-hidden", "true");
  visual.textContent = item.mark || "📝";
  const english = document.createElement("p");
  english.className = "english vocab-word";
  english.textContent = item.english;
  const wordLine = document.createElement("div");
  wordLine.className = "teach-word-line";
  const wordSpeak = speakButton(item.english);
  wordSpeak.setAttribute("aria-label", `朗读 ${item.english}`);
  wordLine.append(english, wordSpeak);
  const meaning = document.createElement("p");
  meaning.className = "teach-meaning";
  meaning.textContent = item.chinese;
  face.append(visual, wordLine);
  if (item.phonetic) {
    const ipa = document.createElement("p");
    ipa.className = "teach-ipa";
    ipa.textContent = item.phonetic;
    face.append(ipa);
  }
  face.append(meaning);
  if (hasGrammarTeach(item)) {
    face.append(renderGrammarTeach(item));
  } else {
    if (item.note_zh) {
      const note = document.createElement("div");
      note.className = "teach-block";
      const title = document.createElement("p");
      title.className = "kicker";
      title.textContent = item.kind === "grammar" ? "语法" : "怎么记";
      const body = document.createElement("p");
      body.className = "teach-note";
      body.textContent = item.note_zh;
      note.append(title, body);
      face.append(note);
    }
    if (item.example_en) {
      const example = document.createElement("div");
      example.className = "teach-block";
      const title = document.createElement("p");
      title.className = "kicker";
      title.textContent = "例句";
      const en = document.createElement("p");
      en.className = "teach-example";
      fillExample(en, item.example_en, [item.english], item.kind);
      example.append(title, en);
      if (item.example_zh) {
        const zh = document.createElement("p");
        zh.className = "zh can-hide";
        zh.textContent = item.example_zh;
        example.append(zh);
      }
      face.append(example);
    }
    face.append(renderGrammarMore(item));
  }
  const actions = document.createElement("div");
  actions.className = "vocab-actions";
  if (item.headword_id) {
    const grades = document.createElement("div");
    grades.className = "vocab-grades is-single";
    appendKnowButtons(grades, item.status, (result) => markQueueItem(item, result));
    const next = document.createElement("button");
    next.type = "button";
    next.className = "gloss-mark-btn vocab-next-btn";
    next.dataset.deckNext = "";
    next.textContent = "下一个";
    const know = grades.querySelector(".gloss-mark-btn.is-know");
    if (know) know.after(next);
    else grades.append(next);
    actions.append(grades);
  }
  if (!item.headword_id && index + 1 === total) {
    const next = document.createElement("button");
    next.type = "button";
    next.className = "primary";
    next.textContent = "去回忆这些词";
    next.onclick = () => showVocabCard(0, "recall").catch(error => setError(error.message));
    actions.append(next);
  }
  card.append(vocabHead("认识", index, total), face, actions);
  return card;
}

function renderRecallCard(item, index, total) {
  const card = document.createElement("section");
  card.className = "card vocab-card recall-card" + (state.flipped ? " is-back" : " is-front");
  const face = state.flipped ? document.createElement("div") : document.createElement("button");
  face.className = "vocab-face";
  if (!state.flipped) {
    face.type = "button";
    face.classList.add("vocab-flip");
    face.setAttribute("aria-label", "翻开看中文");
    face.addEventListener("click", () => {
      state.flipped = true;
      render();
    });
  }
  const english = document.createElement("p");
  english.className = "english vocab-word";
  english.textContent = item.english;
  face.append(english);
  if (state.flipped) {
    if (item.phonetic) {
      const ipa = document.createElement("p");
      ipa.className = "teach-ipa";
      ipa.textContent = item.phonetic;
      face.append(ipa);
    }
    const meaning = document.createElement("p");
    meaning.className = "teach-meaning";
    meaning.textContent = item.chinese;
    face.append(meaning);
    if (item.example_en) {
      const example = document.createElement("div");
      example.className = "teach-block";
      const title = document.createElement("p");
      title.className = "kicker";
      title.textContent = "例句";
      const en = document.createElement("p");
      en.className = "teach-example";
      fillExample(en, item.example_en, [item.english], item.kind);
      example.append(title, en);
      if (item.example_zh) {
        const zh = document.createElement("p");
        zh.className = "zh can-hide";
        zh.textContent = item.example_zh;
        example.append(zh);
      }
      face.append(example);
    }
  } else {
    const hint = document.createElement("p");
    hint.className = "vocab-hint";
    hint.textContent = "先想意思，再点这张卡片翻开";
    face.append(hint);
  }
  const actions = document.createElement("div");
  actions.className = "vocab-actions";
  const nav = document.createElement("div");
  nav.className = "vocab-nav";
  nav.append(speakButton(item.english));
  actions.append(nav);
  if (index !== progress()?.vocab_index) {
    const resume = document.createElement("button");
    resume.type = "button";
    resume.className = "primary";
    resume.textContent = "返回待评分词卡";
    resume.onclick = () => { recallPreview = null; state.flipped = false; render(); };
    actions.append(resume);
  } else if (state.flipped) {
    if (item.headword_id) {
      const row = document.createElement("div");
      row.className = "vocab-toolbar";
      appendKnowButtons(row, item.status, (result) => markQueueItem(item, result));
      row.append(speakButton(item.english));
      actions.append(row);
    } else {
      const grades = document.createElement("div");
      grades.className = "vocab-grades";
      [
        ["forgot", "忘了"],
        ["fuzzy", "模糊"],
        ["remembered", "记得"],
      ].forEach(([id, label]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "grade " + id;
        button.textContent = label;
        button.addEventListener("click", () => submitGrade(item, id, {
          vocab_index: Math.min(index + 1, total - 1),
          vocab_phase: index + 1 === total ? "done" : "recall",
        }));
        grades.append(button);
      });
      actions.append(grades);
    }
  }
  card.append(vocabHead("回忆", index, total), face, actions);
  return card;
}

function readingLessonMeta(id) {
  return (state.today?.lessons || []).find((item) => item.id === id)
    || (state.talkTopics || []).find((item) => item.id === id)
    || null;
}

function groupLessons(items) {
  const titles = { 1: "校园", 2: "工作与出国", 3: "产品界面协作" };
  const groups = [];
  items.forEach((item, index) => {
    const meta = readingLessonMeta(item.id);
    const groupTitle = meta?.group_zh || "";
    const key = groupTitle || (meta && titles[meta.month] ? meta.month : 0);
    let group = groups.find((entry) => entry.key === key);
    if (!group) {
      group = { key, title: groupTitle || titles[key] || "其他", items: [] };
      groups.push(group);
    }
    group.items.push({ item, index, meta });
  });
  return groups;
}

function appendShelfGroups(parent, groups, makeCard, options = {}) {
  groups.forEach((group) => {
    const block = document.createElement("div");
    block.className = "shelf-group";
    const groupHead = document.createElement("div");
    groupHead.className = "shelf-group-head";
    const label = document.createElement("p");
    label.className = "shelf-label";
    label.textContent = group.title;
    const count = document.createElement("span");
    count.className = "shelf-count";
    count.textContent = options.groupCount ? options.groupCount(group) : "";
    groupHead.append(label, count);
    const list = document.createElement("ul");
    list.className = "today-index";
    group.items.forEach((entry) => list.append(makeCard(entry)));
    block.append(groupHead, list);
    parent.append(block);
  });
}

function renderReadingList() {
  const root = document.createDocumentFragment();
  const items = state.readings || [];
  const shelf = document.createElement("section");
  shelf.className = "card today-shelf reading-shelf";
  const head = document.createElement("div");
  head.className = "today-shelf-head";
  const intro = document.createElement("div");
  const kicker = document.createElement("p");
  kicker.className = "kicker";
  kicker.textContent = "阅读";
  const title = document.createElement("h1");
  title.textContent = "长篇精读";
  const help = document.createElement("p");
  help.className = "audio-tag";
  help.textContent = "每个单词都能点开。红线是词汇，蓝线是语法，短句是蓝色波浪线。标会后不再划出，到期会再漏出来。";
  intro.append(kicker, title, help);
  const done = items.filter((item) => item.done).length;
  const count = document.createElement("p");
  count.className = "today-count";
  count.textContent = items.length ? `${done} / ${items.length} 已读完` : "";
  head.append(intro, count);
  shelf.append(head);
  if (!items.length) {
    shelf.append(banner("empty", "还没有文章。"));
    root.append(shelf);
    return root;
  }
  appendShelfGroups(shelf, groupLessons(items), ({ item, index, meta }) => {
    const row = document.createElement("li");
    const status = item.done ? "done" : meta?.status === "current" ? "current" : "unread";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "today-lesson-btn is-" + status;
    const no = meta?.lesson_no || index + 1;
    const metaText = item.done
      ? `${item.word_count} 词 · 已读完`
      : `${item.word_count} 词 · 还剩 ${item.mark_visible} 处划线`;
    btn.setAttribute("aria-label", `${no}. ${item.title_zh}，${lessonStatusText(status)}，${metaText}`);
    const badge = lessonStatusNode(no, status);
    const copy = document.createElement("span");
    copy.className = "today-index-copy";
    const name = document.createElement("p");
    name.className = "english";
    name.textContent = item.title_zh;
    const metaLine = document.createElement("p");
    metaLine.className = "audio-tag";
    metaLine.textContent = metaText;
    copy.append(name, metaLine);
    const tag = lessonStatusTag(status);
    if (tag) btn.append(badge, copy, tag);
    else btn.append(badge, copy);
    btn.addEventListener("click", () => go("reading", item.id));
    row.append(btn);
    return row;
  }, {
    groupCount: (group) => `${group.items.filter(({ item }) => item.done).length}/${group.items.length}`,
  });
  root.append(shelf);
  return root;
}

function renderReadingArticle(article) {
  const root = document.createDocumentFragment();
  const passage = article.passage || {};
  const paragraphs = passage.paragraphs || [];
  const words = paragraphs.reduce((sum, para) => sum + (para.english || "").split(/\s+/).filter(Boolean).length, 0);
  const articleId = article.id || passage.title_zh || article.title_zh || "reading";
  if (state.readingArticleId !== articleId) {
    state.readingArticleId = articleId;
    state.readingIndex = 0;
  }
  const meta = readingLessonMeta(article.id);
  const cover = document.createElement("section");
  cover.className = "card reading-cover";
  const layout = document.createElement("div");
  layout.className = "today-cover";
  const mark = document.createElement("p");
  mark.className = "today-mark is-current";
  mark.setAttribute("aria-hidden", "true");
  const markNo = document.createElement("span");
  markNo.className = "today-mark-no";
  markNo.textContent = String(meta?.lesson_no || 1).padStart(2, "0");
  mark.append(markNo);
  const body = document.createElement("div");
  body.className = "today-cover-body";
  const kicker = document.createElement("p");
  kicker.className = "kicker";
  kicker.textContent = `阅读 · ${article.level || "CET-4"} · 约 ${words} 词`;
  const title = document.createElement("h1");
  title.textContent = passage.title_zh || article.title_zh || "短文";
  const help = document.createElement("p");
  help.className = "audio-tag";
  help.textContent = "每个单词都能点开。红线是词汇，蓝线是语法，短句是蓝色波浪线。朗读是这台设备的系统语音，不是录音。";
  body.append(kicker, title, help);
  if (paragraphs.length) {
    const index = Math.min(Math.max(0, state.readingIndex || 0), paragraphs.length - 1);
    const dots = document.createElement("div");
    dots.className = "today-dots";
    dots.setAttribute("aria-hidden", "true");
    paragraphs.forEach((_, dotIndex) => {
      const dot = document.createElement("span");
      dot.className = "today-dot" + (dotIndex === index ? " is-current" : dotIndex < index ? " is-done" : "");
      dots.append(dot);
    });
    body.append(dots);
  }
  layout.append(mark, body);
  cover.append(layout);
  const page = document.createElement("div");
  page.className = "reading-article";
  page.append(cover);
  const card = document.createElement("section");
  card.className = "card passage-card";
  if (!paragraphs.length) {
    card.append(banner("empty", "这篇短文还没有正文。"));
    page.append(card);
  } else {
    const index = Math.min(Math.max(0, state.readingIndex || 0), paragraphs.length - 1);
    state.readingIndex = index;
    const para = paragraphs[index];
    const block = document.createElement("div");
    block.className = "passage-block";
    block.append(
      renderAnnotated(para.english, para.marks, "english sentence"),
      Object.assign(document.createElement("p"), { className: "zh can-hide", textContent: para.chinese }),
      speakButton(para.english)
    );
    card.append(block);
    page.append(cardDeck(card, index, paragraphs.length, next => {
      state.readingIndex = next;
      render();
      view.querySelector(".study-deck")?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "start",
      });
    }, "阅读"));
  }
  const lessonId = article.id || articleId;
  page.append(shadowBarElement(shadowToggleButton()));
  if (state.shadowOn) {
    const sentences = shadowArticleSentences(article);
    const doneSet = readShadowDone(lessonId);
    const total = sentences.length;
    const panel = document.createElement("section");
    panel.className = "shadow-panel";
    panel.setAttribute("aria-label", "跟读面板");
    const head = document.createElement("div");
    head.className = "shadow-panel-head";
    const progressEl = document.createElement("p");
    progressEl.className = "shadow-progress";
    progressEl.setAttribute("aria-live", "polite");
    progressEl.textContent = shadowProgressText(doneSet, total);
    head.append(shadowRateGroup(), progressEl);
    panel.append(head, shadowMicNote());
    if (!sentences.length) {
      const empty = document.createElement("p");
      empty.className = "audio-tag";
      empty.textContent = "这篇短文还没有可跟读的句子。";
      panel.append(empty);
    } else {
      const list = document.createElement("div");
      list.className = "shadow-list";
      sentences.forEach((item, sentenceIndex) => {
        list.append(shadowRowElement({
          index: sentenceIndex,
          sentence: item.english,
          chinese: item.chinese,
          lessonId,
          doneSet,
          progressEl,
          total,
          showSentence: true,
        }));
      });
      panel.append(list);
    }
    page.append(panel);
  }
  const finish = document.createElement("p");
  finish.className = "reading-finish";
  const done = document.createElement("button");
  done.type = "button";
  const already = article.progress?.step === "done";
  done.className = already ? "reading-done is-done" : "reading-done";
  done.textContent = already ? "Finished" : "Finish";
  if (already) done.disabled = true;
  else {
    done.addEventListener("click", async () => {
      try {
        await saveProgress({ step: "done" });
        render();
      } catch (error) {
        setError(error.message);
      }
    });
  }
  const back = document.createElement("button");
  back.type = "button";
  back.className = "reading-back";
  back.textContent = "⬅ Back";
  back.setAttribute("aria-label", "返回文章列表");
  back.addEventListener("click", () => go("reading"));
  finish.append(back, done);
  page.append(finish);
  root.append(page);
  return root;
}

function renderReading() {
  const article = state.reading;
  if (article?.passage) return renderReadingArticle(article);
  return renderReadingList();
}

let voiceCall = null;

function stopVoice() {
  const call = voiceCall;
  voiceCall = null;
  if (!call) return;
  call.closed = true;
  try { call.processor && call.processor.disconnect(); } catch { /* already stopped */ }
  try { call.source && call.source.disconnect(); } catch { /* already stopped */ }
  try { call.stream && call.stream.getTracks().forEach((track) => track.stop()); } catch { /* already stopped */ }
  try { call.socket && call.socket.readyState < 2 && call.socket.close(); } catch { /* already closed */ }
  try { call.audio && call.audio.close(); } catch { /* already closed */ }
}

function floatToPcm16(samples, fromRate, toRate) {
  const ratio = fromRate / toRate;
  const length = Math.max(0, Math.floor(samples.length / ratio));
  const bytes = new Uint8Array(length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < length; i += 1) {
    const sample = Math.max(-1, Math.min(1, samples[Math.floor(i * ratio)] || 0));
    view.setInt16(i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function playPcm16(call, b64) {
  if (!call.audio || call.closed) return;
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  const count = Math.floor(bytes.length / 2);
  if (!count) return;
  const buffer = call.audio.createBuffer(1, count, 24000);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < count; i += 1) channel[i] = view.getInt16(i * 2, true) / 0x8000;
  const node = call.audio.createBufferSource();
  node.buffer = buffer;
  node.connect(call.audio.destination);
  const now = call.audio.currentTime;
  if (call.playAt < now) call.playAt = now;
  node.start(call.playAt);
  call.playAt += buffer.duration;
}

function beginVoice(lessonId, button, area, heard, reply) {
  stopVoice();
  const call = { closed: false, playAt: 0, heard: "", reply: "" };
  voiceCall = call;
  button.disabled = true;
  button.textContent = "正在打开麦克风…";
  const scheme = location.protocol === "https:" ? "wss" : "ws";
  const socket = new WebSocket(`${scheme}://${location.host}/api/voice/ws?lesson_id=${encodeURIComponent(lessonId)}`);
  call.socket = socket;
  socket.addEventListener("message", (event) => {
    if (call.closed) return;
    let body = {};
    try { body = JSON.parse(event.data); } catch { return; }
    if (body.type === "ready") {
      button.disabled = false;
      button.textContent = "说完了";
      button.onclick = () => {
        button.disabled = true;
        button.textContent = "对方在说…";
        if (socket.readyState === 1) socket.send(JSON.stringify({ type: "commit" }));
        try { call.processor && call.processor.disconnect(); } catch { /* stopped */ }
        try { call.stream && call.stream.getTracks().forEach((track) => track.stop()); } catch { /* stopped */ }
      };
      return;
    }
    if (body.type === "heard") heard.textContent = body.delta || heard.textContent;
    if (body.type === "heard_done") {
      call.heard = body.text || call.heard;
      heard.textContent = call.heard ? `听到：${call.heard}` : "没有听清。可以再说一次，或改用打字。";
      if (call.heard) {
        area.value = call.heard;
        state.talkDraft = call.heard;
      }
    }
    if (body.type === "reply") {
      call.reply += body.delta || "";
      reply.textContent = call.reply;
    }
    if (body.type === "audio") playPcm16(call, body.audio || "");
    if (body.type === "done" || body.type === "error") {
      const wait = call.audio ? Math.max(0, call.playAt - call.audio.currentTime) : 0;
      const message = body.type === "error" ? body.message : "";
      const heardText = call.heard;
      window.setTimeout(async () => {
        stopVoice();
        if (message) setError(message);
        else if (heardText) {
          try {
            state.dialogue = await api(`/api/dialogue/${lessonId}/order`, {
              method: "POST",
              body: JSON.stringify({ text: heardText, expected_revision: progress()?.revision }),
            });
            state.lesson.progress = state.dialogue.progress;
            state.talkJustSubmitted = true;
            render();
          } catch (error) {
            setError(error.message);
          }
        } else render();
      }, wait * 1000 + 80);
    }
  });
  socket.addEventListener("error", () => {
    if (!call.closed) setError("实时语音没有连上。还可以打字练习。");
  });
  navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
    .then((stream) => {
      if (call.closed) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      call.stream = stream;
      const audio = new AudioContext();
      call.audio = audio;
      const source = audio.createMediaStreamSource(stream);
      const processor = audio.createScriptProcessor(4096, 1, 1);
      const mute = audio.createGain();
      mute.gain.value = 0;
      processor.onaudioprocess = (chunk) => {
        if (call.closed || socket.readyState !== 1 || button.textContent !== "说完了") return;
        const pcm = floatToPcm16(chunk.inputBuffer.getChannelData(0), audio.sampleRate, 16000);
        if (pcm) socket.send(JSON.stringify({ type: "audio", audio: pcm }));
      };
      source.connect(processor);
      processor.connect(mute);
      mute.connect(audio.destination);
      call.source = source;
      call.processor = processor;
    })
    .catch(() => {
      stopVoice();
      setError("浏览器没有允许麦克风。还可以打字练习。");
    });
}

function renderTalkTopics() {
  const root = document.createDocumentFragment();
  const items = state.talkTopics || [];
  const shelf = document.createElement("section");
  shelf.className = "card today-shelf reading-shelf";
  const head = document.createElement("div");
  head.className = "today-shelf-head";
  const intro = document.createElement("div");
  const kicker = document.createElement("p");
  kicker.className = "kicker";
  kicker.textContent = "对话";
  const title = document.createElement("h1");
  title.textContent = "选一个话题";
  const help = document.createElement("p");
  help.className = "audio-tag";
  help.textContent = "选一个话题：可以读完整对话，也可以练习用英文回复。";
  intro.append(kicker, title, help);
  const count = document.createElement("p");
  count.className = "today-count";
  count.textContent = items.length ? `${items.length} 题` : "";
  head.append(intro, count);
  shelf.append(head);
  if (!items.length) {
    shelf.append(banner("empty", "还没有话题。"));
    root.append(shelf);
    return root;
  }
  appendShelfGroups(shelf, groupLessons(items), ({ item, index, meta }) => {
    const row = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "today-lesson-btn is-unread";
    const no = meta?.lesson_no || index + 1;
    btn.setAttribute("aria-label", `${no}. ${item.title_zh}`);
    const badge = lessonStatusNode(no, "unread");
    const copy = document.createElement("span");
    copy.className = "today-index-copy";
    const name = document.createElement("p");
    name.className = "english";
    name.textContent = item.title_zh;
    const detail = document.createElement("p");
    detail.className = "audio-tag";
    detail.textContent = item.scene_only ? "完整对话 · 中英对照" : "英文回复练习";
    copy.append(name, detail);
    btn.append(badge, copy);
    btn.addEventListener("click", () => go("talk", item.id));
    row.append(btn);
    return row;
  }, {
    groupCount: (group) => `${group.items.length} ${group.items.every(({ item }) => item.scene_only) ? "个场景" : "个话题"}`,
  });
  root.append(shelf);
  return root;
}

function renderDialogueScene() {
  const root = document.createDocumentFragment();
  const lesson = state.lesson;
  const scene = document.createElement("section");
  scene.className = "card dialogue-scene";
  const kicker = document.createElement("p");
  kicker.className = "kicker";
  kicker.textContent = "完整对话场景 · 中英对照";
  const title = document.createElement("h1");
  title.textContent = lesson.task?.title_zh || lesson.title_zh;
  const englishTitle = document.createElement("p");
  englishTitle.className = "english dialogue-scene-title-en";
  englishTitle.textContent = lesson.title || "";
  const context = document.createElement("p");
  context.className = "talk-brief dialogue-scene-context";
  context.textContent = lesson.task?.brief_zh || "";
  const transcript = document.createElement("div");
  transcript.className = "dialogue-transcript";
  transcript.setAttribute("aria-label", "完整中英对照对话");
  const dialogue = lesson.dialogue || [];
  const lessonId = lesson.id || pageId().itemId || "dialogue";
  const doneSet = state.shadowOn ? readShadowDone(lessonId) : null;
  const total = dialogue.length;
  const progressEl = document.createElement("p");
  progressEl.className = "shadow-progress";
  progressEl.setAttribute("aria-live", "polite");
  if (doneSet) progressEl.textContent = shadowProgressText(doneSet, total);
  const bar = shadowBarElement(shadowToggleButton());
  if (state.shadowOn) bar.append(shadowRateGroup(), progressEl, shadowMicNote());
  scene.append(kicker, title, englishTitle, context, bar);
  dialogue.forEach((line, lineIndex) => {
    const block = renderScriptLine(line);
    if (state.shadowOn) {
      block.append(shadowRowElement({
        index: lineIndex,
        sentence: line.english,
        lessonId,
        doneSet,
        doneTarget: block,
        progressEl,
        total,
        showSentence: false,
      }));
    }
    transcript.append(block);
  });
  scene.append(transcript);
  root.append(scene);
  return root;
}

function renderTalk() {
  if (!pageId().itemId) return renderTalkTopics();
  if (!state.lesson) {
    const root = document.createDocumentFragment();
    root.append(banner("empty", "打不开这个话题。"));
    return root;
  }
  if (state.lesson.scene_only) return renderDialogueScene();
  const session = state.dialogue;
  const task = state.lesson?.task || {};
  const root = document.createDocumentFragment();
  const backWrap = document.createElement("p");
  const back = document.createElement("button");
  back.type = "button";
  back.className = "ghost";
  back.textContent = "返回话题列表";
  back.addEventListener("click", () => go("talk"));
  backWrap.append(back);
  root.append(backWrap);

  const heard = document.createElement("section");
  heard.className = "card";
  const heardKicker = document.createElement("p");
  heardKicker.className = "kicker";
  heardKicker.textContent = task.hear_label_zh || "对方刚才说";
  heard.append(heardKicker);
  const dialogue = state.lesson.dialogue || [];
  const firstYou = dialogue.findIndex((line) => line.speaker === "you");
  const cueLines = dialogue
    .slice(0, firstYou === -1 ? dialogue.length : firstYou)
    .filter((line) => line.speaker !== "you");
  if (!cueLines.length) {
    heard.append(banner("empty", "这一课还没有对方的开场白。"));
  } else {
    cueLines.forEach((line) => heard.append(renderScriptLine(line)));
  }
  root.append(heard);

  const turn = document.createElement("section");
  turn.className = "card";
  const kicker = document.createElement("p");
  kicker.className = "kicker";
  kicker.textContent = session?.mode_zh || "你的回复";
  const title = document.createElement("h1");
  title.textContent = task.title_zh || "写出你的英文";
  const brief = document.createElement("p");
  brief.className = "talk-brief";
  brief.textContent = task.brief_zh || "先看对方说了什么，再自己用英文写回复。";
  turn.append(kicker, title, brief);
  if (session?.degraded) {
    turn.append(banner("empty", session.coach_zh || "DeepSeek 暂时不可用，已改回关键词检查。"));
  }
  if (session?.local_note) turn.append(banner("empty", session.local_note));

  const goalList = session?.goals || [];
  const allDone = goalList.length > 0 && goalList.every((goal) => goal.done);
  if (goalList.length) {
    const checkLabel = document.createElement("p");
    checkLabel.className = "kicker";
    checkLabel.textContent = "要说到";
    const checks = document.createElement("ul");
    checks.className = "talk-checks";
    goalList.forEach((goal) => {
      const item = document.createElement("li");
      item.className = "check" + (goal.done ? " is-done" : "");
      item.textContent = goal.label_zh;
      checks.append(item);
    });
    turn.append(checkLabel, checks);
  }

  const areaLabel = document.createElement("label");
  areaLabel.className = "kicker";
  areaLabel.setAttribute("for", "talk-input");
  areaLabel.textContent = "你要说的话";
  const area = document.createElement("textarea");
  area.id = "talk-input";
  area.setAttribute("aria-label", "你要说的英文");
  area.placeholder = task.placeholder || "用英文写你要说的话。";
  if (state.talkLessonId !== state.lesson.id) {
    state.talkLessonId = state.lesson.id;
    state.talkDraft = session?.order_text || "";
  } else if (!state.talkDraft) {
    state.talkDraft = session?.order_text || "";
  }
  area.value = state.talkDraft;
  area.addEventListener("input", () => {
    state.talkDraft = area.value;
  });
  turn.append(areaLabel, area);

  if (session?.reply_en) {
    const reply = document.createElement("div");
    reply.className = "teach-block";
    const replyKicker = document.createElement("p");
    replyKicker.className = "kicker";
    replyKicker.textContent = "对方说";
    const replyEn = document.createElement("p");
    replyEn.className = "teach-example";
    replyEn.textContent = session.reply_en;
    reply.append(replyKicker, replyEn, speakButton(session.reply_en));
    turn.append(reply);
  }
  if (session?.coach_zh && !session.degraded) {
    const coach = document.createElement("p");
    coach.className = "talk-coach";
    coach.textContent = session.coach_zh;
    turn.append(coach);
  }
  if (allDone) {
    const ok = document.createElement("p");
    ok.className = "talk-ok";
    ok.textContent = "这几项都说到了。";
    turn.append(ok);
  }
  if (session?.hint) {
    const box = document.createElement("div");
    box.className = "teach-block";
    const hintKicker = document.createElement("p");
    hintKicker.className = "kicker";
    hintKicker.textContent = "提示";
    const hintLine = (state.lesson.dialogue || []).find((line) => line.id === session.hint.id);
    const en = hintLine
      ? renderAnnotated(hintLine.english, hintLine.marks, "teach-example")
      : Object.assign(document.createElement("p"), { className: "teach-example", textContent: session.hint.english });
    const zh = document.createElement("p");
    zh.className = "zh can-hide";
    zh.textContent = session.hint.chinese;
    box.append(hintKicker, en, zh);
    turn.append(box);
  }

  const hint = document.createElement("button");
  hint.type = "button";
  hint.className = "ghost";
  hint.textContent = "看一句提示";
  hint.addEventListener("click", async () => {
    state.talkDraft = area.value;
    state.dialogue = await api(`/api/dialogue/${state.lesson.id}/hint`, { method: "POST" });
    render();
  });
  const submit = document.createElement("button");
  submit.type = "button";
  submit.className = allDone ? "ghost" : "primary";
  submit.textContent = allDone ? "再交一次" : task.submit_label || "提交我的话";
  submit.addEventListener("click", async () => {
    const previous = submit.textContent;
    submit.disabled = true;
    submit.textContent = session?.chat?.available ? "正在请 DeepSeek 看…" : "正在检查…";
    try {
      state.talkDraft = area.value;
      state.dialogue = await api(`/api/dialogue/${state.lesson.id}/order`, {
        method: "POST",
        body: JSON.stringify({ text: area.value, expected_revision: progress()?.revision }),
      });
      state.lesson.progress = state.dialogue.progress;
      state.talkJustSubmitted = true;
      render();
    } catch (error) {
      if (error.body?.detail?.progress) state.lesson.progress = error.body.detail.progress;
      submit.disabled = false;
      submit.textContent = previous;
      setError(error.message);
    }
  });
  const voiceNote = document.createElement("p");
  voiceNote.className = "voice-note";
  voiceNote.textContent = state.shell
    ? "壳里不能实时语音。请在电脑上说，或用手机浏览器直接打开家里地址。打字可以，回家后再同步。"
    : (session?.voice?.detail_zh || "实时语音还没接入。现在不会发送录音。");
  const voiceHeard = document.createElement("p");
  voiceHeard.className = "voice-live";
  voiceHeard.setAttribute("aria-live", "polite");
  const voiceReply = document.createElement("p");
  voiceReply.className = "teach-example";
  const voice = document.createElement("button");
  voice.type = "button";
  voice.className = "ghost";
  const voiceReady = Boolean(session?.voice?.available) && !state.shell;
  voice.disabled = !voiceReady;
  voice.textContent = state.shell ? "请在电脑上说" : (voiceReady ? "开始说" : (session?.voice?.label_zh || "实时语音还没就绪"));
  if (!voiceReady) voice.setAttribute("aria-disabled", "true");
  else voice.onclick = () => beginVoice(state.lesson.id, voice, area, voiceHeard, voiceReply);
  turn.append(voiceNote, voiceHeard, voiceReply);

  const actions = document.createElement("div");
  actions.className = "talk-actions";
  const secondary = document.createElement("div");
  secondary.className = "talk-actions-row";
  if (allDone) {
    secondary.append(hint, voice);
    actions.append(submit, secondary);
  } else {
    secondary.append(hint, voice);
    actions.append(submit, secondary);
  }
  turn.append(actions);
  root.append(turn);
  return root;
}

function localWhen(isoStamp) {
  if (!isoStamp) return "";
  const date = new Date(isoStamp);
  if (Number.isNaN(date.getTime())) return isoStamp;
  return date.toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function svgEl(name, attrs) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, String(value)));
  return node;
}

function ringChart(value, total, caption) {
  const wrap = document.createElement("div");
  wrap.className = "ring";
  const safeTotal = total || 1;
  const pct = Math.max(0, Math.min(1, (value || 0) / safeTotal));
  const radius = 42;
  const circ = 2 * Math.PI * radius;
  const svg = svgEl("svg", {
    viewBox: "0 0 108 108",
    class: "ring-svg",
    "aria-hidden": "true",
  });
  svg.append(
    svgEl("circle", {
      class: "ring-track",
      cx: 54,
      cy: 54,
      r: radius,
      fill: "none",
      stroke: "#d2d2d0",
      "stroke-width": 10,
    })
  );
  if (pct > 0) {
    svg.append(
      svgEl("circle", {
        class: "ring-progress",
        cx: 54,
        cy: 54,
        r: radius,
        fill: "none",
        stroke: "#111111",
        "stroke-width": 10,
        "stroke-linecap": "round",
        "stroke-dasharray": `${circ * pct} ${circ}`,
        transform: "rotate(-90 54 54)",
      })
    );
  }
  const valueEl = document.createElement("p");
  valueEl.className = "ring-value";
  valueEl.textContent = `${value || 0}/${total || 0}`;
  const cap = document.createElement("p");
  cap.className = "ring-cap";
  cap.textContent = caption;
  wrap.append(svg, valueEl, cap);
  wrap.setAttribute("role", "img");
  wrap.setAttribute("aria-label", `${caption} ${value || 0} 共 ${total || 0}`);
  return wrap;
}

function barChart(items, tone, maxValue) {
  const max = maxValue || Math.max(1, ...items.map((item) => item.count || 0));
  const list = document.createElement("div");
  list.className = "hbar-list";
  items.forEach((item) => {
    const row = document.createElement("div");
    row.className = "hbar";
    const label = document.createElement("p");
    label.className = "hbar-label";
    label.textContent = item.label_zh;
    const count = document.createElement("p");
    count.className = "hbar-count";
    count.textContent = item.display != null ? item.display : String(item.count || 0);
    const track = document.createElement("div");
    track.className = "hbar-track";
    const fill = document.createElement("div");
    fill.className = "hbar-fill" + (tone === "result" ? " is-" + item.id : "");
    fill.style.width = `${((item.count || 0) / max) * 100}%`;
    track.append(fill);
    row.append(label, count, track);
    if (item.hint_zh) {
      row.title = item.hint_zh;
    }
    list.append(row);
  });
  return list;
}

function renderProgress() {
  const data = state.overview;
  if (!data) return banner("empty", "进度还没加载出来。");
  const root = document.createDocumentFragment();
  const doneCount = (data.completed_lessons || []).length;
  const lessonTotal = data.lesson_total || (data.lessons || []).length || 1;
  const monthDone = data.month_done || 0;
  const monthTotal = data.month_total || 6;
  const currentMonth = (data.roadmap || []).find((item) => item.status === "in_progress")
    || [...(data.roadmap || [])].reverse().find((item) => item.status === "done")
    || (data.roadmap || [])[0];

  const page = document.createElement("div");
  page.className = "progress-page";
  const summary = document.createElement("section");
  summary.className = "card reading-cover progress-cover";
  const layout = document.createElement("div");
  layout.className = "today-cover";
  const mark = document.createElement("p");
  mark.className = "today-mark";
  mark.setAttribute("aria-hidden", "true");
  const markNo = document.createElement("span");
  markNo.className = "today-mark-no";
  markNo.textContent = String(doneCount).padStart(2, "0");
  mark.append(markNo);
  const body = document.createElement("div");
  body.className = "today-cover-body";
  const kicker = document.createElement("p");
  kicker.className = "kicker";
  kicker.textContent = "进度";
  const title = document.createElement("h1");
  title.textContent = "半年路线";
  const stats = document.createElement("p");
  stats.className = "audio-tag";
  stats.textContent = `复习卡 ${data.card_count || 0} · 今天到期 ${data.due_count || 0}`;
  body.append(kicker, title, stats);
  layout.append(mark, body);
  const rings = document.createElement("div");
  rings.className = "chart-rings";
  rings.append(
    ringChart(doneCount, lessonTotal, "已完成课程"),
    ringChart(monthDone, monthTotal, "已完成月份")
  );
  summary.append(layout, rings);
  page.append(summary);

  const map = document.createElement("section");
  map.className = "card";
  const mapTitle = document.createElement("h2");
  mapTitle.textContent = "六个月";
  const track = document.createElement("div");
  track.className = "month-track";
  track.setAttribute("role", "list");
  (data.roadmap || []).forEach((item) => {
    const cell = document.createElement("div");
    cell.className = "month-cell is-" + item.status;
    cell.setAttribute("role", "listitem");
    const num = document.createElement("span");
    num.className = "month-n";
    num.textContent = String(item.month);
    cell.append(num);
    cell.title = `第 ${item.month} 月 ${item.title_zh} · ${item.label}`;
    track.append(cell);
  });
  const mapNote = document.createElement("p");
  mapNote.className = "audio-tag";
  mapNote.textContent = currentMonth
    ? `当前第 ${currentMonth.month} 月 · ${currentMonth.title_zh} · ${currentMonth.label}`
    : "路线还没有排出来。";
  map.append(mapTitle, track, mapNote);
  page.append(map);

  const month = document.createElement("section");
  month.className = "card";
  const monthTitle = document.createElement("h2");
  const monthNumber = currentMonth?.month || 1;
  monthTitle.textContent = `第 ${monthNumber} 月课程`;
  month.append(monthTitle);
  const monthLessons = (data.lessons || []).filter((item) => item.month === monthNumber);
  const lessonItems = (monthLessons.length ? monthLessons : data.lessons || []).map((item) => {
    const pct = { idle: 0, vocab: 0.2, listen: 0.4, talk: 0.6, recap: 0.8, done: 1 }[item.step] ?? 0;
    return {
      label_zh: item.title_zh,
      count: Math.round(pct * 100),
      display: item.step_zh,
      hint_zh: item.step_zh,
    };
  });
  if (!lessonItems.length) month.append(banner("empty", "还没有排课。"));
  else month.append(barChart(lessonItems, "", 100));
  page.append(month);

  const boxes = document.createElement("section");
  boxes.className = "card";
  const boxesTitle = document.createElement("h2");
  boxesTitle.textContent = "复习卡在哪一格";
  const boxesHelp = document.createElement("p");
  boxesHelp.className = "audio-tag";
  boxesHelp.textContent = "格子越大，下次隔得越久。这是复习间隔，不是口语分数。";
  boxes.append(boxesTitle, boxesHelp, barChart(data.boxes || []));
  if (!(data.card_count > 0)) {
    const note = document.createElement("p");
    note.className = "audio-tag";
    note.textContent = "词汇评分后，卡片会进格子。";
    boxes.append(note);
  }
  page.append(boxes);

  const results = document.createElement("section");
  results.className = "card";
  const resultsTitle = document.createElement("h2");
  resultsTitle.textContent = "最近怎么评";
  results.append(resultsTitle, barChart(data.results || [], "result"));
  const resultTotal = (data.results || []).reduce((sum, item) => sum + (item.count || 0), 0);
  if (!resultTotal) {
    const note = document.createElement("p");
    note.className = "audio-tag";
    note.textContent = "还没有评分。翻卡选忘了、模糊或记得之后会出现。";
    results.append(note);
  }
  page.append(results);

  const log = document.createElement("section");
  log.className = "card";
  const logTitle = document.createElement("h2");
  logTitle.textContent = "最近复习";
  log.append(logTitle);
  if (!(data.review_log || []).length) log.append(banner("empty", "还没有复习记录。"));
  else {
    const list = document.createElement("ul");
    list.className = "list";
    const names = { forgot: "忘了", fuzzy: "模糊", remembered: "记得" };
    data.review_log.forEach((item) => {
      const row = document.createElement("li");
      row.textContent = `${item.english} · ${names[item.result] || item.result} · 下次 ${localWhen(item.due_at)}`;
      list.append(row);
    });
    log.append(list);
  }
  page.append(log);
  root.append(page);
  return root;
}

function routeKeyOf(route) {
  return `${route.page}/${route.itemId || ""}`;
}

function resolveFocusMode(route) {
  if (route.page === "reading" && route.itemId) return "article";
  if (route.page === "talk" && route.itemId && state.lesson?.id === route.itemId && state.lesson?.scene_only) return "scene";
  return "";
}

function paintFocusBar(mode) {
  const active = Boolean(mode);
  if (focusBar) focusBar.setAttribute("aria-hidden", active ? "false" : "true");
  if (!mode) return;
  let title = "";
  if (mode === "article") {
    const article = state.reading?.id === pageId().itemId ? state.reading : null;
    const paragraphs = article?.passage?.paragraphs || [];
    const index = Math.min(Math.max(0, state.readingIndex || 0), Math.max(0, paragraphs.length - 1));
    title = article?.passage?.title_zh || article?.title_zh || "阅读";
    if (focusProgress) focusProgress.textContent = paragraphs.length ? `${index + 1} / ${paragraphs.length}` : "";
    if (focusBack) {
      focusBack.setAttribute("aria-label", "返回文章列表");
      focusBack.title = "返回文章列表";
    }
  } else {
    const lesson = state.lesson || {};
    title = lesson.task?.title_zh || lesson.title_zh || "对话场景";
    if (focusProgress) focusProgress.textContent = "0%";
    if (focusBack) {
      focusBack.setAttribute("aria-label", "返回话题列表");
      focusBack.title = "返回话题列表";
    }
  }
  if (focusTitle) focusTitle.textContent = title;
}

function scrollProgressRatio(scrollY) {
  const doc = document.documentElement;
  const max = Math.max(1, (doc.scrollHeight || 0) - window.innerHeight);
  return Math.min(1, Math.max(0, scrollY / max));
}

function updateFocusProgress(scrollY = window.scrollY || 0) {
  const mode = state.focusMode;
  if (!mode) return;
  const ratio = scrollProgressRatio(scrollY);
  let fill = ratio;
  if (mode === "article") {
    const paragraphs = state.reading?.passage?.paragraphs || [];
    const total = paragraphs.length || 1;
    const index = Math.min(Math.max(0, state.readingIndex || 0), total - 1);
    const scrollable = (document.documentElement.scrollHeight || 0) - window.innerHeight > 4;
    const local = scrollable ? ratio : 0;
    fill = Math.min(1, (index + local) / total);
    if (focusProgress) focusProgress.textContent = `${index + 1} / ${total}`;
  } else if (focusProgress) {
    focusProgress.textContent = `${Math.round(ratio * 100)}%`;
  }
  if (focusFill) focusFill.style.width = `${(fill * 100).toFixed(1)}%`;
}

let lastScrollY = 0;
let scrollDelta = 0;
let scrollFrame = 0;

function applyScrollUi() {
  scrollFrame = 0;
  const y = window.scrollY || window.pageYOffset || 0;
  document.body.classList.toggle("is-scrolled", y > 8);
  if (document.body.classList.contains("is-focus")) {
    scrollDelta += y - lastScrollY;
    if (y <= 4) {
      document.body.classList.remove("topbar-hidden");
      scrollDelta = 0;
    } else if (scrollDelta > 10 && y > 4) {
      document.body.classList.add("topbar-hidden");
      scrollDelta = 0;
    } else if (scrollDelta < -6) {
      document.body.classList.remove("topbar-hidden");
      scrollDelta = 0;
    }
  } else {
    document.body.classList.remove("topbar-hidden");
    scrollDelta = 0;
  }
  lastScrollY = y;
  updateFocusProgress(y);
}

function queueScrollUi() {
  if (scrollFrame) return;
  scrollFrame = requestAnimationFrame(applyScrollUi);
}

function resetScrollUi() {
  scrollDelta = 0;
  lastScrollY = window.scrollY || window.pageYOffset || 0;
  document.body.classList.remove("topbar-hidden", "is-scrolled");
  if (scrollFrame) {
    cancelAnimationFrame(scrollFrame);
    scrollFrame = 0;
  }
}

function render() {
  stopVoice();
  closeGloss();
  stopShadowMedia();
  const route = pageId();
  const routeKey = routeKeyOf(route);
  if (state.shadowRouteKey !== routeKey) {
    state.shadowRouteKey = routeKey;
    state.shadowOn = false;
    shadowMedia.micError = "";
    shadowMedia.notice = "";
  }
  state.page = route.page;
  const active = document.activeElement;
  const keepSearch = active && active.classList.contains("search");
  const cursor = keepSearch ? active.selectionStart : null;
  const focusMode = resolveFocusMode(route);
  state.focusMode = focusMode;
  document.body.classList.toggle("is-focus", Boolean(focusMode));
  document.body.classList.toggle("is-focus-article", focusMode === "article");
  document.body.classList.toggle("is-focus-scene", focusMode === "scene");
  document.body.classList.toggle("is-focus-vocab", state.page === "vocab");
  paintNav();
  paintFocusBar(focusMode);
  view.classList.toggle("is-vocab", state.page === "vocab");
  view.classList.toggle("is-today", state.page === "today");
  view.classList.toggle("is-reading", state.page === "reading");
  view.classList.toggle("is-article", state.page === "reading" && Boolean(state.reading?.passage));
  view.classList.toggle("is-talk", state.page === "talk" && !route.itemId);
  view.classList.toggle("is-scene", focusMode === "scene");
  view.classList.toggle("is-progress", state.page === "progress");
  view.classList.remove("page-enter");
  view.replaceChildren();
  if (state.loading) {
    view.append(renderSkeleton());
    return;
  }
  if (state.conflict) view.append(renderConflict());
  if (state.error) view.append(banner("error", state.error, loadCore));
  if (!state.today && state.page !== "progress" && state.page !== "reading" && state.page !== "vocab" && state.page !== "talk") {
    if (!state.error) view.append(banner("empty", "还没有内容。"));
    return;
  }
  const page = {
    today: renderToday,
    vocab: renderVocab,
    reading: renderReading,
    talk: renderTalk,
    progress: renderProgress,
  }[state.page];
  view.append(page());
  if (state.page === "vocab") {
    const cardKey = vocabVisibleKey();
    if (cardKey && state.vocabScrollKey && cardKey !== state.vocabScrollKey) {
      resetScrollUi();
      window.scrollTo(0, 0);
    }
    state.vocabScrollKey = cardKey;
  } else {
    state.vocabScrollKey = "";
  }
  const key = routeKeyOf(route);
  if (state.renderedRouteKey !== key) {
    state.renderedRouteKey = key;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      view.classList.add("page-enter");
      view.querySelectorAll(".today-index > li").forEach((item, index) => {
        item.style.setProperty("--stagger", `${Math.min(index, 8) * 24}ms`);
      });
    }
  }
  if (state.aimRecap && !state.loading) {
    const recap = document.getElementById("lesson-recap");
    if (recap) {
      state.aimRecap = false;
      recap.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
  if (keepSearch) {
    const search = view.querySelector(".search");
    if (search) {
      search.focus();
      if (cursor != null) search.setSelectionRange(cursor, cursor);
    }
  }
  requestAnimationFrame(() => {
    applyScrollUi();
  });
  scheduleReviewPopup();
}

zhToggle.addEventListener("click", async () => {
  state.hideZh = !state.hideZh;
  paintNav();
  render();
  if (state.lesson) {
    try {
      await saveProgress({ hide_zh: state.hideZh });
    } catch {
      /* keep the toggle; retry is on screen if save failed */
    }
  }
});

focusBack?.addEventListener("click", () => {
  go(state.focusMode === "article" ? "reading" : "talk");
});

window.addEventListener("hashchange", () => {
  const route = pageId();
  const key = routeKeyOf(route);
  if (key !== state.routeKey) {
    state.routeKey = key;
    resetScrollUi();
    window.scrollTo(0, 0);
  }
  state.page = route.page;
  state.flipped = false;
  state.recallCard = null;
  state.recallDraft = "";
  state.recallDraftKey = "";
  loadCore();
});

function consumeShellBack() {
  const homeBase = document.querySelector("#home-base-dialog");
  if (homeBase?.open) {
    homeBase.close();
    return true;
  }
  if (reviewDialog?.open) {
    closeReviewPopup();
    return true;
  }
  if (gloss) {
    closeGloss();
    return true;
  }
  const step = Offline.shellBackStep(location.hash);
  if (step.action === "hash") {
    location.hash = step.hash;
    return true;
  }
  return false;
}

function bindShellBackButton() {
  if (!Offline.inShell()) return;
  const App = globalThis.Capacitor && globalThis.Capacitor.Plugins && globalThis.Capacitor.Plugins.App;
  if (!App || typeof App.addListener !== "function") return;
  App.addListener("backButton", () => {
    if (!consumeShellBack() && typeof App.exitApp === "function") App.exitApp();
  }).catch(() => {});
}

const resetReviewIdle = () => {
  if (!reviewAutoShown) scheduleReviewPopup();
};
window.addEventListener("pointerdown", resetReviewIdle, { passive: true });
window.addEventListener("keydown", resetReviewIdle);
window.addEventListener("scroll", resetReviewIdle, { passive: true });
window.addEventListener("scroll", queueScrollUi, { passive: true });
window.addEventListener("resize", () => updateFocusProgress(), { passive: true });
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") scheduleReviewPopup();
  else clearReviewIdleTimer();
});
window.addEventListener("pagehide", () => stopShadowMedia());

if (!Offline.inShell() && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/static/sw.js").catch(() => {});
}

document.querySelector("#sync-button")?.addEventListener("click", () => {
  onSyncClick().catch((error) => setError(error.message));
});
document.querySelector("#home-base")?.addEventListener("click", openHomeBase);
document.querySelector("#home-base-form")?.addEventListener("submit", (event) => {
  saveHomeBase(event).catch((error) => setError(error.message));
});
document.querySelector("#home-base-cancel")?.addEventListener("click", () => {
  document.querySelector("#home-base-dialog")?.close();
});

{
  const route = pageId();
  state.page = route.page;
  state.routeKey = routeKeyOf(route);
  state.shell = Offline.inShell();
  bindShellBackButton();
  Offline.metaGet("serverBase").then((saved) => {
    if (state.shell && typeof saved === "string") state.serverBase = saved;
  }).catch(() => {}).finally(() => {
    loadCore().finally(() => { considerSync().catch(() => {}); });
  });
}
