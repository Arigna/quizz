const socket = io();
const $ = id => document.getElementById(id);
let latestState = null;
let joinInfo = null;
// Réclame les droits animateur à chaque connexion, y compris après reconnexion.
socket.on("connect", () => socket.emit("host:claim"));

fetch("/api/join-info").then(r => r.json()).then(data => {
  joinInfo = data;
  const img = $("qr"); if (img) img.src = data.qr;
  const url = $("join-url"); if (url) url.textContent = data.joinUrl;
}).catch(() => { const url = $("join-url"); if (url) url.textContent = "Impossible de charger le QR code"; });

$("start").addEventListener("click", () => socket.emit("host:start"));
$("reset").addEventListener("click", () => {
  if (confirm("Réinitialiser la partie et les scores ?")) socket.emit("host:reset");
});

socket.on("state", render);
socket.on("host:ready", () => console.log("Écran animateur connecté"));

function render(s) {
  latestState = s;
  $("player-count").textContent = s.players.length;
  $("start").disabled = s.players.length === 0 || s.status !== "lobby";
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
    content.innerHTML = `<h1>Bienvenue au<br><span>Quiz Family !</span></h1><p class="lead">Scannez le QR code avec votre téléphone pour rejoindre la partie.</p><div class="qr-wrap"><img id="qr" src="" alt="QR code"><div><b>SCANNER POUR JOUER</b><span id="join-url"></span></div></div><div class="host-actions"><button class="primary" id="start" ${s.players.length ? "" : "disabled"}>Lancer la partie <span>→</span></button><button class="ghost" id="reset">Réinitialiser</button></div>`;
    $("start").onclick = () => socket.emit("host:start");
    $("reset").onclick = () => { if (confirm("Réinitialiser la partie ?")) socket.emit("host:reset"); };
    if (joinInfo) {
      $("qr").src = joinInfo.qr;
      $("join-url").textContent = joinInfo.joinUrl;
    }
  } else if (s.status === "question") {
    $("phase-label").textContent = `QUESTION ${s.current + 1} / ${s.total}`;
    content.innerHTML = `<div class="question-top"><span class="question-number">0${s.current + 1}</span><span class="eyebrow">À VOUS DE JOUER</span></div><h1 class="quiz-question">${escapeHtml(s.question.text)}</h1><div class="answer-grid">${s.question.choices.map((c,i)=>`<div class="answer-tile tile-${i}"><b>${"ABCD"[i]}</b><span>${escapeHtml(c)}</span></div>`).join("")}</div><div class="question-bottom"><span> ${s.answeredCount} / ${s.players.length} réponses reçues</span><button class="primary" id="reveal">Révéler la réponse</button></div>`;
    $("reveal").onclick = () => socket.emit("host:reveal");
  } else if (s.status === "reveal") {
    $("phase-label").textContent = "RÉPONSE";
    const q = s.question;
    content.innerHTML = `<div class="eyebrow">LA BONNE RÉPONSE ÉTAIT</div><h1 class="quiz-question">${escapeHtml(q?.text || "Question terminée")}</h1><div class="answer-grid">${(q?.choices || []).map((c,i)=>`<div class="answer-tile tile-${i} ${i===s.correctChoice?"correct":""}"><b>${"ABCD"[i]}</b><span>${escapeHtml(c)}</span></div>`).join("")}</div><div class="question-bottom"><span>Classement mis à jour</span><button class="primary" id="next">${s.current + 1 >= s.total ? "Voir le classement final" : "Question suivante"} →</button></div>`;
    $("next").onclick = () => socket.emit("host:next");
  } else {
    $("phase-label").textContent = "FIN DE LA PARTIE";
    const sorted = [...s.leaderboard];
    content.innerHTML = `<div class="eyebrow">🎉 BRAVO À TOUS</div><h1>Le classement<br><span>final !</span></h1><div class="final-ranking">${sorted.map((p,i)=>`<div class="rank-row"><strong>${i+1}</strong><span>${escapeHtml(p.name)}</span><b>${p.score} pts</b></div>`).join("")}</div><div class="host-actions"><button class="primary" id="again">Rejouer <span>↻</span></button></div>`;
    $("again").onclick = () => socket.emit("host:reset");
  }
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
