// Pure money calculations. All amounts are integer piastres. No DOM, no Firebase.

export const TYPES = ['send', 'receive', 'topup', 'sale', 'purchase', 'expense', 'person', 'transfer'];
export const DRAWER = 'drawer';
export const ZONE = 'Africa/Cairo';

// Fields of an operation that an edit may change (and that history keeps).
export const EDITABLE = ['type', 'service', 'kind', 'direction', 'amount', 'commission', 'commissionMode',
  'providerFee', 'providerCommission', 'cost', 'fee', 'person', 'description', 'phone', 'note',
  'a1', 'd1', 'a2', 'd2', 'accountIds', 'profit', 'profitUnknown', 'at', 'businessDate'];

export function toEnglishDigits(text) {
  return String(text ?? '')
    .replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 0x0660)
    .replace(/[۰-۹]/g, (c) => c.charCodeAt(0) - 0x06f0)
    .replace(/٫/g, '.')
    .replace(/[,٬\s]/g, '');
}

export function parseAmount(text) {
  const s = toEnglishDigits(text);
  const m = /^(\d{1,9})(?:\.(\d{0,2}))?$/.exec(s);
  return m ? Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0')) : null;
}

export function formatAmount(piastres) {
  const abs = Math.abs(piastres);
  const whole = Math.floor(abs / 100).toLocaleString('en-US');
  const frac = abs % 100 ? '.' + String(abs % 100).padStart(2, '0') : '';
  return (piastres < 0 ? '-' : '') + whole + frac;
}

export const signed = (p) => (p > 0 ? '+' : '') + formatAmount(p);

class InputError extends Error {}
const need = (ok, message) => { if (!ok) throw new InputError(message); };
const money = (v) => Number.isSafeInteger(v) && v >= 0;
const text = (v, max = 300) => String(v ?? '').trim().slice(0, max);

/** Turns form input into the calculated fields of one operation. */
export function buildOperation(input) {
  const { type, accountId, toAccountId } = input;
  need(TYPES.includes(type), 'نوع العملية مش معروف');
  const amount = input.amount;
  need(money(amount) && amount > 0, 'اكتب المبلغ');
  need(accountId, 'اختار الحساب');

  const op = {
    type, service: text(input.service, 40), kind: null, direction: null,
    amount, commission: 0, commissionMode: null, providerFee: 0, providerCommission: 0,
    cost: null, fee: 0, person: '', description: text(input.description),
    phone: text(input.phone, 30), note: text(input.note),
    a1: accountId, d1: 0, a2: null, d2: 0, profit: 0, profitUnknown: false,
  };
  const optional = (name) => {
    const v = input[name] ?? 0;
    need(money(v), 'المبلغ غير صحيح');
    return v;
  };

  if (type === 'send' || type === 'receive') {
    need(accountId !== DRAWER, 'اختار المحفظة أو المكنة');
    const commission = optional('commission');
    const mode = input.commissionMode === 'taken' ? 'taken' : 'top';
    need(mode === 'top' || commission <= amount, 'العمولة أكبر من المبلغ');
    Object.assign(op, {
      commission, commissionMode: mode,
      providerFee: optional('providerFee'), providerCommission: optional('providerCommission'),
      a1: DRAWER, a2: accountId,
    });
    const gross = mode === 'top' ? amount + commission : amount;
    const net = mode === 'top' ? amount : amount - commission;
    op.d1 = type === 'send' ? gross : -net;
    op.d2 = (type === 'send' ? -net : gross) - op.providerFee + op.providerCommission;
    op.profit = commission + op.providerCommission - op.providerFee;
  } else if (type === 'topup') {
    need(accountId !== DRAWER, 'اختار المكنة أو المحفظة');
    need(money(input.cost), 'اكتب التكلفة');
    Object.assign(op, { cost: input.cost, a1: DRAWER, d1: amount, a2: accountId, d2: -input.cost, profit: amount - input.cost });
  } else if (type === 'sale') {
    const cost = input.cost ?? null;
    need(cost === null || money(cost), 'التكلفة غير صحيحة');
    Object.assign(op, {
      kind: input.kind === 'repair' ? 'repair' : 'sale', cost, d1: amount,
      profit: cost === null ? 0 : amount - cost, profitUnknown: cost === null,
    });
  } else if (type === 'purchase') {
    op.d1 = -amount;
  } else if (type === 'expense') {
    need(op.description, 'اكتب الوصف');
    Object.assign(op, { d1: -amount, profit: -amount });
  } else if (type === 'person') {
    const person = text(input.person, 60);
    need(person, 'اكتب اسم الشخص');
    need(input.direction === 'in' || input.direction === 'out', 'اختار أخد ولا حط');
    Object.assign(op, { person, direction: input.direction, d1: input.direction === 'in' ? amount : -amount });
  } else {
    need(toAccountId && toAccountId !== accountId, 'اختار حساب مختلف');
    const fee = optional('fee');
    Object.assign(op, { fee, d1: -(amount + fee), a2: toAccountId, d2: amount, profit: fee ? -fee : 0 });
  }
  op.accountIds = op.a2 ? [op.a1, op.a2] : [op.a1];
  return op;
}

