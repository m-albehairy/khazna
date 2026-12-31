// Needs the Firestore emulator: npm run test:rules
import test, { before, after } from 'node:test';
import fs from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import {
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, orderBy, Timestamp, arrayUnion,
} from 'firebase/firestore';
import { buildOperation, editOperation, cancelOperation, businessDate, EDITABLE } from '../js/money.js';

let env;
const now = Date.now();
const ts = (t) => Timestamp.fromMillis(t);
const db = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
const NAMES = { boss: 'أحمد', boss2: 'أدمن', emp: 'رضا', emp2: 'عمر', off: 'متوقف' };

const input = { type: 'send', service: 'vodafone', accountId: 'vf', amount: 100000, commission: 1000, commissionMode: 'top' };
const opDoc = (uid, extra = {}, time = now) => ({
  ...buildOperation(input), at: ts(time), businessDate: businessDate(time), createdBy: uid,
  createdByName: NAMES[uid], createdAt: ts(time), status: 'active', history: [], ...extra,
});
const countDoc = (uid, extra = {}) => ({
  entries: { drawer: 500 }, accountIds: ['drawer'], note: '', at: ts(now), businessDate: businessDate(now),
  createdBy: uid, createdByName: NAMES[uid], createdAt: ts(now), ...extra,
});
const user = (role, name, active = true) => ({ username: name === NAMES.boss ? 'ahmed' : 'user', displayName: name, role, active, mustChangePassword: true, createdBy: 'boss' });

/** The write an admin's app makes when editing or cancelling. */
function change(stored, uid, action, patch = {}) {
  const op = { ...stored, at: stored.at.toMillis() };
  const meta = { reason: 'سبب', by: uid, byName: NAMES[uid], at: now };
  const next = action === 'cancel' ? cancelOperation(op, meta) : editOperation(op, { ...input, ...patch }, meta);
  const entry = next.history.at(-1);
  const history = arrayUnion({ ...entry, at: ts(entry.at), before: { ...entry.before, at: ts(entry.before.at) } });
  if (action === 'cancel') return { status: 'cancelled', history };
  return { ...Object.fromEntries(EDITABLE.map((k) => [k, next[k] ?? null])), at: ts(next.at), history };
}

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-khazna-rules',
    firestore: { rules: fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, 'users/boss'), user('admin', NAMES.boss));
    await setDoc(doc(d, 'users/boss2'), user('admin', NAMES.boss2));
    await setDoc(doc(d, 'users/emp'), user('employee', NAMES.emp));
    await setDoc(doc(d, 'users/emp2'), user('employee', NAMES.emp2));
    await setDoc(doc(d, 'users/off'), user('admin', NAMES.off, false));
    await setDoc(doc(d, 'accounts/drawer'), { name: 'الدرج', kind: 'drawer', service: 'drawer', active: true, order: 0 });
    await setDoc(doc(d, 'accounts/vf'), { name: 'فودافون', kind: 'vodafone', service: 'vodafone', active: true, order: 1 });
    await setDoc(doc(d, 'settings/entry'), { readyAmounts: [5000], dayStartHour: 5, commissions: {} });
    await setDoc(doc(d, 'operations/mine'), opDoc('emp'));
    await setDoc(doc(d, 'operations/theirs'), opDoc('emp2'));
    await setDoc(doc(d, 'operations/old'), opDoc('emp', {}, now - 3 * 86400000));
    await setDoc(doc(d, 'counts/c1'), countDoc('boss'));
    await setDoc(doc(d, 'mistakes/m1'), { opId: 'mine', note: 'x', summary: '', status: 'open', createdBy: 'emp', createdByName: NAMES.emp, createdAt: ts(now) });
  });
});
after(() => env.cleanup());

const PATHS = ['users/boss', 'accounts/drawer', 'settings/entry', 'operations/mine', 'counts/c1', 'mistakes/m1'];

for (const [who, uid] of [['signed-out visitor', null], ['account with no users document', 'stranger'], ['disabled user', 'off']]) {
  test(`${who} is denied everything`, async () => {
    const d = db(uid);
    for (const path of PATHS) await assertFails(getDoc(doc(d, path)));
    for (const name of ['users', 'accounts', 'operations', 'counts', 'mistakes']) await assertFails(getDocs(collection(d, name)));
    await assertFails(setDoc(doc(d, 'operations/new'), opDoc(uid ?? 'x', { createdByName: 'x' })));
    await assertFails(setDoc(doc(d, 'counts/new'), countDoc(uid ?? 'x', { createdByName: 'x' })));
  });
}

test('employee reads only their own recent operations', async () => {
  const d = db('emp');
  const ops = collection(d, 'operations');
  const since = ts(now - 20 * 3600000);
  await assertSucceeds(getDoc(doc(d, 'operations/mine')));
  await assertSucceeds(getDocs(query(ops, where('createdBy', '==', 'emp'), where('createdAt', '>=', since), orderBy('createdAt', 'desc'))));
  await assertFails(getDoc(doc(d, 'operations/theirs')));
  await assertFails(getDoc(doc(d, 'operations/old')));
  await assertFails(getDocs(ops));
  await assertFails(getDocs(query(ops, where('createdBy', '==', 'emp2'), where('createdAt', '>=', since))));
  await assertFails(getDocs(query(ops, where('createdBy', '==', 'emp'))));
  await assertFails(getDocs(query(ops, where('businessDate', '==', businessDate(now)))));
});

