import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseAmount, formatAmount, signed, buildOperation, editOperation, cancelOperation,
  balances, countDifferences, totals, businessDate, cairoToEpoch, suggestedCommission,
} from '../js/money.js';

const E = (n) => Math.round(n * 100);
const at = (d, h, m = 0) => cairoToEpoch(2026, 12, d, h, m);
const op = (input, time = at(10, 12)) => ({ ...buildOperation(input), at: time, status: 'active', history: [] });
const moves = (o) => Object.fromEntries([[o.a1, o.d1], ...(o.a2 ? [[o.a2, o.d2]] : [])]);
const count = (time, entries) => ({ at: time, entries: Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, E(v)])) });
const send = (amount, commission, extra = {}) => ({ type: 'send', accountId: 'vf', amount: E(amount), commission: E(commission), commissionMode: 'top', ...extra });

test('parses Arabic and English digits into piastres', () => {
  assert.equal(parseAmount('1000'), 100000);
  assert.equal(parseAmount('١٠٠٠'), 100000);
  assert.equal(parseAmount('۵۰'), 5000);
  assert.equal(parseAmount('1,010.5'), 101050);
  assert.equal(parseAmount('١٢٫٢٥'), 1225);
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount('abc'), null);
  assert.equal(parseAmount('1.234'), null);
  assert.equal(parseAmount('-5'), null);
});

test('formats amounts with a sign', () => {
  assert.equal(formatAmount(101000), '1,010');
  assert.equal(formatAmount(101050), '1,010.50');
  assert.equal(signed(101000), '+1,010');
  assert.equal(signed(-100000), '-1,000');
});

test('send, commission on top', () => {
  const o = op(send(1000, 10));
  assert.deepEqual(moves(o), { drawer: E(1010), vf: E(-1000) });
  assert.equal(o.profit, E(10));
});

test('send, commission taken from the amount', () => {
  const o = op(send(1000, 10, { commissionMode: 'taken' }));
  assert.deepEqual(moves(o), { drawer: E(1000), vf: E(-990) });
  assert.equal(o.profit, E(10));
});

test('receive, commission on top', () => {
  const o = op(send(500, 5, { type: 'receive' }));
  assert.deepEqual(moves(o), { vf: E(505), drawer: E(-500) });
  assert.equal(o.profit, E(5));
});

test('receive, commission taken from the amount', () => {
  const o = op(send(500, 5, { type: 'receive', commissionMode: 'taken' }));
  assert.deepEqual(moves(o), { vf: E(500), drawer: E(-495) });
  assert.equal(o.profit, E(5));
});

test('provider fee and provider commission', () => {
  const o = op(send(1000, 10, { providerFee: E(3), providerCommission: E(1) }));
  assert.deepEqual(moves(o), { drawer: E(1010), vf: E(-1002) });
  assert.equal(o.profit, E(8));
});

test('mobile credit top-up', () => {
  const o = op({ type: 'topup', accountId: 'fawry', amount: E(55), cost: E(50) });
  assert.deepEqual(moves(o), { drawer: E(55), fawry: E(-50) });
  assert.equal(o.profit, E(5));
});

test('sale and repair', () => {
  const o = op({ type: 'sale', kind: 'repair', accountId: 'drawer', amount: E(350), cost: E(200) });
  assert.deepEqual(moves(o), { drawer: E(350) });
  assert.equal(o.profit, E(150));
});

test('sale with no cost counts revenue but not profit', () => {
  const o = op({ type: 'sale', kind: 'sale', accountId: 'drawer', amount: E(150) });
  assert.equal(o.profit, 0);
  assert.equal(o.profitUnknown, true);
  const t = totals([o]);
  assert.equal(t.profit, 0);
  assert.equal(t.unknownCount, 1);
  assert.equal(t.unknownRevenue, E(150));
});

test('purchase, expense, person money and transfer', () => {
  const buy = op({ type: 'purchase', accountId: 'drawer', amount: E(500), description: 'سماعات' });
  assert.deepEqual([moves(buy), buy.profit], [{ drawer: E(-500) }, 0]);
  const exp = op({ type: 'expense', accountId: 'drawer', amount: E(40), description: 'شاي' });
  assert.deepEqual([moves(exp), exp.profit], [{ drawer: E(-40) }, E(-40)]);
  const took = op({ type: 'person', direction: 'out', accountId: 'drawer', amount: E(200), person: 'أحمد' });
  assert.deepEqual([moves(took), took.profit], [{ drawer: E(-200) }, 0]);
  const added = op({ type: 'person', direction: 'in', accountId: 'vf', amount: E(100), person: 'أحمد' });
  assert.deepEqual([moves(added), added.profit], [{ vf: E(100) }, 0]);
  const move = op({ type: 'transfer', accountId: 'drawer', toAccountId: 'fawry', amount: E(1000), fee: E(7) });
  assert.deepEqual([moves(move), move.profit], [{ drawer: E(-1007), fawry: E(1000) }, E(-7)]);
});

test('rejects incomplete or impossible input', () => {
  assert.throws(() => buildOperation(send(0, 0)), /المبلغ/);
  assert.throws(() => buildOperation(send(10, 20, { commissionMode: 'taken' })), /العمولة/);
  assert.throws(() => buildOperation(send(10, 0, { accountId: 'drawer' })), /المحفظة/);
  assert.throws(() => buildOperation({ type: 'expense', accountId: 'drawer', amount: 100 }), /الوصف/);
  assert.throws(() => buildOperation({ type: 'person', direction: 'out', accountId: 'drawer', amount: 100 }), /الشخص/);
  assert.throws(() => buildOperation({ type: 'transfer', accountId: 'vf', toAccountId: 'vf', amount: 100 }), /مختلف/);
  assert.throws(() => buildOperation({ type: 'topup', accountId: 'fawry', amount: 100 }), /التكلفة/);
});

