// Installation et lancement de Minecraft (vanilla + Fabric + mods Flexarium).
// Écrit à la main pour gérer le format de version moderne (26.x) sans dépendance fragile.
const fs = require('fs')
const fsp = fs.promises
const path = require('path')
const crypto = require('crypto')
const os = require('os')
const { spawn } = require('child_process')

const MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'
const JAVA_ALL = 'https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json'
const ASSETS = 'https://resources.download.minecraft.net/'

const OS_NAME = { win32: 'windows', darwin: 'osx', linux: 'linux' }[process.platform]
const JAVA_PLATFORM = {
  win32: process.arch === 'arm64' ? 'windows-arm64' : 'windows-x64',
  darwin: process.arch === 'arm64' ? 'mac-os-arm64' : 'mac-os',
  linux: 'linux'
}[process.platform]
const SEP = process.platform === 'win32' ? ';' : ':'

async function getJson (url) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`HTTP ${r.status} sur ${url}`)
  return r.json()
}

async function sha1Of (file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha1')
    fs.createReadStream(file).on('data', d => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject)
  })
}

async function isValid (file, sha1, size) {
  try {
    const st = await fsp.stat(file)
    if (size && st.size !== size) return false
    if (sha1) return (await sha1Of(file)) === sha1
    return st.size > 0
  } catch { return false }
}

async function download (url, file, tries = 3, sha1 = null) {
  if (!/^https:\/\//.test(url)) throw new Error(`Adresse non sécurisée refusée : ${url}`)
  await fsp.mkdir(path.dirname(file), { recursive: true })
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url)
      if (!r.ok) throw new Error(`HTTP ${r.status} sur ${url}`)
      const buf = Buffer.from(await r.arrayBuffer())
      // Le fichier reçu doit avoir l'empreinte attendue, sinon on ne l'installe pas.
      if (sha1 && crypto.createHash('sha1').update(buf).digest('hex') !== sha1) throw new Error(`Fichier corrompu : ${path.basename(file)}`)
      await fsp.writeFile(file + '.part', buf)
      await fsp.rename(file + '.part', file)
      return
    } catch (e) {
      if (i >= tries) throw e
      await new Promise(r => setTimeout(r, 800 * i))
    }
  }
}

// Télécharge une liste {url, file, sha1, size} en parallèle avec progression.
async function downloadAll (items, label, progress, parallel = 16) {
  let done = 0
  const total = items.length
  const queue = items.slice()
  progress(label, 0, total)
  async function worker () {
    while (queue.length) {
      const it = queue.shift()
      if (!(await isValid(it.file, it.sha1, it.size))) await download(it.url, it.file, 3, it.sha1)
      done++
      if (done % 8 === 0 || done === total) progress(label, done, total)
    }
  }
  await Promise.all(Array.from({ length: Math.min(parallel, total || 1) }, worker))
}

function ruleAllows (rules, features = {}) {
  if (!rules || !rules.length) return true
  let allowed = false
  for (const r of rules) {
    let match = true
    if (r.os) {
      if (r.os.name && r.os.name !== OS_NAME) match = false
      if (r.os.arch && r.os.arch === 'x86' && process.arch !== 'ia32') match = false
      if (r.os.arch && r.os.arch === 'arm64' && process.arch !== 'arm64') match = false
    }
    if (r.features) {
      for (const [k, v] of Object.entries(r.features)) if (!!features[k] !== v) match = false
    }
    if (match) allowed = r.action === 'allow'
  }
  return allowed
}

// Chemin venant d'un JSON distant : il doit rester dans son dossier.
function inside (root, rel) {
  const full = path.resolve(root, rel)
  if (!full.startsWith(path.resolve(root) + path.sep)) throw new Error(`Chemin refusé : ${rel}`)
  return full
}

// "group:artifact:version[:classifier]" -> chemin maven
function mavenPath (name) {
  if (!/^[\w.+-]+(:[\w.+-]+){2,3}$/.test(String(name)) || name.includes('..')) throw new Error(`Bibliothèque invalide : ${name}`)
  const [group, artifact, version, classifier] = name.split(':')
  const file = `${artifact}-${version}${classifier ? '-' + classifier : ''}.jar`
  return path.join(...group.split('.'), artifact, version, file)
}

function libKey (name) {
  const p = name.split(':')
  return p[0] + ':' + p[1] + (p[3] ? ':' + p[3] : '')
}

