// Mises à jour des mods Flexarium depuis un manifeste en ligne.
// Manifeste attendu (config.updateUrl) :
// { "modpack": "2026.12.04-2", "notes": "texte", "launcher": { "version": "1.1.0", "url": "page de téléchargement" },
//   "mods": [ { "file": "pluryte-1.0.0.jar", "url": "https://...", "sha1": "...", "size": 123 } ] }
const fs = require('fs')
const fsp = fs.promises
const path = require('path')
const crypto = require('crypto')

const cacheDir = root => path.join(root, 'mods-flexarium')
const stateFile = root => path.join(cacheDir(root), 'modpack.json')

function sha1Buf (buf) { return crypto.createHash('sha1').update(buf).digest('hex') }

function cmpVersion (a, b) {
  const pa = String(a || '0').split(/[.-]/).map(n => parseInt(n, 10) || 0)
  const pb = String(b || '0').split(/[.-]/).map(n => parseInt(n, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d > 0 ? 1 : -1
  }
  return 0
}

function readState (root) {
  try { return JSON.parse(fs.readFileSync(stateFile(root), 'utf8')) } catch { return null }
}

// Version des mods réellement utilisée : celle téléchargée si elle est plus récente que celle fournie avec le launcher.
function active (root, bundledDir, bundledVersion) {
  const st = readState(root)
  if (st && Array.isArray(st.mods) && cmpVersion(st.modpack, bundledVersion) > 0 && fs.existsSync(cacheDir(root))) {
    return { dir: cacheDir(root), version: st.modpack, files: st.mods.map(m => m.file) }
  }
  return { dir: bundledDir, version: bundledVersion, files: null }
}

async function fetchManifest (url) {
  const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}

/** Regarde s'il y a une mise à jour. Ne télécharge rien. */
async function check ({ root, bundledDir, bundledVersion, updateUrl, appVersion }) {
  const cur = active(root, bundledDir, bundledVersion)
  if (!updateUrl) return { enabled: false, current: cur.version }
  const m = await fetchManifest(updateUrl)
  return {
    enabled: true,
    current: cur.version,
    latest: m.modpack,
    modsUpdate: cmpVersion(m.modpack, cur.version) > 0,
    notes: m.notes || '',
    launcherUpdate: m.launcher && cmpVersion(m.launcher.version, appVersion) > 0 ? m.launcher : null,
    manifest: m
  }
}

/** Télécharge les mods du manifeste dans le cache puis l'active. */
async function apply ({ root, manifest, progress }) {
  const dir = cacheDir(root)
  const tmp = dir + '.tmp'
  await fsp.rm(tmp, { recursive: true, force: true })
  await fsp.mkdir(tmp, { recursive: true })
  const mods = manifest.mods || []
  // Un nom de fichier du manifeste ne doit jamais sortir du dossier des mods.
  for (const mod of mods) {
    if (typeof mod.file !== 'string' || !/^[\w.+-]+\.jar$/.test(mod.file) || mod.file.startsWith('.')) throw new Error('Manifeste invalide (nom de mod refusé).')
    if (!/^[0-9a-f]{40}$/.test(String(mod.sha1)) || !/^https:\/\//.test(String(mod.url))) throw new Error(`Manifeste invalide (${mod.file} sans empreinte ou adresse non sécurisée).`)
  }
  let i = 0
  for (const mod of mods) {
    progress('Mise à jour des mods', i, mods.length)
    // On réutilise un fichier déjà présent s'il est identique.
    const existing = path.join(dir, mod.file)
    let buf = null
    try { const b = await fsp.readFile(existing); if (sha1Buf(b) === mod.sha1) buf = b } catch {}
    if (!buf) {
      const r = await fetch(mod.url)
      if (!r.ok) throw new Error(`Téléchargement de ${mod.file} impossible (HTTP ${r.status})`)
      buf = Buffer.from(await r.arrayBuffer())
      if (sha1Buf(buf) !== mod.sha1) throw new Error(`${mod.file} est corrompu, réessaie.`)
    }
    await fsp.writeFile(path.join(tmp, mod.file), buf)
    i++
  }
  await fsp.writeFile(path.join(tmp, 'modpack.json'), JSON.stringify({ modpack: manifest.modpack, mods: mods.map(m => ({ file: m.file, sha1: m.sha1 })) }, null, 2))
  await fsp.rm(dir, { recursive: true, force: true })
  await fsp.rename(tmp, dir)
  progress('Mise à jour des mods', mods.length, mods.length)
  return manifest.modpack
}

module.exports = { check, apply, active, cmpVersion }
