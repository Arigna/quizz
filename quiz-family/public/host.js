const socket = io({ reconnection: true, reconnectionAttempts: Infinity, reconnectionDelay: 1000, timeout: 20000 });
const $ = id => document.getElementById(id);
let latestState = null;
let joinInfo = null;
let syncInterval = null;

socket.on("connect", () => {
  socket.emit("host:claim");
  if (syncInterval) clearInterval(syncInterval);
  syncInterval = setInterval(() => {
    if (socket.connected) socket.emit("host:sync");
  }, 5000);
});
socket.on("disconnect", () => {
  const phase = $("phase-label");
  if (phase) phase.textContent = "RECONNEXION EN COURS…";
});
socket.on("state", render);
socket.on("host:ready", () => socket.emit("host:sync"));

fetch("/api/join-info").then(r => r.json()).then(data => {
  joinInfo = data;
  updateJoinInfo();
}).catch(() => {
  const url = $("join-url");
  if (url) url.textContent = "Impossible de charger le QR code";
});

function updateJoinInfo() {
  const img = $("qr");
  const url = $("join-url");
  if (img && joinInfo) img.src = joinInfo.qr;
  if (url && joinInfo) url.textContent = joinInfo.joinUrl;
}

function render(s) {
  if (!s) return;
  latestState = s;
  $("player-count").textContent = s.players.length;
  $("players").classList.toggle("empty", s.players.length === 0);
  $("players").innerHTML = s.players.length ? s.players.map((p, i) =>
    `<div class="player-row"><span class="avatar avatar-${i % 5}">${escapeHtml(p.name.slice(0,1).toUpperCase())}</span><span class="player-name">${escapeHtml(p.name)}</span><span class="connection ${p.connected ? "online" : ""}"></span><b>${p.score}</b></div>`
  ).join("") : "En attente des joueurs…";
  $("chat").innerHTML = s.history.length ? s.history.map(item =>
    `<div class="chat-line ${item.kind}"><span class="chat-bullet"></span>${escapeHtml(item.text)}</div>`
  ).join("") : '<div class="chat-line muted">Le fil d’activité apparaîtra ici.</div>';

  const content = $("game-content");
  if (s.status === "lobby") {
    $("phase-label").textContent = "SALON D'ATTENTE";
    content.innerHTML = `<h1>Bienvenue au<br><span>Quiz Family !</span></h1><p class="lead">Scannez le QR code avec votre téléphone pour rejoindre la partie.</p><div class="qr-wrap"><img id="qr" src="" alt="QR code"><div><b>SCANNER POUR JOUER</b><span id="join-url"></span></div></div><div class="host-actions"><button class="primary" id="start" ${s.players.some(p => p.connected) ? "" : "disabled"}>Lancer la partie <span>→</span></button><button class="ghost" id="reset">Réinitialiser</button></div>`;
    $("start").onclick = () => socket.emit("host:start");
    $("reset").onclick = () => { if (confirm("Réinitialiser la partie et les scores ?")) socket.emit("host:reset"); };
    updateJoinInfo();
  } else if (s.status === "question") {
    $("phase-label").textContent = `QUESTION ${s.current + 1} / ${s.total}`;
    content.innerHTML = `<div class="question-top"><span class="question-number">${String(s.current + 1).padStart(2,"0")}</span><span class="eyebrow">À VOUS DE JOUER</span></div><div class="timer-panel"><div class="timer-caption">TEMPS RESTANT</div><div class="timer-value" id="timer-value">20</div><div class="timer-track"><div class="timer-fill" id="timer-fill"></div></div></div><h1 class="quiz-question">${escapeHtml(s.question?.text || "")}</h1><div class="answer-grid">${(s.question?.choices || []).map((c,i)=>`<div class="answer-tile tile-${i}"><b>${"ABCD"[i]}</b><span>${escapeHtml(c)}</span></div>`).join("")}</div><div class="question-bottom"><span>${s.answeredCount} / ${s.players.length} réponses reçues</span><span class="timer-hint">La réponse se ferme automatiquement à zéro.</span></div>`;
    updateTimer(s.questionEndsAt, 20, "timer-value", "timer-fill");
  } else if (s.status === "reveal") {
    $("phase-label").textContent = "RÉPONSE";
    const q = s.question;
    content.innerHTML = `<div class="eyebrow">LA BONNE RÉPONSE ÉTAIT</div><h1 class="quiz-question">${escapeHtml(q?.text || "Question terminée")}</h1><div class="answer-grid">${(q?.choices || []).map((c,i)=>`<div class="answer-tile tile-${i} ${i===s.correctChoice?"correct":""}"><b>${"ABCD"[i]}</b><span>${escapeHtml(c)}</span></div>`).join("")}</div><div class="timer-panel reveal-timer"><div class="timer-caption">${s.current + 1 >= s.total ? "FIN DU QUIZ DANS" : "QUESTION SUIVANTE DANS"}</div><div class="timer-value" id="timer-value">3</div><div class="timer-track"><div class="timer-fill" id="timer-fill"></div></div></div>`;
    updateTimer(s.revealEndsAt, 10, "timer-value", "timer-fill");
  } else {
    $("phase-label").textContent = "FIN DE LA PARTIE";
    const sorted = [...s.leaderboard];
    content.innerHTML = `<div class="eyebrow">🎉 BRAVO À TOUS</div><h1>Le classement<br><span>final !</span></h1><div class="final-ranking">${sorted.map((p,i)=>`<div class="rank-row"><strong>${i+1}</strong><span>${escapeHtml(p.name)}</span><b>${p.score} pts</b></div>`).join("")}</div><div class="host-actions"><button class="primary" id="again">Rejouer <span>↻</span></button></div>`;
    $("again").onclick = () => socket.emit("host:reset");
  }
}

function updateTimer(endAt, durationSeconds, valueId, fillId) {
  const update = () => {
    const value = $(valueId);
    const fill = $(fillId);
    if (!value || !fill) return;
    const remaining = Math.max(0, (Number(endAt) - Date.now()) / 1000);
    value.textContent = String(Math.ceil(remaining)).padStart(2, "0");
    fill.style.width = `${Math.max(0, Math.min(100, remaining / durationSeconds * 100))}%`;
    if (remaining <= 5) value.classList.add("urgent");
  };
  update();
  const interval = setInterval(() => {
    if (!$(valueId) || !$(fillId)) return clearInterval(interval);
    update();
  }, 100);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
