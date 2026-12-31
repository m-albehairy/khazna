import { countsBetween, accountName } from '../data.js';
import { countDifferences } from '../money.js';
import { esc, amountHtml, deltaHtml, dayText, timeText } from '../ui.js';

const WINDOW = 30 * 24 * 3600 * 1000;

export default function (root) {
  let to = Date.now() + 3600000;
  let rows = [];
  let loading = false;
  let failed = false;

  function tally(key) {
    const out = new Map();
    for (const r of rows) {
      const t = out.get(r[key]) ?? { short: 0, shortSum: 0, over: 0, overSum: 0 };
      if (r.diff < 0) { t.short++; t.shortSum += r.diff; }
      if (r.diff > 0) { t.over++; t.overSum += r.diff; }
      out.set(r[key], t);
    }
    return [...out].filter(([, t]) => t.short || t.over).sort((a, b) => b[1].short - a[1].short)
      .map(([name, t]) => `<li><span>${esc(name)}</span><span>
        ${t.short ? `عجز ${t.short} مرة ${deltaHtml(t.shortSum)}` : ''}
        ${t.over ? ` زيادة ${t.over} مرة ${deltaHtml(t.overSum)}` : ''}</span></li>`).join('');
  }

  function render() {
    const wrong = rows.filter((r) => r.diff !== 0);
    root.innerHTML = `<header class="title"><a href="#/count" aria-label="رجوع">→</a><h1>سجل الفروق</h1></header>
      <p class="muted">من ${dayText(to - WINDOW)} · الفروق مش داخلة في المكسب.</p>
      ${failed ? '<p class="error">محتاج إنترنت عشان نعرض السجل.</p>' : ''}
      ${loading ? '<p class="muted">بنحمّل…</p>' : `
      ${wrong.length ? `<h2>حسب الحساب</h2><ul class="list tally">${tally('account')}</ul>
      <h2>حسب اللي عمل الجرد</h2><ul class="list tally">${tally('by')}</ul>` : ''}
      <h2>الفروق</h2>
      ${wrong.length ? `<ul class="ops">${wrong.map((r) => `<li class="op">
        <div class="row"><strong>${esc(r.account)}</strong><strong>${r.diff < 0 ? 'عجز' : 'زيادة'} ${deltaHtml(r.diff)}</strong></div>
        <div>المفروض ${amountHtml(r.expected)} · الموجود ${amountHtml(r.actual)}</div>
        <div class="muted">${dayText(r.at)} ${timeText(r.at)} · ${esc(r.by)}${r.note ? ' · ' + esc(r.note) : ''}</div></li>`).join('')}</ul>`
        : '<p class="muted">مفيش فروق في الفترة دي.</p>'}
      <div class="pair"><button data-older>الشهر اللي قبله</button>${to < Date.now() ? '<button data-newer>الأحدث</button>' : ''}</div>`}`;
  }

  async function load() {
    loading = true;
    failed = false;
    render();
    try {
      const data = await countsBetween(to - WINDOW, to);
      rows = countDifferences(data.counts, data.ops)
        .filter((c) => c.at >= data.from)
        .flatMap((c) => Object.entries(c.rows).filter(([, r]) => r.diff !== null)
          .map(([id, r]) => ({ ...r, account: accountName(id), at: c.at, by: c.createdByName, note: c.note })))
        .reverse();
    } catch (e) {
      console.error(e);
      failed = true;
      rows = [];
    }
    loading = false;
    render();
  }

  root.onclick = (e) => {
    if (e.target.closest('[data-older]')) { to -= WINDOW; load(); }
    if (e.target.closest('[data-newer]')) { to += WINDOW; load(); }
  };
  load();
}
