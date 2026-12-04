// Pose l'icône et les infos Flexarium sur l'exe Windows sans passer par wine/rcedit.
const fs = require('fs')
const path = require('path')

exports.default = async function (ctx) {
  if (ctx.electronPlatformName !== 'win32') return
  const ResEdit = await import('resedit')
  const exePath = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.exe`)
  const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true })
  const res = ResEdit.NtExecutableResource.from(exe)
  const ico = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(__dirname, '..', 'icon.ico')))
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries)
  const id = groups.length ? groups[0].id : 1
  const lang = groups.length ? groups[0].lang : 1033
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, id, lang, ico.icons.map(i => i.data))
  const [vi] = ResEdit.Resource.VersionInfo.fromEntries(res.entries)
  if (vi) {
    const v = ctx.packager.appInfo.version.split('.').map(Number)
    vi.setFileVersion(v[0], v[1], v[2], 0, 1033)
    vi.setProductVersion(v[0], v[1], v[2], 0, 1033)
    vi.setStringValues({ lang: 1033, codepage: 1200 }, {
      FileDescription: 'Flexarium Launcher', ProductName: 'Flexarium', CompanyName: 'Flexarium',
      OriginalFilename: 'Flexarium.exe', InternalName: 'Flexarium', LegalCopyright: 'Flexarium'
    })
    vi.outputToResourceEntries(res.entries)
  }
  res.outputResource(exe)
  fs.writeFileSync(exePath, Buffer.from(exe.generate()))
  console.log('  • icône Flexarium posée sur', path.basename(exePath))
}
