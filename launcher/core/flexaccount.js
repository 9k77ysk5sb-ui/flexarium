// Compte Flexarium du site (Firebase Auth + Firestore) via l'API REST.
// Le mot de passe n'est jamais stocké : seul le jeton de rafraîchissement l'est (chiffré par main.js).
const API_KEY = 'AIzaSyD3vJ1FtWZChfhslLpttjOG-12ZmVYdXrA'
const PROJECT = 'flexarium-637fa'
const AUTH = 'https://identitytoolkit.googleapis.com/v1/accounts:'
const TOKEN = 'https://securetoken.googleapis.com/v1/token?key=' + API_KEY
const DOCS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/`

const ERRORS = {
  INVALID_LOGIN_CREDENTIALS: 'E-mail ou mot de passe incorrect.',
  INVALID_PASSWORD: 'E-mail ou mot de passe incorrect.',
  EMAIL_NOT_FOUND: 'E-mail ou mot de passe incorrect.',
  INVALID_EMAIL: 'Adresse e-mail invalide.',
  USER_DISABLED: 'Ce compte est désactivé.',
  TOO_MANY_ATTEMPTS_TRY_LATER: 'Trop d\'essais. Réessaie dans quelques minutes.',
  TOKEN_EXPIRED: 'Session expirée, reconnecte-toi.',
  INVALID_REFRESH_TOKEN: 'Session expirée, reconnecte-toi.'
}

async function post (url, body, form) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' },
    body: form ? new URLSearchParams(body).toString() : JSON.stringify(body)
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) {
    const code = ((j.error && j.error.message) || '').split(' ')[0]
    const e = new Error(ERRORS[code] || 'Connexion impossible (' + (code || r.status) + ').')
    e.code = code
    throw e
  }
  return j
}

const val = f => {
  if (!f) return undefined
  if ('stringValue' in f) return f.stringValue
  if ('integerValue' in f) return parseInt(f.integerValue, 10)
  if ('doubleValue' in f) return f.doubleValue
  if ('booleanValue' in f) return f.booleanValue
  return undefined
}

class FlexAccount {
  constructor (store) { this.store = store; this.s = null } // s = { uid, idToken, refreshToken, exp }

  async login (email, password) {
    const j = await post(AUTH + 'signInWithPassword?key=' + API_KEY, { email: String(email).trim(), password, returnSecureToken: true })
    this.s = { uid: j.localId, idToken: j.idToken, refreshToken: j.refreshToken, exp: Date.now() + (parseInt(j.expiresIn, 10) - 60) * 1000 }
    this.store.save(this.s.refreshToken)
    return this.profile()
  }

  async restore () {
    const rt = this.store.load()
    if (!rt) return null
    this.s = { refreshToken: rt, exp: 0 }
    try { return await this.profile() } catch (e) {
      if (e.code && /TOKEN|USER/.test(e.code)) this.logout()
      throw e
    }
  }

  async token () {
    if (!this.s) throw new Error('Non connecté.')
    if (!this.s.idToken || Date.now() > this.s.exp) {
      const j = await post(TOKEN, { grant_type: 'refresh_token', refresh_token: this.s.refreshToken }, true)
      this.s = { uid: j.user_id, idToken: j.id_token, refreshToken: j.refresh_token, exp: Date.now() + (parseInt(j.expires_in, 10) - 60) * 1000 }
      this.store.save(this.s.refreshToken)
    }
    return this.s.idToken
  }

  async profile () {
    const t = await this.token()
    const r = await fetch(DOCS + 'users/' + this.s.uid, { headers: { Authorization: 'Bearer ' + t } })
    if (r.status === 404) throw new Error('Ce compte n\'a pas de profil Flexarium.')
    if (!r.ok) throw new Error('Profil indisponible (HTTP ' + r.status + ').')
    const f = (await r.json()).fields || {}
    const int = x => (Number.isInteger(x) ? x : 0)
    return {
      name: val(f.name) || '',
      grade: val(f.grade) || 'Novice',
      statut: val(f.statut) || 'Joueur',
      argent: int(val(f.argent)),
      gemmes: int(val(f.gemmes))
    }
  }

  logout () { this.s = null; this.store.clear() }
}

module.exports = { FlexAccount }
