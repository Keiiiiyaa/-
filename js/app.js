// 3分イングリッシュ — アプリ本体
import { UNITS, SENTENCES } from "../data/sentences.js";
import { PHRASE_CATS, PHRASES } from "../data/phrases.js";
import { DECKS, WORDS } from "../data/words.js";
import * as store from "./store.js";
import * as srs from "./srs.js";
import { speak, canRecognize, recognizeOnce, judge } from "./speech.js";

const app = document.getElementById("app");
const SESSION_SIZE = 8;

// ────────────────────────── ユーティリティ ──────────────────────────
function h(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function allWordItems() {
  return WORDS.concat(store.getMyWords());
}
function setScreen(el, activeTab) {
  app.replaceChildren(el);
  document.querySelectorAll(".nav-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === activeTab);
  });
  window.scrollTo(0, 0);
}

// ────────────────────────── ルーター ──────────────────────────
const routes = {};
function go(name, arg) {
  (routes[name] || routes.home)(arg);
}
document.getElementById("nav").addEventListener("click", (e) => {
  const btn = e.target.closest(".nav-btn");
  if (btn) go(btn.dataset.tab);
});

// ────────────────────────── ホーム ──────────────────────────
routes.home = () => {
  const streak = store.getStreak();
  const today = store.todayStr();
  const doneToday = streak.last === today;
  const dueW = srs.dueCount(allWordItems());
  const dueS = srs.dueCount(SENTENCES);

  const el = h(`<div class="screen">
    <header class="apphead">
      <h1>3分イングリッシュ</h1>
      <p class="sub">話せるようになるための、1日3分。</p>
    </header>
    <div class="streak-card">
      <div class="streak-num">🔥 ${streak.count}<span class="streak-unit">日連続</span></div>
      <div class="streak-msg">${doneToday ? "今日の分はクリア!すばらしい!" : "今日もひと口サイズでいきましょう"}</div>
    </div>
    <button class="big-btn" id="start-session">
      <span class="big-btn-title">▶ きょうの3分</span>
      <span class="big-btn-sub">${dueS + dueW > 0 ? `復習 ${dueS + dueW}件 + 新しい学習` : "新しい学習からスタート"}</span>
    </button>
    <div class="grid">
      <button class="card-btn" data-go="speak"><span class="ico">🗣️</span>瞬間英作文<small>日本語→すぐ英語</small></button>
      <button class="card-btn" data-go="order"><span class="ico">🧩</span>並べ替え<small>語順トレーニング</small></button>
      <button class="card-btn" data-go="phrases"><span class="ico">💬</span>フレーズ集<small>集会・奉仕・日常</small></button>
      <button class="card-btn" data-go="words"><span class="ico">📚</span>単語帳<small>復習 ${dueW}件</small></button>
      <button class="card-btn" data-go="library"><span class="ico">📖</span>マイライブラリー<small>資料を取り込む</small></button>
      <button class="card-btn" data-go="progress"><span class="ico">📈</span>きろく<small>がんばりを見る</small></button>
    </div>
    <p class="note">収録例文はこのアプリのオリジナルです。取り込んだ資料はあなたの端末の中にだけ保存されます(個人学習用)。</p>
  </div>`);
  el.querySelector("#start-session").onclick = () => startSession();
  el.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => go(b.dataset.go)));
  setScreen(el, "home");
};

