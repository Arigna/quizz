# Quiz Family – version chronomètre et synchronisation

Application de quiz familial en temps réel avec Node.js, Express et Socket.IO.

## Fonctionnalités
- Écran principal et téléphones synchronisés par Socket.IO.
- QR code pour rejoindre la partie.
- 5 questions avec 4 réponses.
- 100 points par bonne réponse.
- Chronomètre de **20 secondes par question**, piloté par le serveur.
- À zéro, les réponses sont bloquées et la bonne réponse est affichée pendant 3 secondes.
- Passage automatique à la question suivante après la révélation ; après la dernière question, affichage du classement final.
- L'écran animateur demande un nouvel état toutes les 5 secondes en plus des mises à jour instantanées Socket.IO, pour récupérer un éventuel événement manqué.
- Reconnexion du joueur avec son jeton local et conservation de sa réponse déjà envoyée.
- Rejouer remet les scores à zéro sans déconnecter les joueurs.

## Lancer en local
```bash
npm install
npm start
```
Ouvrir `http://localhost:3000` sur l'ordinateur hôte. Pour les téléphones du même Wi-Fi, utiliser l'adresse IP locale de l'ordinateur affichée dans les logs.

## Déploiement Render
- Build Command : `npm install`
- Start Command : `npm start`
- Le service doit être un **Web Service** Node, pas un site statique.

Le serveur écoute sur `process.env.PORT` et `0.0.0.0`.

## Modifier les questions
Modifier `data/questions.json`. Chaque question suit cette forme :
```json
{
  "question": "Texte de la question",
  "choices": ["Réponse A", "Réponse B", "Réponse C", "Réponse D"],
  "correct": 0
}
```
`correct` est l'index de la bonne réponse, de 0 à 3.

## Notes
Le chronomètre repose sur une date de fin calculée par le serveur, et non sur le compteur du navigateur. Les téléphones et l'écran principal affichent donc le même temps restant, même si leur horloge locale diffère légèrement. Si le serveur redémarre pendant une question, il reprend le temps restant enregistré.

Le stockage JSON convient à un prototype mono-instance. Pour un usage durable avec plusieurs instances ou des données importantes, utiliser une base de données persistante.
