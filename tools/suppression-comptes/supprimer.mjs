// Supprime définitivement les comptes Flexarium dont la suppression a été demandée il y a 30 jours.
// Lancé chaque jour par .github/workflows/suppression-comptes.yml avec le compte de service Firebase
// (secret GitHub FIREBASE_SERVICE_ACCOUNT). Efface : compte de connexion, fiche, pseudo, données privées.
import {initializeApp, cert} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore, Timestamp} from 'firebase-admin/firestore';

const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!raw) { console.log('Secret FIREBASE_SERVICE_ACCOUNT absent : rien à faire.'); process.exit(0); }
initializeApp({credential: cert(JSON.parse(raw))});
const db = getFirestore(), auth = getAuth();

const due = await db.collection('users').where('deleteAt', '<=', Timestamp.now()).get();
console.log(`${due.size} compte(s) à supprimer.`);
for (const doc of due.docs) {
  const d = doc.data();
  if (d.nameLower === 'imracc00n') { console.log('Fondateur principal ignoré.'); continue; }
  try { await auth.deleteUser(doc.id); } catch (e) { if (e.code !== 'auth/user-not-found') throw e; }
  const b = db.batch();
  b.delete(doc.ref);
  if (d.nameLower) b.delete(db.collection('pseudos').doc(d.nameLower));
  b.delete(db.collection('private').doc(doc.id));
  await b.commit();
  console.log(`Supprimé : ${d.name}`);
}
