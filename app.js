// --- 画面・UI要素 ---
const titleScreen = document.getElementById("titleScreen");
const gameScreen = document.getElementById("gameScreen");
const clearScreen = document.getElementById("clearScreen");
const titleScatterLayer = document.getElementById("titleScatterLayer");

const titleDanSelect = document.getElementById("titleDanSelect");
const clearDanSelect = document.getElementById("clearDanSelect");
const titleStartBtn = document.getElementById("titleStartBtn");
const clearStartBtn = document.getElementById("clearStartBtn");
const gameTitleBtn = document.getElementById("gameTitleBtn");
const clearTitleBtn = document.getElementById("clearTitleBtn");

const danBadge = document.getElementById("danBadge");
const progressBars = document.getElementById("progressBars");
const questionText = document.getElementById("questionText");
const feedbackText = document.getElementById("feedbackText");
const answerInput = document.getElementById("answerInput");
const decideBtn = document.getElementById("decideBtn");
const clearBtn = document.getElementById("clearBtn");

const clearHeading = document.getElementById("clearHeading");
const clearEmoji = document.getElementById("clearEmoji");

// --- 状態管理 ---
let currentDan = 1;            // Nのだん（1〜9）
let currentStep = 1;           // M（×1〜×9）
let currentEmoji = pickRandomEmoji();
let nextStageTimerId = null;

// --- タイトル周囲のカラフルな数字と子どもの顔文字を配置 ---
const NUMBER_COLORS = [
  "#e53935", "#fb8c00", "#fdd835", "#43a047",
  "#00acc1", "#1e88e5", "#8e24aa", "#ec407a"
];

const KID_FACES = ["😊", "😄", "🥳", "🤗", "😋", "😆", "🤓", "🤩", "😁", "🙂"];

const SCATTER_LAYOUTS = [
  { top: "5%",  left: "6%",  rot: -14 },
  { top: "9%",  left: "22%", rot: 12  },
  { top: "6%",  left: "42%", rot: -8  },
  { top: "10%", left: "68%", rot: 15  },
  { top: "6%",  left: "86%", rot: -12 },
  { top: "24%", left: "4%",  rot: 10  },
  { top: "28%", left: "92%", rot: -15 },
  { top: "48%", left: "3%",  rot: -10 },
  { top: "52%", left: "93%", rot: 12  },
  { top: "72%", left: "5%",  rot: 14  },
  { top: "74%", left: "91%", rot: -9  },
  { top: "86%", left: "14%", rot: -12 },
  { top: "88%", left: "34%", rot: 9   },
  { top: "86%", left: "62%", rot: -11 },
  { top: "89%", left: "82%", rot: 13  }
];

function renderTitleScatter() {
  if (!titleScatterLayer) return;
  titleScatterLayer.innerHTML = "";

  SCATTER_LAYOUTS.forEach((pos, idx) => {
    const span = document.createElement("span");
    const isNumber = idx % 2 === 0;

    span.className = `scatter-item ${isNumber ? "scatter-number" : "scatter-face"}`;
    span.style.top = pos.top;
    span.style.left = pos.left;
    span.style.transform = `rotate(${pos.rot}deg)`;

    if (isNumber) {
      const num = (idx % 9) + 1;
      span.textContent = String(num);
      span.style.color = NUMBER_COLORS[idx % NUMBER_COLORS.length];
    } else {
      span.textContent = KID_FACES[idx % KID_FACES.length];
    }

    titleScatterLayer.appendChild(span);
  });
}

// --- 絵文字選択 ---
function pickRandomEmoji(excludeEmoji = "") {
  const candidates = EMOJIS.filter(e => e !== excludeEmoji);
  const index = Math.floor(Math.random() * candidates.length);
  return candidates[index];
}

// --- Web Audio API（正解チャイム：ピンポーン♪） ---
let audioCtx = null;

function ensureAudioContext() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx) {
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }
  return audioCtx;
}

function playChime() {
  const ctx = ensureAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  playTone(659.25, now, 0.16, 0.25);        // ピン (E5)
  playTone(523.25, now + 0.16, 0.42, 0.25); // ポーン (C5)
}

function playTone(freq, startTime, duration, volume) {
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, startTime);

  gain.gain.setValueAtTime(0.001, startTime);
  gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

  osc.connect(gain);
  gain.connect(audioCtx.destination);

  osc.start(startTime);
  osc.stop(startTime + duration);
}

// --- 入力文字列の正規化と判定 ---
function normalizeKukuText(text) {
  let s = text
    .replace(/[\s、。！？・「」『』（）\(\)]/g, "")
    .replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/[\u30a1-\u30f6]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60));

  const replacements = [
    [/印|陰|員|院|韻|イン|in/gi, "いん"],
    [/一/g, "1"], [/二/g, "2"], [/三/g, "3"], [/四/g, "4"], [/五/g, "5"],
    [/六/g, "6"], [/七/g, "7"], [/八/g, "8"], [/九/g, "9"], [/十/g, "10"],
    [/位置|市/g, "いち"],
    [/人/g, "にん"],
    [/散|産/g, "さん"],
    [/死|市|詩|氏|子/g, "し"],
    [/語|後|誤|期/g, "ご"],
    [/質|七/g, "しち"],
    [/蜂|鉢/g, "はち"],
    [/区|苦|句|紅|工/g, "く"],
    [/葉っぱ/g, "はっぱ"],
    [/白/g, "はっく"],
    [/サザン|左袒/g, "さざん"],
    [/サブ6|さぶ6/g, "さぶろく"]
  ];

  for (const [pattern, rep] of replacements) {
    s = s.replace(pattern, rep);
  }
  return s.toLowerCase();
}

