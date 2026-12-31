import { state, isAdmin, activeAccounts, currentBalances, reportMistake, closeMistake } from '../data.js';
import { totals, DRAWER } from '../money.js';
import { esc, amountHtml, deltaHtml, opHtml, opTitle, ask, toast, dayText, timeText } from '../ui.js';

const HIDE = 'khazna-hide-figures';

export default function (root) {
  let moreOpen = false;
  let alertsOpen = false;

  function figures() {
    const balance = currentBalances();
    const t = state.today && totals(state.today);
    const hidden = localStorage.getItem(HIDE) === '1';
    const show = (html) => (hidden ? '•••' : html);
    return `<section class="figures">
      <div><span>مكسب النهارده</span><b>${t ? show(deltaHtml(t.profit)) : '…'}</b>
        ${t?.unknownCount && !hidden ? `<small>+ ${t.unknownCount} بيع مكسبه مش معروف</small>` : ''}</div>
      <div><span>المفروض في الدرج</span><b>${balance?.[DRAWER] ? show(amountHtml(balance[DRAWER].balance)) : '…'}</b></div>
      <button class="quiet" data-hide>${hidden ? 'إظهار الأرقام' : 'إخفاء الأرقام'}</button>
    </section>`;
  }

  function alerts() {
    const out = [];
    const balance = currentBalances();
    if (balance && activeAccounts().some((a) => !balance[a.id].hasCount)) {
      out.push('<a class="banner warn" href="#/count">سجّل الرصيد الافتتاحي للحسابات</a>');
    }
    if (state.mistakes.length) {
      out.push(`<details class="banner warn alerts" ${alertsOpen ? 'open' : ''}><summary>⚠ بلاغات عن غلطات (${state.mistakes.length})</summary>
        ${state.mistakes.map((m) => `<div class="alert"><div><strong>${esc(m.createdByName)}</strong>
          <p>${esc(m.note)}</p><small>${esc(m.summary)}</small></div>
          <button data-close="${esc(m.id)}">تمت المراجعة</button></div>`).join('')}</details>`);
    }
    return out.join('');
  }

  function serviceButtons() {
    const services = new Map();
    for (const a of activeAccounts()) {
      if (a.kind !== 'drawer') services.set(a.service, a.kind === 'machine' ? a.service : null);
    }
    const label = { vodafone: 'فودافون كاش', instapay: 'إنستاباي' };
    const link = (service) => `<a class="big ${esc(service)}" href="#/entry/send/${encodeURIComponent(service)}">${esc(label[service] ?? service)}</a>`;
    const wallets = ['vodafone', 'instapay'].filter((s) => services.has(s));
    const machines = [...services.values()].filter(Boolean);
    return `<nav class="grid">${wallets.map(link).join('')}
      <a class="big" href="#/entry/topup">شحن رصيد</a>${machines.map(link).join('')}</nav>
      <a class="button wide" href="#/entry/sale">بيع أو صيانة</a>
      <button class="wide quiet" data-more aria-expanded="${moreOpen}">المزيد</button>
      ${moreOpen ? `<nav class="grid">
        <a class="button" href="#/entry/expense">مصروف</a>
        <a class="button" href="#/entry/purchase">شراء بضاعة</a>
        <a class="button" href="#/entry/transfer">تحويل بين الحسابات</a>
        <a class="button" href="#/entry/person">فلوس أخدها أو حطها حد</a></nav>` : ''}`;
  }

  function render() {
    if (!state.accounts) { root.innerHTML = '<p class="muted">بنحمّل…</p>'; return; }
    const list = state.recent ?? [];
    root.innerHTML = `${isAdmin() ? figures() + alerts() : ''}${serviceButtons()}
      <h2>${isAdmin() ? 'آخر العمليات' : 'عملياتك النهارده'}</h2>
      ${list.length ? `<ul class="ops">${list.map((op) => opHtml(op, { withDay: isAdmin(), report: !isAdmin(), link: isAdmin() })).join('')}</ul>`
        : '<p class="muted">لسه مفيش عمليات.</p>'}`;
  }

  root.onclick = async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if ('hide' in t.dataset) {
      localStorage.setItem(HIDE, localStorage.getItem(HIDE) === '1' ? '0' : '1');
      render();
    } else if ('more' in t.dataset) {
      moreOpen = !moreOpen;
      render();
    } else if (t.dataset.close) {
      closeMistake(t.dataset.close);
    } else if (t.dataset.report) {
      const op = state.recent.find((o) => o.id === t.dataset.report);
      const note = await ask('إيه الغلطة؟');
      if (!note) return;
      reportMistake(op.id, note, `${opTitle(op)} · ${op.amount / 100} ج · ${dayText(op.at)} ${timeText(op.at)}`);
      toast('البلاغ اتسجل');
    }
  };

  // Remember whether the alerts are open across redraws.
  root.addEventListener('toggle', (e) => {
    if (e.target.classList.contains('alerts')) alertsOpen = e.target.open;
  }, true);

  render();
  return { update: render };
}
