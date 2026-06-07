// =========================================================
// ShipTrack — Admin Utilities
// Toasts, modals, formatters, REST fetch wrapper
// =========================================================

import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase-client.js';

// =========================================================
// REST FETCH WRAPPER — uses session token automatically
// =========================================================
export async function api(path, options = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token ?? SUPABASE_ANON_KEY;

  const url = path.startsWith('http')
    ? path
    : `${SUPABASE_URL}/rest/v1/${path.replace(/^\//, '')}`;

  const headers = {
    'apikey':        SUPABASE_ANON_KEY,
    'Authorization': `Bearer ${token}`,
    'Content-Type':  'application/json',
    'Accept':        'application/json',
    ...(options.headers || {})
  };

  if (options.method && options.method !== 'GET') {
    headers['Prefer'] = options.prefer || 'return=representation';
  }

  const res = await fetch(url, { ...options, headers });

  let body = null;
  const text = await res.text();
  if (text) {
    try { body = JSON.parse(text); } catch { body = text; }
  }

  if (!res.ok) {
    const msg = body?.message || body?.error || (typeof body === 'string' ? body : 'Request failed');
    throw new Error(msg);
  }

  return body;
}

// =========================================================
// CALL A POSTGRES RPC
// =========================================================
export async function rpc(fnName, args = {}) {
  return api(`rpc/${fnName}`, {
    method: 'POST',
    body: JSON.stringify(args)
  });
}

// =========================================================
// TOAST NOTIFICATIONS
// =========================================================
let toastContainer = null;

function ensureToastContainer() {
  if (toastContainer) return toastContainer;
  toastContainer = document.createElement('div');
  toastContainer.className = 'toast-container';
  document.body.appendChild(toastContainer);
  return toastContainer;
}

export function toast(message, type = 'info', duration = 3500) {
  const container = ensureToastContainer();
  const el = document.createElement('div');
  el.className = `toast toast--${type}`;
  el.innerHTML = `
    <div class="toast__icon">
      ${type === 'success' ? svgCheck() : type === 'error' ? svgX() : type === 'warning' ? svgAlert() : svgInfo()}
    </div>
    <div class="toast__msg">${escapeHtml(message)}</div>
    <button class="toast__close" aria-label="Dismiss">${svgClose()}</button>
  `;
  container.appendChild(el);

  // Trigger entrance animation
  requestAnimationFrame(() => el.classList.add('is-visible'));

  const dismiss = () => {
    el.classList.remove('is-visible');
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 300);
  };

  el.querySelector('.toast__close').addEventListener('click', dismiss);
  setTimeout(dismiss, duration);
}

// =========================================================
// MODAL — generic modal helper
// =========================================================
export function openModal({ title, body, footer, onClose, size = 'md' }) {
  closeModal();

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal modal--${size}" role="dialog" aria-modal="true">
      <header class="modal__head">
        <h3 class="modal__title">${escapeHtml(title || '')}</h3>
        <button class="modal__close icon-btn" aria-label="Close">${svgClose()}</button>
      </header>
      <div class="modal__body"></div>
      ${footer ? `<footer class="modal__footer"></footer>` : ''}
    </div>
  `;

  const bodyEl = overlay.querySelector('.modal__body');
  if (typeof body === 'string') bodyEl.innerHTML = body;
  else if (body instanceof Node) bodyEl.appendChild(body);

  if (footer) {
    const footEl = overlay.querySelector('.modal__footer');
    if (typeof footer === 'string') footEl.innerHTML = footer;
    else if (footer instanceof Node) footEl.appendChild(footer);
  }

  document.body.appendChild(overlay);
  document.body.style.overflow = 'hidden';

  requestAnimationFrame(() => overlay.classList.add('is-visible'));

  const close = () => closeModal(onClose);
  overlay.querySelector('.modal__close').addEventListener('click', close);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });

  document.addEventListener('keydown', escHandler);
  function escHandler(e) {
    if (e.key === 'Escape') {
      close();
      document.removeEventListener('keydown', escHandler);
    }
  }

  return { overlay, close };
}

export function closeModal(onClose) {
  const existing = document.querySelector('.modal-overlay');
  if (!existing) return;
  existing.classList.remove('is-visible');
  existing.classList.add('is-leaving');
  setTimeout(() => {
    existing.remove();
    document.body.style.overflow = '';
    if (typeof onClose === 'function') onClose();
  }, 220);
}

// =========================================================
// CONFIRM DIALOG
// =========================================================
export function confirmDialog({ title, message, confirmText = 'Confirm', confirmStyle = 'primary', cancelText = 'Cancel' }) {
  return new Promise((resolve) => {
    const footer = document.createElement('div');
    footer.className = 'modal__actions';
    footer.innerHTML = `
      <button class="btn btn--ghost" data-cancel>${escapeHtml(cancelText)}</button>
      <button class="btn btn--${confirmStyle}" data-confirm>${escapeHtml(confirmText)}</button>
    `;

    const { overlay, close } = openModal({
      title: title || 'Confirm',
      body: `<p style="color: var(--text-dim); font-size: 14px; line-height: 1.6;">${escapeHtml(message || '')}</p>`,
      footer,
      size: 'sm'
    });

    overlay.querySelector('[data-cancel]').addEventListener('click', () => { close(); resolve(false); });
    overlay.querySelector('[data-confirm]').addEventListener('click', () => { close(); resolve(true); });
  });
}

// =========================================================
// COPY TO CLIPBOARD
// =========================================================
export async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied to clipboard', 'success', 2000);
    return true;
  } catch {
    // Fallback
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed'; ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      toast('Copied to clipboard', 'success', 2000);
      return true;
    } catch {
      toast('Could not copy. Long-press to copy manually.', 'error');
      return false;
    } finally {
      ta.remove();
    }
  }
}

// =========================================================
// FORMATTERS
// =========================================================
export function formatDate(dateStr, opts = {}) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '—';
  const { withTime = false } = opts;
  const dateOpts = { year: 'numeric', month: 'short', day: 'numeric' };
  if (withTime) {
    dateOpts.hour = '2-digit';
    dateOpts.minute = '2-digit';
  }
  return d.toLocaleDateString(undefined, dateOpts);
}

export function timeAgo(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60)        return 'just now';
  if (diffSec < 3600)      return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400)     return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800)    return `${Math.floor(diffSec / 86400)}d ago`;
  return formatDate(dateStr);
}

export function statusBadge(status) {
  const map = {
    active:    { label: 'In Transit', cls: 'status--info' },
    delivered: { label: 'Delivered',  cls: 'status--success' },
    cancelled: { label: 'Cancelled',  cls: 'status--danger' },
    on_hold:   { label: 'On Hold',    cls: 'status--warning' }
  };
  const s = map[status] || { label: status, cls: 'status--default' };
  return `<span class="status-badge ${s.cls}">${s.label}</span>`;
}

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// =========================================================
// SVG HELPERS
// =========================================================
function svgCheck()  { return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12l5 5L20 7"/></svg>`; }
function svgX()      { return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M6 6l12 12M18 6L6 18"/></svg>`; }
function svgClose()  { return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>`; }
function svgAlert()  { return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 9v4M12 17h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/></svg>`; }
function svgInfo()   { return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>`; }
