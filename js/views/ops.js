import { state, today, opsPage, filteredTotals } from '../data.js';
import { toEnglishDigits, TYPES } from '../money.js';
import { esc, amountHtml, deltaHtml, opHtml, opTitle } from '../ui.js';

const TYPE_NAMES = { send: 'إرسال', receive: 'استقبال', topup: 'شحن رصيد', sale: 'بيع أو صيانة', purchase: 'شراء بضاعة', expense: 'مصروف', person: 'فلوس أشخاص', transfer: 'تحويل' };
export const daysBefore = (date, n) => new Date(Date.parse(date) - n * 86400000).toISOString().slice(0, 10);

// Kept while the app is open, so going into an operation and back keeps the search.
let saved = null;

export default function (root) {
  const filters = saved ?? { from: daysBefore(today(), 6), to: today(), type: '', account: '', user: '' };
  let ops = [];
  let cursor = null;
  let totals = null;
  let text = '';
  let loading = true;
  let failed = false;
  let request = 0;

  const select = (name, label, options) => `<label>${label}<select name="${name}">
    <option value="">الكل</option>${options.map(([v, l]) => `<option value="${esc(v)}" ${filters[name] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;

  root.innerHTML = `<header class="title"><a href="#/more" aria-label="رجوع">→</a><h1>العمليات</h1></header>
    <form class="filters">
      <label>من<input type="date" name="from" value="${filters.from}"></label>
      <label>إلى<input type="date" name="to" value="${filters.to}"></label>
      ${select('type', 'النوع', TYPES.map((t) => [t, TYPE_NAMES[t]]))}
      ${select('account', 'الحساب', state.accounts.map((a) => [a.id, a.name]))}
      ${select('user', 'المستخدم', state.users.map((u) => [u.id, u.displayName]))}
      <label>بحث<input name="text" type="search" placeholder="تليفون، وصف، مبلغ"></label>
    </form>
    <div class="totals"></div><ul class="ops"></ul><div class="status"></div>`;

  function render() {
    const needle = toEnglishDigits(text).toLowerCase();
    const shown = !needle ? ops : ops.filter((o) => toEnglishDigits(
      [opTitle(o), o.description, o.phone, o.note, o.createdByName, o.amount / 100].join(' ')).toLowerCase().includes(needle));
    root.querySelector('.totals').innerHTML = totals
      ? `<p>${totals.n} عملية (من غير الملغية) · المبالغ ${amountHtml(totals.amount)} · العمولة ${amountHtml(totals.commission)} · المكسب ${deltaHtml(totals.profit)}</p>` : '';
    root.querySelector('.ops').innerHTML = shown.map((o) => opHtml(o, { withDay: true, link: true })).join('');
    root.querySelector('.status').innerHTML = (failed ? '<p class="error">محتاج إنترنت عشان نكمل البحث.</p>' : '')
      + (loading ? '<p class="muted">بنحمّل…</p>' : !shown.length ? '<p class="muted">مفيش نتايج.</p>' : '')
      + (needle && cursor ? '<p class="muted">البحث في اللي اتحمّل بس. دوس "أقدم" للمزيد.</p>' : '')
      + (cursor && !loading ? '<button class="wide" data-next>أقدم</button>' : '');
  }

  async function load(reset) {
    const mine = ++request;
    if (reset) { ops = []; cursor = null; totals = null; }
    loading = true;
    failed = false;
    render();
    try {
      // Totals need the server; the list also works from the cache.
      if (reset) filteredTotals(filters).then((t) => { if (mine === request) { totals = t; render(); } }).catch(console.warn);
      const page = await opsPage(filters, cursor);
      if (mine !== request) return;
      ops = ops.concat(page.ops);
      cursor = page.cursor;
    } catch (e) {
      console.error(e);
      failed = true;
    }
    loading = false;
    render();
  }

  const form = root.querySelector('form');
  form.onsubmit = (e) => e.preventDefault();
  form.oninput = (e) => {
    if (e.target.name === 'text') { text = e.target.value; render(); return; }
    if (!e.target.value && e.target.type === 'date') return;
    filters[e.target.name] = e.target.value;
    saved = filters;
    load(true);
  };
  root.onclick = (e) => { if (e.target.closest('[data-next]')) load(false); };
  load(true);
}