// ────────────────────────── カード練習(共通フロー) ──────────────────────────
// items: [{kind:"sentence"|"word", item}] / opts: {title, onFinish}
function runCards(cards, opts) {
  let i = 0;
  let correctCount = 0;

  function finish() {
    store.recordSession();
    const el = h(`<div class="screen center-screen">
      <div class="done-emoji">🎉</div>
      <h2>おつかれさま!</h2>
      <p class="done-sub">${cards.length}問中 ${correctCount}問 いい感じでした</p>
      <p class="done-msg">${encourage()}</p>
      <button class="big-btn" id="back-home"><span class="big-btn-title">ホームへ</span></button>
      ${opts.again ? '<button class="ghost-btn" id="one-more">もう1セットやる</button>' : ""}
    </div>`);
    el.querySelector("#back-home").onclick = () => go(opts.backTo || "home");
    const om = el.querySelector("#one-more");
    if (om) om.onclick = () => opts.again();
    setScreen(el, opts.tab || "home");
  }

  function next() {
    if (i >= cards.length) return finish();
    const card = cards[i];
    if (card.kind === "word") renderWordCard(card.item);
    else renderSentenceCard(card.item);
  }

  function header(el) {
    const pct = Math.round((i / cards.length) * 100);
    el.prepend(h(`<div class="quiz-head">
      <button class="close-x" aria-label="やめる">✕</button>
      <div class="pbar"><div class="pbar-fill" style="width:${pct}%"></div></div>
      <span class="pcount">${i + 1}/${cards.length}</span>
    </div>`));
    el.querySelector(".close-x").onclick = () => go(opts.backTo || "home");
  }

  function gradeButtons(el, id, autoGood) {
    const bar = h(`<div class="grade-bar">
      <button class="grade-btn again">もう一回</button>
      <button class="grade-btn good ${autoGood ? "pulse" : ""}">できた</button>
      <button class="grade-btn easy">カンペキ</button>
    </div>`);
    bar.querySelector(".again").onclick = () => { srs.grade(id, "again"); store.bumpAnswered(); i++; next(); };
    bar.querySelector(".good").onclick = () => { srs.grade(id, "good"); store.bumpAnswered(); correctCount++; i++; next(); };
    bar.querySelector(".easy").onclick = () => { srs.grade(id, "easy"); store.bumpAnswered(); correctCount++; i++; next(); };
    el.appendChild(bar);
  }

  function renderSentenceCard(s) {
    const el = h(`<div class="screen quiz-screen">
      <p class="quiz-label">英語で言ってみよう</p>
      <p class="quiz-ja">${esc(s.ja)}</p>
      <div class="quiz-body"></div>
    </div>`);
    header(el);
    const body = el.querySelector(".quiz-body");

    const showAnswer = (result) => {
      body.replaceChildren();
      let banner = "";
      if (result === "perfect") banner = '<div class="banner ok">🎯 バッチリ聞き取れました!</div>';
      else if (result === "close") banner = '<div class="banner near">✨ ほぼ正解!下と比べてみて</div>';
      else if (result === "no") banner = '<div class="banner miss">🎧 うまく聞き取れませんでした。声に出して比べてみよう</div>';
      body.appendChild(h(`<div>
        ${banner}
        <p class="quiz-en">${esc(s.en)}</p>
        <div class="tts-bar">
          <button class="tts-btn">🔊 聞く</button>
          <button class="tts-btn slow">🐢 ゆっくり</button>
        </div>
        <p class="hint">お手本を聞いたら、2回まねして言ってみよう</p>
      </div>`));
      body.querySelector(".tts-btn").onclick = () => speak(s.en);
      body.querySelector(".slow").onclick = () => speak(s.en, { rate: 0.65 });
      speak(s.en);
      gradeButtons(el, s.id, result === "perfect");
    };

    const controls = h(`<div class="answer-controls">
      ${canRecognize() ? '<button class="mic-btn">🎤 英語で言う</button>' : ""}
      <button class="reveal-btn">答えを見る</button>
    </div>`);
    const mic = controls.querySelector(".mic-btn");
    if (mic) {
      mic.onclick = async () => {
        mic.disabled = true;
        mic.textContent = "🎙️ 聞いています…";
        const spoken = await recognizeOnce();
        if (spoken === null) {
          showAnswer(undefined); // 認識が使えなかった→ふつうに答えを表示
        } else {
          showAnswer(judge(spoken, s.en, s.alt || []));
        }
      };
    }
    controls.querySelector(".reveal-btn").onclick = () => showAnswer(undefined);
    body.appendChild(controls);
    setScreen(el, opts.tab || "home");
  }

  function renderWordCard(w) {
    const el = h(`<div class="screen quiz-screen">
      <p class="quiz-label">意味は?</p>
      <p class="quiz-en big-word">${esc(w.en)}</p>
      <div class="tts-bar"><button class="tts-btn">🔊 聞く</button></div>
      <div class="quiz-body"></div>
    </div>`);
    header(el);
    el.querySelector(".tts-btn").onclick = () => speak(w.en);
    speak(w.en);
    const body = el.querySelector(".quiz-body");
    const reveal = h(`<button class="reveal-btn">意味を見る</button>`);
    reveal.onclick = () => {
      body.replaceChildren(h(`<div class="word-answer">
        <p class="word-ja">${esc(w.ja)}</p>
        ${w.ex ? `<p class="word-ex">${esc(w.ex)} <button class="mini-tts">🔊</button></p><p class="word-exja">${esc(w.exJa || "")}</p>` : ""}
      </div>`));
      const mt = body.querySelector(".mini-tts");
      if (mt) mt.onclick = () => speak(w.ex);
      gradeButtons(el, w.id, false);
    };
    body.appendChild(reveal);
    setScreen(el, opts.tab || "home");
  }

  next();
}

