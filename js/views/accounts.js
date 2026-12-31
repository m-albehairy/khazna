import { state, currentBalances, accountName, accountMovements } from '../data.js';
import { esc, amountHtml, deltaHtml, opHtml, dayText, timeText } from '../ui.js';
import { deltaFor } from '../money.js';

export default function (root, [accountId]) {
  if (accountId) return detail(root, accountId);
  function render() {
    const balance = currentBalances();
    if (!balance) { root.innerHTML = '<p class="muted">بنحمّل…</p>'; return; }
    const shown = state.accounts.filter((a) => a.active || balance[a.id].balance !== 0);
    root.innerHTML = `<h1>الخزن</h1>
      <p class="total">الإجمالي <b>${amountHtml(shown.reduce((s, a) => s + balance[a.id].balance, 0))}</b> ج</p>
      <ul class="list">${shown.map((a) => {
        const b = balance[a.id];
        return `<li><a href="#/accounts/${esc(a.id)}"><span>${esc(a.name)}${a.active ? '' : ' (موقوف)'}
          <small class="muted">${b.countedAt ? `آخر جرد ${dayText(b.countedAt)} ${timeText(b.countedAt)}` : 'من غير رصيد افتتاحي'}</small></span>
          <b class="${b.balance < 0 ? 'out' : ''}">${amountHtml(b.balance)}</b></a></li>`;
      }).join('')}</ul>`;
  }
  render();
  return { update: render };
}

function detail(root, accountId) {
  let ops = [];
  let cursor = null;
  let loading = true;
  let failed = false;
  function render() {
    const b = currentBalances()?.[accountId];
    root.innerHTML = `<header class="title"><a href="#/accounts" aria-label="رجوع">→</a><h1>${esc(accountName(accountId))}</h1></header>
      <p class="total">الرصيد <b>${b ? amountHtml(b.balance) : '…'}</b> ج</p>
      <ul class="ops">${ops.map((op) => opHtml(op, { withDay: true, link: true }).replace('<div class="moves">',
        `<div class="effect">أثرها هنا: ${deltaHtml(op.status === 'cancelled' ? 0 : deltaFor(op, accountId))}</div><div class="moves">`)).join('')}</ul>
      ${failed ? '<p class="error">محتاج إنترنت عشان نعرض الحركات.</p>' : ''}
      ${loading ? '<p class="muted">بنحمّل…</p>' : !ops.length && !failed ? '<p class="muted">لسه مفيش حركات.</p>' : ''}
      ${cursor && !loading ? '<button class="wide" data-next>أقدم</button>' : ''}`;
  }
  async function load() {
    loading = true;
    render();
    try {
      const page = await accountMovements(accountId, cursor);
      ops = ops.concat(page.ops);
      cursor = page.cursor;
    } catch (e) {
      console.error(e);
      failed = true;
    }
    loading = false;
    render();
  }
  root.onclick = (e) => { if (e.target.closest('[data-next]')) load(); };
  load();
  return { update: render };
}
