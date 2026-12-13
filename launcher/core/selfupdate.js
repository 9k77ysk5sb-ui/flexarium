// Mise à jour du launcher lui-même : on télécharge le nouveau app.asar dans le dossier de données,
// et l'amorce de main.js le charge au démarrage suivant (le .exe ne change pas).
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const dir = userData => path.join(userData, 'launcher-maj')
const stateFile = userData => path.join(dir(userData), 'actuelle.json')

function cmp (a, b) {
  const pa = String(a || '0').split('.').map(n => parseInt(n, 10) || 0)
  const pb = String(b || '0').split('.').map(n => parseInt(n, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d > 0 ? 1 : -1 }
  return 0
}

/** Chemin de la version téléchargée à charger, si elle est plus récente que la version installée. */
function pending (userData, installedVersion) {
  try {
    const st = JSON.parse(fs.readFileSync(stateFile(userData), 'utf8'))
    const file = path.join(dir(userData), st.file)
    if (cmp(st.version, installedVersion) > 0 && fs.existsSync(path.join(file, 'main.js'))) return file
  } catch {}
  return null
}

function discard (userData) { try { fs.rmSync(stateFile(userData), { force: true }) } catch {} }

/** Télécharge et vérifie le app.asar d'une version ({ version, asar: { url, sha1 } }). */
async function download (userData, launcher, runningVersion) {
  if (!/^\d+(\.\d+){1,3}$/.test(String(launcher.version))) throw new Error('Version du launcher invalide')
  if (!launcher.asar || !/^[0-9a-f]{40}$/.test(String(launcher.asar.sha1))) throw new Error('Empreinte du launcher absente')
  if (cmp(launcher.version, runningVersion) <= 0) return null
  const name = `launcher-${launcher.version}.asar`
  const target = path.join(dir(userData), name)
  fs.mkdirSync(dir(userData), { recursive: true })
  const r = await fetch(launcher.asar.url)
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  const buf = Buffer.from(await r.arrayBuffer())
  const sha1 = crypto.createHash('sha1').update(buf).digest('hex')
  if (sha1 !== launcher.asar.sha1) throw new Error('Fichier du launcher corrompu')
  // Electron voit les .asar comme des dossiers : on passe par le module original-fs pour écrire le fichier brut.
  const ofs = require('original-fs')
  ofs.writeFileSync(target + '.part', buf)
  try { ofs.rmSync(target, { force: true }) } catch {}
  ofs.renameSync(target + '.part', target)
  fs.writeFileSync(stateFile(userData), JSON.stringify({ version: launcher.version, file: name, sha1 }, null, 2))
  // Ménage : on ne garde que la version courante.
  for (const f of ofs.readdirSync(dir(userData))) {
    if (f.startsWith('launcher-') && f !== name) try { ofs.rmSync(path.join(dir(userData), f), { force: true }) } catch {}
  }
  return target
}

module.exports = { pending, discard, download, cmp }
