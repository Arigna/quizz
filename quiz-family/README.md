# Quiz Family — déploiement web (Render)

Application Node.js / Express / Socket.IO : écran animateur, QR code, téléphones joueurs et quiz temps réel. Les joueurs peuvent rejoindre pendant une question (ils commencent à 0 point) ; s’ils arrivent pendant la révélation, ils jouent à la question suivante.

## Déployer gratuitement sur Render

1. Décompressez cette archive sur votre ordinateur.
2. Créez un dépôt GitHub et ajoutez-y **tout le contenu** du dossier (pas le dossier ZIP lui-même).
3. Dans Render, choisissez **New → Web Service**, puis connectez le dépôt GitHub.
4. Paramètres :
   - Runtime : `Node`
   - Build Command : `npm install`
   - Start Command : `npm start`
   - Instance Type : `Free`
5. Cliquez sur **Deploy**. Render attribuera une adresse publique `https://....onrender.com`.
6. Ouvrez cette adresse sur l'écran principal. Les joueurs scannent le QR code affiché avec leur téléphone. Ils n'ont pas besoin d'être sur le même Wi-Fi.

Vous pouvez aussi utiliser le fichier `render.yaml` avec le déploiement Blueprint de Render.

## Important sur l'offre gratuite

- Le service gratuit se met en veille après 15 minutes sans trafic entrant et peut prendre environ une minute à redémarrer.
- Le système de fichiers de l'offre gratuite est éphémère : les changements de `data/state.json` peuvent être perdus au redémarrage, à la mise en veille ou au redéploiement. Ce ZIP est donc destiné aux essais et parties occasionnelles, pas à conserver des comptes ou des scores durablement.
- Render accepte les connexions WebSocket utilisées par Socket.IO.

## Modifier les questions

Modifiez `data/questions.json` avant le déploiement. Exemple :

```json
[
  {
    "question": "Ta question ?",
    "choices": ["Réponse A", "Réponse B", "Réponse C", "Réponse D"],
    "correct": 0
  }
]
```

`correct` est l'index de la bonne réponse, de 0 à 3.

## Tester en local

Node.js 18 ou supérieur :

```bash
npm install
npm start
```

Puis ouvrez `http://localhost:3000`.
