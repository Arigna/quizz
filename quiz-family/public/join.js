const socket = io();
const $ = id => document.getElementById(id);
let joined = false;
let answered = false;
let playerToken = localStorage.getItem("quizFamilyPlayerToken");
let playerId = null;
let currentQuestion = null;
let latestState = null;
let mobileTimerInterval = null;

$("join-form").addEventListener("submit", e => {
  e.preventDefault();
  $("error").textContent = "";
  socket.emit("player:join", $("nickname").value);
});

socket.on("connect", () => {
  if (playerToken) socket.emit("player:resume", playerToken);
});
socket.on("player:session-invalid", () => {
  localStorage.removeItem("quizFamilyPlayerToken");
  playerToken = null;
  joined = false;
  playerId = null;
  $("join-panel").hidden = false;
  $("waiting-panel").hidden = true;
  $("question-panel").hidden = true;
  $("finished-panel").hidden = true;
});
socket.on("player:session", data => {
  joined = true;
  playerId = data.id;
  playerToken = data.token;
  localStorage.setItem("quizFamilyPlayerToken", data.token);
  answered = !!data.answered;
  currentQuestion = latestState && latestState.status === "question" ? latestState.current : null;
  $("join-panel").hidden = true;
  $("welcome").textContent = `Bienvenue ${data.name} ! Garde cette page ouverte pour jouer.`;
  applyState(latestState);
});
socket.on("player:joined", data => {
  // Compatibilité avec les clients précédents ; player:session est la session de référence.
  $("welcome").textContent = `Bienvenue ${data.name} ! Garde cette page ouverte pour jouer.`;
});
socket.on("error:message", msg => $("error").textContent = msg);
socket.on("state", state => {
  latestState = state;
  if (joined) applyState(state);
});

function applyState(state) {
  if (!state || !joined) return;
  $("error").textContent = "";
  if (state.status === "question" && state.current !== currentQuestion) {
    currentQuestion = state.current;
    answered = false;
  }
  $("join-panel").hidden = true;
  $("waiting-panel").hidden = state.status !== "lobby";
  $("question-panel").hidden = state.status !== "question" && state.status !== "reveal";
  $("finished-panel").hidden = state.status !== "finished";

  if (state.status === "lobby") {
    $("waiting-panel").hidden = false;
    $("mobile-feedback").textContent = "";
    $("mobile-feedback").className = "feedback";
    currentQuestion = null;
    answered = false;
  } else if (state.status === "question") {
    const q = state.question;
    if (!q) return;
    $("mobile-progress").textContent = `QUESTION ${state.current + 1} / ${state.total}`;
    $("mobile-question").textContent = q.text;
    startMobileTimer(state.questionEndsAt);
    $("mobile-choices").innerHTML = q.choices.map((c,i) =>
      `<button class="mobile-choice choice-${i}" data-choice="${i}" ${answered ? "disabled" : ""}><b>${"ABCD"[i]}</b><span>${escapeHtml(c)}</span></button>`
    ).join("");
    if (answered) $("mobile-feedback").textContent = "Réponse déjà envoyée. En attente des autres joueurs…";
    else $("mobile-feedback").textContent = "Choisis ta réponse !";
    document.querySelectorAll(".mobile-choice").forEach(btn => btn.addEventListener("click", () => {
      if (answered || !socket.connected) return;
      answered = true;
      document.querySelectorAll(".mobile-choice").forEach(b => b.disabled = true);
      $("mobile-feedback").textContent = "Réponse envoyée !";
      socket.emit("player:answer", Number(btn.dataset.choice));
    }));
  } else if (state.status === "reveal") {
    stopMobileTimer();
    $("mobile-choices").innerHTML = "";
    $("mobile-feedback").textContent = "Réponse révélée ! Regarde l'écran principal.";
  } else if (state.status === "finished") {
    stopMobileTimer();
    $("mobile-feedback").textContent = "";
  }
}
socket.on("answer:feedback", data => {
  $("mobile-feedback").textContent = data.correct ? "🎉 Bonne réponse ! +100 points" : "Pas cette fois !";
  $("mobile-feedback").className = `feedback ${data.correct ? "good" : "bad"}`;
});
socket.on("disconnect", () => $("error").textContent = "Connexion perdue. Reconnexion en cours…");
socket.on("connect", () => { if (joined) $("error").textContent = ""; });

function startMobileTimer(endAt) {
  const panel = $("mobile-timer");
  if (!panel || !endAt) return;
  panel.hidden = false;
  stopMobileTimer();
  const update = () => {
    const remaining = Math.max(0, (Number(endAt) - Date.now()) / 1000);
    $("mobile-timer-value").textContent = String(Math.ceil(remaining)).padStart(2, "0");
    panel.classList.toggle("urgent", remaining <= 5);
  };
  update();
  mobileTimerInterval = setInterval(update, 100);
}
function stopMobileTimer() {
  if (mobileTimerInterval) clearInterval(mobileTimerInterval);
  mobileTimerInterval = null;
  const panel = $("mobile-timer");
  if (panel) panel.hidden = true;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
