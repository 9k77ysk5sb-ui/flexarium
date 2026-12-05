'use strict'
const api = window.flexarium
const $ = id => document.getElementById(id)

let account = null
let cfg = {}
let busy = false
const USER_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0 2c-4.4 0-9 2.2-9 5.5V22h18v-2.5c0-3.3-4.6-5.5-9-5.5Z"/></svg>'

// ---------- Particules de braise ----------
;(function embers () {
  const c = $('embers')
  const ctx = c.getContext('2d')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  let w, h, parts = []
  function resize () { w = c.width = c.clientWidth * devicePixelRatio; h = c.height = c.clientHeight * devicePixelRatio }
  function spawn (initial) {
    return { x: Math.random() * w, y: initial ? Math.random() * h : h + 10, s: (Math.random() * 2.2 + 1) * devicePixelRatio,
      vy: (Math.random() * .5 + .25) * devicePixelRatio, vx: (Math.random() - .5) * .3 * devicePixelRatio,
      a: Math.random() * .6 + .3, t: Math.random() * 6.28, hue: Math.random() < .7 ? '255,140,40' : '255,200,80' }
  }
  resize(); addEventListener('resize', resize)
  for (let i = 0; i < 55; i++) parts.push(spawn(true))
  function frame () {
    ctx.clearRect(0, 0, w, h)
    for (const p of parts) {
      p.y -= p.vy; p.t += .02; p.x += p.vx + Math.sin(p.t) * .25
      const fade = Math.min(1, p.y / (h * .35))
      ctx.fillStyle = `rgba(${p.hue},${p.a * fade})`
      ctx.fillRect(p.x, p.y, p.s, p.s) // carrés : look pixel
      if (p.y < -10) Object.assign(p, spawn(false))
    }
    if (!reduce) requestAnimationFrame(frame)
  }
  frame()
})()

// ---------- Utilitaires ----------
let toastTimer
function toast (msg) {
  const t = $('toast'); t.textContent = msg; t.hidden = false
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true }, 3200)
}
function setStatus (label, pct, isBusy) {
  $('statusLabel').textContent = label
  $('statusPct').textContent = pct == null ? '' : Math.round(pct) + ' %'
  $('fill').style.width = (pct == null ? 0 : pct) + '%'
  $('status').classList.toggle('busy', !!isBusy)
}
function headUrl (uuid) { return `https://mc-heads.net/avatar/${uuid}/96` }

function renderAccount () {
  if (typeof flexProfile !== 'undefined' && flexProfile) setTimeout(renderFlex)
  const btn = $('accountBtn'); const head = $('accountHead')
  if (account) {
    btn.classList.add('on')
    $('accountLabel').textContent = account.name
    head.innerHTML = ''
    const img = new Image(); img.alt = ''; img.src = headUrl(account.uuid)
    img.onerror = () => { head.textContent = account.name[0].toUpperCase() }
    head.appendChild(img)
    $('loggedOut').hidden = true; $('loggedIn').hidden = false
    $('profileName').textContent = account.name
    $('skinHead').src = headUrl(account.uuid)
  } else {
    btn.classList.remove('on')
    $('accountLabel').textContent = 'Mon compte'
    head.innerHTML = USER_ICON
    $('loggedOut').hidden = false; $('loggedIn').hidden = true
  }
}

// ---------- Panneau Mon compte ----------
let lastFocus
function openDrawer () {
  lastFocus = document.activeElement
  $('drawer').hidden = false; $('drawerBg').hidden = false
  ;(account ? $('logoutBtn') : $('loginBtn')).focus()
}
function closeDrawer () {
  $('drawer').hidden = true; $('drawerBg').hidden = true
  if (lastFocus) lastFocus.focus()
}
$('accountBtn').onclick = openDrawer
$('drawerClose').onclick = closeDrawer
$('drawerBg').onclick = closeDrawer
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('drawer').hidden) closeDrawer() })

$('loginBtn').onclick = async () => {
  const b = $('loginBtn'); const err = $('loginErr')
  b.disabled = true; err.hidden = true
  const r = await api.login()
  b.disabled = false
  if (r.ok) { account = r.account; renderAccount(); toast(`Bienvenue ${account.name} !`); closeDrawer() } else if (!r.cancelled) { err.textContent = r.error; err.hidden = false }
}
$('logoutBtn').onclick = async () => { await api.logout(); account = null; renderAccount(); $('loginBtn').focus() }
$('folderBtn').onclick = () => api.open('folder')