function encourage() {
  const msgs = [
    "短くても毎日が一番の近道です。",
    "声に出した分だけ、口が覚えていきます。",
    "その調子!昨日の自分より一歩前へ。",
    "続けている人にしか見えない景色があります。",
    "今日のがんばりが、いつかの会話につながります。",
  ];
  return msgs[Math.floor(Math.random() * msgs.length)];
}

// ────────────────────────── きょうの3分 ──────────────────────────
function startSession() {
  const sQueue = srs.pickQueue(SENTENCES, SESSION_SIZE / 2).map((item) => ({ kind: "sentence", item }));
  const wQueue = srs.pickQueue(allWordItems(), SESSION_SIZE / 2).map((item) => ({ kind: "word", item }));
  let cards = [];
  const max = Math.max(sQueue.length, wQueue.length);
  for (let k = 0; k < max; k++) {
    if (k < sQueue.length) cards.push(sQueue[k]);
    if (k < wQueue.length) cards.push(wQueue[k]);
  }
  cards = cards.slice(0, SESSION_SIZE);
  if (!cards.length) {
    alert("今日の分は全部終わっています。すごい!また明日どうぞ。");
    return;
  }
  runCards(cards, { backTo: "home", tab: "home", again: startSession });
}

// ────────────────────────── 瞬間英作文 ──────────────────────────
routes.speak = () => {
  const el = h(`<div class="screen">
    <h2 class="page-title">🗣️ 瞬間英作文</h2>
    <p class="page-sub">日本語を見て、すぐ英語で言う練習。文法を「反射」にします。</p>
    <div class="unit-list"></div>
  </div>`);
  const list = el.querySelector(".unit-list");
  UNITS.forEach((u) => {
    const items = SENTENCES.filter((s) => s.u === u.id);
    const learned = srs.learnedCount(items);
    const due = srs.dueCount(items);
    const row = h(`<button class="unit-row">
      <div class="unit-info"><strong>${esc(u.name)}</strong><small>${esc(u.desc)}</small></div>
      <div class="unit-stat">${due ? `<span class="due-badge">復習${due}</span>` : ""}<span class="unit-progress">${learned}/${items.length}</span></div>
    </button>`);
    row.onclick = () => {
      const queue = srs.pickQueue(items, 8);
      const cards = (queue.length ? queue : shuffle(items).slice(0, 8)).map((item) => ({ kind: "sentence", item }));
      runCards(cards, { backTo: "speak", tab: "speak" });
    };
    list.appendChild(row);
  });
  setScreen(el, "speak");
};

// ────────────────────────── 並べ替え ──────────────────────────
routes.order = () => {
  const el = h(`<div class="screen">
    <h2 class="page-title">🧩 並べ替え</h2>
    <p class="page-sub">単語をタップして正しい語順に。語順の感覚を体で覚えます。</p>
    <div class="unit-list"></div>
  </div>`);
  const list = el.querySelector(".unit-list");
  UNITS.forEach((u) => {
    const items = SENTENCES.filter((s) => s.u === u.id);
    const row = h(`<button class="unit-row">
      <div class="unit-info"><strong>${esc(u.name)}</strong><small>${esc(u.desc)}</small></div>
      <div class="unit-stat"><span class="unit-progress">${items.length}問</span></div>
    </button>`);
    row.onclick = () => runOrderGame(shuffle(items).slice(0, 6));
    list.appendChild(row);
  });
  setScreen(el, "order");
};

function tokenize(en) {
  return en.replace(/([.,!?])/g, "").split(/\s+/).filter(Boolean);
}

