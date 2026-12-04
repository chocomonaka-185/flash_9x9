function pickRandomEmoji(excludeEmoji = "") {
  const candidates = EMOJIS.filter(e => e !== excludeEmoji);
  const index = Math.floor(Math.random() * candidates.length);
  return candidates[index];
}

// 音声認識の変換揺れを比較しやすい文字列へ正規化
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

// --- 状態管理 ---
let currentDan = 1;                       // Nの段 (1〜9)
let currentStep = 1;                      // ×1 〜 ×9
let currentEmoji = pickRandomEmoji();     // 待機中に表示する絵文字
let isListening = false;
let isTransitioning = false;              // 正解後の切り替え待ち二重判定防止フラグ
let isWaitingStart = true;                // スタート押下待ち
let transitionTimerId = null;             // 遷移タイマー管理用

const danBadge = document.getElementById("danBadge");
const progressDots = document.getElementById("progressDots");
const questionText = document.getElementById("questionText");
const feedbackText = document.getElementById("feedbackText");
const heardText = document.getElementById("heardText");
const startBtn = document.getElementById("startBtn");
const stopBtn = document.getElementById("stopBtn");
const nextDanBtn = document.getElementById("nextDanBtn");

// 音量インジケーター要素
const micMeter = document.getElementById("micMeter");
const micStatusLabel = document.getElementById("micStatusLabel");
const micPercent = document.getElementById("micPercent");
const meterBar = document.getElementById("meterBar");

// --- Web Audio API（正解チャイム：ピンポーン♪ ＋ 音量計測用） ---
let audioCtx = null;
let micStream = null;
let analyser = null;
let levelRafId = null;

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

// --- 右下インジケーター：マイク音量のリアルタイム計測 ---
async function startVolumeMeter() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
  const ctx = ensureAudioContext();
  if (!ctx) return;

  stopVolumeMeter();

  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const source = ctx.createMediaStreamSource(micStream);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.7;
    source.connect(analyser);

    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    micMeter.classList.add("active");
    micStatusLabel.textContent = "ききとり中";

    const updateLevel = () => {
      if (!isListening || !analyser) return;

      analyser.getByteTimeDomainData(dataArray);
      let sumSquares = 0;
      for (let i = 0; i < dataArray.length; i++) {
        const norm = (dataArray[i] - 128) / 128;
        sumSquares += norm * norm;
      }
      const rms = Math.sqrt(sumSquares / dataArray.length);
      const level = Math.min(100, Math.round(rms * 320));

      meterBar.style.width = `${level}%`;
      micPercent.textContent = `${level}%`;

      if (level >= 8) {
        micMeter.classList.add("picking");
        micStatusLabel.textContent = "こえを げんきに じゅしん中";
      } else {
        micMeter.classList.remove("picking");
        micStatusLabel.textContent = "ききとり中";
      }

      levelRafId = requestAnimationFrame(updateLevel);
    };

    levelRafId = requestAnimationFrame(updateLevel);
  } catch (e) {
    // getUserMediaが使えない場合でも音声認識自体は継続可能
  }
}

function stopVolumeMeter() {
  if (levelRafId) {
    cancelAnimationFrame(levelRafId);
    levelRafId = null;
  }
  if (micStream) {
    micStream.getTracks().forEach(track => track.stop());
    micStream = null;
  }
  analyser = null;
  meterBar.style.width = "0%";
  micPercent.textContent = "0%";
  micMeter.classList.remove("active", "picking");
  micStatusLabel.textContent = "マイクOFF";
}

// --- 次の段を1〜9からランダム選択（現在の段は除外） ---
function pickNextDan(excludeDan) {
  const candidates = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => d !== excludeDan);
  const index = Math.floor(Math.random() * candidates.length);
  return candidates[index];
}

// --- Web Speech API 初期化 ---
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;

if (!SpeechRecognition) {
  feedbackText.textContent = "このブラウザは 音声にんしきに たいおうしていません（Chromeなどをつかってね）";
  feedbackText.className = "feedback ng";
  startBtn.disabled = true;
} else {
  recognition = new SpeechRecognition();
  recognition.lang = "ja-JP";
  recognition.continuous = true;
  recognition.interimResults = true;
}