const ram = $('ram')
function paintRam () {
  const gb = (ram.value / 1024).toFixed(1).replace('.0', '').replace('.', ',')
  $('ramVal').textContent = gb + ' Go'
  ram.style.setProperty('--p', ((ram.value - ram.min) / (ram.max - ram.min) * 100) + '%')
}
ram.oninput = paintRam
ram.onchange = () => api.setSettings({ ramMb: Number(ram.value) })

// ---------- Liens ----------
document.querySelectorAll('[data-open]').forEach(b => {
  b.onclick = async () => {
    const what = b.dataset.open
    const ok = await api.open(what)
    if (!ok) toast(what === 'discord' ? 'Le Discord Flexarium arrive bientôt !' : 'Le site arrive bientôt !')
  }
})
document.querySelectorAll('[data-win]').forEach(b => { b.onclick = () => api.win(b.dataset.win) })

// ---------- Jouer ----------
function setPlay (state) {
  const p = $('play')
  p.classList.toggle('running', state === 'running')
  p.disabled = state !== 'idle'
  $('playLabel').textContent = state === 'running' ? 'EN JEU' : state === 'busy' ? 'PATIENCE…' : 'JOUER'
}
api.onProgress(({ label, done, total }) => setStatus(label, total ? done / total * 100 : null, true))
api.onGame(({ state, code, error }) => {
  if (state === 'running') { if (upd && upd.modsUpdate) { upd.modsUpdate = false; upd.current = upd.latest; renderUpdate() } setPlay('running'); setStatus('Minecraft est lancé, bon jeu !', 100, false) } else {
    busy = false; setPlay('idle')
    if (error || (code && code !== 0)) setStatus(`Le jeu s'est arrêté (code ${code}). Journal dans le dossier du jeu.`, null, false)
    else setStatus('Prêt à jouer', null, false)
  }
})
$('play').onclick = async () => {
  if (busy) return
  if (!account) { openDrawer(); toast('Connecte-toi pour lancer le jeu.'); return }
  busy = true; setPlay('busy'); setStatus('Préparation…', 0, true)
  const r = await api.play()
  if (!r.ok) {
    busy = false; setPlay('idle')
    if (r.needLogin) { account = null; renderAccount(); openDrawer() }
    setStatus(r.error ? 'Erreur : ' + r.error : 'Prêt à jouer', null, false)
  }
}

// ---------- Mises à jour ----------
let upd = null
let launcherReady = null
api.onLauncherReady(({ version }) => { launcherReady = version; renderUpdate(); toast(`Launcher v${version} prêt : il s'installera au prochain démarrage.`) })
function packText () {
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
  const mods = upd && upd.current ? ` · mods ${esc(upd.current)}` : ''
  const ok = upd && upd.enabled && !upd.modsUpdate ? ' · <b>à jour</b>' : ''
  $('pack').innerHTML = `Minecraft ${cfg.minecraft} · Fabric ${cfg.fabricLoader}${mods}${ok}`
}
function renderUpdate () {
  const b = $('updBtn')
  b.classList.remove('launcher')
  if (upd && upd.modsUpdate) { b.hidden = false; $('updLabel').textContent = 'Mettre à jour' }
  else if (upd && upd.launcherUpdate) { b.hidden = false; b.classList.add('launcher'); $('updLabel').textContent = launcherReady ? 'Redémarrer pour la v' + upd.launcherUpdate.version : 'Launcher v' + upd.launcherUpdate.version + '…' }
  else b.hidden = true
  packText()
}
async function checkUpdates (silent) {
  const r = await api.checkUpdate()
  launcherReady = await api.launcherReady()
  upd = r
  renderUpdate()
  if (!r.ok && !silent) toast(r.error)
  if (r.ok && r.modsUpdate) toast(`Nouvelle version des mods disponible (${r.latest}).` + (r.notes ? ' ' + r.notes : ''))
}
$('updBtn').onclick = async () => {
  if (upd && !upd.modsUpdate && upd.launcherUpdate) {
    if (!launcherReady) { toast('Téléchargement de la nouvelle version du launcher…'); return }
    const r = await api.openLauncherUpdate(); if (r && r.error) toast(r.error); return
  }
  if (busy) return
  busy = true; setPlay('busy'); $('updBtn').disabled = true
  setStatus('Mise à jour des mods…', 0, true)
  const r = await api.applyUpdate()
  busy = false; setPlay('idle'); $('updBtn').disabled = false
  if (r.ok) { upd = { ...upd, current: r.current, modsUpdate: false }; renderUpdate(); setStatus('Mods à jour, prêt à jouer', 100, false); toast('Mise à jour terminée !') }
  else setStatus('Erreur : ' + r.error, null, false)
}
setInterval(() => { if (!busy) checkUpdates(true) }, 15 * 60 * 1000)