function runOrderGame(items) {
  let i = 0;
  let correctCount = 0;

  function next() {
    if (i >= items.length) {
      store.recordSession();
      const el = h(`<div class="screen center-screen">
        <div class="done-emoji">🧩</div>
        <h2>おつかれさま!</h2>
        <p class="done-sub">${items.length}問中 ${correctCount}問 一発正解</p>
        <p class="done-msg">${encourage()}</p>
        <button class="big-btn" id="bk"><span class="big-btn-title">戻る</span></button>
      </div>`);
      el.querySelector("#bk").onclick = () => go("order");
      setScreen(el, "order");
      return;
    }
    render(items[i]);
  }

  function render(s) {
    const answer = tokenize(s.en);
    let pool = shuffle(answer.map((w, idx) => ({ w, idx })));
    // 同一配列になったらもう一度混ぜる
    if (pool.map((p) => p.w).join(" ") === answer.join(" ")) pool = pool.slice().reverse();
    const picked = [];
    let firstTry = true;

    const el = h(`<div class="screen quiz-screen">
      <div class="quiz-head">
        <button class="close-x">✕</button>
        <div class="pbar"><div class="pbar-fill" style="width:${Math.round((i / items.length) * 100)}%"></div></div>
        <span class="pcount">${i + 1}/${items.length}</span>
      </div>
      <p class="quiz-label">正しい順にタップ</p>
      <p class="quiz-ja">${esc(s.ja)}</p>
      <div class="build-area"></div>
      <div class="chip-pool"></div>
      <div class="order-controls">
        <button class="ghost-btn small" id="undo">1つ戻す</button>
        <button class="reveal-btn" id="check" disabled>チェック</button>
      </div>
      <div class="order-result"></div>
    </div>`);
    el.querySelector(".close-x").onclick = () => go("order");

    const buildArea = el.querySelector(".build-area");
    const poolArea = el.querySelector(".chip-pool");
    const checkBtn = el.querySelector("#check");
    const resultArea = el.querySelector(".order-result");

    function redraw() {
      buildArea.replaceChildren(...picked.map((p) => h(`<span class="chip picked">${esc(p.w)}</span>`)));
      if (!picked.length) buildArea.appendChild(h('<span class="build-hint">ここに文ができます</span>'));
      poolArea.replaceChildren(...pool.map((p, k) => {
        const c = h(`<button class="chip">${esc(p.w)}</button>`);
        c.onclick = () => { picked.push(p); pool.splice(k, 1); redraw(); };
        return c;
      }));
      checkBtn.disabled = pool.length > 0;
    }
    el.querySelector("#undo").onclick = () => {
      if (picked.length) { pool.push(picked.pop()); redraw(); }
    };
    checkBtn.onclick = () => {
      const got = picked.map((p) => p.w).join(" ");
      const want = answer.join(" ");
      if (got === want) {
        srs.grade(s.id, firstTry ? "good" : "again");
        store.bumpAnswered();
        if (firstTry) correctCount++;
        resultArea.replaceChildren(h(`<div>
          <div class="banner ok">⭕ 正解!</div>
          <p class="quiz-en">${esc(s.en)}</p>
          <div class="tts-bar"><button class="tts-btn">🔊 聞く</button><button class="tts-btn slow">🐢</button></div>
          <button class="reveal-btn" id="nx">次へ</button>
        </div>`));
        resultArea.querySelector(".tts-btn").onclick = () => speak(s.en);
        resultArea.querySelector(".slow").onclick = () => speak(s.en, { rate: 0.65 });
        speak(s.en);
        resultArea.querySelector("#nx").onclick = () => { i++; next(); };
        checkBtn.style.display = "none";
        el.querySelector("#undo").style.display = "none";
      } else {
        firstTry = false;
        resultArea.replaceChildren(h('<div class="banner miss">🤔 おしい!もう一度並べ替えてみよう</div>'));
        pool = shuffle(picked.splice(0));
        redraw();
      }
    };
    redraw();
    setScreen(el, "order");
  }
  next();
}

