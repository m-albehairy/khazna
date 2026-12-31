// Firebase access and the live data the screens read.
import { initializeApp, deleteApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {
  getAuth, connectAuthEmulator, onAuthStateChanged, signInWithEmailAndPassword, signOut,
  EmailAuthProvider, reauthenticateWithCredential, updatePassword,
  initializeAuth, inMemoryPersistence, createUserWithEmailAndPassword, deleteUser,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import {
  initializeFirestore, connectFirestoreEmulator, getDoc, arrayUnion, getAggregateFromServer, sum, count, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, query, where, orderBy, limit, startAfter, onSnapshot, getDocs, setDoc, updateDoc,
  Timestamp, waitForPendingWrites, terminate, clearIndexedDbPersistence,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { firebaseConfig, useEmulator } from './config.js';
import {
  balances, businessDate, businessDayStart, cairoToEpoch, editOperation, cancelOperation, DRAWER, EDITABLE,
} from './money.js';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
if (useEmulator) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

const DEFAULT_SETTINGS = { readyAmounts: [5000, 10000, 20000, 50000, 100000], dayStartHour: 5, commissions: {} };
const emptyState = () => ({
  user: null, profile: undefined, accounts: null, settings: DEFAULT_SETTINGS,
  counts: {}, opsByAccount: {}, today: null, recent: null, mistakes: [], users: [], error: null,
});
export let state = emptyState();

const listeners = new Set();
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
let scheduled = false;
function notify() {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => { scheduled = false; listeners.forEach((fn) => fn()); });
}

export const isAdmin = () => state.profile?.role === 'admin';
export const today = () => businessDate(Date.now(), state.settings.dayStartHour);
export const accountById = (id) => state.accounts?.find((a) => a.id === id);
export const accountName = (id) => accountById(id)?.name ?? (id === DRAWER ? 'الدرج' : 'حساب');
export const activeAccounts = () => (state.accounts ?? []).filter((a) => a.active);

/** Admin only. null until every account's count and movements have arrived. */
export function currentBalances() {
  const ids = (state.accounts ?? []).map((a) => a.id);
  if (!state.accounts || ids.some((id) => !state.opsByAccount[id])) return null;
  const counts = Object.values(state.counts).filter(Boolean);
  return Object.fromEntries(ids.map((id) =>
    [id, balances([id], counts, state.opsByAccount[id])[id]]));
}

// ---------- document conversion ----------
const ms = (t) => (t instanceof Timestamp ? t.toMillis() : t);
const ts = (t) => Timestamp.fromMillis(t);
function fromDoc(snap) {
  const d = snap.data();
  const out = { ...d, id: snap.id, pending: snap.metadata.hasPendingWrites };
  if (d.at) out.at = ms(d.at);
  if (d.createdAt) out.createdAt = ms(d.createdAt);
  if (d.history) {
    out.history = d.history.map((h) => ({ ...h, at: ms(h.at), before: { ...h.before, at: ms(h.before.at) } }));
  }
  return out;
}
const docs = (snap) => snap.docs.map(fromDoc);

// ---------- live listeners ----------
let stops = [];
const perAccount = new Map();
let listeningDay = null;

function fail(error) {
  console.error(error);
  state.error = error.code === 'permission-denied' ? 'مفيش صلاحية' : 'حصلت مشكلة في تحميل البيانات';
  notify();
}
const watch = (q, apply) =>
  onSnapshot(q, { includeMetadataChanges: true }, (snap) => { apply(snap); notify(); }, fail);

function watchAccount(id) {
  const entry = { countAt: undefined, stopOps: null };
  entry.stopCount = watch(
    query(collection(db, 'counts'), where('accountIds', 'array-contains', id), orderBy('at', 'desc'), limit(1)),
    (snap) => {
      const count = docs(snap)[0] ?? null;
      state.counts[id] = count;
      const since = count?.at ?? 0;
      if (entry.countAt === since) return;
      entry.countAt = since;
      entry.stopOps?.();
      // Balance = last count + operations after it, so nothing older is downloaded.
      entry.stopOps = watch(
        query(collection(db, 'operations'), where('accountIds', 'array-contains', id), where('at', '>', ts(since)), orderBy('at')),
        (ops) => { state.opsByAccount[id] = docs(ops); },
      );
    });
  perAccount.set(id, () => { entry.stopCount(); entry.stopOps?.(); });
}

function stopListening() {
  stops.forEach((s) => s());
  perAccount.forEach((s) => s());
  stops = [];
  perAccount.clear();
}

function listen() {
  stopListening();
  const ops = collection(db, 'operations');
  listeningDay = today();
  stops.push(watch(collection(db, 'accounts'), (snap) => {
    state.accounts = docs(snap).sort((a, b) => a.order - b.order);
    if (isAdmin()) state.accounts.forEach((a) => perAccount.has(a.id) || watchAccount(a.id));
  }));
  stops.push(watch(doc(db, 'settings', 'entry'), (snap) => {
    state.settings = { ...DEFAULT_SETTINGS, ...snap.data() };
    if (today() !== listeningDay) listen();
  }));
  if (isAdmin()) {
    stops.push(watch(collection(db, 'users'), (s) => { state.users = docs(s); }));
    stops.push(watch(query(ops, where('businessDate', '==', listeningDay)), (s) => { state.today = docs(s); }));
    stops.push(watch(query(ops, orderBy('at', 'desc'), limit(30)), (s) => { state.recent = docs(s); }));
    stops.push(watch(query(collection(db, 'mistakes'), where('status', '==', 'open'), orderBy('createdAt', 'desc'), limit(20)),
      (s) => { state.mistakes = docs(s); }));
  } else {
    const start = ts(businessDayStart(Date.now(), state.settings.dayStartHour));
    stops.push(watch(
      query(ops, where('createdBy', '==', state.user.uid), where('createdAt', '>=', start), orderBy('createdAt', 'desc')),
      (s) => { state.recent = docs(s); }));
  }
}
// A new business day starts while the app is open.
setInterval(() => { if (listeningDay && today() !== listeningDay) listen(); }, 60000);

let stopProfile = null;
onAuthStateChanged(auth, (user) => {
  stopProfile?.();
  stopListening();
  listeningDay = null;
  state = { ...emptyState(), user };
  if (!user) { state.profile = null; notify(); return; }
  let role = null;
  stopProfile = onSnapshot(doc(db, 'users', user.uid), { includeMetadataChanges: true }, (snap) => {
    // An empty cache is not proof that the document is missing.
    if (!snap.exists() && snap.metadata.fromCache) return;
    const profile = snap.exists() ? snap.data() : null;
    if (!profile?.active) {
      stopListening();
      state = { ...emptyState(), user, profile: null, blocked: true };
    } else {
      state.profile = { ...profile, uid: user.uid };
      state.blocked = false;
      if (role !== profile.role) { role = profile.role; listen(); }
    }
    notify();
  }, fail);
  notify();
});

// ---------- writes: never awaited by screens, so they work offline ----------
let onWriteError = () => {};
export const setWriteErrorHandler = (fn) => { onWriteError = fn; };
const send = (promise) => promise.catch((e) => { console.error(e); onWriteError(e); });

export const newId = (name) => doc(collection(db, name)).id;
const stamp = () => ({ createdBy: state.user.uid, createdByName: state.profile.displayName });

export function saveOperation(id, op, at) {
  send(setDoc(doc(db, 'operations', id), {
    ...op, at: ts(at), businessDate: businessDate(at, state.settings.dayStartHour),
    ...stamp(), createdAt: Timestamp.now(), status: 'active', history: [],
  }));
}

export function saveCount(id, entries, note) {
  const now = Timestamp.now();
  send(setDoc(doc(db, 'counts', id), {
    entries, accountIds: Object.keys(entries), note: note.trim().slice(0, 300),
    at: now, businessDate: businessDate(now.toMillis(), state.settings.dayStartHour),
    ...stamp(), createdAt: now,
  }));
}

export function reportMistake(opId, note, summary) {
  send(setDoc(doc(db, 'mistakes', newId('mistakes')), {
    opId, note: note.trim().slice(0, 300), summary: summary.slice(0, 300), status: 'open',
    ...stamp(), createdAt: Timestamp.now(),
  }));
}
export const closeMistake = (id) => send(updateDoc(doc(db, 'mistakes', id), { status: 'closed' }));

// ---------- reads on demand ----------
export async function accountMovements(accountId, cursor) {
  const parts = [where('accountIds', 'array-contains', accountId), orderBy('at', 'desc')];
  if (cursor) parts.push(startAfter(cursor));
  const snap = await getDocs(query(collection(db, 'operations'), ...parts, limit(30)));
  return { ops: docs(snap), cursor: snap.size === 30 ? snap.docs.at(-1) : null };
}

/** Counts in [from, to), plus what is needed to work out their differences. */
export async function countsBetween(from, to) {
  const counts = collection(db, 'counts');
  const inside = docs(await getDocs(query(counts, where('at', '>=', ts(from)), where('at', '<', ts(to)), orderBy('at'))));
  const earlier = await Promise.all(state.accounts.map(async (a) => docs(await getDocs(query(counts,
    where('accountIds', 'array-contains', a.id), where('at', '<', ts(from)), orderBy('at', 'desc'), limit(1))))));
  const previous = [...new Map(earlier.flat().map((c) => [c.id, c])).values()];
  const all = [...previous, ...inside];
  if (!all.length) return { counts: [], ops: [], from };
  const since = Math.min(...all.map((c) => c.at));
  const ops = docs(await getDocs(query(collection(db, 'operations'),
    where('at', '>', ts(since)), where('at', '<', ts(to)), orderBy('at'))));
  return { counts: all, ops, from };
}

// ---------- one operation: view, edit, cancel ----------
export async function getOp(id) {
  const snap = await getDoc(doc(db, 'operations', id));
  return snap.exists() ? fromDoc(snap) : null;
}
export const watchOp = (id, apply) => onSnapshot(doc(db, 'operations', id), { includeMetadataChanges: true },
  (snap) => apply(snap.exists() ? fromDoc(snap) : null), fail);

const historyToDoc = (h) => ({ ...h, at: ts(h.at), before: { ...h.before, at: ts(h.before.at) } });
const meta = (reason) => ({ reason, by: state.user.uid, byName: state.profile.displayName, at: Date.now() });

/** `at` is null when the time was not changed. Throws if the input is incomplete. */
export function editOp(op, input, at, reason) {
  const time = at === null ? {} : { at, businessDate: businessDate(at, state.settings.dayStartHour) };
  const next = editOperation(op, { ...input, ...time }, meta(reason));
  const changes = Object.fromEntries(EDITABLE.map((k) => [k, next[k] ?? null]));
  changes.at = ts(next.at);
  send(updateDoc(doc(db, 'operations', op.id), { ...changes, history: arrayUnion(historyToDoc(next.history.at(-1))) }));
}
export function cancelOp(op, reason) {
  const next = cancelOperation(op, meta(reason));
  send(updateDoc(doc(db, 'operations', op.id), { status: 'cancelled', history: arrayUnion(historyToDoc(next.history.at(-1))) }));
}

// ---------- search and reports ----------
const rangeOf = (f) => [where('businessDate', '>=', f.from), where('businessDate', '<=', f.to)];
const filtersOf = (f) => [
  ...(f.user ? [where('createdBy', '==', f.user)] : []),
  ...(f.type ? [where('type', '==', f.type)] : []),
  ...(f.account ? [where('accountIds', 'array-contains', f.account)] : []),
];

export async function opsPage(filters, cursor) {
  const parts = [...filtersOf(filters), ...rangeOf(filters), orderBy('businessDate', 'desc'), orderBy('at', 'desc')];
  if (cursor) parts.push(startAfter(cursor));
  const snap = await getDocs(query(collection(db, 'operations'), ...parts, limit(40)));
  return { ops: docs(snap), cursor: snap.size === 40 ? snap.docs.at(-1) : null };
}

/** Server-side count and sums of the active operations that match; needs internet. */
async function totalsFor(parts) {
  const snap = await getAggregateFromServer(
    query(collection(db, 'operations'), where('status', '==', 'active'), ...parts),
    { n: count(), amount: sum('amount'), commission: sum('commission'), profit: sum('profit') });
  return snap.data();
}
export const filteredTotals = (f) => totalsFor([...filtersOf(f), ...rangeOf(f)]);

export async function report(range) {
  const totalOf = (...eq) => totalsFor([...eq.map(([k, v]) => where(k, '==', v)), ...rangeOf(range)]);
  const services = [...new Set(state.accounts.filter((a) => a.kind !== 'drawer').map((a) => a.service))];
  const [all, sales, unknown, topups, expenses, moneyIn, moneyOut, customer, differences] = await Promise.all([
    totalOf(),
    totalOf(['type', 'sale']),
    totalOf(['type', 'sale'], ['profitUnknown', true]),
    totalOf(['type', 'topup']),
    totalOf(['type', 'expense']),
    totalOf(['type', 'person'], ['direction', 'in']),
    totalOf(['type', 'person'], ['direction', 'out']),
    Promise.all(services.map(async (service) => ({
      service,
      send: await totalOf(['type', 'send'], ['service', service]),
      receive: await totalOf(['type', 'receive'], ['service', service]),
    }))),
    netDifferences(range),
  ]);
  return { all, sales, unknown, topups, expenses, moneyIn, moneyOut, customer, differences };
}

export async function peopleMoney(range, cursor) {
  const parts = [where('status', '==', 'active'), where('type', '==', 'person'), ...rangeOf(range), orderBy('businessDate', 'desc')];
  if (cursor) parts.push(startAfter(cursor));
  const snap = await getDocs(query(collection(db, 'operations'), ...parts, limit(30)));
  return { ops: docs(snap), cursor: snap.size === 30 ? snap.docs.at(-1) : null };
}

/**
 * The sum of an account's count differences in a period equals
 * (last count - count before the period) - movements between the two,
 * so it needs two counts and two server sums, never the operations themselves.
 */
async function netDifferences(range) {
  const hour = state.settings.dayStartHour;
  const [fy, fm, fd] = range.from.split('-').map(Number);
  const [ty, tm, td] = range.to.split('-').map(Number);
  const start = cairoToEpoch(fy, fm, fd, hour);
  const end = cairoToEpoch(ty, tm, td + 1, hour);
  const counts = collection(db, 'counts');
  const one = async (...parts) => docs(await getDocs(query(counts, ...parts, limit(1))))[0];
  const rows = await Promise.all(state.accounts.map(async ({ id }) => {
    const mine = where('accountIds', 'array-contains', id);
    const last = await one(mine, where('at', '<', ts(end)), orderBy('at', 'desc'));
    if (!last || last.at < start) return null;
    // With no earlier count, the first count inside the period is the opening balance.
    const base = await one(mine, where('at', '<', ts(start)), orderBy('at', 'desc'))
      ?? await one(mine, where('at', '>=', ts(start)), orderBy('at'));
    if (!base || base.id === last.id) return null;
    const moved = async (side, delta) => (await getAggregateFromServer(query(collection(db, 'operations'),
      where('status', '==', 'active'), where(side, '==', id), where('at', '>', ts(base.at)), where('at', '<=', ts(last.at))),
    { total: sum(delta) })).data().total;
    const net = last.entries[id] - base.entries[id] - await moved('a1', 'd1') - await moved('a2', 'd2');
    return { id, net };
  }));
  return rows.filter(Boolean);
}

// ---------- settings (admins) ----------
export const saveAccount = (id, account) => send(setDoc(doc(db, 'accounts', id), account));
export const saveSettings = (settings) => send(setDoc(doc(db, 'settings', 'entry'), settings));
export const setUser = (uid, changes) => send(updateDoc(doc(db, 'users', uid), changes));

/** A second app instance creates the login, so the admin stays signed in. */
export async function addUser({ username, displayName, role, password }) {
  const second = initializeApp(firebaseConfig, 'second-' + Date.now());
  const secondAuth = initializeAuth(second, { persistence: inMemoryPersistence });
  if (useEmulator) connectAuthEmulator(secondAuth, 'http://127.0.0.1:9099', { disableWarnings: true });
  try {
    const { user } = await createUserWithEmailAndPassword(
      secondAuth, `${username}@${firebaseConfig.projectId}.firebaseapp.com`, password);
    try {
      await setDoc(doc(db, 'users', user.uid), {
        username, displayName, role, active: true, mustChangePassword: true,
        createdBy: state.user.uid, createdAt: Timestamp.now(),
      });
    } catch (e) {
      await deleteUser(user);
      throw e;
    }
  } finally {
    await deleteApp(second);
  }
}

// ---------- session ----------
export const login = (username, password) => signInWithEmailAndPassword(
  auth, `${username.trim().toLowerCase()}@${firebaseConfig.projectId}.firebaseapp.com`, password);

export async function logout() {
  const synced = await Promise.race([
    waitForPendingWrites(db).then(() => true),
    new Promise((r) => setTimeout(() => r(false), 4000)),
  ]);
  if (!synced) return false;
  stopProfile?.();
  stopListening();
  await signOut(auth);
  await terminate(db);
  await clearIndexedDbPersistence(db).catch((e) => console.warn(e));
  location.hash = '';
  location.reload();
  return true;
}

export async function changePassword(current, next) {
  const user = auth.currentUser;
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, current));
  await updatePassword(user, next);
  if (state.profile.mustChangePassword) {
    await updateDoc(doc(db, 'users', user.uid), { mustChangePassword: false });
  }
}