// ---------- Java (runtime officiel de Mojang) ----------
async function ensureJava (root, component, progress) {
  const dir = path.join(root, 'runtime', component)
  const exe = process.platform === 'win32' ? path.join(dir, 'bin', 'javaw.exe') : path.join(dir, 'bin', 'java')
  const marker = path.join(dir, '.flexarium-ok')
  if (fs.existsSync(exe) && fs.existsSync(marker)) return exe

  progress('Préparation de Java', 0, 1)
  const all = await getJson(JAVA_ALL)
  const entry = (all[JAVA_PLATFORM] || {})[component]
  if (!entry || !entry.length) throw new Error(`Java ${component} indisponible pour ${JAVA_PLATFORM}`)
  const man = await getJson(entry[0].manifest.url)
  const items = []
  const execs = []
  for (const [rel, f] of Object.entries(man.files)) {
    const target = inside(dir, rel)
    if (f.type === 'directory') { await fsp.mkdir(target, { recursive: true }); continue }
    if (f.type === 'file') {
      items.push({ url: f.downloads.raw.url, file: target, sha1: f.downloads.raw.sha1, size: f.downloads.raw.size })
      if (f.executable) execs.push(target)
    }
  }
  await downloadAll(items, 'Téléchargement de Java', progress)
  if (process.platform !== 'win32') for (const e of execs) await fsp.chmod(e, 0o755)
  await fsp.writeFile(marker, entry[0].version.name)
  return exe
}

// ---------- Versions ----------
async function loadVersions (root, cfg, progress) {
  progress('Récupération des versions', 0, 1)
  const verDir = path.join(root, 'versions')
  const vanillaJsonPath = path.join(verDir, cfg.minecraft, cfg.minecraft + '.json')
  let vanilla
  try {
    const manifest = await getJson(MANIFEST)
    const ref = manifest.versions.find(v => v.id === cfg.minecraft)
    if (!ref) throw new Error(`Version ${cfg.minecraft} introuvable chez Mojang`)
    if (!(await isValid(vanillaJsonPath, ref.sha1))) await download(ref.url, vanillaJsonPath, 3, ref.sha1)
  } catch (e) {
    if (!fs.existsSync(vanillaJsonPath)) throw e // hors ligne et rien en cache
  }
  vanilla = JSON.parse(await fsp.readFile(vanillaJsonPath, 'utf8'))

  const fabricId = `fabric-loader-${cfg.fabricLoader}-${cfg.minecraft}`
  const fabricJsonPath = path.join(verDir, fabricId, fabricId + '.json')
  if (!fs.existsSync(fabricJsonPath)) {
    await download(`https://meta.fabricmc.net/v2/versions/loader/${cfg.minecraft}/${cfg.fabricLoader}/profile/json`, fabricJsonPath)
  }
  const fabric = JSON.parse(await fsp.readFile(fabricJsonPath, 'utf8'))
  return { vanilla, fabric, fabricId }
}

function collectLibraries (root, vanilla, fabric) {
  const libDir = path.join(root, 'libraries')
  const byKey = new Map()
  const items = []
  // Fabric passe en premier : ses versions (ex. ASM) remplacent celles du jeu de base.
  for (const lib of fabric.libraries || []) {
    const rel = mavenPath(lib.name)
    const base = (lib.url || 'https://maven.fabricmc.net/').replace(/\/?$/, '/')
    byKey.set(libKey(lib.name), inside(libDir, rel))
    items.push({ url: base + rel.split(path.sep).join('/'), file: inside(libDir, rel), sha1: lib.sha1, size: lib.size })
  }
  for (const lib of vanilla.libraries || []) {
    if (!ruleAllows(lib.rules)) continue
    const key = libKey(lib.name)
    if (byKey.has(key)) continue
    const a = lib.downloads && lib.downloads.artifact
    if (!a) continue
    const file = inside(libDir, a.path || mavenPath(lib.name))
    byKey.set(key, file)
    items.push({ url: a.url, file, sha1: a.sha1, size: a.size })
  }
  return { items, classpath: [...byKey.values()] }
}

async function ensureAssets (root, vanilla, progress) {
  const idx = vanilla.assetIndex
  const idxFile = path.join(root, 'assets', 'indexes', idx.id + '.json')
  if (!(await isValid(idxFile, idx.sha1))) await download(idx.url, idxFile, 3, idx.sha1)
  const index = JSON.parse(await fsp.readFile(idxFile, 'utf8'))
  const items = []
  const seen = new Set()
  for (const o of Object.values(index.objects)) {
    if (seen.has(o.hash)) continue
    seen.add(o.hash)
    const sub = o.hash.slice(0, 2) + '/' + o.hash
    // Vérification par taille seulement : hacher 4000 fichiers à chaque lancement serait trop lent.
    items.push({ url: ASSETS + sub, file: path.join(root, 'assets', 'objects', sub), size: o.size })
  }
  await downloadAll(items, 'Téléchargement des ressources', progress, 32)
}

