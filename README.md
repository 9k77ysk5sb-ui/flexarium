# Flexarium

Launcher et mods du serveur Minecraft PvP faction **Flexarium** (Minecraft 26.3, Fabric).

## Pour les joueurs
Télécharge le launcher dans [Releases](../../releases/latest), dézippe le dossier et lance `Flexarium.exe`.
Le launcher installe Java, Minecraft, Fabric et les mods, et les met à jour tout seul.

## Publier une nouvelle version des mods
1. Mettre les jars dans `mods/<version>/` (ex. `mods/2026.12.05/`), avec Fabric API.
2. Depuis la racine du dépôt :
   ```
   LAUNCHER_URL=https://github.com/9k77ysk5sb-ui/flexarium/releases/latest \
   node launcher/tools/publier-mods.js mods/2026.12.05 2026.12.05 \
     https://raw.githubusercontent.com/9k77ysk5sb-ui/flexarium/main/mods/2026.12.05 "Ce qui change"
   ```
   Cela réécrit `manifest.json`.
3. Committer et pousser sur `main`. Les launchers voient la mise à jour au prochain démarrage (ou dans les 15 minutes).

## Publier une nouvelle version du launcher
1. Changer `version` dans `launcher/package.json`, puis construire (voir plus bas).
2. Depuis la racine du dépôt :
   ```
   node launcher/tools/publier-launcher.js launcher/dist/win-unpacked/resources/app.asar 1.4.0 \
     https://raw.githubusercontent.com/9k77ysk5sb-ui/flexarium/main
   ```
3. Committer et pousser. Chaque launcher télécharge la nouvelle version en arrière-plan,
   propose « Redémarrer » et l'utilise au démarrage suivant. Le `.exe` ne change pas.

## Construire le launcher
Dans `launcher/` : `npm install`, puis `npm start` pour le tester, ou `npx electron-builder --win dir --x64` pour l'exe Windows.
Les jars fournis avec le launcher vont dans `launcher/mods/` (non versionnés ici, copier ceux de `mods/<version>/`).