// ---------- Compte Flexarium (site) ----------
const GRADE_COLORS = { Novice: '#9AA6C2', Apprenti: '#5BD07A', Soldat: '#4DA3FF', Guerrier: '#FF6B5B', Chevalier: '#7FE3FF', Seigneur: '#B77BFF', 'Légende': '#FFB224' }
const STATUT_COLORS = { 'Modérateur': '#2E9E5B', Administrateur: '#D6211B', Fondateur: 'linear-gradient(90deg,#FF6A13,#D6211B)' }
const nf = new Intl.NumberFormat('fr-FR')
const nfc = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 2 })
const short = n => (n >= 1e6 ? nfc.format(n) : nf.format(n))
let flexProfile = null
function renderFlex () {
  const p = flexProfile
  $('player').hidden = false
  $('pOut').hidden = !!p; $('pIn').hidden = !p
  $('flexForm').hidden = !!p; $('flexIn').hidden = !p
  if (!p) return
  const gc = GRADE_COLORS[p.grade] || '#9AA6C2'
  $('player').style.setProperty('--gc', gc)
  $('pName').textContent = p.name
  $('pGrade').textContent = p.grade
  const st = $('pStatut')
  st.hidden = p.statut === 'Joueur'
  st.textContent = p.statut
  st.style.setProperty('--sc', STATUT_COLORS[p.statut] || '#1F3360')
  $('pArgent').textContent = short(p.argent)
  $('pGemmes').textContent = short(p.gemmes)
  $('pArgent').title = nf.format(p.argent) + ' argent'
  $('pGemmes').title = nf.format(p.gemmes) + ' gemmes'
  $('pAvatar').src = account ? headUrl(account.uuid) : `https://mc-heads.net/avatar/${encodeURIComponent(p.name)}/96`
  $('flexWho').textContent = p.name
}
$('pAvatar').onerror = function () { if (!this.src.endsWith('logo-256.png')) this.src = 'img/logo-256.png' }
async function refreshFlex (manual) {
  if (!flexProfile) return
  const b = $('pRefresh'); b.classList.add('spin')
  const r = await api.flexRefresh()
  b.classList.remove('spin')
  if (r.ok) { flexProfile = r.profile; renderFlex() } else if (manual) toast(r.error)
}
$('pLogin').onclick = () => { openDrawer(); $('flexMail').focus() }
$('pRefresh').onclick = () => refreshFlex(true)
$('flexForm').onsubmit = async e => {
  e.preventDefault()
  const b = $('flexGo'); const err = $('flexErr')
  b.disabled = true; err.hidden = true
  const r = await api.flexLogin($('flexMail').value, $('flexPw').value)
  b.disabled = false; $('flexPw').value = ''
  if (r.ok) { flexProfile = r.profile; renderFlex(); toast(`Compte ${r.profile.name} connecté !`); closeDrawer() } else { err.textContent = r.error; err.hidden = false }
}
$('flexOut').onclick = async () => { await api.flexLogout(); flexProfile = null; renderFlex() }
setInterval(() => refreshFlex(false), 60 * 1000)
addEventListener('focus', () => refreshFlex(false))

// ---------- Démarrage ----------
;(async () => {
  cfg = await api.config()
  $('serverName').textContent = cfg.serverName
  if (cfg.serverAddress) { $('serverAddr').textContent = cfg.serverAddress; $('serverDot').classList.add('live') }
  packText()
  $('version').textContent = `FLEXARIUM LAUNCHER v${cfg.version}`
  const s = await api.getSettings()
  ram.max = Math.max(4096, Math.min(16384, Math.floor(s.totalMb * 0.75 / 512) * 512))
  ram.value = s.ramMb; paintRam()
  $('ramHint').textContent = `Ton PC a ${Math.round(s.totalMb / 1024)} Go de mémoire. 4 à 6 Go suffisent pour Flexarium.`
  setStatus('Vérification du compte…', null, false)
  setPlay('busy')
  account = await api.getAccount()
  renderAccount()
  setPlay('idle')
  setStatus(account ? 'Prêt à jouer' : 'Connecte-toi via « Mon compte » pour jouer', null, false)
  checkUpdates(true)
  const f = await api.flexGet()
  flexProfile = f.ok ? f.profile : null
  renderFlex()
})()