async function syncMods (gameDir, bundledModsDir, progress) {
  progress('Installation des mods Flexarium', 0, 1)
  const modsDir = path.join(gameDir, 'mods')
  await fsp.mkdir(modsDir, { recursive: true })
  const wanted = (await fsp.readdir(bundledModsDir)).filter(f => f.endsWith('.jar'))
  if (!wanted.length) throw new Error('Aucun mod Flexarium trouvé.')
  // Le dossier mods est géré par le launcher : on retire ce qui n'est pas fourni par Flexarium.
  for (const f of await fsp.readdir(modsDir)) {
    if (f.endsWith('.jar') && !wanted.includes(f)) await fsp.rm(path.join(modsDir, f), { force: true })
  }
  for (const f of wanted) {
    const src = path.join(bundledModsDir, f)
    const dst = path.join(modsDir, f)
    if (!(await isValid(dst, await sha1Of(src)))) await fsp.copyFile(src, dst)
  }
  progress('Installation des mods Flexarium', 1, 1)
}

function fill (str, vars) {
  return str.replace(/\$\{([^}]+)\}/g, (m, k) => (k in vars ? vars[k] : m))
}

function buildArgs (list, vars, features) {
  const out = []
  for (const a of list || []) {
    if (typeof a === 'string') { out.push(fill(a, vars)); continue }
    if (!ruleAllows(a.rules, features)) continue
    const v = Array.isArray(a.value) ? a.value : [a.value]
    for (const s of v) out.push(fill(s, vars))
  }
  return out
}

/**
 * Installe ce qu'il manque puis lance le jeu.
 * opts: { root, bundledModsDir, cfg, auth:{name,uuid,token,xuid}, ramMb, launcherVersion, progress(label,done,total), onLog(line) }
 * Retourne le processus Java.
 */
async function launch (opts) {
  const { root, cfg, auth, progress } = opts
  const gameDir = root
  await fsp.mkdir(root, { recursive: true })

  const { vanilla, fabric, fabricId } = await loadVersions(root, cfg, progress)
  const java = await ensureJava(root, (vanilla.javaVersion && vanilla.javaVersion.component) || 'java-runtime-epsilon', progress)

  const clientJar = path.join(root, 'versions', vanilla.id, vanilla.id + '.jar')
  const c = vanilla.downloads.client
  const libs = collectLibraries(root, vanilla, fabric)
  const logCfg = vanilla.logging && vanilla.logging.client
  const extra = [{ url: c.url, file: clientJar, sha1: c.sha1, size: c.size }]
  let logFile
  if (logCfg) {
    logFile = path.join(root, 'assets', 'log_configs', logCfg.file.id)
    extra.push({ url: logCfg.file.url, file: logFile, sha1: logCfg.file.sha1, size: logCfg.file.size })
  }
  await downloadAll(extra.concat(libs.items), 'Téléchargement de Minecraft', progress)
  await ensureAssets(root, vanilla, progress)
  await syncMods(gameDir, opts.bundledModsDir, progress)

  const nativesDir = path.join(root, 'natives', vanilla.id)
  await fsp.mkdir(nativesDir, { recursive: true })

  const features = {}
  if (cfg.serverAddress) { features.has_quick_plays_support = true; features.is_quick_play_multiplayer = true }

  const vars = {
    auth_player_name: auth.name,
    version_name: fabricId,
    game_directory: gameDir,
    assets_root: path.join(root, 'assets'),
    assets_index_name: vanilla.assetIndex.id,
    auth_uuid: auth.uuid,
    auth_access_token: auth.token,
    clientid: auth.clientId || '',
    auth_xuid: auth.xuid || '',
    user_type: 'msa',
    version_type: 'Flexarium',
    natives_directory: nativesDir,
    launcher_name: 'Flexarium',
    launcher_version: opts.launcherVersion || '1.0.0',
    classpath: libs.classpath.concat([clientJar]).join(SEP),
    classpath_separator: SEP,
    library_directory: path.join(root, 'libraries'),
    quickPlayPath: path.join(root, 'quickPlay', 'log.json'),
    quickPlayMultiplayer: cfg.serverAddress || ''
  }

  const jvm = [`-Xmx${opts.ramMb}M`, `-Xms${Math.min(opts.ramMb, 1024)}M`]
    .concat(buildArgs(vanilla.arguments.jvm, vars, features))
    .concat(buildArgs((fabric.arguments || {}).jvm, vars, features))
  if (logCfg) jvm.push(fill(logCfg.argument, { path: logFile }))
  const game = buildArgs(vanilla.arguments.game, vars, features)
    .concat(buildArgs((fabric.arguments || {}).game, vars, features))
  const args = jvm.concat([fabric.mainClass || vanilla.mainClass], game)

  progress('Lancement de Minecraft', 1, 1)
  const child = spawn(java, args, { cwd: gameDir, detached: false, windowsHide: false })
  const logStream = fs.createWriteStream(path.join(root, 'launcher-dernier-lancement.log'))
  const onData = d => { logStream.write(d); if (opts.onLog) opts.onLog(d.toString()) }
  child.stdout.on('data', onData)
  child.stderr.on('data', onData)
  child.on('close', () => logStream.end())
  return child
}

function defaultRoot () {
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), '.flexarium')
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'flexarium')
  return path.join(os.homedir(), '.flexarium')
}

module.exports = { launch, defaultRoot }