// ────────────────────────── フレーズ集 ──────────────────────────
routes.phrases = (catId) => {
  const active = catId || PHRASE_CATS[0].id;
  const el = h(`<div class="screen">
    <h2 class="page-title">💬 フレーズ集</h2>
    <div class="tab-bar">${PHRASE_CATS.map((c) => `<button class="tab ${c.id === active ? "active" : ""}" data-c="${c.id}">${c.icon} ${esc(c.name)}</button>`).join("")}</div>
    <div class="phrase-list"></div>
    <button class="big-btn" id="drill"><span class="big-btn-title">🎤 このカテゴリで練習する</span></button>
  </div>`);
  el.querySelectorAll(".tab").forEach((t) => (t.onclick = () => routes.phrases(t.dataset.c)));
  const list = el.querySelector(".phrase-list");
  const items = PHRASES.filter((p) => p.c === active);
  items.forEach((p) => {
    const row = h(`<div class="phrase-row">
      <div class="phrase-text"><p class="p-ja">${esc(p.ja)}</p><p class="p-en">${esc(p.en)}</p></div>
      <button class="tts-btn round">🔊</button>
    </div>`);
    row.querySelector(".tts-btn").onclick = () => speak(p.en);
    list.appendChild(row);
  });
  el.querySelector("#drill").onclick = () => {
    const cards = shuffle(items).slice(0, 6).map((item) => ({ kind: "sentence", item }));
    runCards(cards, { backTo: "phrases", tab: "phrases" });
  };
  setScreen(el, "phrases");
};

// ────────────────────────── 単語帳 ──────────────────────────
routes.words = (deckId) => {
  if (!deckId) {
    const el = h(`<div class="screen">
      <h2 class="page-title">📚 単語帳</h2>
      <div class="unit-list"></div>
    </div>`);
    const list = el.querySelector(".unit-list");
    DECKS.forEach((d) => {
      const items = d.id === "mine" ? store.getMyWords() : WORDS.filter((w) => w.deck === d.id);
      const due = srs.dueCount(items);
      const learned = srs.learnedCount(items);
      const row = h(`<button class="unit-row">
        <div class="unit-info"><strong>${esc(d.name)}</strong><small>${esc(d.desc)}</small></div>
        <div class="unit-stat">${due ? `<span class="due-badge">復習${due}</span>` : ""}<span class="unit-progress">${learned}/${items.length}</span></div>
      </button>`);
      row.onclick = () => routes.words(d.id);
      list.appendChild(row);
    });
    setScreen(el, "words");
    return;
  }

  const deck = DECKS.find((d) => d.id === deckId);
  const items = deckId === "mine" ? store.getMyWords() : WORDS.filter((w) => w.deck === deckId);
  const el = h(`<div class="screen">
    <button class="back-link">← 単語帳</button>
    <h2 class="page-title">${esc(deck.name)}</h2>
    ${items.length ? '<button class="big-btn" id="study"><span class="big-btn-title">▶ このデッキを学習</span></button>' : '<p class="page-sub">まだ単語がありません。マイライブラリーで資料を読みながら追加できます。</p>'}
    <div class="word-list"></div>
  </div>`);
  el.querySelector(".back-link").onclick = () => routes.words();
  const list = el.querySelector(".word-list");
  items.forEach((w) => {
    const row = h(`<div class="word-row">
      <div class="word-main"><strong>${esc(w.en)}</strong><span>${esc(w.ja)}</span>${w.ex ? `<small>${esc(w.ex)}</small>` : ""}</div>
      <div class="word-actions">
        <button class="tts-btn round">🔊</button>
        ${deckId === "mine" ? '<button class="del-btn">🗑</button>' : ""}
      </div>
    </div>`);
    row.querySelector(".tts-btn").onclick = () => speak(w.en);
    const del = row.querySelector(".del-btn");
    if (del) del.onclick = () => {
      if (confirm(`「${w.en}」を削除しますか?`)) { store.removeMyWord(w.id); routes.words("mine"); }
    };
    list.appendChild(row);
  });
  const study = el.querySelector("#study");
  if (study) study.onclick = () => {
    const queue = srs.pickQueue(items, 10);
    const cards = (queue.length ? queue : shuffle(items).slice(0, 10)).map((item) => ({ kind: "word", item }));
    runCards(cards, { backTo: "words", tab: "words" });
  };
  setScreen(el, "words");
};

