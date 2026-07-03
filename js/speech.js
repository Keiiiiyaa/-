// 音声まわり — 読み上げ(TTS)と音声認識(発話チェック)
// iOS Safari 対応: 音声はユーザー操作から呼び出すこと。
// 音声認識が使えない環境では自動的に「自己採点モード」になります。

let voices = [];
function loadVoices() {
  voices = window.speechSynthesis ? speechSynthesis.getVoices() : [];
}
if (window.speechSynthesis) {
  loadVoices();
  speechSynthesis.onvoiceschanged = loadVoices;
}

function pickVoice() {
  if (!voices.length) loadVoices();
  const prefs = ["Samantha", "Karen", "Daniel", "Google US English"];
  for (const name of prefs) {
    const v = voices.find((v) => v.name === name);
    if (v) return v;
  }
  return (
    voices.find((v) => v.lang === "en-US") ||
    voices.find((v) => v.lang && v.lang.startsWith("en")) ||
    null
  );
}

function speak(text, { rate = 1.0 } = {}) {
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
  u.rate = rate;
  const v = pickVoice();
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

function canRecognize() {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

// 一回分の音声認識。Promise で結果テキストを返す(失敗時 null)。
function recognizeOnce({ onStart } = {}) {
  return new Promise((resolve) => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return resolve(null);
    let settled = false;
    const done = (val) => { if (!settled) { settled = true; resolve(val); } };
    try {
      const rec = new SR();
      rec.lang = "en-US";
      rec.interimResults = false;
      rec.maxAlternatives = 3;
      rec.onresult = (e) => {
        const alts = [];
        const res = e.results[0];
        for (let i = 0; i < res.length; i++) alts.push(res[i].transcript);
        done(alts);
      };
      rec.onerror = () => done(null);
      rec.onend = () => done(null);
      rec.start();
      if (onStart) onStart(rec);
      setTimeout(() => { try { rec.stop(); } catch {} }, 10000);
    } catch {
      done(null);
    }
  });
}

// ── 発話の採点 ──
const CONTRACTIONS = [
  ["i'm", "i am"], ["you're", "you are"], ["we're", "we are"], ["they're", "they are"],
  ["he's", "he is"], ["she's", "she is"], ["it's", "it is"], ["that's", "that is"],
  ["there's", "there is"], ["i'll", "i will"], ["you'll", "you will"], ["we'll", "we will"],
  ["he'll", "he will"], ["she'll", "she will"], ["i've", "i have"], ["you've", "you have"],
  ["we've", "we have"], ["they've", "they have"], ["don't", "do not"], ["doesn't", "does not"],
  ["didn't", "did not"], ["isn't", "is not"], ["aren't", "are not"], ["wasn't", "was not"],
  ["weren't", "were not"], ["can't", "cannot"], ["couldn't", "could not"], ["won't", "will not"],
  ["wouldn't", "would not"], ["shouldn't", "should not"], ["haven't", "have not"],
  ["hasn't", "has not"], ["let's", "let us"],
];

function normalize(text) {
  let t = text.toLowerCase().replace(/[’‘]/g, "'");
  for (const [short, long] of CONTRACTIONS) {
    t = t.split(short).join(long);
  }
  t = t.replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
  return t;
}

function tokenSimilarity(a, b) {
  const ta = a.split(" ");
  const tb = b.split(" ");
  if (!ta.length || !tb.length) return 0;
  const setB = new Map();
  tb.forEach((w) => setB.set(w, (setB.get(w) || 0) + 1));
  let hit = 0;
  for (const w of ta) {
    const c = setB.get(w) || 0;
    if (c > 0) { hit++; setB.set(w, c - 1); }
  }
  return (2 * hit) / (ta.length + tb.length);
}

// 戻り値: "perfect" | "close" | "no"
function judge(spokenList, target, alts = []) {
  if (!spokenList || !spokenList.length) return "no";
  const targets = [target, ...alts].map(normalize);
  let best = 0;
  for (const s of spokenList) {
    const ns = normalize(s);
    for (const t of targets) {
      if (ns === t) return "perfect";
      best = Math.max(best, tokenSimilarity(ns, t));
    }
  }
  return best >= 0.75 ? "close" : "no";
}

export { speak, canRecognize, recognizeOnce, judge, normalize };
