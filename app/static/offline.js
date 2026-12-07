/* Offline snapshot + outbox. Loaded before app.js. Also require()-able from Node. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Offline = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const DB_NAME = "self-english-offline";
  const DB_VERSION = 1;
  const STEPS = ["vocab", "listen", "talk", "recap", "done"];
  const SKIP_KEYS = {
    expected_revision: true,
    operation_id: true,
    accept_client: true,
    expected_due: true,
  };

  function newOperationId() {
    const cryptoRef = globalThis.crypto;
    if (cryptoRef && typeof cryptoRef.getRandomValues === "function") {
      return Array.from(cryptoRef.getRandomValues(new Uint32Array(4))).join("-");
    }
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function queueKind(method, path) {
    if (String(method || "GET").toUpperCase() !== "POST") return "";
    const parts = String(path || "").split("?")[0].split("/").filter(Boolean);
    if (parts[0] !== "api") return "";
    if (parts[1] === "lessons" && parts[3] === "progress") return "progress";
    if (parts[1] === "headwords" && parts[3] === "mark") return "mark";
    if (parts[1] === "review" && parts[2] === "cards" && parts[4] === "result") return "grade";
    if (parts[1] === "review" && parts[2] === "cards" && parts.length === 3) return "review-add";
    if (parts[1] === "dialogue" && parts[3] === "order") return "order";
    if (parts[1] === "dialogue" && parts[3] === "hint") return "hint";
    return "";
  }

  function decodePart(value) {
    try { return decodeURIComponent(value || ""); } catch { return value || ""; }
  }

  function pathId(path, index) {
    return decodePart(String(path || "").split("?")[0].split("/").filter(Boolean)[index]);
  }

  function isPrivateHost(host) {
    const name = String(host || "").replace(/^\[|\]$/g, "").toLowerCase();
    if (name === "localhost" || name === "127.0.0.1" || name === "::1") return true;
    const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(name);
    if (!match) return false;
    const parts = match.slice(1).map(Number);
    if (parts.some((part) => part > 255)) return false;
    const [a, b] = parts;
    if (a === 10) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    return false;
  }

  function classifyBase(raw) {
    let url;
    try { url = new URL(String(raw || "").trim()); } catch { return { ok: false, reason: "地址格式不对。" }; }
    if (url.protocol !== "http:" && url.protocol !== "https:") return { ok: false, reason: "只接受 http 或 https。" };
    if (url.username || url.password) return { ok: false, reason: "地址里不要带账号。" };
    const origin = url.origin;
    const priv = isPrivateHost(url.hostname);
    return { ok: true, private: priv, origin, reason: priv ? "" : "这不是局域网地址。学习记录会发到这里。" };
  }

  function sameValue(left, right) {
    if (Object.is(left, right)) return true;
    if (typeof left === "boolean" || typeof right === "boolean") return Boolean(left) === Boolean(right);
    if (typeof left === "number" || typeof right === "number") return Number(left) === Number(right);
    return JSON.stringify(left) === JSON.stringify(right);
  }

  function patchMatches(remote, patch) {
    if (!remote || !patch) return false;
    return Object.entries(patch).every(([key, value]) => {
      if (SKIP_KEYS[key]) return true;
      if (!Object.prototype.hasOwnProperty.call(remote, key)) return true;
      return sameValue(remote[key], value);
    });
  }

  function sameIntent(payload, op) {
    const detail = payload && typeof payload.detail === "object" && payload.detail ? payload.detail : payload;
    if (!detail || typeof detail !== "object" || !op) return false;
    const conflicts = detail.conflicts || {};
    if ((conflicts.questions && conflicts.questions.length) || (conflicts.tasks && conflicts.tasks.length)) return false;
    const patch = op.kind === "grade" || op.kind === "order" ? (op.body && op.body.progress) : op.body;
    if (!patch || !Object.keys(patch).length) return false;
    return patchMatches(detail.progress, patch);
  }

  function lessonPaths(readings, topics) {
    const paths = ["/api/today", "/api/readings", "/api/vocab/queue", "/api/review/due", "/api/progress", "/api/talk/topics"];
    (readings || []).forEach((item) => {
      if (!item || !item.id) return;
      paths.push(`/api/readings/${encodeURIComponent(item.id)}`, `/api/lessons/${encodeURIComponent(item.id)}`);
    });
    (topics || []).forEach((item) => {
      if (!item || !item.id) return;
      paths.push(`/api/dialogue/${encodeURIComponent(item.id)}`);
    });
    return paths;
  }

  function clone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function furtherStep(current, incoming) {
    const left = STEPS.indexOf(current);
    const right = STEPS.indexOf(incoming);
    if (left === -1) return incoming || current || "vocab";
    if (right === -1) return current;
    return right > left ? incoming : current;
  }

  function applyProgress(snapshots, op) {
    const body = op.body || {};
    const lessonId = pathId(op.path, 2);
    const key = `/api/lessons/${encodeURIComponent(lessonId)}`;
    const lesson = clone(snapshots[key]) || { id: lessonId };
    const current = lesson.progress || {
      lesson_id: lessonId,
      step: "vocab",
      vocab_index: 0,
      listen_index: 0,
      vocab_phase: "learn",
      hide_zh: false,
      question_results: {},
      task_results: {},
      revision: 0,
    };
    const next = {
      ...current,
      ...body,
      step: furtherStep(current.step, body.step || current.step),
      vocab_index: Math.max(Number(current.vocab_index) || 0, Number(body.vocab_index) || 0),
      listen_index: Math.max(Number(current.listen_index) || 0, Number(body.listen_index) || 0),
      question_results: { ...(current.question_results || {}), ...(body.question_results || {}) },
      task_results: { ...(current.task_results || {}), ...(body.task_results || {}) },
      revision: (Number(current.revision) || 0) + 1,
      pending_sync: true,
      lesson_id: lessonId,
    };
    Object.keys(SKIP_KEYS).forEach((keyName) => { delete next[keyName]; });
    lesson.progress = next;
    snapshots[key] = lesson;
    return next;
  }

  function knownResult(result) {
    return result === "known" || result === "会";
  }

  function applyMark(snapshots, op) {
    const headword = pathId(op.path, 2);
    const result = (op.body || {}).result;
    if (knownResult(result)) {
      Object.keys(snapshots).forEach((key) => {
        const snap = snapshots[key];
        if (snap && Array.isArray(snap.items) && key === "/api/vocab/queue") {
          snap.items = snap.items.filter((item) => item.headword_id !== headword && item.english !== headword);
        }
        const paragraphs = snap && snap.passage && snap.passage.paragraphs;
        if (!paragraphs) return;
        paragraphs.forEach((para) => {
          para.marks = (para.marks || []).filter((mark) => mark.headword !== headword && mark.headword_id !== headword);
        });
      });
    }
    return {
      headword_id: headword,
      result: result === "会" ? "known" : result === "不会" ? "unknown" : result,
      pending_sync: true,
    };
  }

  function applyGrade(snapshots, op) {
    const expressionId = pathId(op.path, 3);
    const due = snapshots["/api/review/due"];
    if (due && Array.isArray(due.items)) {
      due.items = due.items.filter((item) => (item.expression_id || item.id) !== expressionId);
    }
    const response = {
      expression_id: expressionId,
      last_result: (op.body || {}).result,
      pending_sync: true,
    };
    const lessonId = (op.body || {}).lesson_id;
    if (op.body && op.body.progress && lessonId) {
      response.progress = applyProgress(snapshots, {
        kind: "progress",
        path: `/api/lessons/${encodeURIComponent(lessonId)}/progress`,
        body: op.body.progress,
      });
    }
    return response;
  }

  function applyOrder(snapshots, op) {
    const lessonId = pathId(op.path, 2);
    const key = `/api/dialogue/${encodeURIComponent(lessonId)}`;
    const current = clone(snapshots[key]) || { lesson_id: lessonId, hints_shown: 0, completed_goals: [], goals: [] };
    const next = {
      ...current,
      order_text: (op.body || {}).text || "",
      reply_en: "",
      coach_zh: "",
      pending_sync: true,
      local_note: "已记下，回家后写入。目标判断要等同步。",
    };
    if (op.body && op.body.expected_revision != null) {
      next.progress = applyProgress(snapshots, {
        kind: "progress",
        path: `/api/lessons/${encodeURIComponent(lessonId)}/progress`,
        body: { step: "talk", expected_revision: op.body.expected_revision },
      });
    }
    snapshots[key] = next;
    return next;
  }

  function applyHint(snapshots, op) {
    const lessonId = pathId(op.path, 2);
    const key = `/api/dialogue/${encodeURIComponent(lessonId)}`;
    const current = clone(snapshots[key]) || { lesson_id: lessonId, hints_shown: 0 };
    const lesson = snapshots[`/api/lessons/${encodeURIComponent(lessonId)}`] || {};
    const yours = (lesson.dialogue || []).filter((line) => line.speaker === "you");
    const ceiling = Math.max(yours.length, 1);
    const shown = Math.min(ceiling, (Number(current.hints_shown) || 0) + 1);
    const line = yours[shown - 1];
    const next = {
      ...current,
      hints_shown: shown,
      hint: line ? { id: line.id, speaker: line.speaker, english: line.english, chinese: line.chinese } : current.hint || null,
      pending_sync: true,
    };
    snapshots[key] = next;
    return next;
  }

  function applyOptimistic(snapshots, op) {
    const next = clone(snapshots || {});
    let response = { pending_sync: true };
    if (op.kind === "progress") response = applyProgress(next, op);
    else if (op.kind === "mark") response = applyMark(next, op);
    else if (op.kind === "grade") response = applyGrade(next, op);
    else if (op.kind === "review-add") response = { expression_id: (op.body || {}).expression_id, created: true, pending_sync: true };
    else if (op.kind === "order") response = applyOrder(next, op);
    else if (op.kind === "hint") response = applyHint(next, op);
    return { snapshots: next, response };
  }

  function paidOrderCount(ops, snapshots) {
    return (ops || []).filter((op) => {
      if (op.kind !== "order" || op.status === "blocked") return false;
      const snap = (snapshots || {})[`/api/dialogue/${encodeURIComponent(pathId(op.path, 2))}`];
      if (!snap) return true;
      return Boolean(snap.chat && snap.chat.available);
    }).length;
  }

  function conflictLines(detail) {
    const body = detail && detail.detail && typeof detail.detail === "object" ? detail.detail : detail;
    if (!body || typeof body !== "object") return [];
    const lines = [];
    const conflicts = body.conflicts || {};
    (conflicts.questions || []).forEach((item) => {
      lines.push(`题目 ${item.id}：电脑是「${item.server}」，手机是「${item.client}」。`);
    });
    (conflicts.tasks || []).forEach((item) => {
      lines.push(`任务 ${item.id}：电脑是「${item.server}」，手机是「${item.client}」。`);
    });
    return lines;
  }

  function openDb() {
    if (!globalThis.indexedDB) return Promise.reject(new Error("这台设备没有本地存储。"));
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("snapshots")) db.createObjectStore("snapshots");
        if (!db.objectStoreNames.contains("outbox")) db.createObjectStore("outbox", { keyPath: "seq", autoIncrement: true });
        if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function txDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("本地存储中断。"));
    });
  }

  async function withStore(name, mode, run) {
    const db = await openDb();
    const tx = db.transaction(name, mode);
    const result = await run(tx.objectStore(name));
    await txDone(tx);
    db.close();
    return result;
  }

  function requestToPromise(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function putSnapshot(path, body) {
    await withStore("snapshots", "readwrite", (store) => requestToPromise(store.put(body, path)));
  }

  async function putSnapshots(snapshots) {
    const db = await openDb();
    const tx = db.transaction("snapshots", "readwrite");
    const store = tx.objectStore("snapshots");
    Object.entries(snapshots || {}).forEach(([path, body]) => store.put(body, path));
    await txDone(tx);
    db.close();
  }

  async function getSnapshot(path) {
    return withStore("snapshots", "readonly", (store) => requestToPromise(store.get(path)));
  }

  async function allSnapshots() {
    const db = await openDb();
    const tx = db.transaction("snapshots", "readonly");
    const store = tx.objectStore("snapshots");
    const keys = await requestToPromise(store.getAllKeys());
    const values = await requestToPromise(store.getAll());
    await txDone(tx);
    db.close();
    const snapshots = {};
    keys.forEach((key, index) => { snapshots[key] = values[index]; });
    return snapshots;
  }

  async function enqueue(entry) {
    const record = {
      method: entry.method,
      path: entry.path,
      body: entry.body || {},
      kind: entry.kind,
      status: "pending",
      error: null,
      createdAt: Date.now(),
    };
    const db = await openDb();
    const tx = db.transaction("outbox", "readwrite");
    const seq = await requestToPromise(tx.objectStore("outbox").add(record));
    await txDone(tx);
    db.close();
    return { ...record, seq };
  }

  async function listOps() {
    const rows = await withStore("outbox", "readonly", (store) => requestToPromise(store.getAll()));
    return (rows || []).sort((left, right) => left.seq - right.seq);
  }

  async function pendingCount() {
    const rows = await listOps();
    return rows.filter((row) => row.status === "pending" || row.status === "blocked").length;
  }

  async function removeOp(seq) {
    await withStore("outbox", "readwrite", (store) => requestToPromise(store.delete(seq)));
  }

  async function updateOp(op) {
    await withStore("outbox", "readwrite", (store) => requestToPromise(store.put(op)));
  }

  async function metaGet(key) {
    return withStore("meta", "readonly", (store) => requestToPromise(store.get(key)));
  }

  async function metaSet(key, value) {
    await withStore("meta", "readwrite", (store) => requestToPromise(store.put(value, key)));
  }

  function inShell() {
    return Boolean(globalThis.Capacitor && typeof globalThis.Capacitor.isNativePlatform === "function" && globalThis.Capacitor.isNativePlatform());
  }

  function shellBackStep(hash) {
    const raw = String(hash || "#/today").replace(/^#\/?/, "");
    const [page, extra] = raw.split("/");
    if (extra) return { action: "hash", hash: `#/${page}` };
    return { action: "exit" };
  }

  return {
    newOperationId,
    queueKind,
    classifyBase,
    isPrivateHost,
    sameIntent,
    patchMatches,
    lessonPaths,
    applyOptimistic,
    paidOrderCount,
    conflictLines,
    pathId,
    putSnapshot,
    putSnapshots,
    getSnapshot,
    allSnapshots,
    enqueue,
    listOps,
    pendingCount,
    removeOp,
    updateOp,
    metaGet,
    metaSet,
    inShell,
    shellBackStep,
  };
});
