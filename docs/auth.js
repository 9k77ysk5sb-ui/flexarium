/* Comptes Flexarium : Firebase Authentication (e-mail + mot de passe) et Firestore.
   Les mots de passe sont gérés par Firebase : personne, staff compris, ne peut les lire. */
import {firebaseConfig} from './firebase-config.js?v=3';
const V='10.12.5',B=`https://www.gstatic.com/firebasejs/${V}/`;
const GRADES=['Novice','Apprenti','Soldat','Guerrier','Chevalier','Seigneur','Légende'];
const STATUTS=['Joueur','Modérateur','Administrateur','Fondateur'];
const FONDATEURS=['imracc00n']; /* Fondateur principal (protégé). Les Fondateurs sont nommés dans la base, jamais à l'inscription. */
const rank=s=>Math.max(0,STATUTS.indexOf(s));
let me=null,subs=[],fb=null,resolveReady;
const ready=new Promise(r=>resolveReady=r);
const emit=()=>subs.forEach(f=>{try{f(me)}catch(e){console.error(e)}});
const pub=(id,d)=>({id,name:d.name,mail:d.mail,grade:d.grade||'Novice',statut:STATUTS.includes(d.statut)?d.statut:'Joueur',created:d.created?.toMillis?.()||d.created||0,staff:rank(d.statut)>0});
const ERR={'auth/email-already-in-use':['mail','Cette adresse e-mail a déjà un compte.'],'auth/invalid-email':['mail','Adresse e-mail invalide.'],'auth/weak-password':['pw','Mot de passe trop faible.'],'auth/too-many-requests':['pw','Trop d\'essais. Réessaie dans quelques minutes.'],'auth/network-request-failed':['pw','Pas de connexion internet.']};
const say=e=>{const x=ERR[e?.code];return x?{error:x[0],text:x[1]}:{error:'pw',text:'Erreur : '+(e?.code||e?.message||'inconnue')}};

async function boot(){
  if(!firebaseConfig){resolveReady(false);return}
  const [app,auth,fs]=await Promise.all([import(B+'firebase-app.js'),import(B+'firebase-auth.js'),import(B+'firebase-firestore.js')]);
  const a=app.initializeApp(firebaseConfig);
  fb={auth,fs,A:auth.getAuth(a),D:fs.getFirestore(a)};
  fb.A.languageCode='fr';
  let first=true;
  auth.onAuthStateChanged(fb.A,async u=>{
    me=null;
    if(u){try{const s=await fs.getDoc(fs.doc(fb.D,'users',u.uid));if(s.exists())me=pub(u.uid,s.data())}catch(e){console.error(e)}}
    emit();if(first){first=false;resolveReady(true)}
  });
}
boot().catch(e=>{console.error(e);resolveReady(false)});

