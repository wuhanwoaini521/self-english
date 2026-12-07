const test = require("node:test");
const assert = require("node:assert/strict");
const Offline = require("../app/static/offline.js");

test("private bases stay on the LAN", () => {
  assert.equal(Offline.classifyBase("http://192.168.1.20:8000").private, true);
  assert.equal(Offline.classifyBase("http://10.0.0.8:8000/").origin, "http://10.0.0.8:8000");
  assert.equal(Offline.classifyBase("http://127.0.0.1:8000").private, true);
  assert.equal(Offline.classifyBase("http://172.16.0.4:8000").private, true);
  assert.equal(Offline.classifyBase("http://8.8.8.8").private, false);
  assert.equal(Offline.classifyBase("ftp://192.168.1.2").ok, false);
});

test("queue kinds match the sync endpoints", () => {
  assert.equal(Offline.queueKind("POST", "/api/lessons/cet4-01/progress"), "progress");
  assert.equal(Offline.queueKind("POST", "/api/headwords/would%20rather/mark"), "mark");
  assert.equal(Offline.queueKind("POST", "/api/review/cards/hw.deadline/result"), "grade");
  assert.equal(Offline.queueKind("POST", "/api/dialogue/cet4-01/order"), "order");
  assert.equal(Offline.queueKind("POST", "/api/dialogue/cet4-01/hint"), "hint");
  assert.equal(Offline.queueKind("POST", "/api/lessons/cet4-01/expressions/hw.deadline/explain"), "");
  assert.equal(Offline.queueKind("GET", "/api/today"), "");
});

test("marking known removes the local word without inventing a due date", () => {
  const applied = Offline.applyOptimistic({
    "/api/vocab/queue": { items: [{ headword_id: "deadline", english: "deadline" }, { headword_id: "elective", english: "elective" }] },
    "/api/readings/cet4-01": { passage: { paragraphs: [{ marks: [{ headword: "deadline" }, { headword: "elective" }] }] } },
  }, {
    kind: "mark",
    path: "/api/headwords/deadline/mark",
    body: { result: "known", operation_id: "m1" },
  });
  assert.deepEqual(applied.snapshots["/api/vocab/queue"].items.map((item) => item.headword_id), ["elective"]);
  assert.deepEqual(applied.snapshots["/api/readings/cet4-01"].passage.paragraphs[0].marks.map((item) => item.headword), ["elective"]);
  assert.equal(applied.response.pending_sync, true);
  assert.equal(applied.response.due_at, undefined);
});

test("same intent accepts a duplicate progress write and keeps a real clash", () => {
  const op = {
    kind: "progress",
    body: { step: "listen", expected_revision: 1, operation_id: "p1", question_results: { q1: "phone" } },
  };
  assert.equal(Offline.sameIntent({
    detail: { progress: { step: "listen", revision: 4, question_results: { q1: "phone" } } },
  }, op), true);
  assert.equal(Offline.sameIntent({
    detail: {
      progress: { question_results: { q1: "server" } },
      conflicts: { questions: [{ id: "q1", server: "server", client: "phone" }], tasks: [] },
    },
  }, op), false);
  assert.equal(Offline.conflictLines({
    detail: { conflicts: { questions: [{ id: "q1", server: "server", client: "phone" }], tasks: [] } },
  }).join(""), "题目 q1：电脑是「server」，手机是「phone」。");
});

test("shell back leaves nested hash routes before exiting", () => {
  assert.deepEqual(Offline.shellBackStep("#/reading/cet4-01-drop-course"), { action: "hash", hash: "#/reading" });
  assert.deepEqual(Offline.shellBackStep("#/talk/dialogue-ui-feedback-scene"), { action: "hash", hash: "#/talk" });
  assert.deepEqual(Offline.shellBackStep("#/reading"), { action: "exit" });
  assert.deepEqual(Offline.shellBackStep("#/today"), { action: "exit" });
});

test("paid dialogue orders are counted before sync", () => {
  const ops = [
    { kind: "order", status: "pending", path: "/api/dialogue/cet4-01/order" },
    { kind: "mark", status: "pending", path: "/api/headwords/deadline/mark" },
  ];
  assert.equal(Offline.paidOrderCount(ops, {
    "/api/dialogue/cet4-01": { chat: { available: false } },
  }), 0);
  assert.equal(Offline.paidOrderCount(ops, {
    "/api/dialogue/cet4-01": { chat: { available: true } },
  }), 1);
});
