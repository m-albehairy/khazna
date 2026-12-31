import { state, isAdmin, activeAccounts, accountName, currentBalances, saveOperation, newId, getOp, editOp } from '../data.js';
import { buildOperation, parseAmount, formatAmount, suggestedCommission, cairoToEpoch, deltaFor, DRAWER } from '../money.js';
import { esc, movementsHtml, deltaHtml, toast } from '../ui.js';

const TITLES = {
  topup: 'شحن رصيد', sale: 'بيع أو صيانة', expense: 'مصروف', purchase: 'شراء بضاعة',
  transfer: 'تحويل بين الحسابات', person: 'فلوس أخدها أو حطها حد', vodafone: 'فودافون كاش', instapay: 'إنستاباي',
};
const AMOUNT_LABEL = { topup: 'سعر البيع', sale: 'السعر' };

export default function (root, [route, param]) {
  if (route !== 'edit') return build(root, route, param);
  if (!isAdmin()) { location.hash = '#/'; return; }
  root.innerHTML = '<p class="muted">بنحمّل…</p>';
  getOp(param).then((op) => {
    if (!root.isConnected) return;
    if (!op || op.status === 'cancelled') { location.hash = '#/'; return; }
    build(root, op.type, op.service, op);
  }).catch(() => { root.innerHTML = '<p class="error">العملية مش موجودة على الموبايل. وصّل النت وجرّب تاني.</p>'; });
}

