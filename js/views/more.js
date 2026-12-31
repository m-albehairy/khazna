import { state, logout, changePassword } from '../data.js';
import { esc, toast } from '../ui.js';

export default function (root, [page]) {
  if (page === 'password') return password(root);
  root.innerHTML = `<h1>${esc(state.profile.displayName)}</h1>
    <p class="muted">${state.profile.role === 'admin' ? 'أدمن' : 'موظف'}</p>
    ${state.profile.role === 'admin' ? `<a class="button wide" href="#/ops">العمليات</a>
    <a class="button wide" href="#/reports">التقارير</a>
    <a class="button wide" href="#/settings">الإعدادات</a>` : ''}
    <a class="button wide" href="#/more/password">تغيير كلمة السر</a>
    <button class="wide" data-logout>تسجيل الخروج</button>
    <p class="error" role="alert"></p>
    <p class="credit">تصميم وتطوير: م. محمد البحيري</p>`;
  root.onclick = async (e) => {
    const button = e.target.closest('[data-logout]');
    if (!button) return;
    button.disabled = true;
    if (!(await logout())) {
      root.querySelector('.error').textContent =
        'في عمليات لسه ما اتزامنتش. وصّل النت واستنى شوية قبل ما تخرج، عشان ما تضيعش.';
      button.disabled = false;
    }
  };
}

function password(root) {
  const input = (name, label, autocomplete) =>
    `<label>${label}<input name="${name}" type="password" autocomplete="${autocomplete}" dir="ltr" required></label>`;
  root.innerHTML = `<header class="title"><a href="#/more" aria-label="رجوع">→</a><h1>تغيير كلمة السر</h1></header>
    <form>${input('current', 'كلمة السر الحالية', 'current-password')}
    ${input('next', 'الجديدة (6 حروف على الأقل)', 'new-password')}
    ${input('again', 'الجديدة تاني', 'new-password')}
    <p class="error" role="alert"></p><button class="primary wide">حفظ</button></form>`;
  const form = root.querySelector('form');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const error = form.querySelector('.error');
    const button = form.querySelector('button');
    const { current, next, again } = form.elements;
    error.textContent = next.value.length < 6 ? 'كلمة السر الجديدة قصيرة'
      : next.value !== again.value ? 'الكلمتين مش زي بعض' : '';
    if (error.textContent) return;
    if (!navigator.onLine) { error.textContent = 'محتاج إنترنت'; return; }
    button.disabled = true;
    try {
      await changePassword(current.value, next.value);
      toast('كلمة السر اتغيرت');
      location.hash = '#/';
    } catch (err) {
      error.textContent = ['auth/invalid-credential', 'auth/wrong-password'].includes(err.code)
        ? 'كلمة السر الحالية غلط' : 'ماقدرناش نغيرها، جرّب تاني';
      button.disabled = false;
    }
  };
}
