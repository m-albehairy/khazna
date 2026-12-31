import { login } from '../data.js';

export default function (root) {
  root.innerHTML = `<form class="login">
    <h1>خزنة</h1>
    <label>اسم المستخدم<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" dir="ltr" required></label>
    <label>كلمة السر<input name="password" type="password" autocomplete="current-password" dir="ltr" required></label>
    <p class="error" role="alert"></p>
    <button class="primary">دخول</button>
  </form>`;
  const form = root.querySelector('form');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const button = form.querySelector('button');
    const error = form.querySelector('.error');
    button.disabled = true;
    error.textContent = '';
    try {
      await login(form.username.value, form.password.value);
    } catch (err) {
      error.textContent = err.code === 'auth/network-request-failed'
        ? 'محتاج إنترنت عشان تدخل أول مرة' : 'اسم المستخدم أو كلمة السر غلط';
      button.disabled = false;
    }
  };
}
