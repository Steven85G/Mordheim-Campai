// Capa de datos: Firebase (real) o demo (en memoria).
import { firebaseConfig } from './config.js';

export async function initBackend() {
  if (firebaseConfig.apiKey) return firebaseBackend();
  return demoBackend();
}

// ---------------- Firebase ----------------
async function firebaseBackend() {
  const fb = await import('../vendor/firebase.js');
  const app = fb.initializeApp(firebaseConfig);
  const auth = fb.getAuth(app);
  const db = fb.getFirestore(app);
  const snapToArr = snap => snap.docs.map(d => ({ id: d.id, ...d.data() }));

  return {
    mode: 'firebase',
    onAuth(cb) {
      fb.onAuthStateChanged(auth, u => cb(u ? { uid: u.uid, name: u.displayName || u.email || 'Jugador' } : null));
    },
    signIn: () => fb.signInWithPopup(auth, new fb.GoogleAuthProvider()),
    signOut: () => fb.signOut(auth),
    watch(coll, cb, onErr) {
      const ref = coll === 'log'
        ? fb.query(fb.collection(db, 'log'), fb.orderBy('at', 'desc'), fb.limit(150))
        : fb.collection(db, coll);
      return fb.onSnapshot(ref, s => cb(snapToArr(s)), onErr);
    },
    add: (coll, data) => fb.addDoc(fb.collection(db, coll), data).then(r => r.id),
    set: (coll, id, data) => fb.setDoc(fb.doc(db, coll, id), data),
    update: (coll, id, data) => fb.updateDoc(fb.doc(db, coll, id), data),
    remove: (coll, id) => fb.deleteDoc(fb.doc(db, coll, id)),
  };
}