// --- 画面の更新 ---
function render() {
  danBadge.textContent = `${currentDan} の だん`;

  if (isWaitingStart) {
    questionText.textContent = currentEmoji;
    questionText.classList.add("emoji-mode");
    nextDanBtn.disabled = true;
  } else {
    questionText.textContent = `${currentDan} × ${currentStep} ＝ ？`;
    questionText.classList.remove("emoji-mode");
    nextDanBtn.disabled = false;
  }

  progressDots.innerHTML = "";
  for (let i = 1; i <= 9; i++) {
    const dot = document.createElement("div");
    dot.className = "dot";
    if (!isWaitingStart) {
      if (i < currentStep) dot.classList.add("done");
      if (i === currentStep) dot.classList.add("current");
    }
    progressDots.appendChild(dot);
  }
}

// --- 正誤判定（掛け算九九を唱えているか判定） ---
function checkAnswer(transcript) {
  if (isTransitioning || isWaitingStart) return;

  const key = `${currentDan}-${currentStep}`;
  const validPatterns = KUKU_READINGS[key] || [];
  const normalizedSpoken = normalizeKukuText(transcript);

  const isMatch = validPatterns.some(pattern => {
    const normalizedTarget = normalizeKukuText(pattern);
    return normalizedSpoken.includes(normalizedTarget);
  });

  if (isMatch) {
    handleCorrect(currentDan * currentStep);
  }
}

function handleCorrect(answer) {
  isTransitioning = true;
  playChime();

  const primaryKuku = KUKU_READINGS[`${currentDan}-${currentStep}`][0];
  questionText.textContent = `${currentDan} × ${currentStep} ＝ ${answer}`;
  feedbackText.textContent = `⭕ ${primaryKuku}！`;
  feedbackText.className = "feedback ok";

  if (currentStep < 9) {
    currentStep++;
    transitionTimerId = setTimeout(() => {
      render();
      feedbackText.textContent = "くくを となえてね！";
      feedbackText.className = "feedback";
      isTransitioning = false;
      transitionTimerId = null;
    }, 500);
  } else {
    // ×9クリア後はマイクOFF・次の段セット・「次のだんへ」ボタン非活性
    const finishedDan = currentDan;
    const nextDan = pickNextDan(finishedDan);

    transitionTimerId = setTimeout(() => {
      stopListening(null);
      currentDan = nextDan;
      currentStep = 1;
      currentEmoji = pickRandomEmoji(currentEmoji);
      isWaitingStart = true;
      render();
      feedbackText.textContent = `${finishedDan}のだん クリア！「スタート」をおしてね`;
      feedbackText.className = "feedback ok";
      isTransitioning = false;
      transitionTimerId = null;
    }, 600);
  }
}

// --- 現在の段をキャンセルして次の段へ進む ---
function skipToNextDan() {
  if (transitionTimerId) {
    clearTimeout(transitionTimerId);
    transitionTimerId = null;
  }
  isTransitioning = false;

  if (isListening) {
    stopListening(null);
  }

  currentDan = pickNextDan(currentDan);
  currentStep = 1;
  currentEmoji = pickRandomEmoji(currentEmoji);
  isWaitingStart = true;

  render();
  feedbackText.textContent = `${currentDan}のだん に かわりました！「スタート」をおしてね`;
  feedbackText.className = "feedback";
}

// --- 音声認識イベント ---
if (recognition) {
  recognition.onresult = (event) => {
    const latestResult = event.results[event.results.length - 1];
    const transcript = latestResult[0].transcript;
    heardText.textContent = transcript;
    checkAnswer(transcript);
  };

  recognition.onend = () => {
    if (isListening) {
      try { recognition.start(); } catch (e) {}
    }
  };

  recognition.onerror = (event) => {
    if (event.error === "not-allowed") {
      feedbackText.textContent = "マイクの きょかを オンにしてね";
      feedbackText.className = "feedback ng";
      stopListening("マイクの きょかを オンにしてね");
    }
  };
}

function startListening() {
  if (!recognition || isListening) return;

  ensureAudioContext();

  isListening = true;
  isWaitingStart = false;
  startBtn.disabled = true;
  stopBtn.disabled = false;

  render();
  feedbackText.textContent = "くくを となえてね！";
  feedbackText.className = "feedback";

  startVolumeMeter();
  try { recognition.start(); } catch (e) {}
}

function stopListening(message = "おやすみちゅう") {
  isListening = false;
  startBtn.disabled = false;
  stopBtn.disabled = true;
  stopVolumeMeter();
  if (recognition) {
    try { recognition.stop(); } catch (e) {}
  }
  if (message) {
    feedbackText.textContent = message;
    feedbackText.className = "feedback";
  }
}

startBtn.addEventListener("click", startListening);
stopBtn.addEventListener("click", () => stopListening());
nextDanBtn.addEventListener("click", skipToNextDan);

// 初期表示
render();