const snapshot = (op) => Object.fromEntries(EDITABLE.map((k) => [k, op[k] ?? null]));

function withHistory(op, action, changes, { reason, by, byName, at }) {
  need(op.status !== 'cancelled', 'العملية ملغية');
  need(text(reason), 'اكتب السبب');
  const entry = { action, reason: text(reason), by, byName, at, before: snapshot(op) };
  return { ...op, ...changes, history: [...(op.history || []), entry] };
}

export function editOperation(op, input, meta) {
  const next = buildOperation(input);
  if (input.at !== undefined) next.at = input.at;
  if (input.businessDate !== undefined) next.businessDate = input.businessDate;
  return withHistory(op, 'edit', next, meta);
}

export const cancelOperation = (op, meta) => withHistory(op, 'cancel', { status: 'cancelled' }, meta);

const live = (ops) => ops.filter((o) => o.status !== 'cancelled');

/** How much one operation changes one account. */
export const deltaFor = (op, accountId) =>
  (op.a1 === accountId ? op.d1 : 0) + (op.a2 === accountId ? op.d2 : 0);

const movement = (ops, accountId, after, upTo = Infinity) => live(ops)
  .filter((o) => o.at > after && o.at <= upTo)
  .reduce((sum, o) => sum + deltaFor(o, accountId), 0);

export function latestCount(counts, accountId) {
  return counts.reduce((best, c) =>
    accountId in c.entries && (!best || c.at > best.at) ? c : best, null);
}

/** balance = last count + operations after it. */
export function balances(accountIds, counts, ops) {
  return Object.fromEntries(accountIds.map((id) => {
    const last = latestCount(counts, id);
    const after = last ? last.at : -Infinity;
    const base = last ? last.entries[id] : 0;
    return [id, { balance: base + movement(ops, id, after), countedAt: last?.at ?? null, hasCount: !!last }];
  }));
}

/**
 * Expected, actual and difference for every counted account, oldest count first.
 * An account's first count in `counts` has expected = diff = null.
 */
export function countDifferences(counts, ops) {
  const previous = {};
  return [...counts].sort((a, b) => a.at - b.at).map((count) => {
    const rows = {};
    for (const [id, actual] of Object.entries(count.entries)) {
      const prev = previous[id];
      const expected = prev ? prev.actual + movement(ops, id, prev.at, count.at) : null;
      rows[id] = { expected, actual, diff: expected === null ? null : actual - expected };
      previous[id] = { at: count.at, actual };
    }
    return { ...count, rows };
  });
}

export function totals(ops) {
  const t = { profit: 0, unknownCount: 0, unknownRevenue: 0 };
  for (const o of live(ops)) {
    t.profit += o.profit;
    if (o.profitUnknown) { t.unknownCount++; t.unknownRevenue += o.amount; }
  }
  return t;
}

/** `setting`: {mode: 'fixed', value} in piastres, or {mode: 'percent', value: percent, min: piastres}. */
export function suggestedCommission(setting, amount) {
  if (!setting || !amount) return null;
  if (setting.mode === 'fixed') return setting.value;
  return Math.max(Math.round(amount * setting.value / 100), setting.min || 0);
}

const cairo = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit',
  day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

export function cairoParts(ms) {
  const p = Object.fromEntries(cairo.formatToParts(ms).map((x) => [x.type, Number(x.value)]));
  return { year: p.year, month: p.month, day: p.day, hour: p.hour, minute: p.minute, second: p.second };
}

export function cairoToEpoch(year, month, day, hour = 0, minute = 0) {
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const offset = (t) => {
    const p = cairoParts(t);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t;
  };
  return wall - offset(wall - offset(wall));
}

export const isoDate = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);

/** Work before the day-start hour belongs to the previous day. */
export function businessDate(ms, dayStartHour = 5) {
  const p = cairoParts(ms);
  return isoDate(p.year, p.month, p.hour < dayStartHour ? p.day - 1 : p.day);
}

/** The instant the business day containing `ms` began. */
export function businessDayStart(ms, dayStartHour = 5) {
  const [y, m, d] = businessDate(ms, dayStartHour).split('-').map(Number);
  return cairoToEpoch(y, m, d, dayStartHour);
}
