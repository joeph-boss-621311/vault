// =========================================================
// VAULT — User Dashboard
// Classified visibility model
// =========================================================

import { supabase, requireRole } from './supabase-client.js';
import { api, rpc, toast, formatDate, timeAgo, statusBadge, escapeHtml } from './admin-utils.js';
import { buildMapSVG } from './vault-map.js';

// ===== State =====
let CURRENT_USER     = null;
let SHIPMENTS_CACHE  = [];
let CURRENT_TRACKING = null;   // { order, checkpoints }
let REALTIME_CHANNEL = null;

// =========================================================
// BOOT
// =========================================================
(async function init() {
  CURRENT_USER = await requireRole('user');
  if (!CURRENT_USER) return;

  // Header
  const nameEl    = document.getElementById('user-name');
  const emailEl   = document.getElementById('user-email');
  const avatarEl  = document.getElementById('user-avatar');
  const welcomeEl = document.getElementById('welcome-title');

  const name = CURRENT_USER.full_name || 'Customer';
  const initial = (name || CURRENT_USER.email || 'U').charAt(0).toUpperCase();

  if (nameEl)    nameEl.textContent    = name;
  if (emailEl)   emailEl.textContent   = CURRENT_USER.email;
  if (avatarEl)  avatarEl.textContent  = initial;
  if (welcomeEl) welcomeEl.textContent = `Welcome back, ${name.split(' ')[0]}`;

  // Logout
  document.getElementById('logout-btn')?.addEventListener('click', async () => {
    if (REALTIME_CHANNEL) await supabase.removeChannel(REALTIME_CHANNEL);
    await supabase.auth.signOut();
    window.location.href = 'index.html';
  });

  initShipmentsFilters();
  initProfileForm();
  initNotifBtn();

  document.querySelectorAll('.nav-link[data-section]').forEach((link) => {
    link.addEventListener('click', () => onSectionEnter(link.dataset.section));
  });

  await loadShipments();
  await loadNotifications({ silent: true });
  setupRealtime();

  const initialSection = (window.location.hash || '#shipments').replace('#', '');
  onSectionEnter(initialSection);
})();

function onSectionEnter(section) {
  switch (section) {
    case 'shipments':     loadShipments();         break;
    case 'track':         renderCurrentTracking(); break;
    case 'history':       loadHistory();           break;
    case 'notifications': loadNotifications();     break;
    case 'profile':       loadProfile();           break;
  }
}

// =========================================================
// REALTIME
// =========================================================
function setupRealtime() {
  REALTIME_CHANNEL = supabase
    .channel('user-vault-updates')
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'orders', filter: `user_id=eq.${CURRENT_USER.id}` },
      () => {
        loadShipments();
        if (CURRENT_TRACKING) loadTrackingFor(CURRENT_TRACKING.order.id);
      }
    )
    .on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'checkpoints' },
      (payload) => {
        // Only refresh if it's for the order we're tracking
        if (CURRENT_TRACKING && payload.new?.order_id === CURRENT_TRACKING.order.id) {
          loadTrackingFor(CURRENT_TRACKING.order.id);
        }
        loadShipments();
      }
    )
    .on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${CURRENT_USER.id}` },
      (payload) => {
        toast(payload.new.title || 'New notification', 'info');
        showUnreadDot();
        loadNotifications({ silent: true });
      }
    )
    .subscribe();
}

// =========================================================
// MY SHIPMENTS
// =========================================================
let SHIPMENTS_FILTER = { search: '', status: 'active' };

function initShipmentsFilters() {
  const search = document.getElementById('shipments-search');
  const filter = document.getElementById('shipments-filter');
  let t;
  search?.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => { SHIPMENTS_FILTER.search = search.value.trim().toLowerCase(); renderShipmentsGrid(); }, 200);
  });
  filter?.addEventListener('change', () => { SHIPMENTS_FILTER.status = filter.value; renderShipmentsGrid(); });

  const topSearch = document.getElementById('user-search');
  topSearch?.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => {
      SHIPMENTS_FILTER.search = topSearch.value.trim().toLowerCase();
      const sub = document.getElementById('shipments-search');
      if (sub) sub.value = topSearch.value;
      renderShipmentsGrid();
    }, 200);
  });
}

async function loadShipments() {
  try {
    // Fetch from restricted view (excludes weight/quantity/created_by)
    const orders = await api(`user_orders_view?user_id=eq.${CURRENT_USER.id}&select=*&order=created_at.desc`);

    SHIPMENTS_CACHE = orders;

    renderShipmentsGrid();
  } catch (err) {
    document.getElementById('shipments-grid').innerHTML =
      `<div class="empty-state"><h3>Couldn't load</h3><p>${escapeHtml(err.message)}</p></div>`;
  }
}