// ────────────────────────── マイライブラリー ──────────────────────────
routes.library = () => {
  const docs = store.getDocs();
  const el = h(`<div class="screen">
    <h2 class="page-title">📖 マイライブラリー</h2>
    <p class="page-sub">ダウンロードした資料の文章を貼り付けて保存。読みながら単語をタップして単語帳へ。<br><small>※取り込んだ内容は個人学習用です。この端末の中にだけ保存され、共有・再配布はできません。</small></p>
    <button class="big-btn" id="add"><span class="big-btn-title">+ 資料を追加</span></button>
    <div class="doc-list"></div>
  </div>`);
  el.querySelector("#add").onclick = () => renderDocForm();
  const list = el.querySelector(".doc-list");
  if (!docs.length) list.appendChild(h('<p class="note">まだ資料がありません。「+ 資料を追加」から始めましょう。</p>'));
  docs.forEach((d) => {
    const row = h(`<div class="doc-row">
      <button class="doc-open"><strong>${esc(d.title)}</strong><small>${esc(d.added)}${d.ja ? " ・日本語つき" : ""}</small></button>
      <button class="del-btn">🗑</button>
    </div>`);
    row.querySelector(".doc-open").onclick = () => renderReader(d.id);
    row.querySelector(".del-btn").onclick = () => {
      if (confirm(`「${d.title}」を削除しますか?`)) { store.removeDoc(d.id); routes.library(); }
    };
    list.appendChild(row);
  });
  setScreen(el, "library");
};

function renderDocForm() {
  const el = h(`<div class="screen">
    <button class="back-link">← マイライブラリー</button>
    <h2 class="page-title">資料を追加</h2>
    <label class="form-label">タイトル</label>
    <input class="form-input" id="f-title" placeholder="例: ものみの塔 2026年9月 記事1">
    <label class="form-label">英語の本文(コピーして貼り付け)</label>
    <textarea class="form-area" id="f-en" rows="8" placeholder="English text here..."></textarea>
    <label class="form-label">日本語の本文(あれば・任意)</label>
    <textarea class="form-area" id="f-ja" rows="5" placeholder="日本語版があれば貼り付けると読み比べできます"></textarea>
    <button class="big-btn" id="save"><span class="big-btn-title">保存する</span></button>
  </div>`);
  el.querySelector(".back-link").onclick = () => routes.library();
  el.querySelector("#save").onclick = () => {
    const title = el.querySelector("#f-title").value.trim();
    const en = el.querySelector("#f-en").value.trim();
    const ja = el.querySelector("#f-ja").value.trim();
    if (!title || !en) { alert("タイトルと英語の本文を入れてください"); return; }
    const doc = store.addDoc({ title, en, ja });
    renderReader(doc.id);
  };
  setScreen(el, "library");
}

