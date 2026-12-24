const express = require("express");
const http = require("http");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { Server } = require("socket.io");
const QRCode = require("qrcode");

const PORT = Number(process.env.PORT || 3000);
const app = express();
const server = http.createServer(app);
const io = new Server(server);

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
    if (fs.existsSync(STATE_FILE)) return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  } catch (e) { console.error("État JSON illisible, réinitialisation.", e); }
  return { status: "lobby", current: 0, players: {}, answers: {}, history: [] };
}
let state = loadState();
let questions = JSON.parse(fs.readFileSync(QUESTIONS_FILE, "utf8"));
let hostSocketId = null;

function saveState() {
  const tmp = STATE_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, STATE_FILE);
}
function publicState() {
  const q = questions[state.current];
  return {
    status: state.status,
    current: state.current,
    total: questions.length,
    players: Object.values(state.players).map(p => ({ id: p.id, name: p.name, score: p.score, connected: p.connected })),
    question: (state.status === "question" || state.status === "reveal") && q ? { text: q.question, choices: q.choices } : null,
    correctChoice: state.status === "reveal" && q ? q.correct : null,
    answeredCount: Object.values(state.answers).filter(Boolean).length,
    history: state.history.slice(-30),
    leaderboard: Object.values(state.players).map(p => ({ name: p.name, score: p.score }))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "fr"))
  };
}
function broadcast() { io.emit("state", publicState()); }
function addHistory(text, kind = "info") {
  state.history.push({ text, kind, at: Date.now() });
  state.history = state.history.slice(-50);
}
function resetGame() {
  state.status = "lobby"; state.current = 0; state.answers = {}; state.history = [];
  for (const p of Object.values(state.players)) p.score = 0;
  addHistory("La partie est prête. Les joueurs peuvent rejoindre !");
  saveState();
}
function getLanAddress() {
  const interfaces = os.networkInterfaces();
  for (const list of Object.values(interfaces)) {
    for (const item of list || []) if (item.family === "IPv4" && !item.internal) return item.address;
  }
  return "localhost";
}

app.use(express.static(path.join(__dirname, "public")));
app.get("/api/join-info", async (req, res) => {
  const host = req.headers.host || `localhost:${PORT}`;
  const protocol = req.headers["x-forwarded-proto"] || req.protocol;
  const joinUrl = `${protocol}://${host}/join`;
  try {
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
  });

  socket.on("player:join", rawName => {
    const name = String(rawName || "").trim().replace(/\s+/g, " ").slice(0, 18);
    if (!name) return socket.emit("error:message", "Entre un pseudo valide.");
    if (state.status === "finished") return socket.emit("error:message", "La partie est terminée. Attends la prochaine partie pour rejoindre.");
    const existing = Object.values(state.players).find(p => p.name.toLowerCase() === name.toLowerCase() && p.connected);
    if (existing) return socket.emit("error:message", "Ce pseudo est déjà utilisé.");
    const id = socket.id;
    // Un joueur peut rejoindre au salon ou pendant une question. S'il arrive
    // pendant la révélation, il sera prêt pour la question suivante.
    state.players[id] = { id, name, score: 0, connected: true };
    socket.data.playerId = id;
    addHistory(`${name} a rejoint la partie${state.status === "question" ? " en cours" : ""}`, "join");
    saveState();
    socket.emit("player:joined", { id, name });
    socket.emit("state", publicState());
    broadcast();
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
    saveState(); broadcast();
    socket.emit("answer:feedback", { correct, points, correctChoice: q.correct });
    if (Object.keys(state.answers).length >= Object.keys(state.players).length) revealQuestion();
  });

  socket.on("host:start", () => {
    if (socket.id !== hostSocketId || state.status !== "lobby" || Object.keys(state.players).length === 0) return;
    state.status = "question"; state.current = 0; state.answers = {};
    addHistory("La partie commence !", "event"); saveState(); broadcast();
  });
  socket.on("host:next", () => {
    if (socket.id !== hostSocketId || state.status !== "reveal") return;
    if (state.current + 1 >= questions.length) {
      state.status = "finished"; addHistory("Quiz terminé ! Voici le classement final.", "event");
    } else {
      state.current++; state.answers = {}; state.status = "question";
      addHistory(`Question ${state.current + 1} : à vous de jouer !`, "event");
    }
    saveState(); broadcast();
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
    if (playerId && state.players[playerId]) {
      const player = state.players[playerId];
      player.connected = false;
      addHistory(`${player.name} s'est déconnecté`, "info");
      saveState(); broadcast();
      // On conserve le joueur et son score jusqu'à la fin de la partie.
    }
    if (socket.id === hostSocketId) hostSocketId = null;
  });
});

function revealQuestion() {
  if (state.status !== "question") return;
  state.status = "reveal";
  const q = questions[state.current];
  addHistory(`Bonne réponse : ${q.choices[q.correct]}`, "event");
  saveState(); broadcast();
}

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Quiz lancé : http://localhost:${PORT}`);
  console.log(`Depuis un téléphone sur le même Wi-Fi : http://${getLanAddress()}:${PORT}`);
});
