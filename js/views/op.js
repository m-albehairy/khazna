import { watchOp, cancelOp } from '../data.js';
import { esc, amountHtml, movementsHtml, opHtml, opTitle, ask, toast, dayText, timeText } from '../ui.js';

const when = (t) => `${dayText(t)} ${timeText(t)}`;

export default function (root, [id]) {
  let op;
  const past = (h) => `<li class="op"><div class="row"><strong>${h.action === 'cancel' ? 'اتلغت' : 'اتعدلت'} · ${esc(h.byName)}</strong>
      <span class="muted">${when(h.at)}</span></div>
    <div>السبب: ${esc(h.reason)}</div>
    <div class="muted">كانت: ${esc(opTitle(h.before))} · ${amountHtml(h.before.amount)} ج
      ${h.before.commission ? `· عمولة ${amountHtml(h.before.commission)}` : ''}
      ${h.before.cost !== null ? `· تكلفة ${amountHtml(h.before.cost)}` : ''} · ${when(h.before.at)}
      <br>${movementsHtml(h.before)}
      ${[h.before.description, h.before.phone, h.before.note].filter(Boolean).map((x) => `<br>${esc(x)}`).join('')}</div></li>`;

  function render() {
    root.innerHTML = `<header class="title"><a href="#/" aria-label="رجوع">→</a><h1>تفاصيل العملية</h1></header>
      ${op === undefined ? '<p class="muted">بنحمّل…</p>' : !op ? '<p class="muted">العملية مش موجودة.</p>' : `
      <ul>${opHtml(op, { withDay: true })}</ul>
      ${op.commission ? `<p>العمولة ${amountHtml(op.commission)} ج (${op.commissionMode === 'top' ? 'فوق المبلغ' : 'من المبلغ'})</p>` : ''}
      ${op.cost !== null ? `<p>التكلفة ${amountHtml(op.cost)} ج</p>` : ''}
      <p>${op.profitUnknown ? 'المكسب مش معروف' : `المكسب ${amountHtml(op.profit)} ج`}</p>
      ${op.status === 'active' ? `<div class="pair"><a class="button" href="#/entry/edit/${esc(op.id)}">تعديل</a>
        <button data-cancel class="out">إلغاء العملية</button></div>` : ''}
      ${op.history.length ? `<h2>السجل</h2><ul class="ops">${[...op.history].reverse().map(past).join('')}</ul>` : ''}`}`;
  }

  root.onclick = async (e) => {
    if (!e.target.closest('[data-cancel]')) return;
    const reason = await ask('سبب الإلغاء');
    if (!reason) return;
    cancelOp(op, reason);
    toast('العملية اتلغت');
  };

  render();
  const stop = watchOp(id, (next) => { op = next; render(); });
  return { destroy: stop };
}