function isCorrectKuku(dan, step, rawText) {
  const key = `${dan}-${step}`;
  const validPatterns = KUKU_READINGS[key] || [];
  const normalizedSpoken = normalizeKukuText(rawText);

  if (!normalizedSpoken) return false;

  return validPatterns.some(pattern => {
    const normalizedTarget = normalizeKukuText(pattern);
    return normalizedSpoken.includes(normalizedTarget);
  });
}

// --- 画面描画 ---
function renderGame() {
  danBadge.textContent = `${currentDan}のだん`;

  // 9つの進捗バー（×1〜×9）
  progressBars.innerHTML = "";
  for (let i = 1; i <= 9; i++) {
    const bar = document.createElement("div");
    bar.className = "progress-bar";
    if (i < currentStep) {
      bar.classList.add("done");
    } else if (i === currentStep) {
      bar.classList.add("current");
    }
    progressBars.appendChild(bar);
  }

  questionText.textContent = `${currentDan} × ${currentStep} = ？`;
}

function clearInput() {
  answerInput.value = "";
  answerInput.focus();
}

function syncSelects(selectedValue) {
  titleDanSelect.value = selectedValue;
  clearDanSelect.value = selectedValue;
}

// --- 画面遷移 ---
function switchScreen(targetScreen) {
  titleScreen.classList.remove("active");
  gameScreen.classList.remove("active");
  clearScreen.classList.remove("active");
  targetScreen.classList.add("active");
}

function showTitleScreen() {
  if (nextStageTimerId) {
    clearTimeout(nextStageTimerId);
    nextStageTimerId = null;
  }
  renderTitleScatter();
  switchScreen(titleScreen);
}

function startGame(selectedMode) {
  ensureAudioContext();

  if (nextStageTimerId) {
    clearTimeout(nextStageTimerId);
    nextStageTimerId = null;
  }

  syncSelects(selectedMode);

  if (selectedMode === "random") {
    currentDan = Math.floor(Math.random() * 9) + 1;
  } else {
    currentDan = Number(selectedMode);
  }

  currentStep = 1;
  answerInput.value = "";

  switchScreen(gameScreen);
  feedbackText.textContent = "となえて、または にゅうりょくして「けってい」をおしてね！";
  feedbackText.className = "feedback-text";
  renderGame();
  answerInput.focus();
}

function showClearScreen(finishedDan) {
  currentEmoji = pickRandomEmoji(currentEmoji);
  clearHeading.textContent = `おめでとう！${finishedDan}のだんクリア！`;
  clearEmoji.textContent = currentEmoji;
  switchScreen(clearScreen);
}

// --- 決定ボタンの処理 ---
function handleDecide() {
  const rawText = answerInput.value;
  if (!rawText.trim()) {
    feedbackText.textContent = "こたえを にゅうりょくしてね！";
    feedbackText.className = "feedback-text ng";
    clearInput();
    return;
  }

  if (isCorrectKuku(currentDan, currentStep, rawText)) {
    playChime();
    const answer = currentDan * currentStep;
    const primaryKuku = KUKU_READINGS[`${currentDan}-${currentStep}`][0];

    questionText.textContent = `${currentDan} × ${currentStep} = ${answer}`;
    feedbackText.textContent = `⭕ せいかい！（${primaryKuku}）`;
    feedbackText.className = "feedback-text ok";
    answerInput.value = "";

    if (currentStep < 9) {
      currentStep++;
      nextStageTimerId = setTimeout(() => {
        renderGame();
        feedbackText.textContent = "くくを となえてね";
        feedbackText.className = "feedback-text";
        answerInput.focus();
        nextStageTimerId = null;
      }, 350);
    } else {
      // ×9までクリアしたら独立したクリア画面へ遷移
      const finishedDan = currentDan;
      nextStageTimerId = setTimeout(() => {
        showClearScreen(finishedDan);
        nextStageTimerId = null;
      }, 450);
    }
  } else {
    // 不正解時はクリアボタンと同様に入力欄を消去
    clearInput();
    feedbackText.textContent = "もういちど となえてみてね！";
    feedbackText.className = "feedback-text ng";
  }
}

// --- イベント登録 ---
titleDanSelect.addEventListener("change", () => syncSelects(titleDanSelect.value));
clearDanSelect.addEventListener("change", () => syncSelects(clearDanSelect.value));

titleStartBtn.addEventListener("click", () => startGame(titleDanSelect.value));
clearStartBtn.addEventListener("click", () => startGame(clearDanSelect.value));

gameTitleBtn.addEventListener("click", showTitleScreen);
clearTitleBtn.addEventListener("click", showTitleScreen);

decideBtn.addEventListener("click", handleDecide);
clearBtn.addEventListener("click", clearInput);

answerInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.isComposing) {
    event.preventDefault();
    handleDecide();
  }
});

// 初期描画
renderTitleScatter();
