// localStorage ラッパー — 全データは端末内にのみ保存されます
const PREFIX = "e3.";

function get(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function set(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch (e) {
    console.warn("保存に失敗しました", e);
  }
}

function todayStr(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// ── ストリーク(連続日数) ──
function getStreak() {
  return get("streak", { last: null, count: 0, sessions: 0 });
}

function recordSession() {
  const s = getStreak();
  const today = todayStr();
  if (s.last === today) {
    s.sessions += 1;
  } else {
    const yesterday = todayStr(new Date(Date.now() - 86400000));
    s.count = s.last === yesterday ? s.count + 1 : 1;
    s.last = today;
    s.sessions += 1;
  }
  set("streak", s);
  return s;
}

// ── 学習カウンタ ──
function bumpAnswered(n = 1) {
  set("answered", get("answered", 0) + n);
}
function getAnswered() {
  return get("answered", 0);
}

// ── マイ単語(資料から追加) ──
function getMyWords() {
  return get("mywords", []);
}
function addMyWord(word) {
  const list = getMyWords();
  word.id = "m" + Date.now().toString(36);
  list.push(word);
  set("mywords", list);
  return word;
}
function removeMyWord(id) {
  set("mywords", getMyWords().filter((w) => w.id !== id));
}

// ── マイライブラリー(貼り付けた資料) ──
function getDocs() {
  return get("docs", []);
}
function addDoc(doc) {
  const list = getDocs();
  doc.id = "d" + Date.now().toString(36);
  doc.added = todayStr();
  list.push(doc);
  set("docs", list);
  return doc;
}
function removeDoc(id) {
  set("docs", getDocs().filter((d) => d.id !== id));
}

// ── 全データ消去 ──
function resetAll() {
  const keys = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(PREFIX)) keys.push(k);
  }
  keys.forEach((k) => localStorage.removeItem(k));
}

export {
  get, set, todayStr,
  getStreak, recordSession,
  bumpAnswered, getAnswered,
  getMyWords, addMyWord, removeMyWord,
  getDocs, addDoc, removeDoc,
  resetAll,
};
