import { state, subscribe, isAdmin, setWriteErrorHandler, logout } from './data.js';
import { toast, esc } from './ui.js';
import { registerUpdates } from './update.js';
import login from './views/login.js';
import home from './views/home.js';
import entry from './views/entry.js';
import accounts from './views/accounts.js';
import count from './views/count.js';
import diffs from './views/diffs.js';
import more from './views/more.js';
import op from './views/op.js';
import ops from './views/ops.js';
import reports from './views/reports.js';
import settings from './views/settings.js';

const routes = { '': home, entry, accounts, count, diffs, more, op, ops, reports, settings };
const adminOnly = new Set(['accounts', 'diffs', 'op', 'ops', 'reports', 'settings']);
const DISMISSED = 'khazna-password-reminder-dismissed';

const app = document.getElementById('app');
let view = null;
let current = null;

setWriteErrorHandler(() => toast('العملية ما اتحفظتش على السيرفر. راجع آخر العمليات وسجلها تاني.', true));

function shell(name) {
  const tab = (href, label, key) => `<a href="${href}" ${name === key ? 'aria-current="page"' : ''}>${label}</a>`;
  app.innerHTML = `<div id="banner"></div><main></main><nav class="tabbar">
    ${tab('#/', 'الرئيسية', '')}
    ${isAdmin() ? tab('#/accounts', 'الخزن', 'accounts') : ''}
    ${tab('#/count', 'الجرد', 'count')}
    ${tab('#/more', 'القائمة', ['more', 'ops', 'reports', 'settings'].includes(name) ? name : 'more')}</nav>`;
  return app.querySelector('main');
}

function banner() {
  const el = document.getElementById('banner');
  if (!el) return;
  const reminder = state.profile?.mustChangePassword && !sessionStorage.getItem(DISMISSED)
    && !location.hash.startsWith('#/more/password');
  el.innerHTML = (state.error ? `<div class="banner warn">${esc(state.error)}</div>` : '')
    + (reminder ? `<div class="banner"><a href="#/more/password">غيّر كلمة السر الافتراضية</a>
      <button data-dismiss aria-label="إخفاء التذكير">✕</button></div>` : '');
}

function screen() {
  if (state.blocked) return 'blocked';
  if (state.profile === null) return 'login';
  if (!state.profile) return 'loading';
  // Forms are drawn once, so wait for the accounts before showing one.
  return state.accounts ? `in:${state.profile.uid}:${state.profile.role}:${location.hash}` : 'loading';
}

function show() {
  const next = screen();
  if (next === current) {
    view?.update?.();
    banner();
    return;
  }
  current = next;
  view?.destroy?.();
  view = null;
  document.querySelectorAll('dialog').forEach((d) => d.remove());
  if (next === 'loading') { app.innerHTML = '<p class="muted center">بنحمّل…</p>'; return; }
  if (next === 'login') { app.innerHTML = '<main></main>'; login(app.firstChild); return; }
  if (next === 'blocked') {
    app.innerHTML = `<main class="center"><h1>الحساب ده متوقف</h1><p>كلّم الأدمن.</p>
      <button class="wide">خروج</button></main>`;
    app.querySelector('button').onclick = async () => {
      if (!(await logout())) toast('في عمليات لسه ما اتزامنتش', true);
    };
    return;
  }
  let [name = '', ...params] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  if (!routes[name] || (adminOnly.has(name) && !isAdmin())) name = '';
  view = routes[name](shell(name), params) ?? null;
  banner();
  window.scrollTo(0, 0);
}

app.addEventListener('click', (e) => {
  if (e.target.closest('[data-dismiss]')) {
    sessionStorage.setItem(DISMISSED, '1');
    banner();
  }
});
registerUpdates();
window.addEventListener('hashchange', show);
subscribe(show);
show();