test('editing keeps old values and recalculates', () => {
  const o = op(send(1000, 10));
  const e = editOperation(o, send(900, 9), { reason: 'مبلغ غلط', by: 'u1', byName: 'أحمد', at: at(10, 13) });
  assert.deepEqual(moves(e), { drawer: E(909), vf: E(-900) });
  assert.equal(e.history.length, 1);
  assert.equal(e.history[0].before.amount, E(1000));
  assert.equal(e.history[0].before.d1, E(1010));
  assert.equal(e.at, o.at);
  assert.throws(() => editOperation(o, send(900, 9), { reason: ' ', by: 'u1', byName: 'أ', at: 1 }), /السبب/);
});

test('cancelled operations do not affect totals or balances', () => {
  const o = op(send(1000, 10));
  const c = cancelOperation(o, { reason: 'اتلغت', by: 'u1', byName: 'أحمد', at: at(10, 13) });
  assert.equal(c.status, 'cancelled');
  assert.equal(c.history[0].action, 'cancel');
  assert.equal(totals([c]).profit, 0);
  const b = balances(['drawer'], [count(at(9, 23), { drawer: 100 })], [c]);
  assert.equal(b.drawer.balance, E(100));
  assert.throws(() => cancelOperation(c, { reason: 'x', by: 'u1', byName: 'أ', at: 1 }));
});

test('partial counts restart only the counted accounts', () => {
  const counts = [count(at(9, 23), { drawer: 1000, vf: 2000 }), count(at(10, 14), { drawer: 1500 })];
  const ops = [op(send(100, 0), at(10, 12)), op(send(200, 0), at(10, 15))];
  const b = balances(['drawer', 'vf', 'new'], counts, ops);
  assert.equal(b.drawer.balance, E(1700));
  assert.equal(b.vf.balance, E(1700));
  assert.equal(b.new.hasCount, false);
});

test('a forgotten operation added before a count updates its difference', () => {
  const counts = [count(at(9, 23), { drawer: 1000, vf: 1000 }), count(at(10, 23), { drawer: 1100, vf: 900 })];
  assert.equal(countDifferences(counts, [])[1].rows.drawer.diff, E(100));
  const fixed = countDifferences(counts, [op(send(100, 0), at(10, 11))])[1].rows;
  assert.equal(fixed.drawer.diff, 0);
  assert.equal(fixed.vf.diff, 0);
});

test('the first count is an opening balance with no difference', () => {
  const [first] = countDifferences([count(at(9, 23), { drawer: 1000 })], []);
  assert.equal(first.rows.drawer.expected, null);
  assert.equal(first.rows.drawer.diff, null);
});

test('work after midnight belongs to the previous day', () => {
  assert.equal(businessDate(at(10, 2), 5), '2026-12-09');
  assert.equal(businessDate(at(10, 4, 59), 5), '2026-12-09');
  assert.equal(businessDate(at(10, 5), 5), '2026-12-10');
  assert.equal(businessDate(cairoToEpoch(2027, 1, 1, 1, 0), 5), '2026-12-31');
  // Summer time is UTC+3 in Cairo, winter UTC+2.
  assert.equal(new Date(cairoToEpoch(2026, 7, 1, 12, 0)).toISOString(), '2026-07-01T09:00:00.000Z');
  assert.equal(new Date(at(10, 12)).toISOString(), '2026-12-10T10:00:00.000Z');
});

test('suggested commission', () => {
  assert.equal(suggestedCommission(undefined, E(100)), null);
  assert.equal(suggestedCommission({ mode: 'fixed', value: E(10) }, E(100)), E(10));
  assert.equal(suggestedCommission({ mode: 'percent', value: 1, min: E(5) }, E(1000)), E(10));
  assert.equal(suggestedCommission({ mode: 'percent', value: 1, min: E(5) }, E(100)), E(5));
});

test("yesterday's demo figures", () => {
  const ops = [
    send(1000, 10),
    send(500, 5, { type: 'receive', commissionMode: 'taken' }),
    send(2000, 20, { accountId: 'insta' }),
    { type: 'topup', accountId: 'fawry', amount: E(55), cost: E(50) },
    send(300, 5, { accountId: 'aman' }),
    { type: 'sale', kind: 'sale', accountId: 'drawer', amount: E(150), cost: E(90) },
    { type: 'sale', kind: 'repair', accountId: 'drawer', amount: E(350), cost: E(200) },
    { type: 'expense', accountId: 'drawer', amount: E(40), description: 'مصاريف' },
    { type: 'person', direction: 'out', accountId: 'drawer', amount: E(200), person: 'أحمد' },
    { type: 'transfer', accountId: 'drawer', toAccountId: 'fawry', amount: E(1000) },
  ].map((input, i) => op(input, at(30, 11 + i)));
  const ids = ['drawer', 'vf', 'insta', 'aman', 'fawry'];
  const opening = count(at(29, 23), { drawer: 5000, vf: 8000, insta: 6000, aman: 3000, fawry: 4000 });
  const b = balances(ids, [opening], ops);
  assert.deepEqual(ids.map((i) => b[i].balance), [7155, 7500, 4000, 2700, 4950].map(E));
  assert.equal(ids.reduce((s, i) => s + b[i].balance, 0), E(26305));
  assert.equal(totals(ops).profit, E(215));
  const closing = count(at(30, 23), { drawer: 7105, vf: 7500, insta: 4000, aman: 2700, fawry: 4950 });
  const rows = countDifferences([opening, closing], ops)[1].rows;
  assert.deepEqual(ids.map((i) => rows[i].diff), [-50, 0, 0, 0, 0].map(E));
});
