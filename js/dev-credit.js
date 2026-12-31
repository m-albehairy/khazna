// Developer credit: a small tab on the left edge that slides out a strip.
const LINKEDIN = 'https://www.linkedin.com/in/mohammed-el-behairy/';

const style = document.createElement('style');
style.textContent = `
.dev { position: fixed; left: 0; top: 50%; z-index: 8; display: flex; flex-direction: row-reverse; align-items: center; direction: ltr;
  transform: translate(-232px, -50%); transition: transform .18s ease-out; }
.dev.open { transform: translate(0, -50%); }
.dev-tab { width: 24px; height: 48px; min-height: 0; padding: 0; border-radius: 0 12px 12px 0; border-left: 0; color: var(--brand); opacity: .6; }
.dev.open .dev-tab, .dev-tab:focus-visible { opacity: 1; }
.dev-strip { width: 232px; direction: rtl; visibility: hidden; transition: visibility 0s .18s; background: var(--card);
  border: 1px solid var(--line); border-left: 0; border-radius: 0 14px 14px 0; box-shadow: 0 4px 16px rgb(0 0 0 / .15); padding: 10px 12px; font-size: .9rem; }
.dev.open .dev-strip { visibility: visible; transition: none; }
.dev-strip p { margin: 0; font-weight: 600; }
.dev-strip a { display: flex; align-items: center; min-height: 48px; }
.dev.typing, body:has(dialog[open]) .dev { display: none; }
/* Room for the tab, so it never sits on a button, field or amount. */
@media (max-width: 699px) {
  main { padding-left: 24px; }
  #banner .banner { margin-left: 24px; }
}
@media (prefers-reduced-motion: reduce) { .dev, .dev-strip { transition: none !important; } }
`;
document.head.append(style);

const root = document.createElement('div');
root.className = 'dev';
root.innerHTML = `
  <button type="button" class="dev-tab" aria-label="بيانات المطوّر" aria-expanded="false" aria-controls="dev-strip">
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6">
      <circle cx="8" cy="8" r="6.6"/><path d="M8 7.2v4M8 4.4v.4" stroke-linecap="round"/></svg>
  </button>
  <div class="dev-strip" id="dev-strip" role="group" aria-label="بيانات المطوّر" inert>
    <p>تصميم وتطوير: م. محمد البحيري</p>
    <a href="tel:+201020253907"><bdi dir="ltr">01020253907</bdi></a>
    ${LINKEDIN ? `<a href="${LINKEDIN}" target="_blank" rel="noopener noreferrer">LinkedIn</a>` : ''}
  </div>`;
document.body.append(root);

const button = root.querySelector('button');
function setOpen(open) {
  root.classList.toggle('open', open);
  root.querySelector('.dev-strip').inert = !open;
  button.setAttribute('aria-expanded', String(open));
}
button.addEventListener('click', () => setOpen(!root.classList.contains('open')));
document.addEventListener('pointerdown', (e) => { if (!root.contains(e.target)) setOpen(false); });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !root.classList.contains('open')) return;
  if (root.contains(document.activeElement)) button.focus();
  setOpen(false);
});

// A new screen replaces the children of #app; redraws inside a screen do not.
addEventListener('hashchange', () => setOpen(false));
new MutationObserver(() => setOpen(false)).observe(document.getElementById('app'), { childList: true });

// The on-screen keyboard: a text field has focus and the visible height has shrunk.
let full = 0;
let width = 0;
function keyboard() {
  const view = window.visualViewport;
  if (!view) return;
  if (view.width !== width) { width = view.width; full = 0; }
  const height = view.height * view.scale;
  full = Math.max(full, height);
  const typing = document.activeElement?.matches('textarea, input:not([type=date]):not([type=datetime-local])') && full - height > 150;
  root.classList.toggle('typing', !!typing);
  if (typing) setOpen(false);
}
window.visualViewport?.addEventListener('resize', keyboard);
document.addEventListener('focusin', keyboard);
document.addEventListener('focusout', () => setTimeout(keyboard));
keyboard();
