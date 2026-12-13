// ---------- Amorce : si une version plus récente du launcher a été téléchargée, on la charge ----------
// (le .exe reste le même ; seul le code du launcher, app.asar, est remplacé)
const { app, BrowserWindow, ipcMain, shell, safeStorage } = require('electron')
const path = require('path')
const fs = require('fs')
const os = require('os')
const selfUpdate = require('./core/selfupdate')
const PKG = require('./package.json')
if (!process.env.FLEXARIUM_LOADED) {
  process.env.FLEXARIUM_LOADED = '1'
  const next = selfUpdate.pending(app.getPath('userData'), PKG.version)
  if (next) {
    try {
      require(path.join(next, 'main.js'))
      return // eslint-disable-line no-unreachable
    } catch (e) {
      console.error('Version téléchargée illisible, retour à la version installée', e)
      selfUpdate.discard(app.getPath('userData'))
    }
  }
}
const game = require('./core/game')
const updates = require('./core/updates')
const { FlexAccount } = require('./core/flexaccount')
const cfg = require('./config.json')

let win
let gameProcess = null
let session = null // { xbox, mc }
let lastCheck = null // résultat de la dernière vérification de mise à jour

const dataDir = () => app.getPath('userData')
const settingsFile = () => path.join(dataDir(), 'parametres.json')
const tokenFile = () => path.join(dataDir(), 'compte.bin')
const modsDir = () => app.isPackaged ? path.join(process.resourcesPath, 'mods') : path.join(__dirname, 'mods')

function readSettings () {
  const totalMb = Math.floor(os.totalmem() / 1048576)
  const def = { ramMb: Math.max(2048, Math.min(6144, Math.floor(totalMb / 2 / 512) * 512)) }
  try {
    const s = { ...def, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }
    const ram = Math.floor(Number(s.ramMb))
    s.ramMb = Number.isFinite(ram) ? Math.max(1024, Math.min(ram, totalMb)) : def.ramMb
    return s
  } catch { return def }
}
function writeSettings (s) {
  fs.mkdirSync(dataDir(), { recursive: true })
  fs.writeFileSync(settingsFile(), JSON.stringify(s, null, 2))
}

function saveToken (str) {
  fs.mkdirSync(dataDir(), { recursive: true })
  const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(str) : Buffer.from(str, 'utf8')
  fs.writeFileSync(tokenFile(), data)
}
function loadToken () {
  try {
    const raw = fs.readFileSync(tokenFile())
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString('utf8')
  } catch { return null }
}

function secretStore (name) {
  const file = () => path.join(dataDir(), name)
  return {
    save (str) { fs.mkdirSync(dataDir(), { recursive: true }); fs.writeFileSync(file(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(str) : Buffer.from(str, 'utf8')) },
    load () { try { const raw = fs.readFileSync(file()); return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString('utf8') } catch { return null } },
    clear () { try { fs.rmSync(file(), { force: true }) } catch {} }
  }
}
const flex = new FlexAccount(secretStore('flexarium.bin'))
const flexWrap = async fn => { try { return { ok: true, profile: await fn() } } catch (e) { return { ok: false, error: e.message || String(e) } } }
ipcMain.handle('flex:get', () => flexWrap(() => flex.restore()))
ipcMain.handle('flex:refresh', () => flexWrap(() => flex.profile()))
ipcMain.handle('flex:login', (e, mail, pw) => flexWrap(() => flex.login(mail, pw)))
ipcMain.handle('flex:logout', () => { flex.logout(); return true })

// Fichier lu par le mod en solo pour reprendre le rôle et le grade du site (Fondateur, Admin…).
async function writeSiteAccount () {
  const file = path.join(game.defaultRoot(), 'flexarium-compte.json')
  let p = null
  try { if (flex.s) p = await flex.profile() } catch (e) { console.error('Profil du site indisponible', e) }
  fs.mkdirSync(game.defaultRoot(), { recursive: true })
  if (!p) { fs.rmSync(file, { force: true }); return }
  fs.writeFileSync(file, JSON.stringify({ pseudo: p.name, statut: p.statut, grade: p.grade, argent: p.argent, gemmes: p.gemmes, maj: new Date().toISOString() }, null, 2), 'utf8')
}

async function msmc () { return require('msmc') }

function publicAccount () {
  if (!session || !session.mc || !session.mc.profile) return null
  return { name: session.mc.profile.name, uuid: session.mc.profile.id }
}

async function restoreSession () {
  const saved = loadToken()
  if (!saved) return null
  try {
    const { Auth } = await msmc()
    const auth = new Auth('select_account')
    const xbox = await auth.refresh(saved)
    const mc = await xbox.getMinecraft()
    if (!mc.profile) return null
    session = { xbox, mc }
    saveToken(xbox.save())
    return publicAccount()
  } catch (e) {
    console.error('Session expirée', e)
    return null
  }
}

function createWindow () {
  win = new BrowserWindow({
    width: 1180,
    height: 700,
    minWidth: 980,
    minHeight: 600,
    frame: false,
    backgroundColor: '#0A1128',
    title: 'Flexarium',
    icon: path.join(__dirname, 'icon.png'),
    show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  })
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'))
  win.once('ready-to-show', () => win.show())
  // Les liens externes s'ouvrent dans le navigateur.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' } })
  // La fenêtre ne quitte jamais les pages du launcher : une page web n'aurait pas à recevoir l'API window.flexarium.
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url) } })
}