function renderReader(docId, lang = "en") {
  const d = store.getDocs().find((x) => x.id === docId);
  if (!d) return routes.library();
  const el = h(`<div class="screen">
    <button class="back-link">← マイライブラリー</button>
    <h2 class="page-title reader-title">${esc(d.title)}</h2>
    <div class="reader-bar">
      ${d.ja ? `<div class="tab-bar inline"><button class="tab ${lang === "en" ? "active" : ""}" data-l="en">English</button><button class="tab ${lang === "ja" ? "active" : ""}" data-l="ja">日本語</button></div>` : ""}
      ${lang === "en" ? '<button class="tts-btn" id="read-aloud">🔊 読み上げ</button>' : ""}
    </div>
    <p class="hint">${lang === "en" ? "分からない単語をタップすると単語帳に追加できます" : ""}</p>
    <div class="reader-body"></div>
  </div>`);
  el.querySelector(".back-link").onclick = () => routes.library();
  el.querySelectorAll(".tab").forEach((t) => (t.onclick = () => renderReader(docId, t.dataset.l)));
  const body = el.querySelector(".reader-body");
  const text = lang === "ja" ? d.ja : d.en;

  text.split(/\n\s*\n/).forEach((para) => {
    const p = document.createElement("p");
    p.className = "reader-para";
    if (lang === "en") {
      para.split(/(\s+)/).forEach((tok) => {
        if (/^\s+$/.test(tok) || !tok) {
          p.appendChild(document.createTextNode(tok));
        } else {
          const span = document.createElement("span");
          span.className = "tap-word";
          span.textContent = tok;
          span.onclick = () => wordPopup(tok, para);
          p.appendChild(span);
        }
      });
    } else {
      p.textContent = para;
    }
    body.appendChild(p);
  });

  const ra = el.querySelector("#read-aloud");
  if (ra) ra.onclick = () => speak(d.en.slice(0, 2500));

  function wordPopup(raw, context) {
    const word = raw.replace(/^[^A-Za-z']+|[^A-Za-z']+$/g, "");
    if (!word) return;
    const sentence = (context.match(/[^.!?]*[.!?]/g) || [context]).find((s) => s.includes(raw)) || "";
    const overlay = h(`<div class="overlay">
      <div class="popup">
        <p class="popup-word">${esc(word)} <button class="tts-btn round">🔊</button></p>
        ${sentence ? `<p class="popup-ctx">${esc(sentence.trim())}</p>` : ""}
        <label class="form-label">意味(日本語で入力)</label>
        <input class="form-input" id="p-ja" placeholder="例: 避難所">
        <div class="popup-btns">
          <button class="ghost-btn" id="p-cancel">閉じる</button>
          <button class="reveal-btn" id="p-save">単語帳に追加</button>
        </div>
      </div>
    </div>`);
    overlay.querySelector(".tts-btn").onclick = () => speak(word);
    overlay.querySelector("#p-cancel").onclick = () => overlay.remove();
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
    overlay.querySelector("#p-save").onclick = () => {
      const ja = overlay.querySelector("#p-ja").value.trim();
      if (!ja) { alert("意味を入れてください(JW Language や日本語版で調べられます)"); return; }
      store.addMyWord({ deck: "mine", en: word.toLowerCase(), ja, ex: sentence.trim().slice(0, 120), exJa: "" });
      overlay.remove();
      toast(`「${word}」をマイ単語に追加しました`);
    };
    document.body.appendChild(overlay);
    speak(word);
  }
  setScreen(el, "library");
}

function toast(msg) {
  const t = h(`<div class="toast">${esc(msg)}</div>`);
  document.body.appendChild(t);
  setTimeout(() => t.classList.add("show"), 10);
  setTimeout(() => { t.classList.remove("show"); setTimeout(() => t.remove(), 400); }, 2200);
}

// ────────────────────────── きろく ──────────────────────────
routes.progress = () => {
  const streak = store.getStreak();
  const words = allWordItems();
  const el = h(`<div class="screen">
    <h2 class="page-title">📈 きろく</h2>
    <div class="stat-row">
      <div class="stat"><span class="stat-num">🔥${streak.count}</span><small>連続日数</small></div>
      <div class="stat"><span class="stat-num">${streak.sessions}</span><small>セッション</small></div>
      <div class="stat"><span class="stat-num">${store.getAnswered()}</span><small>答えた回数</small></div>
      <div class="stat"><span class="stat-num">${srs.learnedCount(words)}</span><small>覚えた単語</small></div>
    </div>
    <h3 class="sec-title">文法ユニットの習得</h3>
    <div class="unit-bars"></div>
    <h3 class="sec-title">データ</h3>
    <p class="note">学習データはこの端末のブラウザ内にだけ保存されています。</p>
    <button class="ghost-btn danger" id="reset">すべてのデータを消去</button>
  </div>`);
  const bars = el.querySelector(".unit-bars");
  UNITS.forEach((u) => {
    const items = SENTENCES.filter((s) => s.u === u.id);
    const learned = srs.learnedCount(items);
    const started = srs.startedCount(items);
    const pct = Math.round((learned / items.length) * 100);
    const pctStart = Math.round((started / items.length) * 100);
    bars.appendChild(h(`<div class="ubar">
      <div class="ubar-label"><span>${esc(u.name)}</span><span>${learned}/${items.length}</span></div>
      <div class="pbar"><div class="pbar-ghost" style="width:${pctStart}%"></div><div class="pbar-fill" style="width:${pct}%"></div></div>
    </div>`));
  });
  el.querySelector("#reset").onclick = () => {
    if (confirm("学習記録・マイ単語・ライブラリーをすべて消します。よろしいですか?")) {
      store.resetAll();
      go("home");
    }
  };
  setScreen(el, "progress");
};

// ────────────────────────── 起動 ──────────────────────────
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
go("home");
