// 間隔反復(SRS) — シンプルな3段階評価
// 「もう一回」= すぐ再出題 / 「できた」= 間隔を約2倍に / 「カンペキ」= 間隔を約3倍に
import { get, set } from "./store.js";

const DAY = 86400000;

function allStates() {
  return get("srs", {});
}

function stateOf(id) {
  return allStates()[id] || { iv: 0, due: 0, n: 0 };
}

function grade(id, result) {
  const states = allStates();
  const s = states[id] || { iv: 0, due: 0, n: 0 };
  const now = Date.now();
  if (result === "again") {
    s.iv = 0;
    s.due = now + 60000; // 1分後にまた
  } else if (result === "good") {
    s.iv = s.iv ? Math.round(s.iv * 2.2 * 10) / 10 : 1;
    s.due = now + s.iv * DAY;
    s.n += 1;
  } else { // easy
    s.iv = s.iv ? Math.round(s.iv * 3 * 10) / 10 : 3;
    s.due = now + s.iv * DAY;
    s.n += 1;
  }
  states[id] = s;
  set("srs", states);
  return s;
}

// items から出題リストを作る: 期限が来たもの → 未学習のもの の順
function pickQueue(items, limit) {
  const states = allStates();
  const now = Date.now();
  const due = [];
  const fresh = [];
  for (const item of items) {
    const s = states[item.id];
    if (!s) fresh.push(item);
    else if (s.due <= now) due.push(item);
  }
  due.sort((a, b) => (states[a.id].due - states[b.id].due));
  const queue = due.concat(fresh);
  return limit ? queue.slice(0, limit) : queue;
}

function dueCount(items) {
  const states = allStates();
  const now = Date.now();
  let n = 0;
  for (const item of items) {
    const s = states[item.id];
    if (s && s.due <= now) n++;
  }
  return n;
}

function learnedCount(items, minReps = 2) {
  const states = allStates();
  let n = 0;
  for (const item of items) {
    const s = states[item.id];
    if (s && s.n >= minReps) n++;
  }
  return n;
}

function startedCount(items) {
  const states = allStates();
  let n = 0;
  for (const item of items) {
    if (states[item.id]) n++;
  }
  return n;
}

export { stateOf, grade, pickQueue, dueCount, learnedCount, startedCount };
