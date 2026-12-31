import { state, saveAccount, saveSettings, setUser, addUser, newId } from '../data.js';
import { parseAmount, formatAmount, toEnglishDigits, DRAWER } from '../money.js';
import { esc, toast, ask } from '../ui.js';

const KINDS = { vodafone: 'محفظة فودافون كاش', instapay: 'إنستاباي', machine: 'مكنة' };
const NAMES = { vodafone: 'فودافون كاش', instapay: 'إنستاباي' };
const services = () => [...new Set(state.accounts.filter((a) => a.active && a.kind !== 'drawer').map((a) => a.service))];

export default function (root, [page]) {
  const header = (title, back = '#/settings') => `<header class="title"><a href="${back}" aria-label="رجوع">→</a><h1>${title}</h1></header>`;
  if (page === 'accounts') return accounts(root, header);
  if (page === 'users') return users(root, header);
  if (page === 'entry') return entrySettings(root, header);
  root.innerHTML = `${header('الإعدادات', '#/more')}
    <a class="button wide" href="#/settings/accounts">الحسابات</a>
    <a class="button wide" href="#/settings/users">المستخدمين</a>
    <a class="button wide" href="#/settings/entry">المبالغ الجاهزة والعمولات وبداية اليوم</a>`;
}

const fields = ({ id, ...a }) => ({ name: a.name, kind: a.kind, service: a.service, active: a.active, order: a.order });

function accounts(root, header) {
  root.innerHTML = `${header('الحسابات')}<ul class="list manage"></ul>
    <h2>حساب جديد</h2><form>
      <label>النوع<select name="kind">${Object.entries(KINDS).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
      <label>الاسم<input name="name" maxlength="60" required></label>
      <label class="machine" hidden>نوع المكنة (زي أمان أو فوري)<input name="service" maxlength="40"></label>
      <button class="primary wide">إضافة</button></form>`;
  const form = root.querySelector('form');
  const render = () => {
    root.querySelector('ul').innerHTML = state.accounts.map((a) => `<li><span>${esc(a.name)}${a.active ? '' : ' (موقوف)'}</span>
      <span><button data-rename="${esc(a.id)}">تغيير الاسم</button>
      ${a.id === DRAWER ? '' : `<button data-toggle="${esc(a.id)}">${a.active ? 'إيقاف' : 'تشغيل'}</button>`}</span></li>`).join('');
  };
  form.elements.kind.onchange = () => { root.querySelector('.machine').hidden = form.elements.kind.value !== 'machine'; };
  form.onsubmit = (e) => {
    e.preventDefault();
    const kind = form.elements.kind.value;
    const name = form.elements.name.value.trim();
    const service = kind === 'machine' ? form.elements.service.value.trim() || name : kind;
    if (!name) return;
    const order = Math.max(0, ...state.accounts.map((a) => a.order)) + 1;
    saveAccount(newId('accounts'), { name, kind, service, active: true, order });
    form.reset();
    root.querySelector('.machine').hidden = true;
    toast('اتضاف. سجّل رصيده الافتتاحي من الجرد');
  };
  root.onclick = async (e) => {
    const { rename, toggle } = e.target.closest('button')?.dataset ?? {};
    const account = state.accounts.find((a) => a.id === (rename || toggle));
    if (!account) return;
    if (toggle) saveAccount(account.id, { ...fields(account), active: !account.active });
    else {
      const name = await ask('الاسم الجديد');
      if (name) saveAccount(account.id, { ...fields(account), name: name.slice(0, 60) });
    }
  };
  render();
  return { update: render };
}