const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data) }

ipcMain.handle('config', () => ({ ...cfg, version: PKG.version }))
ipcMain.handle('settings:get', () => ({ ...readSettings(), totalMb: Math.floor(os.totalmem() / 1048576), gameDir: game.defaultRoot() }))
ipcMain.handle('settings:set', (e, s) => { const cur = readSettings(); const totalMb = Math.floor(os.totalmem() / 1048576)
  const want = Math.floor(Number(s && s.ramMb))
  const next = { ...cur, ramMb: Number.isFinite(want) ? Math.max(1024, Math.min(want, totalMb)) : cur.ramMb }; writeSettings(next); return next })
ipcMain.handle('open', (e, what) => {
  const site = (cfg.siteUrl || '').replace(/\/?$/, '/')
  const url = what === 'site' ? cfg.siteUrl : what === 'discord' ? cfg.discordUrl : what === 'signup' || what === 'forgot' ? site + 'connexion.html' : null
  if (url) { shell.openExternal(url); return true }
  if (what === 'folder') { fs.mkdirSync(game.defaultRoot(), { recursive: true }); shell.openPath(game.defaultRoot()); return true }
  return false
})
ipcMain.on('win', (e, action) => {
  if (!win) return
  if (action === 'min') win.minimize()
  else if (action === 'max') win.isMaximized() ? win.unmaximize() : win.maximize()
  else if (action === 'close') win.close()
})

const updOpts = () => ({ root: game.defaultRoot(), bundledDir: modsDir(), bundledVersion: cfg.modpack, updateUrl: cfg.updateUrl, appVersion: PKG.version })
const modsInfo = () => updates.active(game.defaultRoot(), modsDir(), cfg.modpack)

