const express = require("express");
const http = require("http");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { randomUUID } = require("crypto");
const { Server } = require("socket.io");

const PORT = Number(process.env.PORT || 3000);
const app = express();
const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 20000 });

const DATA_DIR = path.join(__dirname, "data");
const STATE_FILE = path.join(DATA_DIR, "state.json");
const QUESTIONS_FILE = path.join(DATA_DIR, "questions.json");
fs.mkdirSync(DATA_DIR, { recursive: true });

const defaultQuestions = [
  { question: "Quelle est la capitale de l'Italie ?", choices: ["Madrid", "Rome", "Athènes", "Lisbonne"], correct: 1 },
  { question: "Combien de côtés possède un hexagone ?", choices: ["5", "6", "7", "8"], correct: 1 },
  { question: "Quel animal est le plus grand du monde ?", choices: ["L'éléphant d'Afrique", "La girafe", "La baleine bleue", "Le requin blanc"], correct: 2 },
  { question: "Dans quel pays trouve-t-on la ville de Kyoto ?", choices: ["Chine", "Japon", "Corée du Sud", "Thaïlande"], correct: 1 },
  { question: "Quelle planète est surnommée la planète rouge ?", choices: ["Vénus", "Jupiter", "Mars", "Mercure"], correct: 2 }
];
if (!fs.existsSync(QUESTIONS_FILE)) fs.writeFileSync(QUESTIONS_FILE, JSON.stringify(defaultQuestions, null, 2));

function loadState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const loaded = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
      return { status: loaded.status || "lobby", current: Number(loaded.current || 0),
        players: loaded.players || {}, answers: loaded.answers || {}, history: loaded.history || [],
        questionEndsAt: loaded.questionEndsAt || null, revealEndsAt: loaded.revealEndsAt || null };
    }
  } catch (e) { console.error("État JSON illisible, réinitialisation.", e); }
  return { status: "lobby", current: 0, players: {}, answers: {}, history: [] };
}
let state = loadState();
const questions = JSON.parse(fs.readFileSync(QUESTIONS_FILE, "utf8"));
let hostSocketId = null;
const socketsByPlayer = new Map();
let questionTimer = null;
let revealTimer = null;
const QUESTION_DURATION_MS = 20_000;
const REVEAL_DURATION_MS = 3_000;

function saveState() {
  const tmp = STATE_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, STATE_FILE);
}
function publicState() {
  const q = questions[state.current];
  const players = Object.values(state.players);
  return {
    status: state.status, current: state.current, total: questions.length,
    questionEndsAt: state.status === "question" ? (state.questionEndsAt || null) : null,
    revealEndsAt: state.status === "reveal" ? (state.revealEndsAt || null) : null,
    players: players.map(p => ({ id: p.id, name: p.name, score: p.score, connected: !!p.connected })),
    question: (state.status === "question" || state.status === "reveal") && q ? { text: q.question, choices: q.choices } : null,
    correctChoice: state.status === "reveal" && q ? q.correct : null,
    answeredCount: Object.keys(state.answers).length,
    history: state.history.slice(-30),
    leaderboard: players.map(p => ({ name: p.name, score: p.score }))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "fr"))
  };
}
function broadcast() { io.emit("state", publicState()); }
function addHistory(text, kind = "info") {
  state.history.push({ text, kind, at: Date.now() });
  state.history = state.history.slice(-50);
}
function clearGameTimers() {
  if (questionTimer) clearTimeout(questionTimer);
  if (revealTimer) clearTimeout(revealTimer);
  questionTimer = null; revealTimer = null;
}
function startQuestion() {
  clearGameTimers();
  state.status = "question";
  state.questionEndsAt = Date.now() + QUESTION_DURATION_MS;
  state.revealEndsAt = null;
  state.answers = {};
  saveState(); broadcast();
  questionTimer = setTimeout(() => revealQuestion(), QUESTION_DURATION_MS);
}
function scheduleNextQuestion() {
  if (revealTimer) clearTimeout(revealTimer);
  state.revealEndsAt = Date.now() + REVEAL_DURATION_MS;
  saveState(); broadcast();
  revealTimer = setTimeout(() => advanceQuestion(), REVEAL_DURATION_MS);
}
function advanceQuestion() {
  if (state.status !== "reveal") return;
  if (state.current + 1 >= questions.length) {
    state.status = "finished";
    state.revealEndsAt = null;
    addHistory("Quiz terminé ! Voici le classement final.", "event");
    saveState(); broadcast();
    return;
  }
  state.current++;
  addHistory(`Question ${state.current + 1} : à vous de jouer !`, "event");
  startQuestion();
}
function resetGame() {
  clearGameTimers();
  state.questionEndsAt = null; state.revealEndsAt = null;
  state.status = "lobby";
  state.current = 0;
  state.answers = {};
  state.history = [];
  for (const p of Object.values(state.players)) p.score = 0;
  addHistory("Nouvelle partie prête. Les joueurs peuvent rejoindre !");
  saveState();
}
function getLanAddress() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const item of list || []) if (item.family === "IPv4" && !item.internal) return item.address;
  }
  return "localhost";
}
function attachPlayer(socket, player) {
  socket.data.playerId = player.id;
  const previous = socketsByPlayer.get(player.id);
  if (previous && previous !== socket.id) {
    const oldSocket = io.sockets.sockets.get(previous);
    if (oldSocket) oldSocket.disconnect(true);
  }
  socketsByPlayer.set(player.id, socket.id);
  player.connected = true;
  saveState();
  socket.emit("player:session", {
    token: player.token, id: player.id, name: player.name,
    answered: !!state.answers[player.id],
    answer: state.answers[player.id] || null
  });
  broadcast();
}
function revealQuestion() {
  if (state.status !== "question") return;
  if (questionTimer) clearTimeout(questionTimer);
  questionTimer = null;
  state.status = "reveal";
  state.questionEndsAt = null;
  const q = questions[state.current];
  addHistory(`Bonne réponse : ${q.choices[q.correct]}`, "event");
  saveState(); broadcast();
  scheduleNextQuestion();
}

