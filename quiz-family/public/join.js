const socket = io();
const $ = id => document.getElementById(id);
let joined = false, answered = false;
$("join-form").addEventListener("submit", e => {
  e.preventDefault();
  $("error").textContent = "";
  socket.emit("player:join", $("nickname").value);
});
socket.on("player:joined", data => {
  joined = true;
  $("join-panel").hidden = true; $("waiting-panel").hidden = false;
  $("welcome").textContent = `Bienvenue ${data.name} ! Garde cette page ouverte pour jouer.`;
});
socket.on("error:message", msg => $("error").textContent = msg);
socket.on("state", state => {
  if (!joined) return;
  $("error").textContent = "";
  $("waiting-panel").hidden = state.status !== "lobby";
  $("question-panel").hidden = state.status !== "question" && state.status !== "reveal";
  $("finished-panel").hidden = state.status !== "finished";
  if (state.status === "question") {
    const q = state.question;
    if (!q) return;
    $("mobile-progress").textContent = `QUESTION ${state.current + 1} / ${state.total}`;
    $("mobile-question").textContent = q.text;
    const myName = $("welcome").textContent.replace("Bienvenue ","").replace(" ! Garde cette page ouverte pour jouer.","");
    const me = state.players.find(p => p.name === myName);
    // Le serveur refuse les réponses multiples ; l'interface se verrouille après le clic.
    $("mobile-choices").innerHTML = q.choices.map((c,i)=>`<button class="mobile-choice choice-${i}" data-choice="${i}"><b>${"ABCD"[i]}</b><span>${escapeHtml(c)}</span></button>`).join("");
    document.querySelectorAll(".mobile-choice").forEach(btn => {
      btn.disabled = answered;
      btn.addEventListener("click", () => {
        if (answered) return;
        answered = true;
        socket.emit("player:answer", Number(btn.dataset.choice));
        document.querySelectorAll(".mobile-choice").forEach(b=>b.disabled=true);
        $("mobile-feedback").textContent = "Réponse envoyée !";
      });
    });
    if (state.answeredCount === 0) answered = false;
  } else if (state.status === "reveal") {
    $("waiting-panel").hidden = true;
    $("question-panel").hidden = false;
    $("mobile-choices").innerHTML = "";
    $("mobile-feedback").textContent = "Réponse révélée ! Regarde l'écran principal.";
  } else if (state.status === "finished") {
    $("mobile-feedback").textContent = "";
  } else if (state.status === "lobby") {
    $("waiting-panel").hidden = false;
    $("mobile-feedback").textContent = "";
    answered = false;
  }
});
socket.on("answer:feedback", data => {
  $("mobile-feedback").textContent = data.correct ? "🎉 Bonne réponse ! +100 points" : "Pas cette fois !";
  $("mobile-feedback").className = `feedback ${data.correct ? "good" : "bad"}`;
});
socket.on("disconnect", () => $("error").textContent = "Connexion perdue. Reconnexion en cours…");
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