test('employee cannot read counts, reports data, notes or users', async () => {
  const d = db('emp');
  for (const name of ['counts', 'mistakes', 'users']) await assertFails(getDocs(collection(d, name)));
  await assertFails(getDoc(doc(d, 'counts/c1')));
  await assertFails(getDoc(doc(d, 'users/boss')));
  await assertFails(getDocs(query(collection(d, 'operations'), where('status', '==', 'active'))));
  await assertSucceeds(getDoc(doc(d, 'users/emp')));
  await assertSucceeds(getDocs(collection(d, 'accounts')));
  await assertSucceeds(getDoc(doc(d, 'settings/entry')));
});

test('employee records, but cannot change, delete or manage anything', async () => {
  const d = db('emp');
  await assertSucceeds(setDoc(doc(d, 'operations/e1'), opDoc('emp')));
  await assertSucceeds(setDoc(doc(d, 'counts/e1'), countDoc('emp')));
  await assertFails(setDoc(doc(d, 'operations/e1'), opDoc('emp', { note: 'again' })));
  await assertFails(updateDoc(doc(d, 'operations/mine'), change(opDoc('emp'), 'emp', 'edit', { amount: 5000 })));
  await assertFails(updateDoc(doc(d, 'operations/mine'), change(opDoc('emp'), 'emp', 'cancel')));
  await assertFails(deleteDoc(doc(d, 'operations/mine')));
  await assertFails(deleteDoc(doc(d, 'counts/c1')));
  await assertFails(updateDoc(doc(d, 'users/emp'), { role: 'admin' }));
  await assertFails(updateDoc(doc(d, 'users/emp'), { mustChangePassword: false, role: 'admin' }));
  await assertFails(setDoc(doc(d, 'users/another'), user('admin', 'x')));
  await assertFails(updateDoc(doc(d, 'accounts/vf'), { name: 'x' }));
  await assertFails(setDoc(doc(d, 'settings/entry'), { readyAmounts: [], dayStartHour: 5, commissions: {} }));
  await assertFails(updateDoc(doc(d, 'mistakes/m1'), { status: 'closed' }));
  await assertSucceeds(updateDoc(doc(d, 'users/emp'), { mustChangePassword: false }));
  await assertFails(updateDoc(doc(d, 'users/emp'), { mustChangePassword: true }));
});

test('fields, types and arithmetic are checked', async () => {
  const d = db('emp');
  const bad = [
    { createdBy: 'emp2' }, { createdByName: 'أحمد' }, { d1: 1 }, { profit: 99999 }, { amount: 10.5 }, { amount: -100 },
    { extra: true }, { a2: 'nothing', accountIds: ['drawer', 'nothing'] }, { status: 'cancelled' },
    { businessDate: '2001-01-01' }, { at: ts(now + 86400000) },
  ];
  for (const [i, extra] of bad.entries()) await assertFails(setDoc(doc(d, `operations/bad${i}`), opDoc('emp', extra)));
  await assertFails(setDoc(doc(d, 'counts/bad'), countDoc('emp', { entries: { drawer: 'x' } })));
  await assertFails(setDoc(doc(d, 'counts/bad2'), countDoc('emp', { entries: { drawer: 1, vf: 1 } })));
});

test('a mistake note is only for your own operation', async () => {
  const d = db('emp');
  const note = (opId) => ({ opId, note: 'غلط', summary: '', status: 'open', createdBy: 'emp', createdByName: NAMES.emp, createdAt: ts(now) });
  await assertSucceeds(setDoc(doc(d, 'mistakes/ok'), note('mine')));
  await assertFails(setDoc(doc(d, 'mistakes/no'), note('theirs')));
});

test('admin edits and cancels only by adding to history, and never deletes', async () => {
  const d = db('boss');
  const ref = doc(d, 'operations/theirs');
  const stored = opDoc('emp2');
  await assertFails(updateDoc(ref, { note: 'silent' }));
  await assertFails(updateDoc(ref, { status: 'cancelled' }));
  const forged = change(stored, 'boss', 'edit', { amount: 5000 });
  await assertFails(updateDoc(ref, { ...forged, createdBy: 'boss' }));
  await assertSucceeds(updateDoc(ref, forged));
  const current = (await getDoc(ref)).data();
  await assertFails(updateDoc(ref, { history: [] }));
  await assertSucceeds(updateDoc(ref, change(current, 'boss', 'cancel')));
  await assertFails(updateDoc(ref, { status: 'active' }));
  await assertFails(deleteDoc(ref));
  await assertFails(deleteDoc(doc(d, 'counts/c1')));
  await assertFails(deleteDoc(doc(d, 'users/emp')));
});

test('admins manage others but not their own role or status', async () => {
  const d = db('boss');
  await assertSucceeds(updateDoc(doc(d, 'users/emp2'), { active: false }));
  await assertSucceeds(updateDoc(doc(d, 'users/boss2'), { role: 'employee' }));
  await assertFails(updateDoc(doc(d, 'users/boss'), { role: 'employee' }));
  await assertFails(updateDoc(doc(d, 'users/boss'), { active: false }));
  // The disabled user is locked out at once, with the same login.
  await assertFails(getDocs(collection(db('emp2'), 'accounts')));
  await assertFails(setDoc(doc(db('emp2'), 'operations/late'), opDoc('emp2')));
});
