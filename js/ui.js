import { signed, formatAmount } from './money.js';
import { accountName } from './data.js';

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const amountHtml = (p) => `<bdi dir="ltr">${formatAmount(p)}</bdi>`;
export const deltaHtml = (p) =>
  `<bdi dir="ltr" class="${p > 0 ? 'in' : p < 0 ? 'out' : ''}">${signed(p)}</bdi>`;

/** "الدرج +1,010، فودافون كاش -1,000" */
export const movementsHtml = (op) => [[op.a1, op.d1], [op.a2, op.d2]]
  .filter(([id]) => id)
  .map(([id, d]) => `${esc(accountName(id))} ${deltaHtml(d)}`)
  .join('، ');

export function opTitle(op) {
  const a1 = accountName(op.a1);
  const a2 = op.a2 ? accountName(op.a2) : '';
  return {
    send: `إرسال ${a2}`, receive: `استقبال ${a2}`, topup: `شحن رصيد من ${a2}`,
    sale: op.kind === 'repair' ? 'صيانة' : 'بيع', purchase: 'شراء بضاعة', expense: 'مصروف',
    person: `${op.person} ${op.direction === 'in' ? 'حط فلوس' : 'أخد فلوس'}`,
    transfer: `تحويل من ${a1} إلى ${a2}`,
  }[op.type];
}

const clock = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', weekday: 'short', day: 'numeric', month: 'numeric' });
export const timeText = (t) => clock.format(t);
export const dayText = (t) => day.format(t);

export function opHtml(op, { withDay = false, report = false, link = false } = {}) {
  const tags = [
    op.status === 'cancelled' && '<span class="tag bad">ملغية</span>',
    op.history?.some((h) => h.action === 'edit') && '<span class="tag">معدّلة</span>',
    op.profitUnknown && '<span class="tag">المكسب مش معروف</span>',
    op.pending && '<span class="tag wait">في انتظار المزامنة</span>',
  ].filter(Boolean).join('');
  const extra = [op.description, op.phone, op.note].filter(Boolean).map(esc).join(' · ');
  return `<li class="op ${op.status === 'cancelled' ? 'cancelled' : ''}">
    <div class="row"><strong>${esc(opTitle(op))}</strong><span>${amountHtml(op.amount)} ج</span></div>
    <div class="moves">${movementsHtml(op)}</div>
    <div class="muted">${withDay ? dayText(op.at) + ' · ' : ''}${timeText(op.at)} · ${esc(op.createdByName)}${extra ? ' · ' + extra : ''}</div>
    ${tags ? `<div>${tags}</div>` : ''}
    ${link ? `<a class="button quiet" href="#/op/${esc(op.id)}">التفاصيل</a>` : ''}
    ${report && op.status !== 'cancelled' ? `<button class="quiet" data-report="${esc(op.id)}">بلّغ عن غلطة</button>` : ''}
  </li>`;
}

export function toast(message, bad = false) {
  const el = document.createElement('div');
  el.className = 'toast' + (bad ? ' bad' : '');
  el.setAttribute('role', 'status');
  el.textContent = message;
  document.body.append(el);
  setTimeout(() => el.remove(), 3500);
}

/** A small text prompt. Resolves to the text, or null if closed. */
export function ask(title) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>
      <textarea rows="3" maxlength="300" required></textarea>
      <div class="pair"><button value="ok" class="primary">ابعت</button>
      <button value="" formnovalidate>إلغاء</button></div></form>`;
    d.addEventListener('close', () => {
      const text = d.querySelector('textarea').value.trim();
      d.remove();
      resolve(d.returnValue === 'ok' && text ? text : null);
    });
    document.body.append(d);
    d.showModal();
  });
}