function renderShipmentsGrid() {
  const root = document.getElementById('shipments-grid');
  if (!root) return;

  let filtered = SHIPMENTS_CACHE;

  if (SHIPMENTS_FILTER.status === 'active') {
    filtered = filtered.filter(o => o.status === 'active' || o.status === 'on_hold');
  } else if (SHIPMENTS_FILTER.status === 'delivered') {
    filtered = filtered.filter(o => o.status === 'delivered');
  }

  if (SHIPMENTS_FILTER.search) {
    const q = SHIPMENTS_FILTER.search;
    filtered = filtered.filter(o =>
      o.tracking_id?.toLowerCase().includes(q) ||
      o.item_name?.toLowerCase().includes(q)
    );
  }

  if (filtered.length === 0) {
    root.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M16 12l-4 4-4-4M12 8v8"/></svg>
        </div>
        <h3>No active shipments</h3>
        <p>${SHIPMENTS_FILTER.search ? 'No shipments match your search.' : 'Your private shipments will appear here once registered with Vault.'}</p>
      </div>
    `;
    return;
  }

  root.innerHTML = filtered.map(renderShipmentCard).join('');
  root.querySelectorAll('.ship-card').forEach(card => {
    card.addEventListener('click', () => openTracking(card.dataset.orderId));
  });
}

function renderShipmentCard(o) {
  const total = o.total_checkpoints || 0;
  const done  = o.completed_checkpoints || 0;
  const pct   = total ? Math.round((done / total) * 100) : 0;

  return `
    <article class="ship-card" data-order-id="${o.id}">
      <div class="ship-card__head">
        <div>
          <div class="ship-card__title">${escapeHtml(o.item_name)}</div>
          <div class="ship-card__tracking">${escapeHtml(o.tracking_id)}</div>
        </div>
        ${statusBadge(o.status)}
      </div>

      <div class="ship-card__route">
        <span class="ship-card__route-dot"></span>
        <span>${escapeHtml(o.origin_city)}</span>
        <div class="ship-card__route-line"></div>
        <span>${escapeHtml(o.dest_city)}</span>
        <span class="ship-card__route-dot ship-card__route-dot--end"></span>
      </div>

      <div class="ship-card__progress">
        <div class="ship-card__progress-head">
          <span class="ship-card__progress-stage">${done} of ${total} checkpoints</span>
          <span class="ship-card__progress-pct">${pct}%</span>
        </div>
        <div class="ship-card__progress-bar"><div class="ship-card__progress-fill" style="width: ${pct}%"></div></div>
      </div>

      <div class="ship-card__foot">
        <span>${o.estimated_delivery ? `ETA ${formatDate(o.estimated_delivery)}` : 'No ETA'}</span>
        <span>${timeAgo(o.created_at)}</span>
      </div>
    </article>
  `;
}

// =========================================================
// LIVE TRACKING — Classified visibility
// =========================================================
async function openTracking(orderId) {
  // Switch to Live Tracking section
  document.querySelectorAll('.nav-link[data-section]').forEach(link => {
    link.classList.toggle('is-active', link.dataset.section === 'track');
  });
  document.querySelectorAll('.view').forEach(v => {
    v.classList.toggle('is-active', v.dataset.view === 'track');
  });
  if (history.replaceState) history.replaceState(null, '', '#track');

  await loadTrackingFor(orderId);
}

async function loadTrackingFor(orderId) {
  try {
    const [orders, checkpoints] = await Promise.all([
      api(`user_orders_view?id=eq.${orderId}&user_id=eq.${CURRENT_USER.id}&select=*&limit=1`),
      api(`checkpoints?order_id=eq.${orderId}&order=sequence_number.asc`)
    ]);

    if (!orders[0]) throw new Error('Shipment not found');
    CURRENT_TRACKING = { order: orders[0], checkpoints };
    renderCurrentTracking();
  } catch (err) {
    toast(err.message, 'error');
  }
}

function renderCurrentTracking() {
  const root = document.getElementById('track-content');
  const titleEl = document.getElementById('track-title');
  if (!root) return;

  if (!CURRENT_TRACKING) {
    root.innerHTML = `
      <div class="placeholder-block">
        <p>Select a shipment from "My Shipments" to view its live tracking.</p>
      </div>`;
    if (titleEl) titleEl.textContent = 'Select a shipment';
    return;
  }

  const { order, checkpoints } = CURRENT_TRACKING;
  if (titleEl) titleEl.textContent = order.item_name;

  // ─────────────────────────────────────────────────────────
  // CLASSIFIED VISIBILITY RULES
  // ─────────────────────────────────────────────────────────
  // Find the latest (highest sequence) UNLOCKED checkpoint.
  // This is the "current" one the user has access to.
  const unlocked = checkpoints.filter(c => c.unlocked_at != null);
  const latestUnlocked = unlocked[unlocked.length - 1] || null;

  // The "next" checkpoint that's waiting for a code
  const activeWaiting = checkpoints.find(c => c.status === 'active' && c.unlocked_at == null);

  // Latest existing checkpoint (whether unlocked or not)
  const latestCheckpoint = checkpoints[checkpoints.length - 1] || null;

  // Has admin moved past the current unlocked checkpoint?
  // i.e. is there a NEXT one after the latestUnlocked?
  const hasMovedForward = latestUnlocked && checkpoints.some(c => c.sequence_number > latestUnlocked.sequence_number);

  // Total checkpoints count
  const total = checkpoints.length;
  const done  = unlocked.length;
  const pct   = total ? Math.round((done / total) * 100) : 0;

  // Pins for map: only unlocked checkpoints (with coordinates)
  const pins = checkpoints
    .filter(c => c.unlocked_at != null && c.location_lat != null && c.location_lng != null)
    .map(c => ({
      id: c.id,
      lat: parseFloat(c.location_lat),
      lng: parseFloat(c.location_lng)
    }));

  const showOriginDest = (order.origin_lat != null && order.dest_lat != null) ? {
    origin: { lat: parseFloat(order.origin_lat), lng: parseFloat(order.origin_lng) },
    dest:   { lat: parseFloat(order.dest_lat),   lng: parseFloat(order.dest_lng) }
  } : null;

  const isDelivered = order.status === 'delivered';

  // Current location label
  let currentLocation = '—';
  if (latestUnlocked) {
    if (latestUnlocked.location_city && latestUnlocked.location_country) {
      currentLocation = `${latestUnlocked.location_city}, ${latestUnlocked.location_country}`;
    } else if (latestUnlocked.location_country) {
      currentLocation = latestUnlocked.location_country;
    }
  }

  root.innerHTML = `
    <!-- HEADER -->
    <div class="track-header">
      <div class="track-header__top">
        <div class="track-header__info">
          <h2>${escapeHtml(order.item_name)}</h2>
          <div class="track-header__tracking">${escapeHtml(order.tracking_id)}</div>
        </div>
        ${statusBadge(order.status)}
      </div>

      <div class="track-header__route">
        <div class="track-header__city">
          <strong>${escapeHtml(order.origin_city)}</strong>
          <span>${escapeHtml(order.origin_country)}</span>
        </div>
        <div class="track-header__route-line"></div>
        <div class="track-header__city track-header__city--right">
          <strong>${escapeHtml(order.dest_city)}</strong>
          <span>${escapeHtml(order.dest_country)}</span>
        </div>
      </div>

      <div class="track-progress">
        <div class="track-progress__head">
          <span class="track-progress__stage">${done} of ${total} checkpoints unlocked</span>
          <span class="track-progress__pct">${pct}%</span>
        </div>
        <div class="track-progress__bar"><div class="track-progress__fill" style="width: ${pct}%"></div></div>
      </div>
    </div>

    <!-- CURRENT POSITION CARD -->
    ${latestUnlocked ? `
      <div class="current-cp-card">
        <p class="current-cp-card__eyebrow">Current Position</p>
        <h3 class="current-cp-card__name">${escapeHtml(latestUnlocked.name)}</h3>
        <div class="current-cp-card__location">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>
          ${escapeHtml(currentLocation)}
        </div>

        ${hasMovedForward
          ? (latestUnlocked.details
              ? `<p style="font-size: 13.5px; color: var(--text-dim); line-height: 1.55; margin: 6px 0 0;">${escapeHtml(latestUnlocked.details)}</p>`
              : '')
          : `<div class="cp-classified">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg>
              Details classified — awaiting next checkpoint
            </div>`
        }
      </div>
    ` : ''}

    <!-- MAIN TRACKING GRID -->
    <div class="track-grid">

      <!-- Timeline (classified) -->
      <div class="timeline">
        <h3 class="timeline__title">Shipment Trail</h3>
        <div class="timeline__list">
          ${checkpoints.length === 0
            ? `<p style="color: var(--text-muted); font-size: 13px;">No checkpoints yet.</p>`
            : checkpoints.map((c, i) => renderUserCheckpointNode(c, i, latestUnlocked, hasMovedForward, activeWaiting)).join('')
          }
          ${activeWaiting ? renderPendingNode() : ''}
        </div>
      </div>

      <!-- Side: code entry + map + minimal details -->
      <div class="track-side">

        <!-- Code Entry -->
        <div class="code-entry" id="code-entry">
          <div class="code-entry__head">
            <h3 class="code-entry__title">${isDelivered ? 'Delivery Complete' : (activeWaiting ? 'Enter Unlock Code' : 'Awaiting Next Update')}</h3>
            <p class="code-entry__sub">${
              isDelivered
                ? 'Your shipment has been delivered. Thank you for trusting Vault.'
                : activeWaiting
                  ? 'A new checkpoint is awaiting confirmation. Enter the 6-character code sent to you.'
                  : 'No active checkpoint at this time. You\u2019ll be notified when the shipment moves.'
            }</p>
          </div>

          ${(!isDelivered && activeWaiting) ? `
            <div class="code-inputs" id="code-inputs">
              ${Array.from({ length: 6 }).map((_, i) => `
                <input class="code-input" type="text" maxlength="1" inputmode="text" autocapitalize="characters" autocomplete="off" data-idx="${i}" />
              `).join('')}
            </div>
            <p class="code-entry__msg" id="code-msg">&nbsp;</p>
          ` : `
            <div class="code-entry__locked">
              ${isDelivered ? '🎉 All checkpoints completed.' : '🔒 No active code at the moment.'}
            </div>
          `}
        </div>

        <!-- Map (only unlocked pins) -->
        <div class="map-card" style="padding: 14px;">
          <div class="map-card__head">
            <h3 class="map-card__title">Route</h3>
            <span class="map-card__hint">${pins.length === 0 ? 'No data yet' : `${pins.length} checkpoint${pins.length === 1 ? '' : 's'}`}</span>
          </div>
          ${buildMapSVG({ pins, draggable: false, pulseLast: true, showRoute: true, showOriginDest })}
          <div class="map-legend">
            <span><span class="map-legend__dot map-legend__dot--od"></span> Origin / Destination</span>
            <span><span class="map-legend__dot map-legend__dot--cp"></span> Checkpoint</span>
          </div>
        </div>

        <!-- Minimal details (classified visibility) -->
        <div class="track-details">
          <h3 class="track-details__title">Shipment Details</h3>
          <div class="track-details__grid">
            <div class="track-details__item"><label>Item</label><span>${escapeHtml(order.item_name)}</span></div>
            <div class="track-details__item"><label>ETA</label><span>${order.estimated_delivery ? formatDate(order.estimated_delivery) : '—'}</span></div>
            <div class="track-details__item"><label>Status</label><span>${statusBadge(order.status)}</span></div>
            <div class="track-details__item"><label>Created</label><span>${formatDate(order.created_at)}</span></div>
            ${order.item_description ? `<div class="track-details__item" style="grid-column: 1 / -1;"><label>Notes</label><span>${escapeHtml(order.item_description)}</span></div>` : ''}
          </div>
        </div>

      </div>
    </div>
  `;

  // Wire up code entry if active
  if (!isDelivered && activeWaiting) {
    setupCodeInputs(order.id);
  }
}

function renderUserCheckpointNode(cp, index, latestUnlocked, hasMovedForward, activeWaiting) {
  const isUnlocked = cp.unlocked_at != null;
  const isLatestUnlocked = latestUnlocked && cp.id === latestUnlocked.id;
  const isOlderUnlocked  = isUnlocked && !isLatestUnlocked;

  let cls = 'timeline__node--locked';
  if (isUnlocked) cls = 'timeline__node--completed';

  // Location (city, country) shown for unlocked checkpoints
  const locationText = (cp.location_city && cp.location_country)
    ? `${cp.location_city}, ${cp.location_country}`
    : (cp.location_country || '');

  // For details visibility:
  // - Older unlocked: show 1-line summary (first 80 chars of details) or classified placeholder
  // - Latest unlocked: only show details if admin has moved forward; otherwise classified
  // - Locked: show nothing (no name even)
  let bodyHTML = '';

  if (!isUnlocked) {
    // Not yet unlocked — show locked placeholder
    bodyHTML = `
      <div class="timeline__name" style="color: var(--text-muted);">Awaiting next update</div>
      <div class="timeline__meta">Locked</div>
    `;
  } else {
    bodyHTML = `
      <div class="timeline__name">${escapeHtml(cp.name)}</div>
      <div class="timeline__meta">
        ${locationText ? `${escapeHtml(locationText)} · ` : ''}
        Unlocked ${timeAgo(cp.unlocked_at)}
      </div>
    `;

    // Details visibility logic
    if (isOlderUnlocked) {
      // Past checkpoint — show 1-line summary if details exist
      if (cp.details) {
        const summary = cp.details.length > 90
          ? cp.details.substring(0, 90).trim() + '…'
          : cp.details;
        bodyHTML += `
          <div style="font-size: 12.5px; color: var(--text-dim); margin-top: 4px; line-height: 1.5;">${escapeHtml(summary)}</div>
        `;
      }
    } else if (isLatestUnlocked) {
      // Current checkpoint
      if (hasMovedForward && cp.details) {
        bodyHTML += `
          <div style="font-size: 12.5px; color: var(--text-dim); margin-top: 4px; line-height: 1.5;">${escapeHtml(cp.details)}</div>
        `;
      } else if (!hasMovedForward) {
        bodyHTML += `
          <div class="cp-classified" style="margin-top: 6px;">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg>
            Details classified
          </div>
        `;
      }
    }
  }

  return `
    <div class="timeline__node ${cls}" data-cp-id="${cp.id}">
      <div class="timeline__dot">
        <span class="timeline__num">${cp.sequence_number}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12l5 5L20 7"/></svg>
      </div>
      <div class="timeline__body">
        ${bodyHTML}
      </div>
    </div>
  `;
}

function renderPendingNode() {
  return `
    <div class="timeline__node timeline__node--active">
      <div class="timeline__dot">
        <span class="timeline__num">?</span>
      </div>
      <div class="timeline__body">
        <div class="timeline__name">New checkpoint</div>
        <div class="timeline__meta">Awaiting your code to unlock</div>
      </div>
    </div>
  `;
}

// =========================================================
// CODE ENTRY
// =========================================================
function setupCodeInputs(orderId) {
  const wrap   = document.getElementById('code-entry');
  const inputs = Array.from(document.querySelectorAll('#code-inputs .code-input'));
  const msgEl  = document.getElementById('code-msg');
  if (!inputs.length) return;

  function getCode() { return inputs.map(i => i.value).join('').toUpperCase(); }
  function setMsg(text, type = '') {
    if (!msgEl) return;
    msgEl.textContent = text || '\u00A0';
    msgEl.classList.remove('is-error', 'is-success');
    if (type) msgEl.classList.add(`is-${type}`);
  }
  function clearVisualState() { wrap.classList.remove('is-error', 'is-success'); }

  inputs.forEach((input, idx) => {
    if (idx === 0) setTimeout(() => input.focus(), 100);

    input.addEventListener('input', (e) => {
      clearVisualState();
      setMsg('');
      const v = (e.target.value || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
      e.target.value = v.charAt(0) || '';
      if (e.target.value) {
        e.target.classList.add('is-filled');
        if (idx < inputs.length - 1) inputs[idx + 1].focus();
      } else {
        e.target.classList.remove('is-filled');
      }
      const code = getCode();
      if (code.length === 6) submitCode(code);
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !e.target.value && idx > 0) {
        inputs[idx - 1].focus();
        inputs[idx - 1].value = '';
        inputs[idx - 1].classList.remove('is-filled');
      } else if (e.key === 'ArrowLeft' && idx > 0) {
        inputs[idx - 1].focus();
      } else if (e.key === 'ArrowRight' && idx < inputs.length - 1) {
        inputs[idx + 1].focus();
      }
    });

    input.addEventListener('paste', (e) => {
      e.preventDefault();
      const pasted = (e.clipboardData.getData('text') || '').replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 6);
      pasted.split('').forEach((char, i) => {
        if (inputs[i]) {
          inputs[i].value = char;
          inputs[i].classList.add('is-filled');
        }
      });
      const last = pasted.length - 1;
      if (last >= 0 && inputs[last]) inputs[last].focus();
      if (pasted.length === 6) submitCode(pasted);
    });
  });

  async function submitCode(code) {
    inputs.forEach(i => i.disabled = true);
    setMsg('Verifying…');

    try {
      const result = await rpc('verify_checkpoint_code', {
        p_order_id: orderId,
        p_code:     code
      });
      const r = Array.isArray(result) ? result[0] : result;

      if (r && r.success) {
        wrap.classList.add('is-success');
        setMsg(`Checkpoint #${r.sequence_number} unlocked: ${r.name}`, 'success');

        setTimeout(async () => {
          await loadTrackingFor(orderId);
          loadShipments();
        }, 900);
      } else {
        wrap.classList.add('is-error');
        setMsg('Invalid code. Please check and try again.', 'error');
        inputs.forEach(i => { i.disabled = false; i.value = ''; i.classList.remove('is-filled'); });
        setTimeout(() => inputs[0].focus(), 50);
      }
    } catch (err) {
      wrap.classList.add('is-error');
      setMsg(err.message || 'Verification failed', 'error');
      inputs.forEach(i => { i.disabled = false; i.value = ''; i.classList.remove('is-filled'); });
    }
  }
}