ipcMain.handle('update:check', async () => {
  try {
    lastCheck = await updates.check(updOpts())
    prepareLauncher() // téléchargement en arrière-plan, appliqué au prochain démarrage
    const { manifest, ...pub } = lastCheck
    return { ok: true, ...pub }
  } catch (e) {
    return { ok: false, current: modsInfo().version, error: 'Impossible de vérifier les mises à jour (' + (e.message || e) + ')' }
  }
})
async function applyUpdate () {
  const v = await updates.apply({ root: game.defaultRoot(), manifest: lastCheck.manifest, progress: (label, done, total) => send('progress', { label, done, total }) })
  lastCheck = { ...lastCheck, current: v, modsUpdate: false }
  return v
}
ipcMain.handle('update:apply', async () => {
  if (gameProcess) return { ok: false, error: 'Ferme Minecraft avant de mettre à jour.' }
  if (!lastCheck || !lastCheck.modsUpdate) return { ok: true, current: modsInfo().version }
  try { return { ok: true, current: await applyUpdate() } } catch (e) { return { ok: false, error: e.message || String(e) } }
})
let launcherReady = null // version téléchargée, prête au prochain démarrage
async function prepareLauncher () {
  const l = lastCheck && lastCheck.launcherUpdate
  if (!l || !l.asar || launcherReady === l.version) return launcherReady
  try {
    await selfUpdate.download(dataDir(), l, PKG.version)
    launcherReady = l.version
    send('launcher-ready', { version: l.version })
  } catch (e) { console.error('Mise à jour du launcher impossible', e) }
  return launcherReady
}
ipcMain.handle('update:launcherReady', () => launcherReady)
ipcMain.handle('update:openLauncher', async () => {
  if (gameProcess) return { ok: false, error: 'Ferme Minecraft avant de redémarrer le launcher.' }
  if (await prepareLauncher()) {
    // Sans ça, le launcher relancé hérite de FLEXARIUM_LOADED et redémarre sur l'ancienne version installée.
    delete process.env.FLEXARIUM_LOADED
    app.relaunch(); app.exit(0); return { ok: true }
  }
  const pageUrl = lastCheck && lastCheck.launcherUpdate && String(lastCheck.launcherUpdate.url || '')
  if (/^https:\/\//.test(pageUrl)) shell.openExternal(pageUrl)
  return { ok: false }
})

ipcMain.handle('account:get', async () => publicAccount() || await restoreSession())
ipcMain.handle('account:login', async () => {
  const { Auth } = await msmc()
  const auth = new Auth('select_account')
  try {
    const xbox = await auth.launch('electron', { width: 520, height: 680, resizable: false, title: 'Connexion Microsoft · Flexarium', icon: path.join(__dirname, 'icon.png'), backgroundColor: '#0A1128' })
    const mc = await xbox.getMinecraft()
    if (!mc.profile) throw new Error('Ce compte Microsoft ne possède pas Minecraft Java Edition.')
    session = { xbox, mc }
    saveToken(xbox.save())
    return { ok: true, account: publicAccount() }
  } catch (e) {
    const msg = String((e && (e.message || e.ts || e)) || 'Erreur inconnue')
    if (/cancel|error\.gui\.closed/i.test(msg)) return { ok: false, cancelled: true }
    return { ok: false, error: msg.includes('error.auth.minecraft.profile') ? 'Ce compte ne possède pas Minecraft Java Edition.' : msg }
  }
})
ipcMain.handle('account:logout', () => {
  session = null
  try { fs.rmSync(tokenFile(), { force: true }) } catch {}
  return true
})

ipcMain.handle('play', async () => {
  if (gameProcess) return { ok: false, error: 'Minecraft est déjà lancé.' }
  if (!session) return { ok: false, needLogin: true }
  try {
    // Le jeton Minecraft dure 24 h : on le rafraîchit avant chaque partie.
    if (!session.mc.validate()) {
      session.xbox = await session.xbox.refresh(true)
      session.mc = await session.xbox.getMinecraft()
      saveToken(session.xbox.save())
    }
    // Une mise à jour des mods en attente est installée avant de jouer, pour rester compatible avec le serveur.
    if (lastCheck && lastCheck.modsUpdate) await applyUpdate()
    await writeSiteAccount()
    const settings = readSettings()
    const child = await game.launch({
      root: game.defaultRoot(),
      bundledModsDir: modsInfo().dir,
      cfg,
      ramMb: settings.ramMb,
      launcherVersion: PKG.version,
      auth: { name: session.mc.profile.name, uuid: session.mc.profile.id, token: session.mc.mcToken, xuid: session.mc.xuid },
      progress: (label, done, total) => send('progress', { label, done, total })
    })
    gameProcess = child
    let started = false
    const markStarted = () => { if (!started) { started = true; send('game', { state: 'running' }); if (win) win.minimize() } }
    child.stdout.once('data', markStarted)
    child.on('close', code => {
      gameProcess = null
      send('game', { state: 'closed', code })
      if (win) { win.restore(); win.focus() }
    })
    child.on('error', err => { gameProcess = null; send('game', { state: 'closed', code: -1, error: err.message }) })
    return { ok: true }
  } catch (e) {
    console.error(e)
    return { ok: false, error: e.message || String(e) }
  }
})

const lock = app.requestSingleInstanceLock()
if (!lock) app.quit()
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
  app.whenReady().then(createWindow)
  app.on('window-all-closed', () => app.quit())
}