// ---------------- Demo ----------------
function demoBackend() {
  const day = d => d;
  const t = Date.now();
  const store = {
    users: [
      { id: 'u1', name: 'Tú (demo)' },
      { id: 'u2', name: 'Marta' },
      { id: 'u3', name: 'Jordi' },
      { id: 'u4', name: 'Àlex' },
    ],
    admins: [],
    bands: [
      { id: 'b1', ownerUid: 'u1', name: 'Los Lobos de Ulric', faction: 'Mercenarios de Middenheim', crowns: 45, wyrdstone: 2, notes: '', retired: false, createdAt: t - 9e8,
        roster: [
          { kind: 'heroe', name: 'Konrad', type: 'Capitán', count: 1, xp: 26, equipment: 'Espada, escudo, armadura ligera', notes: 'Golpe poderoso', dead: false },
          { kind: 'heroe', name: 'Brunhild', type: 'Campeona', count: 1, xp: 12, equipment: 'Mandoble', notes: '', dead: false },
          { kind: 'secuaz', name: 'Guerreros', type: 'Guerrero', count: 3, xp: 4, equipment: 'Hacha, daga', notes: '', dead: false },
          { kind: 'espada', name: 'Ogro guardaespaldas', type: 'Ogro', count: 1, xp: 0, equipment: '', notes: '', dead: false },
        ] },
      { id: 'b2', ownerUid: 'u2', name: 'Hermandad del Martillo', faction: 'Hermanas de Sigmar', crowns: 30, wyrdstone: 1, notes: '', retired: false, createdAt: t - 8e8,
        roster: [
          { kind: 'heroe', name: 'Madre Ilse', type: 'Matriarca', count: 1, xp: 22, equipment: 'Martillo sigmarita', notes: '', dead: false },
          { kind: 'secuaz', name: 'Hermanas', type: 'Hermana', count: 4, xp: 3, equipment: 'Martillo, honda', notes: '', dead: false },
        ] },
      { id: 'b3', ownerUid: 'u3', name: 'Clan Ratonera', faction: 'Skaven del Clan Eshin', crowns: 12, wyrdstone: 4, notes: '', retired: false, createdAt: t - 7e8,
        roster: [
          { kind: 'heroe', name: 'Skrit', type: 'Asesino adepto', count: 1, xp: 21, equipment: 'Garras de lucha', notes: '', dead: false },
          { kind: 'secuaz', name: 'Ratas', type: 'Corredor nocturno', count: 5, xp: 2, equipment: 'Daga, honda', notes: '', dead: false },
        ] },
      { id: 'b4', ownerUid: 'u4', name: 'Los Sin Nombre', faction: 'Culto de los Poseídos', crowns: 20, wyrdstone: 0, notes: '', retired: false, createdAt: t - 6e8,
        roster: [
          { kind: 'heroe', name: 'El Magister', type: 'Magíster', count: 1, xp: 20, equipment: 'Bastón', notes: 'Visión del destino', dead: false },
          { kind: 'secuaz', name: 'Bestias', type: 'Bestia', count: 2, xp: 1, equipment: '', notes: '', dead: false },
        ] },
      { id: 'b5', ownerUid: 'u1', name: 'Compañía Gris', faction: 'Mercenarios de Reikland', crowns: 60, wyrdstone: 0, notes: 'Segunda banda', retired: false, createdAt: t - 5e8,
        roster: [{ kind: 'heroe', name: 'Otto', type: 'Capitán', count: 1, xp: 20, equipment: 'Arcabuz', notes: '', dead: false }] },
    ],
    matches: [
      { id: 'm1', date: '2026-10-04', scenario: 'Escaramuza', bandIds: ['b1', 'b2'], playerUids: ['u1', 'u2'], winnerBandIds: ['b1'], createdBy: 'u1', createdAt: t - 4e8 },
      { id: 'm2', date: '2026-10-18', scenario: 'Caza de piedra bruja', bandIds: ['b3', 'b4'], playerUids: ['u3', 'u4'], winnerBandIds: ['b3'], createdBy: 'u3', createdAt: t - 3e8 },
      { id: 'm3', date: '2026-11-08', scenario: 'Lucha callejera', bandIds: ['b1', 'b3', 'b2', 'b4'], playerUids: ['u1', 'u3', 'u2', 'u4'], winnerBandIds: ['b2', 'b4'], createdBy: 'u2', createdAt: t - 2e8 },
      { id: 'm4', date: '2026-12-06', scenario: 'Defender el hallazgo', bandIds: ['b5', 'b3'], playerUids: ['u1', 'u3'], winnerBandIds: [], createdBy: 'u1', createdAt: t - 1e8 },
    ],
    results: [
      { id: 'm1_b1', matchId: 'm1', bandId: 'b1', heroes: 1, hench: 3, updatedAt: t },
      { id: 'm1_b2', matchId: 'm1', bandId: 'b2', heroes: 0, hench: 2, updatedAt: t },
      { id: 'm2_b3', matchId: 'm2', bandId: 'b3', heroes: 2, hench: 1, updatedAt: t },
      { id: 'm2_b4', matchId: 'm2', bandId: 'b4', heroes: 0, hench: 2, updatedAt: t },
      { id: 'm3_b1', matchId: 'm3', bandId: 'b1', heroes: 1, hench: 1, updatedAt: t },
      { id: 'm3_b2', matchId: 'm3', bandId: 'b2', heroes: 1, hench: 2, updatedAt: t },
      { id: 'm3_b3', matchId: 'm3', bandId: 'b3', heroes: 0, hench: 2, updatedAt: t },
      { id: 'm3_b4', matchId: 'm3', bandId: 'b4', heroes: 2, hench: 0, updatedAt: t },
      { id: 'm4_b5', matchId: 'm4', bandId: 'b5', heroes: 0, hench: 1, updatedAt: t },
    ],
    log: [
      { id: 'l1', uid: 'u1', name: 'Tú (demo)', text: 'registró la partida del 2026-12-06', at: t - 1e8 },
    ],
  };
  const watchers = {};
  const emit = coll => {
    let arr = store[coll].map(x => structuredClone(x));
    if (coll === 'log') arr.sort((a, b) => b.at - a.at);
    (watchers[coll] || []).forEach(cb => cb(arr));
  };
  let authCb = null;
  let current = { uid: 'u1', name: 'Tú (demo)' };
  let n = 100;
  return {
    mode: 'demo',
    demoUsers: store.users,
    switchUser(uid) {
      const u = store.users.find(x => x.id === uid);
      current = u ? { uid: u.id, name: u.name } : null;
      authCb && authCb(current);
    },
    onAuth(cb) { authCb = cb; setTimeout(() => cb(current), 0); },
    signIn() { this.switchUser('u1'); return Promise.resolve(); },
    signOut() { current = null; authCb && authCb(null); return Promise.resolve(); },
    watch(coll, cb) { (watchers[coll] ||= []).push(cb); setTimeout(() => emit(coll), 0); },
    async add(coll, data) { const id = 'n' + (n++); store[coll].push({ id, ...structuredClone(data) }); emit(coll); return id; },
    async set(coll, id, data) {
      const i = store[coll].findIndex(x => x.id === id);
      if (i >= 0) store[coll][i] = { id, ...structuredClone(data) }; else store[coll].push({ id, ...structuredClone(data) });
      emit(coll);
    },
    async update(coll, id, data) { const x = store[coll].find(x => x.id === id); Object.assign(x, structuredClone(data)); emit(coll); },
    async remove(coll, id) { store[coll] = store[coll].filter(x => x.id !== id); emit(coll); },
  };
}
