import { report, peopleMoney, today, accountName } from '../data.js';
import { formatAmount } from '../money.js';
import { esc, amountHtml, deltaHtml, dayText } from '../ui.js';
import { daysBefore } from './ops.js';

const label = (s) => ({ vodafone: 'فودافون كاش', instapay: 'إنستاباي' }[s] ?? s);

function period(kind) {
  const now = today();
  if (kind === 'week') return { from: daysBefore(now, (new Date(now).getUTCDay() + 1) % 7), to: now }; // from Saturday
  if (kind === 'month') return { from: now.slice(0, 8) + '01', to: now };
  if (kind === 'year') return { from: now.slice(0, 5) + '01-01', to: now };
  return { from: now, to: now };
}

export default function (root) {
  let kind = 'today';
  let range = period(kind);
  let data = null;
  let people = [];
  let cursor = null;
  let error = '';
  let request = 0;

  /** [section, item, count, amount in piastres] — used for both the screen and the CSV. */
  function rows() {
    const out = [];
    for (const c of data.customer) {
      for (const [dir, name] of [['send', 'إرسال'], ['receive', 'استقبال']]) {
        out.push(['الخدمات', `${label(c.service)} - ${name}`, c[dir].n, c[dir].amount]);
      }
    }
    const commission = data.customer.reduce((s, c) => s + c.send.commission + c.receive.commission, 0);
    out.push(
      ['المكسب', 'العمولات', '', commission],
      ['المكسب', 'مكسب شحن الرصيد', data.topups.n, data.topups.profit],
      ['المكسب', 'مكسب البيع والصيانة', data.sales.n - data.unknown.n, data.sales.profit],
      ['المكسب', 'بيع مكسبه مش معروف (إيراد)', data.unknown.n, data.unknown.amount],
      ['المكسب', 'المصاريف', data.expenses.n, data.expenses.amount],
      ['المكسب', 'صافي المكسب', '', data.all.profit],
      ['فلوس الأشخاص', 'اتاخدت', data.moneyOut.n, data.moneyOut.amount],
      ['فلوس الأشخاص', 'اتحطت', data.moneyIn.n, data.moneyIn.amount],
      ...data.differences.map((d) => ['فروق الجرد (صافي)', accountName(d.id), '', d.net]),
    );
    return out;
  }

  function render() {
    const tab = (k, text) => `<button type="button" role="radio" data-kind="${k}" aria-checked="${kind === k}">${text}</button>`;
    let body = error ? `<p class="error">${error}</p>` : '<p class="muted">بنحسب…</p>';
    if (data) {
      const sections = Map.groupBy(rows(), (r) => r[0]);
      body = [...sections].map(([title, list]) => `<h2>${title}</h2><ul class="list tally">${list.map(([, item, n, value]) =>
        `<li><span>${esc(item)}${n === '' ? '' : ` <small class="muted">(${n})</small>`}</span>
          <b>${title.startsWith('فروق') ? deltaHtml(value) : amountHtml(value)}</b></li>`).join('')}</ul>`).join('')
        + (sections.has('فروق الجرد (صافي)') ? '' : '<p class="muted">مفيش جرد يتقارن في الفترة دي.</p>')
        + '<p class="muted">الفروق مش داخلة في المكسب. <a href="#/diffs">سجل الفروق بالتفصيل</a></p>'
        + (people.length ? `<h2>مين أخد ومين حط</h2><ul class="list tally">${people.map((o) =>
          `<li><span>${esc(o.person)} <small class="muted">${dayText(o.at)} · ${esc(accountName(o.a1))}</small></span>${deltaHtml(o.d1)}</li>`).join('')}</ul>
          ${cursor ? '<button class="wide" data-people>كمان</button>' : ''}` : '')
        + '<button class="wide" data-csv>تصدير CSV</button>';
    }
    root.innerHTML = `<header class="title"><a href="#/more" aria-label="رجوع">→</a><h1>التقارير</h1></header>
      <div class="tabs periods" role="radiogroup">${tab('today', 'النهارده')}${tab('week', 'الأسبوع')}${tab('month', 'الشهر')}${tab('year', 'السنة')}${tab('custom', 'فترة')}</div>
      ${kind === 'custom' ? `<div class="pair"><label>من<input type="date" name="from" value="${range.from}"></label>
        <label>إلى<input type="date" name="to" value="${range.to}"></label></div>` : `<p class="muted">من ${range.from} إلى ${range.to}</p>`}
      ${body}`;
  }

  async function load() {
    const mine = ++request;
    data = null;
    people = [];
    cursor = null;
    error = '';
    render();
    try {
      if (!navigator.onLine) throw Object.assign(new Error('offline'), { code: 'unavailable' });
      const [result, page] = await Promise.all([report(range), peopleMoney(range)]);
      if (mine !== request) return;
      data = result;
      people = page.ops;
      cursor = page.cursor;
    } catch (e) {
      console.error(e);
      if (mine !== request) return;
      error = e.code === 'unavailable' ? 'التقرير محتاج إنترنت.' : 'ماقدرناش نحسب التقرير.';
    }
    render();
  }

  function csv() {
    const lines = [['من', range.from], ['إلى', range.to], [], ['القسم', 'البند', 'العدد', 'المبلغ'],
      ...rows().map(([s, i, n, v]) => [s, i, n, formatAmount(v).replaceAll(',', '')])];
    if (people.length) {
      lines.push([], ['التاريخ', 'الشخص', 'الحساب', 'المبلغ'],
        ...people.map((o) => [o.businessDate, o.person, accountName(o.a1), formatAmount(o.d1).replaceAll(',', '')]));
    }
    // A leading = + @ would be run as a formula by a spreadsheet.
    const cell = (v) => `"${String(v ?? '').replace(/^(?=[=+@])/, "'").replaceAll('"', '""')}"`;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\ufeff' + lines.map((l) => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
    link.download = `khazna-${range.from}_${range.to}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  root.onclick = async (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    if (button.dataset.kind) {
      kind = button.dataset.kind;
      if (kind !== 'custom') range = period(kind);
      load();
    } else if ('csv' in button.dataset) {
      // The export holds every person entry of the period, not only the ones on screen.
      while (cursor) {
        const page = await peopleMoney(range, cursor);
        people = people.concat(page.ops);
        cursor = page.cursor;
      }
      csv();
      render();
    } else if ('people' in button.dataset) {
      const page = await peopleMoney(range, cursor);
      people = people.concat(page.ops);
      cursor = page.cursor;
      render();
    }
  };
  root.onchange = (e) => {
    if (e.target.type !== 'date' || !e.target.value) return;
    range = { ...range, [e.target.name]: e.target.value };
    load();
  };
  load();
}