function build(root, route, service, existing) {
  const customer = route === 'send' || route === 'receive';
  // An edit may keep an account that has since been deactivated.
  const all = state.accounts.filter((a) => a.active || existing?.accountIds.includes(a.id));
  const digital = all.filter((a) => a.kind !== 'drawer');
  const choices = customer ? all.filter((a) => a.service === service) : route === 'topup' ? digital : all;
  const only = choices.length === 1 ? choices[0].id : null;
  const id = newId('operations');
  let saved = false;
  let commissionTyped = false;

  const form = {
    type: route, service: customer ? service : '',
    accountId: customer || route === 'topup' ? only : DRAWER,
    toAccountId: null, commissionMode: 'top', kind: 'sale', direction: 'out',
  };
  if (existing) {
    const { type, a1, a2 } = existing;
    form.accountId = ['send', 'receive', 'topup'].includes(type) ? a2 : a1;
    form.toAccountId = type === 'transfer' ? a2 : null;
    for (const k of ['commissionMode', 'kind', 'direction']) form[k] = existing[k] ?? form[k];
    commissionTyped = true;
  }

  const tabs = (name, options) => `<div class="tabs" role="radiogroup">${options.map(([value, label]) =>
    `<button type="button" role="radio" data-set="${name}" data-value="${esc(value)}" aria-checked="${form[name] === value}">${esc(label)}</button>`).join('')}</div>`;
  const field = (name, label, extra = '') => `<label>${label}<input name="${name}" autocomplete="off" ${extra}></label>`;
  const money = (name, label) => field(name, label, 'inputmode="decimal" dir="ltr"');
  const accountTabs = (name, list, label) =>
    `<p class="label">${label}</p>${tabs(name, list.map((a) => [a.id, a.name]))}`;

  root.innerHTML = `<form class="entry" novalidate>
    <header class="title"><a href="#/" aria-label="رجوع">→</a><h1>${existing ? 'تعديل: ' : ''}${esc(TITLES[customer ? service : route] ?? service)}</h1></header>
    ${existing ? field('reason', 'سبب التعديل (لازم)', 'maxlength="300"') : ''}
    ${customer ? tabs('type', [['send', 'إرسال / إيداع'], ['receive', 'استقبال / سحب']]) : ''}
    ${route === 'sale' ? tabs('kind', [['sale', 'بيع'], ['repair', 'صيانة']]) : ''}
    ${route === 'person' ? tabs('direction', [['out', 'أخد من الفلوس'], ['in', 'حط فلوس']]) + field('person', 'اسم الشخص', 'maxlength="60"') : ''}
    ${route === 'transfer'
      ? accountTabs('accountId', all, 'من') + accountTabs('toAccountId', all, 'إلى')
      : choices.length > 1 ? accountTabs('accountId', choices,
        route === 'topup' ? 'من حساب' : route === 'sale' ? 'الفلوس دخلت' : customer ? 'اختار' : 'الحساب') : ''}
    <div class="ready">${state.settings.readyAmounts.map((v) =>
      `<button type="button" data-amount="${v}">${formatAmount(v)}</button>`).join('')}</div>
    ${money('amount', AMOUNT_LABEL[route] ?? 'المبلغ')}
    ${customer ? money('commission', 'العمولة') + tabs('commissionMode', [['top', 'العمولة فوق المبلغ'], ['taken', 'العمولة من المبلغ']]) : ''}
    ${route === 'topup' ? money('cost', 'التكلفة') : ''}
    ${route === 'sale' ? money('cost', 'التكلفة (اختياري)') : ''}
    ${route === 'transfer' ? money('fee', 'رسوم التحويل (اختياري)') : ''}
    ${route === 'expense' || route === 'purchase'
      ? field('description', route === 'expense' ? 'الوصف (لازم)' : 'الوصف (اختياري)', 'maxlength="300"') : ''}
    <details><summary>المزيد</summary>
      ${customer ? money('providerFee', 'رسوم الشركة (بتتخصم من الحساب)') + money('providerCommission', 'عمولة من الشركة (بتتضاف للحساب)') : ''}
      ${field('phone', 'تليفون العميل', 'inputmode="tel" dir="ltr" maxlength="30"')}
      ${field('note', 'ملاحظة', 'maxlength="300"')}
      ${field('time', 'الوقت (سيبه فاضي لو دلوقتي)', 'type="datetime-local"')}
    </details>
    <div class="savebar">
      <div class="preview" aria-live="polite"></div>
      <button class="primary wide">حفظ</button>
    </div>
  </form>`;

  const el = root.querySelector('form');
  const input = (name) => el.elements.namedItem(name);

  if (existing) {
    const show = (name, value) => { if (input(name) && value !== null && value !== '') input(name).value = value; };
    for (const k of ['amount', 'commission', 'cost', 'fee', 'providerFee', 'providerCommission']) {
      if (existing[k] !== null && (existing[k] || k === 'cost' || k === 'commission')) show(k, formatAmount(existing[k]));
    }
    for (const k of ['person', 'description', 'phone', 'note']) show(k, existing[k]);
  }

  /** Reads the form; throws a readable message while it is incomplete. */
  function read() {
    const data = { ...form };
    for (const name of ['amount', 'commission', 'cost', 'fee', 'providerFee', 'providerCommission']) {
      const raw = input(name)?.value.trim();
      if (!raw) continue;
      data[name] = parseAmount(raw);
      if (data[name] === null) throw new Error('في رقم مكتوب غلط');
    }
    for (const name of ['person', 'description', 'phone', 'note']) data[name] = input(name)?.value ?? '';
    return buildOperation(data);
  }

  function suggest() {
    if (!customer || commissionTyped) return;
    const value = suggestedCommission(state.settings.commissions[`${form.service}_${form.type}`],
      parseAmount(input('amount').value));
    input('commission').value = value === null ? '' : formatAmount(value);
  }

  function preview() {
    const box = el.querySelector('.preview');
    try {
      const op = read();
      let html = `<p>${movementsHtml(op)}</p>`;
      if (isAdmin()) {
        html += `<p>${op.profitUnknown ? 'المكسب مش معروف' : `المكسب ${deltaHtml(op.profit)}`}</p>`;
        const balance = currentBalances();
        for (const [account, change] of [[op.a1, op.d1], [op.a2, op.d2]]) {
          // Editing: only the difference from what is already counted matters.
          const delta = change - (existing ? deltaFor(existing, account) : 0);
          if (account && delta < 0 && balance?.[account]?.hasCount && balance[account].balance + delta < 0) {
            html += `<p class="error">⚠ رصيد ${esc(accountName(account))} هيبقى بالسالب. ممكن في عملية قبلها مش متسجلة.</p>`;
          }
        }
      }
      box.innerHTML = html;
    } catch (e) {
      box.innerHTML = input('amount').value ? `<p class="muted">${esc(e.message)}</p>` : '';
    }
  }

  el.onclick = (e) => {
    const button = e.target.closest('button[type=button]');
    if (!button) return;
    const { set, value, amount } = button.dataset;
    if (set) {
      form[set] = value;
      el.querySelectorAll(`[data-set="${set}"]`).forEach((b) => b.setAttribute('aria-checked', b.dataset.value === value));
    } else {
      input('amount').value = formatAmount(Number(amount));
    }
    suggest();
    preview();
  };

  // Tapping a filled number (a suggestion, or an edit) lets the next digit replace it.
  el.addEventListener('focusin', (e) => { if (e.target.inputMode === 'decimal') e.target.select(); });

  el.oninput = (e) => {
    if (e.target.name === 'commission') commissionTyped = e.target.value !== '';
    if (e.target.name === 'amount') suggest();
    preview();
  };

  el.onsubmit = (e) => {
    e.preventDefault();
    if (saved) return;
    let op;
    try {
      op = read();
    } catch (err) {
      toast(err.message, true);
      return;
    }
    let at = existing ? null : Date.now();
    const time = input('time').value;
    if (time) {
      at = cairoToEpoch(...time.split(/[-T:]/).map(Number));
      if (at > Date.now() + 60000) { toast('الوقت ده لسه ماجاش', true); return; }
    }
    if (existing) {
      const reason = input('reason').value.trim();
      if (!reason) { toast('اكتب سبب التعديل', true); input('reason').focus(); return; }
      const data = { ...form };
      for (const k of ['amount', 'commission', 'cost', 'fee', 'providerFee', 'providerCommission']) {
        if (input(k)?.value.trim()) data[k] = parseAmount(input(k).value);
      }
      for (const k of ['person', 'description', 'phone', 'note']) data[k] = input(k)?.value ?? '';
      saved = true;
      editOp(existing, data, at, reason);
      toast('اتعدلت');
      location.hash = `#/op/${existing.id}`;
      return;
    }
    saved = true;
    el.querySelector('.primary').disabled = true;
    saveOperation(id, op, at);
    toast(navigator.onLine ? 'اتسجلت' : 'اتسجلت، وهتتزامن لما النت يرجع');
    location.hash = '#/';
  };
}