function users(root, header) {
  root.innerHTML = `${header('المستخدمين')}<ul class="list manage"></ul>
    <h2>مستخدم جديد</h2><form autocomplete="off">
      <label>الاسم<input name="displayName" maxlength="60" required></label>
      <label>اسم المستخدم (إنجليزي)<input name="username" dir="ltr" autocapitalize="none" spellcheck="false" maxlength="30" required></label>
      <label>كلمة سر مؤقتة<input name="password" type="password" dir="ltr" autocomplete="new-password" required></label>
      <label>الصلاحية<select name="role"><option value="employee">موظف</option><option value="admin">أدمن</option></select></label>
      <p class="error" role="alert"></p>
      <button class="primary wide">إضافة</button></form>`;
  const render = () => {
    root.querySelector('ul').innerHTML = state.users.map((u) => `<li><span>${esc(u.displayName)}
        <small class="muted"><bdi dir="ltr">${esc(u.username)}</bdi> · ${u.role === 'admin' ? 'أدمن' : 'موظف'}${u.active ? '' : ' · موقوف'}</small></span>
      ${u.id === state.user.uid ? '<span class="muted">أنت</span>' : `<span>
        <button data-role="${esc(u.id)}">${u.role === 'admin' ? 'خليه موظف' : 'خليه أدمن'}</button>
        <button data-toggle="${esc(u.id)}">${u.active ? 'إيقاف' : 'تشغيل'}</button></span>`}</li>`).join('');
  };
  const form = root.querySelector('form');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const error = form.querySelector('.error');
    const button = form.querySelector('button');
    const { displayName, username, password, role } = form.elements;
    const user = { displayName: displayName.value.trim(), username: username.value.trim().toLowerCase(), password: password.value, role: role.value };
    error.textContent = !user.displayName ? 'اكتب الاسم'
      : !/^[a-z0-9._-]{2,30}$/.test(user.username) ? 'اسم المستخدم حروف إنجليزي وأرقام بس'
        : user.password.length < 6 ? 'كلمة السر 6 حروف على الأقل'
          : !navigator.onLine ? 'إضافة مستخدم محتاجة إنترنت' : '';
    if (error.textContent) return;
    button.disabled = true;
    try {
      await addUser(user);
      form.reset();
      toast('المستخدم اتضاف');
    } catch (err) {
      console.error(err);
      error.textContent = err.code === 'auth/email-already-in-use' ? 'اسم المستخدم ده مستخدم قبل كده' : 'ماقدرناش نضيف المستخدم';
    }
    button.disabled = false;
  };
  root.onclick = (e) => {
    const { role, toggle } = e.target.closest('button')?.dataset ?? {};
    const user = state.users.find((u) => u.id === (role || toggle));
    if (!user || user.id === state.user.uid) return;
    setUser(user.id, role ? { role: user.role === 'admin' ? 'employee' : 'admin' } : { active: !user.active });
  };
  render();
  return { update: render };
}

function entrySettings(root, header) {
  const { readyAmounts, dayStartHour, commissions } = state.settings;
  const keys = services().flatMap((s) => [['send', 'إرسال'], ['receive', 'استقبال']].map(([d, l]) => [`${s}_${d}`, `${NAMES[s] ?? s} - ${l}`]));
  const value = (key) => {
    const c = commissions[key];
    return !c ? '' : c.mode === 'fixed' ? formatAmount(c.value) : String(c.value);
  };
  root.innerHTML = `${header('المبالغ والعمولات')}<form>
    <label>المبالغ الجاهزة (بينهم مسافة)<input name="ready" dir="ltr" inputmode="decimal" value="${readyAmounts.map((v) => v / 100).join(' ')}"></label>
    <label>بداية اليوم<select name="hour">${Array.from({ length: 13 }, (_, h) =>
      `<option value="${h}" ${h === dayStartHour ? 'selected' : ''}>${h}:00 ${h < 12 ? 'صباحاً' : 'ظهراً'}</option>`).join('')}</select></label>
    <h2>العمولة المقترحة</h2>
    ${keys.map(([key, title]) => `<fieldset><legend>${esc(title)}</legend>
      <select name="mode:${esc(key)}">${[['', 'من غير اقتراح'], ['fixed', 'مبلغ ثابت'], ['percent', 'نسبة %']].map(([v, l]) =>
        `<option value="${v}" ${(commissions[key]?.mode ?? '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <label>القيمة<input name="value:${esc(key)}" dir="ltr" inputmode="decimal" value="${value(key)}"></label>
      <label>أقل عمولة (للنسبة)<input name="min:${esc(key)}" dir="ltr" inputmode="decimal" value="${commissions[key]?.min ? formatAmount(commissions[key].min) : ''}"></label></fieldset>`).join('')}
    <p class="error" role="alert"></p><button class="primary wide">حفظ</button></form>`;
  const form = root.querySelector('form');
  form.onsubmit = (e) => {
    e.preventDefault();
    const get = (name) => form.elements.namedItem(name).value.trim();
    const fail = () => { form.querySelector('.error').textContent = 'في رقم مكتوب غلط'; };
    // Spaces separate the amounts, so split before converting the digits.
    const ready = get('ready').split(/[\s،]+/).filter(Boolean).map(parseAmount);
    if (ready.some((v) => !v) || ready.length > 12) return fail();
    const next = { ...commissions };
    for (const [key] of keys) {
      const mode = get(`mode:${key}`);
      delete next[key];
      if (!mode) continue;
      if (mode === 'fixed') {
        const amount = parseAmount(get(`value:${key}`));
        if (amount === null) return fail();
        next[key] = { mode, value: amount };
      } else {
        const percent = Number(toEnglishDigits(get(`value:${key}`)));
        const min = get(`min:${key}`) ? parseAmount(get(`min:${key}`)) : 0;
        if (!(percent > 0 && percent <= 100) || min === null) return fail();
        next[key] = { mode, value: percent, min };
      }
    }
    saveSettings({ readyAmounts: ready, dayStartHour: Number(get('hour')), commissions: next });
    toast('اتحفظت');
    location.hash = '#/settings';
  };
}