// =========================================================
// HISTORY
// =========================================================
async function loadHistory() {
  const root = document.getElementById('history-grid');
  try {
    const orders = await api(`user_orders_view?user_id=eq.${CURRENT_USER.id}&status=eq.delivered&select=*&order=delivered_at.desc`);

    if (orders.length === 0) {
      root.innerHTML = `
        <div class="empty-state">
          <div class="empty-state__icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 109-9"/><path d="M3 4v5h5M12 7v5l3 3"/></svg>
          </div>
          <h3>No history yet</h3>
          <p>Delivered shipments will appear here.</p>
        </div>`;
      return;
    }

    root.innerHTML = orders.map(renderShipmentCard).join('');
    root.querySelectorAll('.ship-card').forEach(card => {
      card.addEventListener('click', () => openTracking(card.dataset.orderId));
    });
  } catch (err) {
    root.innerHTML = `<div class="empty-state"><h3>Couldn't load</h3><p>${escapeHtml(err.message)}</p></div>`;
  }
}

// =========================================================
// NOTIFICATIONS
// =========================================================
function initNotifBtn() {
  document.getElementById('topbar-notif-btn')?.addEventListener('click', () => {
    onSectionEnter('notifications');
    document.querySelector('.nav-link[data-section="notifications"]')?.click();
  });

  document.getElementById('mark-all-read')?.addEventListener('click', async () => {
    try {
      await api(`notifications?user_id=eq.${CURRENT_USER.id}&is_read=eq.false`, {
        method: 'PATCH',
        body: JSON.stringify({ is_read: true })
      });
      toast('All marked as read', 'success', 1800);
      loadNotifications();
    } catch (err) { toast(err.message, 'error'); }
  });
}