app.use(express.static(path.join(__dirname, "public")));
app.get("/api/join-info", async (req, res) => {
  const host = req.headers.host || `localhost:${PORT}`;
  const protocol = req.headers["x-forwarded-proto"] || req.protocol;
  const joinUrl = `${protocol}://${host}/join`;
  try {
    const QRCode = require("qrcode");
    const qr = await QRCode.toDataURL(joinUrl, { width: 280, margin: 1, color: { dark: "#111827", light: "#ffffff" } });
    res.json({ joinUrl, qr });
  } catch { res.status(500).json({ error: "Impossible de générer le QR code." }); }
});
app.get("/join", (req, res) => res.sendFile(path.join(__dirname, "public", "join.html")));

io.on("connection", socket => {
  socket.emit("state", publicState());

  socket.on("host:claim", () => {
    hostSocketId = socket.id;
    socket.emit("host:ready");
    socket.emit("state", publicState());
  });
  socket.on("host:sync", () => {
    if (socket.id === hostSocketId) socket.emit("state", publicState());
  });

  socket.on("player:resume", token => {
    if (typeof token !== "string" || !token) return;
    const player = Object.values(state.players).find(p => p.token === token);
    if (player) attachPlayer(socket, player);
    else socket.emit("player:session-invalid");
  });

  socket.on("player:join", rawName => {
    const name = String(rawName || "").trim().replace(/\s+/g, " ").slice(0, 18);
    if (!name) return socket.emit("error:message", "Entre un pseudo valide.");
    if (state.status === "finished") return socket.emit("error:message", "La partie est terminée. Attends la prochaine partie.");
    const existing = Object.values(state.players).find(p => p.name.toLowerCase() === name.toLowerCase());
    if (existing) return socket.emit("error:message", "Ce pseudo est déjà utilisé.");
    const player = { id: randomUUID(), token: randomUUID(), name, score: 0, connected: true };
    state.players[player.id] = player;
    addHistory(`${name} a rejoint la partie`, "join");
    attachPlayer(socket, player);
  });

  socket.on("player:answer", choiceValue => {
    const playerId = socket.data.playerId;
    const player = state.players[playerId];
    const choice = Number(choiceValue);
    if (!player || state.status !== "question" || state.answers[playerId] !== undefined) return;
    if (!Number.isInteger(choice) || choice < 0 || choice > 3) return;
    const q = questions[state.current];
    if (!q) return;
    const correct = choice === q.correct;
    const points = correct ? 100 : 0;
    player.score += points;
    state.answers[playerId] = { choice, correct, points };
    addHistory(`${player.name} a répondu ${correct ? "correctement (+100 points)" : "incorrectement"}`, correct ? "good" : "bad");
    saveState();
    socket.emit("answer:feedback", { correct, points, correctChoice: q.correct });
    broadcast();
    const connectedEligible = Object.values(state.players).filter(p => p.connected);
    if (connectedEligible.length > 0 && connectedEligible.every(p => state.answers[p.id] !== undefined)) revealQuestion();
  });

  socket.on("host:start", () => {
    if (socket.id !== hostSocketId || state.status !== "lobby" || !Object.values(state.players).some(p => p.connected)) return;
    state.current = 0;
    addHistory("La partie commence !", "event");
    startQuestion();
  });
  socket.on("host:next", () => {
    if (socket.id !== hostSocketId || state.status !== "reveal") return;
    if (revealTimer) clearTimeout(revealTimer);
    advanceQuestion();
  });
  socket.on("host:reveal", () => {
    if (socket.id === hostSocketId && state.status === "question") revealQuestion();
  });
  socket.on("host:reset", () => {
    if (socket.id !== hostSocketId) return;
    resetGame(); broadcast();
  });
  socket.on("disconnect", () => {
    const playerId = socket.data.playerId;
    if (playerId && state.players[playerId] && socketsByPlayer.get(playerId) === socket.id) {
      const player = state.players[playerId];
      player.connected = false;
      socketsByPlayer.delete(playerId);
      addHistory(`${player.name} s'est déconnecté`, "info");
      saveState(); broadcast();
    }
    if (socket.id === hostSocketId) hostSocketId = null;
  });
});

if (state.status === "question") {
  const remaining = Math.max(0, (state.questionEndsAt || Date.now()) - Date.now());
  questionTimer = setTimeout(() => revealQuestion(), remaining);
} else if (state.status === "reveal") {
  const remaining = Math.max(0, (state.revealEndsAt || Date.now()) - Date.now());
  revealTimer = setTimeout(() => advanceQuestion(), remaining);
}

server.listen(PORT, "0.0.0.0", () => console.log(`Quiz Family lancé sur le port ${PORT} (LAN : ${getLanAddress()})`));
