/* Comptes de test Flexarium : tout reste dans le navigateur (localStorage), rien n'est envoyé. */
window.FlxAuth=(()=>{
  const mem={};
  const store=k=>{try{const s=window[k];s.setItem('flx-t','1');s.removeItem('flx-t');return s}catch(e){return{getItem:x=>mem[k+x]??null,setItem:(x,v)=>{mem[k+x]=String(v)},removeItem:x=>{delete mem[k+x]}}}};
  const L=store('localStorage'),S=store('sessionStorage');
  const read=(s,k,d)=>{try{return JSON.parse(s.getItem(k))??d}catch(e){return d}};
  const GRADES=['Novice','Apprenti','Soldat','Guerrier','Chevalier','Seigneur','Légende'];
  /* Statut : Joueur n'est pas staff. Rang = pouvoir. */
  const STATUTS=['Joueur','Modérateur','Administrateur','Fondateur'];
  /* Pseudos Fondateurs (en minuscules). Tout autre nouveau compte est Joueur et Novice. */
  const FONDATEURS=['racc00n'];
  const rank=s=>Math.max(0,STATUTS.indexOf(s));
  const save=a=>L.setItem('flx-accounts',JSON.stringify(a));
  const accounts=()=>{
    const a=read(L,'flx-accounts',{});let ch=false;
    for(const x of Object.values(a)){if(!x.grade){x.grade='Novice';ch=true}if(!STATUTS.includes(x.statut)){x.statut='Joueur';ch=true}}
    /* Migration : l'ancien « premier compte = Fondateur » est retiré. */
    const list=Object.values(a).sort((p,q)=>(p.created||0)-(q.created||0));
    for(const x of list){
      if(!x.v2){if(x.statut==='Fondateur'&&!FONDATEURS.includes(x.name.toLowerCase()))x.statut='Joueur';x.v2=true;ch=true}
      if(FONDATEURS.includes(x.name.toLowerCase())&&x.statut!=='Fondateur'){x.statut='Fondateur';ch=true}
    }
    if(ch)save(a);return a;
  };
  const hash=async p=>{
    const data=new TextEncoder().encode('flexarium:'+p);
    if(window.crypto?.subtle){const b=await crypto.subtle.digest('SHA-256',data);return[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
    let h=5381;for(const c of data)h=(h*33^c)>>>0;return 'd'+h.toString(16);
  };
  const pub=x=>({name:x.name,mail:x.mail,grade:x.grade,statut:x.statut,created:x.created,staff:rank(x.statut)>0});
  const api={
    GRADES,STATUTS,rank,
    current(){const s=read(S,'flx-session',null)||read(L,'flx-session',null);if(!s)return null;const x=accounts()[s.name.toLowerCase()];if(!x){api.logout();return null}return pub(x)},
    list(){return Object.values(accounts()).sort((p,q)=>(p.created||0)-(q.created||0)).map(pub)},
    async signup(name,mail,pw){
      const a=accounts(),k=name.toLowerCase();
      if(a[k])return{error:'name',text:'Ce pseudo a déjà un compte.'};
      if(Object.values(a).some(x=>x.mail.toLowerCase()===mail.toLowerCase()))return{error:'mail',text:'Cette adresse e-mail est déjà utilisée.'};
      a[k]={name,mail,hash:await hash(pw),created:Date.now(),grade:'Novice',statut:FONDATEURS.includes(k)?'Fondateur':'Joueur',v2:true};
      save(a);L.setItem('flx-session',JSON.stringify({name}));
      return{ok:true};
    },
    async login(id,pw,remember){
      const a=accounts(),q=id.trim().toLowerCase();
      const acc=a[q]||Object.values(a).find(x=>x.mail.toLowerCase()===q);
      if(!acc||acc.hash!==await hash(pw))return{error:true};
      (remember?L:S).setItem('flx-session',JSON.stringify({name:acc.name}));
      return{ok:true};
    },
    deleteSelf(){const me=api.current();if(!me)return false;const a=accounts();delete a[me.name.toLowerCase()];save(a);api.logout();return true},
    logout(){L.removeItem('flx-session');S.removeItem('flx-session')},
    /* Règles : seul le staff modifie. Modérateur : grades seulement. Administrateur : grades + statut jusqu'à Modérateur, sur les comptes de rang inférieur. Fondateur : tout, sauf retirer le dernier Fondateur. */
    can(me,target,field,value){
      const r=rank(me.statut),t=rank(target.statut);
      if(r<1)return 'Réservé au staff.';
      if(field==='grade')return GRADES.includes(value)?(r>t||me.name===target.name||r===3?'':'Tu ne peux pas modifier un membre de rang égal ou supérieur.'):'Grade inconnu.';
      if(field==='statut'){
        if(r<2)return 'Seuls les Administrateurs et Fondateurs changent les statuts.';
        if(!STATUTS.includes(value))return 'Statut inconnu.';
        if(r===3){if(target.statut==='Fondateur'&&value!=='Fondateur'&&api.list().filter(x=>x.statut==='Fondateur').length<2)return 'Il faut garder au moins un Fondateur.';return ''}
        if(t>=r)return 'Tu ne peux pas modifier un membre de rang égal ou supérieur.';
        if(rank(value)>=r)return 'Tu ne peux pas donner un statut égal ou supérieur au tien.';
        return '';
      }
      return 'Champ inconnu.';
    },
    /* Ajoute des joueurs fictifs pour tester l'espace staff (mot de passe : test1234). */
    async seed(){
      const a=accounts();const h=await hash('test1234');let n=0,t=Date.now();
      for(const [name,grade] of [['Kaelis_','Chevalier'],['BriseRoc','Guerrier'],['Mira_Nova','Apprenti'],['Tonnerre42','Novice'],['LunaPvP','Soldat']]){
        const k=name.toLowerCase();if(a[k])continue;a[k]={name,mail:k+'@exemple.fr',hash:h,created:t+(++n),grade,statut:'Joueur'};
      }
      save(a);return n;
    },
    /* Réinitialisation par le staff : Administrateur sur rang inférieur, Fondateur sur tous. Renvoie un mot de passe temporaire. */
    canReset(me,target){const r=rank(me.statut),t=rank(target.statut);if(me.name===target.name)return 'Change ton propre mot de passe depuis Mon compte.';if(r<2)return 'Réservé aux Administrateurs et Fondateurs.';if(r<3&&t>=r)return 'Tu ne peux pas réinitialiser un membre de rang égal ou supérieur.';return ''},
    async reset(name){
      const me=api.current();if(!me)return{error:'Tu n\'es plus connecté.'};
      const a=accounts(),x=a[name.toLowerCase()];if(!x)return{error:'Compte introuvable.'};
      const why=api.canReset(me,pub(x));if(why)return{error:why};
      const c='abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';const r=new Uint32Array(10);crypto.getRandomValues(r);
      const pw=[...r].map(v=>c[v%c.length]).join('');
      x.hash=await hash(pw);x.mustChange=true;save(a);return{pw};
    },
    update(name,field,value){
      const me=api.current();if(!me)return 'Tu n\'es plus connecté.';
      const a=accounts(),x=a[name.toLowerCase()];if(!x)return 'Compte introuvable.';
      const why=api.can(me,pub(x),field,value);if(why)return why;
      x[field]=value;save(a);return '';
    }
  };
  return api;
})();