const api={
  GRADES,STATUTS,rank,ready,
  enabled:()=>!!fb,
  current:()=>me,
  onChange(f){subs.push(f)},
  async signup(name,mail,pw){
    if(!fb)return{error:'pw',text:'Les comptes ne sont pas encore ouverts.'};
    const {auth,fs,A,D}=fb,k=name.toLowerCase();
    try{if((await fs.getDoc(fs.doc(D,'pseudos',k))).exists())return{error:'name',text:'Ce pseudo a déjà un compte.'}}catch(e){return say(e)}
    let cred;
    try{await auth.setPersistence(A,auth.browserLocalPersistence);cred=await auth.createUserWithEmailAndPassword(A,mail,pw)}catch(e){return say(e)}
    const uid=cred.user.uid,b=fs.writeBatch(D);
    b.set(fs.doc(D,'users',uid),{name,nameLower:k,mail,grade:'Novice',statut:'Joueur',created:fs.serverTimestamp()});
    b.set(fs.doc(D,'pseudos',k),{uid});
    try{await b.commit()}catch(e){try{await cred.user.delete()}catch(x){}return{error:'name',text:'Ce pseudo vient d\'être pris, choisis-en un autre.'}}
    me=pub(uid,{name,mail,grade:'Novice',statut:'Joueur',created:Date.now()});emit();
    return{ok:true};
  },
  async login(mail,pw,remember){
    if(!fb)return{error:true};
    const {auth,A}=fb;
    try{await auth.setPersistence(A,remember?auth.browserLocalPersistence:auth.browserSessionPersistence);await auth.signInWithEmailAndPassword(A,mail.trim(),pw)}
    catch(e){return{error:true,text:e.code==='auth/too-many-requests'?'Trop d\'essais. Réessaie dans quelques minutes.':'E-mail ou mot de passe incorrect.'}}
    await new Promise(r=>{const t=setInterval(()=>{if(me){clearInterval(t);r()}},50);setTimeout(()=>{clearInterval(t);r()},4000)});
    return{ok:true};
  },
  async logout(){if(fb)await fb.auth.signOut(fb.A)},
  async forgot(mail){if(!fb)return'Les comptes ne sont pas encore ouverts.';try{await fb.auth.sendPasswordResetEmail(fb.A,mail.trim());return''}catch(e){return e.code==='auth/invalid-email'?'Adresse e-mail invalide.':''}},
  async deleteSelf(pw){
    if(!fb)return'Les comptes ne sont pas encore ouverts.';const {auth,fs,A,D}=fb,u=A.currentUser;if(!u||!me)return'Tu n\'es plus connecté.';
    try{await auth.reauthenticateWithCredential(u,auth.EmailAuthProvider.credential(u.email,pw))}catch(e){return'Mot de passe incorrect.'}
    if(me.statut==='Fondateur'&&FONDATEURS.includes(me.name.toLowerCase()))return'Le compte Fondateur principal ne peut pas être supprimé ici.';
    try{const b=fs.writeBatch(D);b.delete(fs.doc(D,'pseudos',me.name.toLowerCase()));b.delete(fs.doc(D,'users',u.uid));await b.commit();await u.delete()}catch(e){return'Suppression impossible : '+(e.code||e.message)}
    return'';
  },
  async list(){
    const {fs,D}=fb;const s=await fs.getDocs(fs.collection(D,'users'));
    return s.docs.map(d=>pub(d.id,d.data())).sort((p,q)=>p.created-q.created);
  },
  /* Règles (les mêmes sont imposées par Firestore) : Modo = grades ; Admin = grades + statut jusqu'à Modérateur sur rang inférieur ; Fondateur = tout. */
  can(m,t,field,value){
    const r=rank(m.statut),tr=rank(t.statut);
    if(r<1)return'Réservé au staff.';
    if(field==='grade')return GRADES.includes(value)?(r===3||r>tr||m.id===t.id?'':'Tu ne peux pas modifier un membre de rang égal ou supérieur.'):'Grade inconnu.';
    if(field==='statut'){
      if(r<2)return'Seuls les Administrateurs et Fondateurs changent les statuts.';
      if(!STATUTS.includes(value))return'Statut inconnu.';
      if(r===3)return t.statut==='Fondateur'&&FONDATEURS.includes(t.name.toLowerCase())&&value!=='Fondateur'?'Le Fondateur principal reste Fondateur.':'';
      if(tr>=r)return'Tu ne peux pas modifier un membre de rang égal ou supérieur.';
      if(rank(value)>=r)return'Tu ne peux pas donner un statut égal ou supérieur au tien.';
      return'';
    }
    return'Champ inconnu.';
  },
  async update(t,field,value){
    const why=api.can(me,t,field,value);if(why)return why;
    try{await fb.fs.updateDoc(fb.fs.doc(fb.D,'users',t.id),{[field]:value});if(t.id===me.id){me={...me,[field]:value,staff:field==='statut'?rank(value)>0:me.staff};emit()}return''}catch(e){return'Refusé par le serveur ('+(e.code||e.message)+').'}
  },
  canReset(m,t){if(m.id===t.id)return'Utilise « Mot de passe oublié » pour ton propre compte.';const r=rank(m.statut);if(r<2)return'Réservé aux Administrateurs et Fondateurs.';if(r<3&&rank(t.statut)>=r)return'Tu ne peux pas réinitialiser un membre de rang égal ou supérieur.';return''},
  async sendReset(t){const why=api.canReset(me,t);if(why)return why;try{await fb.auth.sendPasswordResetEmail(fb.A,t.mail);return''}catch(e){return'Envoi impossible ('+(e.code||e.message)+').'}}
};
window.FlxAuth=api;
window.dispatchEvent(new Event('flx-auth'));
export default api;
