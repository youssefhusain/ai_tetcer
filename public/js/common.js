// أدوات مشتركة لكل الصفحات
// ولي الأمر ليه مفتاح دخول منفصل عشان ميخرجش المدرس لو اتفتحوا على نفس الجهاز
const TOKEN_KEY = document.documentElement.dataset.tokenKey || 'hessa_token';
const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
const setToken = t => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch {} };

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(getToken() ? { Authorization: 'Bearer ' + getToken() } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || 'حصل خطأ'); e.status = res.status; throw e; }
  return data;
}

// ---------------- الأيقونات (SVG خطية) ----------------
const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  cap: '<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  checkCircle: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>',
  wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>',
  clipboard: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  sparkles: '<path d="M12 3l1.9 5.8L20 10.5l-6.1 1.7L12 18l-1.9-5.8L4 10.5l6.1-1.7z"/><path d="M19 2v4M21 4h-4M5 17v4M7 19H3"/>',
  userPlus: '<circle cx="9" cy="7" r="4"/><path d="M3 21v-2a4 4 0 0 1 4-4h4"/><path d="M16 19h6M19 16v6"/>',
  crown: '<path d="m2 6 3.5 12h13L22 6l-6 5-4-7-4 7-6-5z"/><path d="M5 21h14"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  trend: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
  chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/>',
  chart: '<path d="M3 3v18h18"/><path d="M18 17V9M13 17V5M8 17v-3"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  book: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  arrow: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  phone: '<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5"/>',
  edit: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
  trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  user: '<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
  key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
};
function ic(name, size = 20, cls = '') {
  return `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

// شعار حصّة (A): ساعة إيقاف جواها علامة صح — الوقت + الحضور
const LOGO_PATHS = `<g style="fill:var(--logo-ink,#fff);stroke:var(--logo-ink,#fff)"><rect x="84" y="26" width="32" height="16" rx="8" stroke="none"/><rect x="94" y="38" width="12" height="14" rx="3" stroke="none"/>
  <path d="M150 74 A60 60 0 1 1 128 55" style="fill:none" stroke-width="15" stroke-linecap="round"/>
  <path d="M74 112 L94 132 L132 92" style="fill:none" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/></g><circle cx="146" cy="64" r="7.5" style="fill:var(--logo-dot,#ffd27a)"/>`;
let logoSeq = 0;
function logoMark(size = 34) {
  const id = 'lg' + (++logoSeq);
  return `<svg width="${size}" height="${size}" viewBox="0 0 200 200" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--logo-1,#7c6cff)"/><stop offset=".55" style="stop-color:var(--logo-2,#4f8bff)"/><stop offset="1" style="stop-color:var(--logo-3,#22c5a9)"/></linearGradient></defs>
  <rect width="200" height="200" rx="52" fill="url(#${id})"/>${LOGO_PATHS}</svg>`;
}
const brand = (size) => `<span class="brand">${logoMark(size)}<span>حصّة</span></span>`;

// حلقة نسبة (للحضور وغيره)
function ring(pct, size = 56, tone = 'var(--brand)') {
  const r = 22, c = 2 * Math.PI * r, v = pct === null || pct === undefined ? 0 : Math.max(0, Math.min(100, pct));
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 56 56"><circle cx="28" cy="28" r="${r}" fill="none" stroke="var(--line)" stroke-width="6"/>
    <circle cx="28" cy="28" r="${r}" fill="none" stroke="${tone}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c - (c * v) / 100}" transform="rotate(-90 28 28)"/>
    <text x="28" y="32" text-anchor="middle" font-size="13" font-weight="700" fill="currentColor">${pct === null || pct === undefined ? '—' : v + '%'}</text></svg>`;
}
const toneFor = v => v === null || v === undefined ? 'var(--muted)' : v >= 75 ? 'var(--ok)' : v >= 50 ? 'var(--warn)' : 'var(--bad)';
const initials = name => String(name || '؟').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join(' ');
function avatar(name, size = 44) {
  const hues = [250, 168, 32, 340, 200, 280];
  const h = hues[[...String(name)].reduce((a, ch) => a + ch.charCodeAt(0), 0) % hues.length];
  return `<span class="avatar" style="width:${size}px;height:${size}px;background:linear-gradient(135deg,hsl(${h} 85% 62%),hsl(${(h + 40) % 360} 80% 50%))">${esc(initials(name))}</span>`;
}

// ---------------- الوضع الليلي ----------------
const THEME_KEY = 'hessa_theme';
function currentTheme() {
  const set = document.documentElement.dataset.theme;
  if (set) return set;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, next); } catch {}
  document.querySelectorAll('[data-theme-icon]').forEach(el => (el.innerHTML = ic(next === 'dark' ? 'sun' : 'moon', 18)));
  window.dispatchEvent(new Event('themechange'));
}
const themeBtn = () => `<button class="icon-btn" onclick="toggleTheme()" aria-label="الوضع الليلي" data-theme-icon>${ic(currentTheme() === 'dark' ? 'sun' : 'moon', 18)}</button>`;
const cssVar = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

// ---------------- أدوات الواجهة ----------------
function toast(msg, err = false) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.innerHTML = ic(err ? 'alert' : 'checkCircle', 18) + '<span>' + esc(msg) + '</span>';
  t.className = 'show' + (err ? ' err' : '');
  clearTimeout(t._h); t._h = setTimeout(() => (t.className = ''), 3200);
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => (+n || 0).toLocaleString('ar-EG') + ' ج.م';
const pctBadge = v => v === null || v === undefined ? '<span class="muted">—</span>'
  : `<span class="badge ${v >= 75 ? 'ok' : v >= 50 ? 'warn' : 'bad'}">${v}%</span>`;
const todayStr = () => new Date().toISOString().slice(0, 10);
const monthStr = () => todayStr().slice(0, 7);

// تحويل ماركداون بسيط من ردود الذكاء الاصطناعي
function md(text) {
  return esc(text)
    .replace(/^#{1,4}\s*(.+)$/gm, '<strong class="md-h">$1</strong>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/^\s*[-*]\s+/gm, '• ');
}

function modal(title, html, onMount) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><div class="modal-head"><h3>${title}</h3><button class="x icon-btn" aria-label="إغلاق">${ic('x', 18)}</button></div>${html}</div>`;
  const close = () => { bg.classList.add('out'); setTimeout(() => bg.remove(), 180); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  bg.addEventListener('click', e => { if (e.target === bg || e.target.closest('.x')) close(); });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(bg);
  onMount?.(bg.querySelector('.modal'), close);
  bg.querySelector('input,select,textarea')?.focus();
  return close;
}

function formData(form) { return Object.fromEntries(new FormData(form).entries()); }

async function withBusy(btn, fn) {
  const old = btn?.innerHTML;
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>'; }
  try { return await fn(); }
  catch (e) { toast(e.message, true); }
  finally { if (btn) { btn.disabled = false; btn.innerHTML = old; } }
}

const waLink = (num, text) => `https://wa.me/${num}?text=${encodeURIComponent(text)}`;

// ظهور العناصر مع السكرول
function reveal(root = document) {
  const els = root.querySelectorAll('.reveal:not(.in)');
  if (!('IntersectionObserver' in window)) return els.forEach(e => e.classList.add('in'));
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12 });
  els.forEach(e => io.observe(e));
}