async function loadNotifications({ silent = false } = {}) {
  try {
    const notifs = await api(`notifications?user_id=eq.${CURRENT_USER.id}&select=*&order=created_at.desc&limit=50`);

    const unread = notifs.filter(n => !n.is_read).length;
    const badge = document.getElementById('notif-badge');
    const dot   = document.getElementById('topbar-notif-dot');
    if (badge) {
      if (unread > 0) { badge.textContent = unread > 99 ? '99+' : unread; badge.hidden = false; }
      else { badge.hidden = true; }
    }
    if (dot) dot.hidden = unread === 0;

    if (silent) return;

    const root = document.getElementById('notifications-list');
    if (!root) return;

    if (notifs.length === 0) {
      root.innerHTML = `
        <div class="empty-state">
          <div class="empty-state__icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>
          </div>
          <h3>No notifications</h3>
          <p>You'll see updates here as your shipments progress.</p>
        </div>`;
      return;
    }

    root.innerHTML = notifs.map(n => `
      <div class="notif-item ${n.is_read ? '' : 'notif-item--unread'}" data-notif-id="${n.id}" data-order-id="${n.order_id || ''}">
        <div class="notif-item__icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"/></svg>
        </div>
        <div class="notif-item__body">
          <div class="notif-item__title">${escapeHtml(n.title)}</div>
          <div class="notif-item__msg">${escapeHtml(n.message)}</div>
        </div>
        <div class="notif-item__time">${timeAgo(n.created_at)}</div>
      </div>
    `).join('');

    root.querySelectorAll('.notif-item').forEach(item => {
      item.addEventListener('click', async () => {
        const id = item.dataset.notifId;
        const orderId = item.dataset.orderId;
        try {
          await api(`notifications?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ is_read: true }) });
          item.classList.remove('notif-item--unread');
          loadNotifications({ silent: true });
        } catch (_) {}
        if (orderId) openTracking(orderId);
      });
    });
  } catch (err) {
    if (!silent) {
      const root = document.getElementById('notifications-list');
      if (root) root.innerHTML = `<div class="empty-state"><h3>Couldn't load</h3><p>${escapeHtml(err.message)}</p></div>`;
    }
  }
}

function showUnreadDot() {
  const dot = document.getElementById('topbar-notif-dot');
  if (dot) dot.hidden = false;
}

// =========================================================
// PROFILE — name + phone only, no password change
// =========================================================
function initProfileForm() {
  document.getElementById('user-profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fullName = document.getElementById('profile-name').value.trim();
    const phone    = document.getElementById('profile-phone').value.trim();
    try {
      await api(`users?id=eq.${CURRENT_USER.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ full_name: fullName, phone })
      });
      CURRENT_USER.full_name = fullName;
      document.getElementById('user-name').textContent = fullName || 'Customer';
      const avatar = document.getElementById('user-avatar');
      if (avatar) avatar.textContent = (fullName || CURRENT_USER.email || 'U').charAt(0).toUpperCase();
      toast('Profile updated', 'success');
    } catch (err) { toast(err.message, 'error'); }
  });
}

function loadProfile() {
  document.getElementById('profile-name').value  = CURRENT_USER.full_name || '';
  document.getElementById('profile-email').value = CURRENT_USER.email || '';
  document.getElementById('profile-phone').value = CURRENT_USER.phone || '';
}
