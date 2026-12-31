import { state, isAdmin, activeAccounts, currentBalances, saveCount, newId } from '../data.js';
import { parseAmount, DRAWER } from '../money.js';
import { esc, amountHtml, deltaHtml, toast } from '../ui.js';

export default function (root) {
  const id = newId('counts');
  const accounts = activeAccounts();
  let saved = false;

  root.innerHTML = `<header class="title"><h1>الجرد</h1>${isAdmin() ? '<a class="button" href="#/diffs">سجل الفروق</a>' : ''}</header>
    <p class="muted">اكتب اللي موجود فعلاً. سيب الحساب فاضي لو مش هتعدّه.</p>
    <form class="count" novalidate>
      ${accounts.map((a) => `<div class="countrow">
        <label>${esc(a.name)}<input data-account="${esc(a.id)}" inputmode="decimal" dir="ltr" autocomplete="off"></label>
        <p class="compare" data-compare="${esc(a.id)}"></p></div>`).join('')}
      <label>ملاحظة (اختياري)<input name="note" maxlength="300" autocomplete="off"></label>
      <button class="primary wide">حفظ الجرد</button>
    </form>`;

  const form = root.querySelector('form');
  const inputs = [...form.querySelectorAll('[data-account]')];

  // Expected amounts and differences are never put in an employee's page.
  function compare() {
    if (!isAdmin()) return;
    const balance = currentBalances();
    for (const field of inputs) {
      const out = form.querySelector(`[data-compare="${field.dataset.account}"]`);
      const b = balance?.[field.dataset.account];
      if (!b) { out.textContent = ''; continue; }
      if (!b.hasCount) { out.textContent = 'ده هيبقى الرصيد الافتتاحي'; continue; }
      const actual = parseAmount(field.value);
      out.innerHTML = `المفروض ${amountHtml(b.balance)}` + (actual === null ? ''
        : actual === b.balance ? ' · مظبوط ✓'
          : ` · ${actual < b.balance ? 'عجز' : 'زيادة'} ${deltaHtml(actual - b.balance)}`);
    }
  }

  form.oninput = compare;
  form.onsubmit = (e) => {
    e.preventDefault();
    if (saved) return;
    const entries = {};
    for (const field of inputs) {
      if (!field.value.trim()) continue;
      const value = parseAmount(field.value);
      if (value === null) { toast('في رقم مكتوب غلط', true); field.focus(); return; }
      entries[field.dataset.account] = value;
    }
    if (!Object.keys(entries).length) { toast('اكتب رصيد حساب واحد على الأقل', true); return; }
    saved = true;
    form.querySelector('button').disabled = true;
    saveCount(id, entries, form.elements.note.value);
    toast('الجرد اتسجل');
    location.hash = '#/';
  };

  compare();
  inputs.find((i) => i.dataset.account === DRAWER)?.focus({ preventScroll: true });
  return { update: compare };
}
