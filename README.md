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

## Construire le launcher
Dans `launcher/` : `npm install`, puis `npm start` pour le tester, ou `npx electron-builder --win dir --x64` pour l'exe Windows.
Les jars fournis avec le launcher vont dans `launcher/mods/` (non versionnés ici, copier ceux de `mods/<version>/`).
