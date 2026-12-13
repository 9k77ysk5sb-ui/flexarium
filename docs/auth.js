/* Comptes Flexarium : Firebase Authentication (e-mail + mot de passe) et Firestore.
   Les mots de passe sont gérés par Firebase : personne, staff compris, ne peut les lire. */
import {firebaseConfig} from './firebase-config.js?v=4';
const V='10.12.5',B=`https://www.gstatic.com/firebasejs/${V}/`;
const GRADES=['Novice','Apprenti','Soldat','Guerrier','Chevalier','Seigneur','Légende'];
const STATUTS=['Joueur','Modérateur','Administrateur','Fondateur'];
const FONDATEURS=['imracc00n']; /* Fondateur principal (protégé). Les Fondateurs sont nommés dans la base, jamais à l'inscription. */
const rank=s=>Math.max(0,STATUTS.indexOf(s));
let me=null,subs=[],fb=null,resolveReady;
const ready=new Promise(r=>resolveReady=r);
const emit=()=>subs.forEach(f=>{try{f(me)}catch(e){console.error(e)}});
const ms=t=>t?.toMillis?.()||(typeof t==='number'?t:0);
const pub=(id,d)=>({id,name:d.name,mail:d.mail,grade:d.grade||'Novice',statut:STATUTS.includes(d.statut)?d.statut:'Joueur',created:ms(d.created),staff:rank(d.statut)>0,argent:Number.isInteger(d.argent)?d.argent:0,gemmes:Number.isInteger(d.gemmes)?d.gemmes:0,deleteAt:ms(d.deleteAt)});
const DAY=864e5;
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
    if(u){try{const s=await fs.getDoc(fs.doc(fb.D,'users',u.uid));if(s.exists()){me=pub(u.uid,s.data());if(u.email&&me.mail!==u.email){try{await fs.updateDoc(fs.doc(fb.D,'users',u.uid),{mail:u.email});me.mail=u.email}catch(e){}}}}catch(e){console.error(e)}}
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
    b.set(fs.doc(D,'users',uid),{name,nameLower:k,mail,grade:'Novice',statut:'Joueur',created:fs.serverTimestamp(),argent:0,gemmes:0});
    b.set(fs.doc(D,'pseudos',k),{uid});
    try{await b.commit()}catch(e){try{await cred.user.delete()}catch(x){}return{error:'name',text:'Ce pseudo vient d\'être pris, choisis-en un autre.'}}
    me=pub(uid,{name,mail,grade:'Novice',statut:'Joueur',created:Date.now(),argent:0,gemmes:0});emit();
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
  async forgot(mail){if(!fb)return'Les comptes ne sont pas encore ouverts.';try{await fb.auth.sendPasswordResetEmail(fb.A,mail.trim());return''}catch(e){return e.code==='auth/invalid-email'?'Adresse e-mail invalide.':e.code==='auth/network-request-failed'?'Pas de connexion internet.':e.code==='auth/too-many-requests'?'Trop d\'essais. Réessaie dans quelques minutes.':''}},
  async reauth(pw){const {auth,A}=fb,u=A.currentUser;if(!u)return'Tu n\'es plus connecté.';try{await auth.reauthenticateWithCredential(u,auth.EmailAuthProvider.credential(u.email,pw));return''}catch(e){return e.code==='auth/too-many-requests'?'Trop d\'essais. Réessaie dans quelques minutes.':'Mot de passe actuel incorrect.'}},
  /* Suppression programmée : le compte est effacé définitivement 30 jours plus tard par la tâche automatique. */
  async deleteSelf(pw){
    if(!fb||!me)return'Tu n\'es plus connecté.';
    if(FONDATEURS.includes(me.name.toLowerCase()))return'Le compte Fondateur principal ne peut pas être supprimé.';
    const why=await api.reauth(pw);if(why)return why;
    const t=Date.now()+30*DAY;
    try{await fb.fs.updateDoc(fb.fs.doc(fb.D,'users',me.id),{deleteAt:fb.fs.Timestamp.fromMillis(t)})}catch(e){return'Refusé ('+(e.code||e.message)+').'}
    me={...me,deleteAt:t};emit();return'';
  },
  async cancelDelete(){
    try{await fb.fs.updateDoc(fb.fs.doc(fb.D,'users',me.id),{deleteAt:null})}catch(e){return'Refusé ('+(e.code||e.message)+').'}
    me={...me,deleteAt:0};emit();return'';
  },
  async changePassword(oldPw,newPw){
    const why=await api.reauth(oldPw);if(why)return why;
    try{await fb.auth.updatePassword(fb.A.currentUser,newPw);return''}catch(e){return e.code==='auth/weak-password'?'Nouveau mot de passe trop faible.':'Erreur ('+(e.code||e.message)+').'}
  },
  async changeEmail(pw,mail){
    const why=await api.reauth(pw);if(why)return why;
    try{await fb.auth.verifyBeforeUpdateEmail(fb.A.currentUser,mail.trim());return''}catch(e){return{'auth/email-already-in-use':'Cette adresse a déjà un compte.','auth/invalid-email':'Adresse e-mail invalide.'}[e.code]||'Erreur ('+(e.code||e.message)+').'}
  },
  async getBilling(){try{const s=await fb.fs.getDoc(fb.fs.doc(fb.D,'private',me.id));return s.exists()?s.data().billing||null:null}catch(e){return null}},
  async saveBilling(b){try{await fb.fs.setDoc(fb.fs.doc(fb.D,'private',me.id),{billing:b,updated:fb.fs.serverTimestamp()});return''}catch(e){return'Enregistrement refusé ('+(e.code||e.message)+').'}},
  async list(){
    const {fs,D}=fb;const s=await fs.getDocs(fs.collection(D,'users'));
    return s.docs.map(d=>pub(d.id,d.data())).sort((p,q)=>p.created-q.created);
  },
  /* Règles (les mêmes sont imposées par Firestore) : Modo = lecture seule ; Admin = grades + statut jusqu'à Modérateur sur rang inférieur ; Fondateur = tout. */
  can(m,t,field,value){
    const r=rank(m.statut),tr=rank(t.statut);
    if(r<1)return'Réservé au staff.';
    if(field==='grade')return r<2?'Seuls les Administrateurs et Fondateurs modifient les grades.':GRADES.includes(value)?(r===3||r>tr||m.id===t.id?'':'Tu ne peux pas modifier un membre de rang égal ou supérieur.'):'Grade inconnu.';
    if(field==='statut'){
      if(r<2)return'Seuls les Administrateurs et Fondateurs changent les statuts.';
      if(!STATUTS.includes(value))return'Statut inconnu.';
      if(r===3)return t.statut==='Fondateur'&&FONDATEURS.includes(t.name.toLowerCase())&&value!=='Fondateur'?'Le Fondateur principal reste Fondateur.':'';
      if(tr>=r)return'Tu ne peux pas modifier un membre de rang égal ou supérieur.';
      if(rank(value)>=r)return'Tu ne peux pas donner un statut égal ou supérieur au tien.';
      return'';
    }
    if(field==='argent'||field==='gemmes')return r<2?'Seuls les Administrateurs et Fondateurs modifient les soldes.':(Number.isInteger(value)&&value>=0&&value<=1e9?'':'Montant invalide.');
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
