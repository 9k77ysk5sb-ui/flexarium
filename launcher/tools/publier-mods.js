// Génère manifest.json pour une nouvelle version des mods.
// Usage : node tools/publier-mods.js <dossier-des-jars> <version-modpack> <url-de-base-des-jars> [notes]
// Ex.    : node tools/publier-mods.js mods 2026.12.05 https://github.com/USER/REPO/releases/download/mods-2026.12.05 "Nouvelle armure"
const fs = require('fs'), path = require('path'), crypto = require('crypto')
const [dir, modpack, base, notes = ''] = process.argv.slice(2)
if (!dir || !modpack || !base) { console.error('Usage : node tools/publier-mods.js <dossier> <version> <url-base> [notes]'); process.exit(1) }
const pkg = require('../package.json')
const mods = fs.readdirSync(dir).filter(f => f.endsWith('.jar')).sort().map(file => {
  const buf = fs.readFileSync(path.join(dir, file))
  return { file, url: base.replace(/\/$/, '') + '/' + encodeURIComponent(file), sha1: crypto.createHash('sha1').update(buf).digest('hex'), size: buf.length }
})
let launcher = { version: pkg.version, url: process.env.LAUNCHER_URL || '' }
try { const old = JSON.parse(fs.readFileSync('manifest.json', 'utf8')); if (old.launcher && old.launcher.asar) launcher = old.launcher } catch {}
const manifest = { modpack, notes, launcher, mods }
fs.writeFileSync('manifest.json', JSON.stringify(manifest, null, 2) + '\n')
console.log(JSON.stringify(manifest, null, 2))
