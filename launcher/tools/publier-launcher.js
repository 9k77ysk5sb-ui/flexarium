// Publie une nouvelle version du launcher (son app.asar) dans manifest.json.
// À lancer depuis la racine du dépôt flexarium, après avoir construit le launcher :
//   node launcher/tools/publier-launcher.js <chemin/app.asar> <version> <url-de-base>
// Ex. : node launcher/tools/publier-launcher.js launcher/dist/win-unpacked/resources/app.asar 1.3.0 \
//         https://raw.githubusercontent.com/9k77ysk5sb-ui/flexarium/main
// Copie l'asar dans launcher-builds/<version>/app.asar et met à jour le champ "launcher" du manifeste.
// Les launchers le téléchargent en arrière-plan et l'utilisent au démarrage suivant.
const fs = require('fs'), path = require('path'), crypto = require('crypto')
const [src, version, base] = process.argv.slice(2)
if (!src || !version || !base) { console.error('Usage : node launcher/tools/publier-launcher.js <app.asar> <version> <url-base>'); process.exit(1) }
const ofs = (() => { try { return require('original-fs') } catch { return fs } })()
const buf = ofs.readFileSync(src)
const rel = `launcher-builds/${version}/app.asar`
fs.mkdirSync(path.dirname(rel), { recursive: true })
ofs.writeFileSync(rel, buf)
const m = JSON.parse(fs.readFileSync('manifest.json', 'utf8'))
m.launcher = {
  version,
  url: (m.launcher && m.launcher.url) || '',
  asar: { url: base.replace(/\/$/, '') + '/' + rel, sha1: crypto.createHash('sha1').update(buf).digest('hex'), size: buf.length }
}
fs.writeFileSync('manifest.json', JSON.stringify(m, null, 2) + '\n')
console.log(JSON.stringify(m.launcher, null, 2))
