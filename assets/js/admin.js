// =========================================================
// VAULT — Admin Dashboard
// =========================================================

import { supabase, requireRole } from './supabase-client.js';
import { api, rpc, toast, openModal, closeModal, confirmDialog, copyToClipboard, formatDate, timeAgo, statusBadge, escapeHtml } from './admin-utils.js';
import { COUNTRIES } from './countries-cities.js';
import { buildMapSVG, makeMapDraggable, projectLngLat } from './vault-map.js';

// =========================================================
// Boot
// =========================================================
let CURRENT_ADMIN = null;
let USERS_CACHE   = [];
let ORDERS_CACHE  = [];

(async function init() {
  CURRENT_ADMIN = await requireRole('admin');
  if (!CURRENT_ADMIN) return;

  // Header
  const nameEl   = document.getElementById('admin-name');
  const emailEl  = document.getElementById('admin-email');
  const avatarEl = document.getElementById('admin-avatar');
  if (nameEl)   nameEl.textContent   = CURRENT_ADMIN.full_name || 'Admin';
  if (emailEl)  emailEl.textContent  = CURRENT_ADMIN.email;
  if (avatarEl) avatarEl.textContent = (CURRENT_ADMIN.full_name || CURRENT_ADMIN.email || 'A').charAt(0).toUpperCase();

  document.getElementById('logout-btn')?.addEventListener('click', async () => {
    await supabase.auth.signOut();
    window.location.href = 'index.html';
  });

  initCreateOrderForm();
  initOrdersFilters();
  initUsersFilters();
  initSettingsForms();

  loadOverview();

  document.querySelectorAll('.nav-link[data-section]').forEach((link) => {
    link.addEventListener('click', () => onSectionEnter(link.dataset.section));
  });

  const initialSection = (window.location.hash || '#overview').replace('#', '');
  onSectionEnter(initialSection);
})();

function onSectionEnter(section) {
  switch (section) {
    case 'overview':  loadOverview();          break;
    case 'create':    populateUserDropdown();  break;
    case 'orders':    loadOrders();            break;
    case 'users':     loadUsers();             break;
    case 'analytics': loadAnalytics();         break;
    case 'activity':  loadActivity();          break;
    case 'settings':  loadSettings();          break;
  }
}

// =========================================================
// OVERVIEW
// =========================================================
async function loadOverview() {
  try {
    const [orders, users] = await Promise.all([
      api('admin_orders_view?select=*&order=created_at.desc&limit=200'),
      api('users?select=id,role')
    ]);

    ORDERS_CACHE = orders;

    document.getElementById('stat-total').textContent     = orders.length;
    document.getElementById('stat-active').textContent    = orders.filter(o => o.status === 'active').length;
    document.getElementById('stat-delivered').textContent = orders.filter(o => o.status === 'delivered').length;
    document.getElementById('stat-users').textContent     = users.filter(u => u.role === 'user').length;

    renderRecentOrders(orders.slice(0, 5));
  } catch (err) {
    toast(`Failed to load overview: ${err.message}`, 'error');
  }
}

function renderRecentOrders(orders) {
  const root = document.getElementById('recent-orders');
  if (!root) return;
  if (orders.length === 0) {
    root.innerHTML = `<div class="loader-row"><span>No shipments yet. Create one to get started.</span></div>`;
    return;
  }
  root.innerHTML = orders.map(o => `
    <div class="recent-row" data-order-id="${o.id}">
      <div class="recent-row__icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"/></svg>
      </div>
      <div class="recent-row__main">
        <strong>${escapeHtml(o.item_name)}</strong>
        <span>${escapeHtml(o.tracking_id)} · ${escapeHtml(o.origin_city)} → ${escapeHtml(o.dest_city)} · ${o.completed_checkpoints}/${o.total_checkpoints} checkpoints</span>
      </div>
      <div class="recent-row__meta">
        ${statusBadge(o.status)}
        <span>${timeAgo(o.created_at)}</span>
      </div>
    </div>
  `).join('');

  root.querySelectorAll('.recent-row').forEach(row => {
    row.addEventListener('click', () => openOrderModal(row.dataset.orderId));
  });
}

// =========================================================
// CREATE ORDER (simplified — just origin/destination)
// =========================================================
function initCreateOrderForm() {
  const originCountry = document.getElementById('origin-country');
  const destCountry   = document.getElementById('dest-country');
  const originCity    = document.getElementById('origin-city');
  const destCity      = document.getElementById('dest-city');

  const opts = COUNTRIES.map(c => `<option value="${c.code}">${escapeHtml(c.name)}</option>`).join('');
  if (originCountry) originCountry.innerHTML = '<option value="">Select country…</option>' + opts;
  if (destCountry)   destCountry.innerHTML   = '<option value="">Select country…</option>' + opts;

  function wire(countrySel, citySel) {
    countrySel.addEventListener('change', () => {
      const country = COUNTRIES.find(c => c.code === countrySel.value);
      if (!country) {
        citySel.innerHTML = '<option value="">Select country first…</option>';
        citySel.disabled = true;
        return;
      }
      citySel.innerHTML = '<option value="">Select city…</option>' +
        country.cities.map(c => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`).join('');
      citySel.disabled = false;
    });
  }
  if (originCountry && originCity) wire(originCountry, originCity);
  if (destCountry   && destCity)   wire(destCountry,   destCity);

  const form = document.getElementById('create-order-form');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('create-order-submit');
    submitBtn.disabled = true; submitBtn.style.opacity = '0.7';

    try {
      const userId = document.getElementById('order-user').value;
      const item   = document.getElementById('item-name').value.trim();
      const desc   = document.getElementById('item-description').value.trim();
      const w      = parseFloat(document.getElementById('item-weight').value) || null;
      const qty    = parseInt(document.getElementById('item-quantity').value) || 1;
      const eta    = document.getElementById('item-eta').value || null;
      const oCC    = document.getElementById('origin-country').value;
      const oCity  = document.getElementById('origin-city').value;
      const dCC    = document.getElementById('dest-country').value;
      const dCity  = document.getElementById('dest-city').value;

      if (!userId || !item || !oCC || !oCity || !dCC || !dCity) {
        throw new Error('Please fill in all required fields.');
      }

      const oCountry = COUNTRIES.find(c => c.code === oCC);
      const dCountry = COUNTRIES.find(c => c.code === dCC);
      const oCityObj = oCountry?.cities.find(c => c.name === oCity);
      const dCityObj = dCountry?.cities.find(c => c.name === dCity);

      const result = await rpc('create_order', {
        p_user_id:            userId,
        p_item_name:          item,
        p_item_description:   desc || null,
        p_weight_kg:          w,
        p_quantity:           qty,
        p_shipment_type:      'classified',
        p_origin_country:     oCountry.name,
        p_origin_city:        oCity,
        p_origin_lat:         oCityObj?.lat || null,
        p_origin_lng:         oCityObj?.lng || null,
        p_dest_country:       dCountry.name,
        p_dest_city:          dCity,
        p_dest_lat:           dCityObj?.lat || null,
        p_dest_lng:           dCityObj?.lng || null,
        p_estimated_delivery: eta
      });

      const r = Array.isArray(result) ? result[0] : result;

      form.reset();
      document.getElementById('origin-city').disabled = true;
      document.getElementById('dest-city').disabled   = true;

      showOrderCreatedModal(r.tracking_id, r.first_code, r.order_id);
      toast('Shipment registered', 'success');
    } catch (err) {
      toast(err.message || 'Failed to register shipment', 'error');
    } finally {
      submitBtn.disabled = false; submitBtn.style.opacity = '1';
    }
  });
}

async function populateUserDropdown() {
  const select = document.getElementById('order-user');
  if (!select) return;
  try {
    const users = await api('users?role=eq.user&select=id,full_name,email&order=full_name.asc');
    USERS_CACHE = users;
    if (users.length === 0) {
      select.innerHTML = '<option value="">No customers yet — add one in Users</option>';
      return;
    }
    select.innerHTML = '<option value="">Select customer…</option>' +
      users.map(u => `<option value="${u.id}">${escapeHtml(u.full_name || '(no name)')} — ${escapeHtml(u.email)}</option>`).join('');
  } catch (err) {
    select.innerHTML = `<option value="">Failed to load: ${escapeHtml(err.message)}</option>`;
  }
}

function showOrderCreatedModal(trackingId, code, orderId) {
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="code-reveal">
      <p class="code-reveal__label">Tracking ID</p>
      <div style="font-family: var(--font-mono); font-size: 18px; color: var(--gold); margin-bottom: 18px;">${escapeHtml(trackingId)}</div>
      <p class="code-reveal__label">Initial Confirmation Code</p>
      <div class="code-reveal__code">
        ${code.split('').map(d => `<span class="code-reveal__digit">${escapeHtml(d)}</span>`).join('')}
      </div>
      <p class="code-reveal__hint">
        The shipment now has its first checkpoint: <strong>Order Confirmed</strong>.
        It's already unlocked. As the shipment moves, add more checkpoints from "Manage Orders".
      </p>
      <div class="code-reveal__actions">
        <button class="btn btn--ghost btn--sm" data-copy-tracking>Copy Tracking ID</button>
        <button class="btn btn--primary btn--sm" data-manage>Manage Now</button>
      </div>
    </div>
  `;
  const { overlay, close } = openModal({
    title: 'Shipment Registered',
    body,
    footer: `<div class="modal__actions"><button class="btn btn--primary" data-dismiss>Done</button></div>`,
    size: 'md'
  });
  overlay.querySelector('[data-copy-tracking]').addEventListener('click', () => copyToClipboard(trackingId));
  overlay.querySelector('[data-manage]').addEventListener('click', () => {
    close();
    openOrderModal(orderId);
  });
  overlay.querySelector('[data-dismiss]').addEventListener('click', close);
}

// =========================================================
// MANAGE ORDERS
// =========================================================
let ORDERS_FILTER = { search: '', status: '' };

function initOrdersFilters() {
  const search = document.getElementById('orders-search');
  const status = document.getElementById('orders-status-filter');
  let t;
  search?.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => { ORDERS_FILTER.search = search.value.trim().toLowerCase(); renderOrdersTable(); }, 200);
  });
  status?.addEventListener('change', () => { ORDERS_FILTER.status = status.value; renderOrdersTable(); });
}

async function loadOrders() {
  try {
    ORDERS_CACHE = await api('admin_orders_view?select=*&order=created_at.desc');
    renderOrdersTable();
  } catch (err) {
    document.getElementById('orders-tbody').innerHTML =
      `<tr><td colspan="8" class="td-empty">Failed to load: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function renderOrdersTable() {
  const tbody = document.getElementById('orders-tbody');
  if (!tbody) return;

  let f = ORDERS_CACHE;
  if (ORDERS_FILTER.status) f = f.filter(o => o.status === ORDERS_FILTER.status);
  if (ORDERS_FILTER.search) {
    const q = ORDERS_FILTER.search;
    f = f.filter(o =>
      o.tracking_id?.toLowerCase().includes(q) ||
      o.item_name?.toLowerCase().includes(q) ||
      o.user_email?.toLowerCase().includes(q) ||
      o.user_full_name?.toLowerCase().includes(q)
    );
  }

  if (f.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="td-empty">No shipments match.</td></tr>`;
    return;
  }

  tbody.innerHTML = f.map(o => {
    const total = o.total_checkpoints || 0;
    const done  = o.completed_checkpoints || 0;
    // Loose progress: completed / max(total, 1) * 100
    const pct = total ? Math.round((done / total) * 100) : 0;
    return `
      <tr data-order-id="${o.id}" style="cursor: pointer;">
        <td class="td-tracking">${escapeHtml(o.tracking_id)}</td>
        <td>${escapeHtml(o.item_name)}</td>
        <td>
          <div>${escapeHtml(o.user_full_name || '—')}</div>
          <div class="td-secondary">${escapeHtml(o.user_email)}</div>
        </td>
        <td class="td-secondary">${escapeHtml(o.origin_city)} → ${escapeHtml(o.dest_city)}</td>
        <td>
          <div class="mini-progress">
            <div class="mini-progress__bar"><div class="mini-progress__fill" style="width:${pct}%"></div></div>
            <div class="mini-progress__label">${done} / ${total} checkpoints</div>
          </div>
        </td>
        <td>${statusBadge(o.status)}</td>
        <td class="td-secondary">${timeAgo(o.created_at)}</td>
        <td class="td-actions"><button class="btn btn--ghost btn--sm" data-action="manage" data-order-id="${o.id}">Manage</button></td>
      </tr>
    `;
  }).join('');

  tbody.querySelectorAll('[data-action="manage"]').forEach(btn => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); openOrderModal(btn.dataset.orderId); });
  });
  tbody.querySelectorAll('tr[data-order-id]').forEach(row => {
    row.addEventListener('click', () => openOrderModal(row.dataset.orderId));
  });
}

// =========================================================
// MANAGE ORDER MODAL — the big one
// =========================================================
async function openOrderModal(orderId) {
  let order, checkpoints;
  try {
    const ordersResp = await api(`admin_orders_view?id=eq.${orderId}&limit=1`);
    const cpResp     = await api(`checkpoints?order_id=eq.${orderId}&order=sequence_number.asc`);

    order = Array.isArray(ordersResp) ? ordersResp[0] : null;
    checkpoints = Array.isArray(cpResp) ? cpResp : [];

    if (!order) throw new Error('Shipment not found');
  } catch (err) {
    console.error('openOrderModal failed:', err);
    toast(err.message || 'Could not open shipment', 'error');
    return;
  }

  const body = document.createElement('div');
  body.innerHTML = renderManageOrderBody(order, checkpoints);

  const isDelivered = order.status === 'delivered';
  const footerHTML = isDelivered
    ? `<div class="modal__actions"><button class="btn btn--ghost" data-action="close-modal">Close</button></div>`
    : `<div class="modal__actions">
         <button class="btn btn--ghost" data-action="close-modal">Close</button>
         <button class="btn btn--primary" data-action="complete">
           <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12l5 5L20 7"/></svg>
           Mark as Delivered
         </button>
       </div>`;

  const { overlay, close } = openModal({
    title: `Manage ${order.tracking_id}`,
    body,
    footer: footerHTML,
    size: 'lg'
  });

  // Close button
  overlay.querySelector('[data-action="close-modal"]').addEventListener('click', close);

  // Mark delivered
  overlay.querySelector('[data-action="complete"]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Mark shipment as delivered?',
      message: `${order.tracking_id} will be marked complete and the customer notified.`,
      confirmText: 'Yes, mark delivered',
      confirmStyle: 'primary'
    });
    if (!ok) return;
    try {
      await rpc('complete_order', { p_order_id: orderId });
      close();
      toast('Shipment marked delivered', 'success');
      loadOrders();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // Add Checkpoint button
  overlay.querySelector('[data-action="add-checkpoint"]')?.addEventListener('click', () => {
    showAddCheckpointModal(orderId, order, () => {
      // After save: reopen the manage modal to refresh list
      close();
      setTimeout(() => openOrderModal(orderId), 200);
      loadOrders();
    });
  });

  // Edit / Delete buttons on each checkpoint
  overlay.querySelectorAll('[data-action="edit-cp"]').forEach(btn => {
    btn.addEventListener('click', () => {
      const cp = checkpoints.find(c => c.id === btn.dataset.cpId);
      if (cp) showEditCheckpointModal(cp, () => {
        close();
        setTimeout(() => openOrderModal(orderId), 200);
        loadOrders();
      });
    });
  });
  overlay.querySelectorAll('[data-action="delete-cp"]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const cp = checkpoints.find(c => c.id === btn.dataset.cpId);
      if (!cp) return;
      const ok = await confirmDialog({
        title: 'Delete this checkpoint?',
        message: `"${cp.name}" will be removed. Customers won't see it. This action can't be undone.`,
        confirmText: 'Delete',
        confirmStyle: 'primary'
      });
      if (!ok) return;
      try {
        await rpc('delete_checkpoint', { p_checkpoint_id: cp.id });
        toast('Checkpoint deleted', 'success');
        close();
        setTimeout(() => openOrderModal(orderId), 200);
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  });

  // Edit ETA inline
  overlay.querySelector('[data-action="edit-eta"]')?.addEventListener('click', () => {
    showEditEtaModal(orderId, order.estimated_delivery, () => {
      close();
      setTimeout(() => openOrderModal(orderId), 200);
      loadOrders();
    });
  });

  // Code copy pills
  overlay.querySelectorAll('[data-copy-code]').forEach(el => {
    el.addEventListener('click', () => copyToClipboard(el.dataset.copyCode));
  });

  // Wire up the map
  setTimeout(() => {
    const svg = overlay.querySelector('.vault-map');
    if (!svg) return;
    makeMapDraggable(svg, async (cpId, lat, lng) => {
      const cp = checkpoints.find(c => c.id === cpId);
      if (!cp) return;
      try {
        await rpc('update_checkpoint', {
          p_checkpoint_id:     cpId,
          p_name:              cp.name,
          p_details:           cp.details,
          p_location_country:  cp.location_country,
          p_location_city:     cp.location_city,
          p_location_lat:      lat,
          p_location_lng:      lng
        });
        toast(`Pin updated for "${cp.name}"`, 'success', 2000);
      } catch (err) {
        toast('Could not save pin position: ' + err.message, 'error');
      }
    });
  }, 50);
}

function renderManageOrderBody(order, checkpoints) {
  // Pins from checkpoints (those with coordinates)
  const pins = checkpoints
    .filter(c => c.location_lat != null && c.location_lng != null)
    .map(c => ({
      id:  c.id,
      lat: parseFloat(c.location_lat),
      lng: parseFloat(c.location_lng)
    }));

  // Origin / destination overlay (always shown for context)
  const showOriginDest = (order.origin_lat != null && order.dest_lat != null) ? {
    origin: { lat: parseFloat(order.origin_lat), lng: parseFloat(order.origin_lng), city: order.origin_city },
    dest:   { lat: parseFloat(order.dest_lat),   lng: parseFloat(order.dest_lng),   city: order.dest_city }
  } : null;

  const isDelivered = order.status === 'delivered';

  return `
    <!-- Order details -->
    <div class="order-detail-grid">
      <div class="detail-item"><label>Customer</label><span>${escapeHtml(order.user_full_name || '—')}</span></div>
      <div class="detail-item"><label>Email</label><span>${escapeHtml(order.user_email)}</span></div>
      <div class="detail-item"><label>Item</label><span>${escapeHtml(order.item_name)}</span></div>
      <div class="detail-item"><label>Quantity / Weight</label><span>${order.quantity || 1} × ${order.weight_kg ? order.weight_kg + ' kg' : '—'}</span></div>
      <div class="detail-item"><label>Origin</label><span>${escapeHtml(order.origin_city)}, ${escapeHtml(order.origin_country)}</span></div>
      <div class="detail-item"><label>Destination</label><span>${escapeHtml(order.dest_city)}, ${escapeHtml(order.dest_country)}</span></div>
      <div class="detail-item"><label>ETA</label><span class="eta-edit" data-action="edit-eta" data-order-id="${order.id}" data-current-eta="${order.estimated_delivery || ''}">${order.estimated_delivery ? formatDate(order.estimated_delivery) : 'Set ETA'} <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block;width:11px;height:11px;margin-left:4px;vertical-align:middle;opacity:.6;"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></span></div>
      <div class="detail-item"><label>Status</label><span>${statusBadge(order.status)}</span></div>
    </div>

    <!-- Map -->
    <div class="map-card">
      <div class="map-card__head">
        <h3 class="map-card__title">Shipment Route</h3>
        <span class="map-card__hint">${pins.length === 0 ? 'Add checkpoints to plot the route' : 'Drag pins to fine-tune positions'}</span>
      </div>
      ${buildMapSVG({ pins, draggable: true, pulseLast: true, showRoute: true, showOriginDest })}
      <div class="map-legend">
        <span><span class="map-legend__dot map-legend__dot--od"></span> Origin / Destination</span>
        <span><span class="map-legend__dot map-legend__dot--cp"></span> Checkpoint</span>
      </div>
    </div>

    <!-- Checkpoints -->
    <h4 class="modal__section-title">Checkpoints — ${checkpoints.length}</h4>

    ${checkpoints.length === 0 ? `
      <div class="empty-cp">No checkpoints yet. Add the first one to begin tracking the shipment.</div>
    ` : `
      <div class="cp-list">
        ${checkpoints.map(c => renderCheckpointItem(c)).join('')}
      </div>
    `}

    ${isDelivered ? '' : `
      <button class="cp-add-btn" data-action="add-checkpoint">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
        Add Next Checkpoint
      </button>
    `}
  `;
}

function renderCheckpointItem(cp) {
  let cls = 'cp-item--locked';
  let pillCls = 'cp-status--locked';
  let pillText = 'Locked';
  if (cp.status === 'completed') {
    cls = 'cp-item--completed';
    pillCls = 'cp-status--completed';
    pillText = cp.unlocked_at ? 'Unlocked' : 'Awaiting User';
  } else if (cp.status === 'active') {
    cls = 'cp-item--active';
    pillCls = 'cp-status--active';
    pillText = 'Awaiting User';
  }

  const locText = (cp.location_city && cp.location_country)
    ? `${escapeHtml(cp.location_city)}, ${escapeHtml(cp.location_country)}`
    : 'No location';

  const codeHTML = cp.unlock_code && !cp.unlocked_at ? `
    <span class="cp-item__code-pill" data-copy-code="${escapeHtml(cp.unlock_code)}" title="Click to copy">
      ${escapeHtml(cp.unlock_code)}
    </span>
  ` : '';

  return `
    <div class="cp-item ${cls}">
      <div class="cp-item__dot">
        ${cp.status === 'completed' && cp.unlocked_at
          ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12l5 5L20 7"/></svg>`
          : cp.sequence_number}
      </div>
      <div class="cp-item__body">
        <div class="cp-item__name">${escapeHtml(cp.name)}</div>
        ${cp.details ? `<div class="cp-item__details">${escapeHtml(cp.details)}</div>` : ''}
        <div class="cp-item__meta">
          <span class="cp-status-pill ${pillCls}">${pillText}</span>
          <span>
            <svg viewBox="0 0 24 24" fill="none" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>
            ${locText}
          </span>
          ${cp.completed_at ? `<span>Created ${timeAgo(cp.completed_at)}</span>` : ''}
          ${cp.unlocked_at ? `<span>Unlocked ${timeAgo(cp.unlocked_at)}</span>` : ''}
          ${codeHTML}
        </div>
      </div>
      <div class="cp-item__actions">
        <button class="btn btn--ghost btn--icon" data-action="edit-cp" data-cp-id="${cp.id}" title="Edit">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
        </button>
        ${!cp.unlocked_at ? `
          <button class="btn btn--ghost btn--icon btn--danger" data-action="delete-cp" data-cp-id="${cp.id}" title="Delete">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>
          </button>
        ` : ''}
      </div>
    </div>
  `;
}

// =========================================================
// ADD CHECKPOINT MODAL
// =========================================================
function showAddCheckpointModal(orderId, order, onSaved) {
  const body = document.createElement('div');
  body.innerHTML = `
    <form id="cp-form" class="form-grid" style="gap: 14px; max-width: 100%;">
      <div class="form-row">
        <div class="form-field">
          <label>Checkpoint name *</label>
          <input id="cp-name" type="text" required maxlength="120" placeholder="e.g. Customs Clearance — Lagos Cargo Terminal" />
          <p class="form-hint">A short, clear label the customer will see.</p>
        </div>
      </div>
      <div class="form-row">
        <div class="form-field">
          <label>Details / notes</label>
          <textarea id="cp-details" rows="4" maxlength="500" placeholder="What happened at this checkpoint? Any notes the customer should know about? e.g. Package cleared customs at 14:30. Awaiting onward transit."></textarea>
        </div>
      </div>
      <h4 class="modal__section-title">Location</h4>
      <div class="form-row form-row--2">
        <div class="form-field">
          <label>Country</label>
          <select id="cp-country">
            <option value="">Select country…</option>
          </select>
        </div>
        <div class="form-field">
          <label>City</label>
          <select id="cp-city" disabled>
            <option value="">Select country first…</option>
          </select>
        </div>
      </div>
      <p class="form-hint">After saving, you can drag the pin on the map to fine-tune its exact position.</p>
    </form>
  `;

  const { overlay, close } = openModal({
    title: 'Add Next Checkpoint',
    body,
    footer: `
      <div class="modal__actions">
        <button class="btn btn--ghost" data-cancel>Cancel</button>
        <button class="btn btn--primary" data-save>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
          Add Checkpoint
        </button>
      </div>
    `,
    size: 'md'
  });

  // Populate country dropdown
  const countrySel = overlay.querySelector('#cp-country');
  const citySel    = overlay.querySelector('#cp-city');
  countrySel.innerHTML = '<option value="">Select country…</option>' +
    COUNTRIES.map(c => `<option value="${c.code}">${escapeHtml(c.name)}</option>`).join('');
  countrySel.addEventListener('change', () => {
    const country = COUNTRIES.find(c => c.code === countrySel.value);
    if (!country) {
      citySel.innerHTML = '<option value="">Select country first…</option>';
      citySel.disabled = true;
      return;
    }
    citySel.innerHTML = '<option value="">Select city…</option>' +
      country.cities.map(city => `<option value="${escapeHtml(city.name)}">${escapeHtml(city.name)}</option>`).join('');
    citySel.disabled = false;
  });

  overlay.querySelector('[data-cancel]').addEventListener('click', close);

  overlay.querySelector('[data-save]').addEventListener('click', async () => {
    const name    = overlay.querySelector('#cp-name').value.trim();
    const details = overlay.querySelector('#cp-details').value.trim();
    const cc      = countrySel.value;
    const city    = citySel.value;

    if (!name) {
      toast('Checkpoint name is required', 'error');
      return;
    }

    const country = COUNTRIES.find(c => c.code === cc);
    const cityObj = country?.cities.find(c => c.name === city);

    const saveBtn = overlay.querySelector('[data-save]');
    saveBtn.disabled = true;
    saveBtn.style.opacity = '0.7';

    try {
      const result = await rpc('add_checkpoint', {
        p_order_id:         orderId,
        p_name:             name,
        p_details:          details || null,
        p_location_country: country?.name || null,
        p_location_city:    city || null,
        p_location_lat:     cityObj?.lat || null,
        p_location_lng:     cityObj?.lng || null
      });
      const r = Array.isArray(result) ? result[0] : result;

      close();

      // Show the unlock code reveal
      showCheckpointAddedModal(name, r.unlock_code, r.sequence_number, order.tracking_id, () => {
        if (typeof onSaved === 'function') onSaved();
      });
    } catch (err) {
      toast(err.message, 'error');
      saveBtn.disabled = false;
      saveBtn.style.opacity = '1';
    }
  });
}

function showCheckpointAddedModal(name, code, sequence, trackingId, onClose) {
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="code-reveal">
      <p class="code-reveal__label">${escapeHtml(trackingId)} · Checkpoint #${sequence}</p>
      <div style="font-size: 16px; font-weight: 600; margin-bottom: 18px;">${escapeHtml(name)}</div>
      <p class="code-reveal__label">Unlock Code</p>
      <div class="code-reveal__code">
        ${code.split('').map(d => `<span class="code-reveal__digit">${escapeHtml(d)}</span>`).join('')}
      </div>
      <p class="code-reveal__hint">
        Send this code to the customer via WhatsApp or email. They'll enter it on their dashboard
        to unlock this checkpoint and see the details you wrote.
      </p>
      <div class="code-reveal__actions">
        <button class="btn btn--primary btn--sm" data-copy>Copy Code</button>
      </div>
    </div>
  `;
  const { overlay, close } = openModal({
    title: 'Checkpoint Added',
    body,
    footer: `<div class="modal__actions"><button class="btn btn--primary" data-dismiss>Done</button></div>`,
    size: 'md',
    onClose
  });
  overlay.querySelector('[data-copy]').addEventListener('click', () => copyToClipboard(code));
  overlay.querySelector('[data-dismiss]').addEventListener('click', close);
}

// =========================================================
// EDIT CHECKPOINT MODAL
// =========================================================
function showEditCheckpointModal(cp, onSaved) {
  const body = document.createElement('div');

  // Find country code from name
  const countryObj = COUNTRIES.find(c => c.name === cp.location_country);

  body.innerHTML = `
    <form id="cp-edit-form" class="form-grid" style="gap: 14px; max-width: 100%;">
      <div class="form-row">
        <div class="form-field">
          <label>Checkpoint name *</label>
          <input id="cpe-name" type="text" required maxlength="120" value="${escapeHtml(cp.name)}" />
        </div>
      </div>
      <div class="form-row">
        <div class="form-field">
          <label>Details / notes</label>
          <textarea id="cpe-details" rows="4" maxlength="500">${escapeHtml(cp.details || '')}</textarea>
        </div>
      </div>
      <h4 class="modal__section-title">Location</h4>
      <div class="form-row form-row--2">
        <div class="form-field">
          <label>Country</label>
          <select id="cpe-country">
            <option value="">Select country…</option>
          </select>
        </div>
        <div class="form-field">
          <label>City</label>
          <select id="cpe-city">
            <option value="">Select country first…</option>
          </select>
        </div>
      </div>
      ${cp.unlock_code && !cp.unlocked_at ? `
        <p class="form-hint">
          Current code: <strong style="color: var(--gold); font-family: var(--font-mono);">${escapeHtml(cp.unlock_code)}</strong> — share with the customer if not already sent.
        </p>
      ` : ''}
    </form>
  `;

  const { overlay, close } = openModal({
    title: `Edit Checkpoint #${cp.sequence_number}`,
    body,
    footer: `
      <div class="modal__actions">
        <button class="btn btn--ghost" data-cancel>Cancel</button>
        <button class="btn btn--primary" data-save>Save Changes</button>
      </div>
    `,
    size: 'md'
  });

  const countrySel = overlay.querySelector('#cpe-country');
  const citySel    = overlay.querySelector('#cpe-city');

  countrySel.innerHTML = '<option value="">Select country…</option>' +
    COUNTRIES.map(c => `<option value="${c.code}" ${countryObj && c.code === countryObj.code ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('');

  function rebuildCities() {
    const country = COUNTRIES.find(c => c.code === countrySel.value);
    if (!country) {
      citySel.innerHTML = '<option value="">Select country first…</option>';
      citySel.disabled = true;
      return;
    }
    citySel.innerHTML = '<option value="">Select city…</option>' +
      country.cities.map(city => `<option value="${escapeHtml(city.name)}" ${city.name === cp.location_city ? 'selected' : ''}>${escapeHtml(city.name)}</option>`).join('');
    citySel.disabled = false;
  }
  if (countryObj) rebuildCities();
  countrySel.addEventListener('change', rebuildCities);

  overlay.querySelector('[data-cancel]').addEventListener('click', close);

  overlay.querySelector('[data-save]').addEventListener('click', async () => {
    const name    = overlay.querySelector('#cpe-name').value.trim();
    const details = overlay.querySelector('#cpe-details').value.trim();
    const cc      = countrySel.value;
    const city    = citySel.value;

    if (!name) { toast('Name is required', 'error'); return; }

    const country = COUNTRIES.find(c => c.code === cc);
    const cityObj = country?.cities.find(c => c.name === city);

    try {
      await rpc('update_checkpoint', {
        p_checkpoint_id:    cp.id,
        p_name:             name,
        p_details:          details || null,
        p_location_country: country?.name || null,
        p_location_city:    city || null,
        p_location_lat:     cityObj?.lat ?? cp.location_lat,
        p_location_lng:     cityObj?.lng ?? cp.location_lng
      });
      toast('Checkpoint updated', 'success');
      close();
      if (typeof onSaved === 'function') onSaved();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

// =========================================================
// EDIT ETA MODAL
// =========================================================
function showEditEtaModal(orderId, currentEta, onSaved) {
  const body = document.createElement('div');
  body.innerHTML = `
    <form class="form-grid" style="gap: 14px; max-width: 100%;">
      <div class="form-row">
        <div class="form-field">
          <label>Estimated delivery date</label>
          <input id="eta-input" type="date" value="${currentEta || ''}" />
          <p class="form-hint">The customer will be notified of any changes.</p>
        </div>
      </div>
    </form>
  `;
  const { overlay, close } = openModal({
    title: 'Update ETA',
    body,
    footer: `
      <div class="modal__actions">
        <button class="btn btn--ghost" data-cancel>Cancel</button>
        <button class="btn btn--primary" data-save>Save</button>
      </div>
    `,
    size: 'sm'
  });
  overlay.querySelector('[data-cancel]').addEventListener('click', close);
  overlay.querySelector('[data-save]').addEventListener('click', async () => {
    const newEta = overlay.querySelector('#eta-input').value || null;
    try {
      await rpc('update_order_eta', {
        p_order_id:           orderId,
        p_estimated_delivery: newEta
      });
      toast('ETA updated', 'success');
      close();
      if (typeof onSaved === 'function') onSaved();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

// =========================================================
// USERS — same as before
// =========================================================
let USERS_FILTER = { search: '', role: '' };

function initUsersFilters() {
  const search = document.getElementById('users-search');
  const role   = document.getElementById('users-role-filter');
  let t;
  search?.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => { USERS_FILTER.search = search.value.trim().toLowerCase(); renderUsersTable(); }, 200);
  });
  role?.addEventListener('change', () => { USERS_FILTER.role = role.value; renderUsersTable(); });
  document.getElementById('add-user-btn')?.addEventListener('click', showAddUserModal);
}

async function loadUsers() {
  try {
    USERS_CACHE = await api('users?select=*&order=created_at.desc');
    renderUsersTable();
  } catch (err) {
    document.getElementById('users-tbody').innerHTML =
      `<tr><td colspan="5" class="td-empty">Failed to load: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function renderUsersTable() {
  const tbody = document.getElementById('users-tbody');
  if (!tbody) return;
  let f = USERS_CACHE;
  if (USERS_FILTER.role) f = f.filter(u => u.role === USERS_FILTER.role);
  if (USERS_FILTER.search) {
    const q = USERS_FILTER.search;
    f = f.filter(u => u.email?.toLowerCase().includes(q) || u.full_name?.toLowerCase().includes(q));
  }
  if (f.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="td-empty">No users match.</td></tr>`;
    return;
  }
  tbody.innerHTML = f.map(u => `
    <tr>
      <td>${escapeHtml(u.full_name || '—')}</td>
      <td class="td-secondary">${escapeHtml(u.email)}</td>
      <td><span class="status-badge ${u.role === 'admin' ? 'status--warning' : 'status--info'}">${u.role === 'admin' ? 'Admin' : 'Customer'}</span></td>
      <td class="td-secondary">${formatDate(u.created_at)}</td>
      <td class="td-actions"><button class="btn btn--ghost btn--sm" data-action="edit-user" data-user-id="${u.id}">Edit</button></td>
    </tr>
  `).join('');
  tbody.querySelectorAll('[data-action="edit-user"]').forEach(btn => {
    btn.addEventListener('click', () => showEditUserModal(btn.dataset.userId));
  });
}

function showAddUserModal() {
  const body = document.createElement('div');
  body.innerHTML = `
    <form class="form-grid" style="gap: 14px;">
      <div class="form-row form-row--2">
        <div class="form-field"><label>Email *</label><input id="new-user-email" type="email" required placeholder="user@example.com" /></div>
        <div class="form-field"><label>Password *</label><input id="new-user-password" type="password" required minlength="6" placeholder="Min 6 characters" /></div>
      </div>
      <div class="form-row form-row--2">
        <div class="form-field"><label>Full name</label><input id="new-user-name" type="text" placeholder="Jane Doe" /></div>
        <div class="form-field">
          <label>Role</label>
          <select id="new-user-role">
            <option value="user">Customer</option>
            <option value="admin">Admin</option>
          </select>
        </div>
      </div>
      <p class="form-hint">After creating, you may be signed in as the new user. You'll need to sign back in as admin.</p>
    </form>
  `;
  const { overlay, close } = openModal({
    title: 'Add New User',
    body,
    footer: `<div class="modal__actions"><button class="btn btn--ghost" data-cancel>Cancel</button><button class="btn btn--primary" data-save>Create User</button></div>`,
    size: 'md'
  });
  overlay.querySelector('[data-cancel]').addEventListener('click', close);
  overlay.querySelector('[data-save]').addEventListener('click', async () => {
    const email    = overlay.querySelector('#new-user-email').value.trim();
    const password = overlay.querySelector('#new-user-password').value;
    const fullName = overlay.querySelector('#new-user-name').value.trim();
    const role     = overlay.querySelector('#new-user-role').value;
    if (!email || !password) return toast('Email and password required', 'error');

    const saveBtn = overlay.querySelector('[data-save]');
    saveBtn.disabled = true; saveBtn.style.opacity = '0.7';
    try {
      const { error } = await supabase.auth.signUp({
        email, password,
        options: { data: { full_name: fullName, role } }
      });
      if (error) throw error;
      toast('User created. You may need to sign back in as admin.', 'success');
      close();
      setTimeout(() => window.location.reload(), 1500);
    } catch (err) {
      toast(err.message, 'error');
      saveBtn.disabled = false; saveBtn.style.opacity = '1';
    }
  });
}

function showEditUserModal(userId) {
  const user = USERS_CACHE.find(u => u.id === userId);
  if (!user) return;
  const body = document.createElement('div');
  body.innerHTML = `
    <form class="form-grid" style="gap: 14px;">
      <div class="form-row"><div class="form-field"><label>Email</label><input type="email" value="${escapeHtml(user.email)}" disabled /></div></div>
      <div class="form-row form-row--2">
        <div class="form-field"><label>Full name</label><input id="edit-user-name" type="text" value="${escapeHtml(user.full_name || '')}" /></div>
        <div class="form-field"><label>Phone</label><input id="edit-user-phone" type="tel" value="${escapeHtml(user.phone || '')}" /></div>
      </div>
      <div class="form-row"><div class="form-field"><label>Role</label>
        <select id="edit-user-role">
          <option value="user" ${user.role === 'user' ? 'selected' : ''}>Customer</option>
          <option value="admin" ${user.role === 'admin' ? 'selected' : ''}>Admin</option>
        </select>
      </div></div>
    </form>
  `;
  const { overlay, close } = openModal({
    title: 'Edit User',
    body,
    footer: `<div class="modal__actions"><button class="btn btn--ghost" data-cancel>Cancel</button><button class="btn btn--primary" data-save>Save Changes</button></div>`,
    size: 'md'
  });
  overlay.querySelector('[data-cancel]').addEventListener('click', close);
  overlay.querySelector('[data-save]').addEventListener('click', async () => {
    const fullName = overlay.querySelector('#edit-user-name').value.trim();
    const phone    = overlay.querySelector('#edit-user-phone').value.trim();
    const role     = overlay.querySelector('#edit-user-role').value;
    try {
      await api(`users?id=eq.${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ full_name: fullName, phone, role })
      });
      toast('User updated', 'success');
      close();
      loadUsers();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

// =========================================================
// ANALYTICS — adapted to checkpoints
// =========================================================
async function loadAnalytics() {
  try {
    const orders = await api('admin_orders_view?select=*');
    renderStatusDonut(orders);
    renderTimelineChart(orders);
    renderTopDestinations(orders);
    renderCheckpointDistribution(orders);
  } catch (err) {
    toast(err.message, 'error');
  }
}

function renderStatusDonut(orders) {
  const root = document.getElementById('chart-status');
  const counts = { active: 0, delivered: 0, on_hold: 0, cancelled: 0 };
  orders.forEach(o => { counts[o.status] = (counts[o.status] || 0) + 1; });
  const total = orders.length || 1;
  const segments = [
    { key: 'active',    label: 'In Transit', color: '#60A5FA' },
    { key: 'delivered', label: 'Delivered',  color: '#4ADE80' },
    { key: 'on_hold',   label: 'On Hold',    color: '#FBBF24' },
    { key: 'cancelled', label: 'Cancelled',  color: '#F87171' }
  ];
  const radius = 70;
  const circ = 2 * Math.PI * radius;
  let offset = 0;
  const arcs = segments.map(s => {
    const value = counts[s.key];
    const len = (value / total) * circ;
    const arc = `<circle cx="100" cy="100" r="${radius}" fill="none" stroke="${s.color}" stroke-width="22" stroke-dasharray="${len} ${circ}" stroke-dashoffset="-${offset}" transform="rotate(-90 100 100)" />`;
    offset += len;
    return arc;
  }).join('');
  root.innerHTML = `
    <div class="donut-wrap">
      <svg viewBox="0 0 200 200" width="180" height="180">
        <circle cx="100" cy="100" r="${radius}" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="22" />
        ${arcs}
        <text x="100" y="96" text-anchor="middle" fill="var(--text)" font-family="var(--font-display)" font-size="28" font-weight="700">${orders.length}</text>
        <text x="100" y="116" text-anchor="middle" fill="var(--text-muted)" font-family="var(--font-mono)" font-size="10" letter-spacing="0.14em">SHIPMENTS</text>
      </svg>
      <div class="donut-legend">
        ${segments.map(s => `
          <div class="donut-legend__item">
            <span class="donut-legend__dot" style="background: ${s.color}"></span>
            <span>${s.label}</span>
            <span class="donut-legend__count">${counts[s.key]}</span>
          </div>`).join('')}
      </div>
    </div>`;
}

function renderTimelineChart(orders) {
  const root = document.getElementById('chart-timeline');
  const days = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate() - i);
    days.push({ date: d, count: 0 });
  }
  orders.forEach(o => {
    const d = new Date(o.created_at); d.setHours(0,0,0,0);
    const day = days.find(x => x.date.getTime() === d.getTime());
    if (day) day.count++;
  });
  const max = Math.max(...days.map(d => d.count), 1);
  const W = 400, H = 180, p = 20;
  const stepX = (W - p * 2) / (days.length - 1);
  const points = days.map((d, i) => {
    const x = p + i * stepX;
    const y = H - p - ((d.count / max) * (H - p * 2));
    return `${x},${y}`;
  }).join(' ');
  root.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" width="100%">
      <defs><linearGradient id="tg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D4A24C" stop-opacity="0.4"/><stop offset="1" stop-color="#D4A24C" stop-opacity="0"/></linearGradient></defs>
      <path d="M ${p},${H-p} L ${points.split(' ').join(' L ')} L ${W-p},${H-p} Z" fill="url(#tg)"/>
      <path d="M ${points.split(' ').join(' L ')}" fill="none" stroke="#D4A24C" stroke-width="2"/>
      <text x="${p}" y="${H-4}" fill="var(--text-muted)" font-size="10" font-family="var(--font-mono)">${days[0].date.toLocaleDateString(undefined, {month:'short', day:'numeric'})}</text>
      <text x="${W-p}" y="${H-4}" text-anchor="end" fill="var(--text-muted)" font-size="10" font-family="var(--font-mono)">Today</text>
    </svg>`;
}

function renderTopDestinations(orders) {
  const root = document.getElementById('chart-destinations');
  const counts = {};
  orders.forEach(o => { counts[o.dest_country] = (counts[o.dest_country] || 0) + 1; });
  const sorted = Object.entries(counts).sort((a,b) => b[1] - a[1]).slice(0, 6);
  const max = sorted[0]?.[1] || 1;
  if (sorted.length === 0) { root.innerHTML = `<p style="color: var(--text-muted); font-size: 13px;">No data yet</p>`; return; }
  root.innerHTML = `
    <div class="bar-chart">
      ${sorted.map(([country, count]) => `
        <div class="bar-chart__row">
          <div class="bar-chart__label">${escapeHtml(country)}</div>
          <div class="bar-chart__track"><div class="bar-chart__fill" style="width: ${(count/max)*100}%"></div></div>
          <div class="bar-chart__value">${count}</div>
        </div>`).join('')}
    </div>`;
}

function renderCheckpointDistribution(orders) {
  const root = document.getElementById('chart-stages');
  // Distribution of checkpoint counts per order
  const buckets = { '1–2': 0, '3–4': 0, '5–6': 0, '7–10': 0, '11+': 0 };
  orders.forEach(o => {
    const t = o.total_checkpoints || 0;
    if      (t <= 2)  buckets['1–2']++;
    else if (t <= 4)  buckets['3–4']++;
    else if (t <= 6)  buckets['5–6']++;
    else if (t <= 10) buckets['7–10']++;
    else              buckets['11+']++;
  });
  const max = Math.max(...Object.values(buckets), 1);
  if (orders.length === 0) {
    root.innerHTML = `<p style="color: var(--text-muted); font-size: 13px;">No shipments yet</p>`;
    return;
  }
  root.innerHTML = `
    <div class="bar-chart">
      ${Object.entries(buckets).map(([label, count]) => `
        <div class="bar-chart__row">
          <div class="bar-chart__label">${label} checkpoints</div>
          <div class="bar-chart__track"><div class="bar-chart__fill" style="width: ${(count/max)*100}%"></div></div>
          <div class="bar-chart__value">${count}</div>
        </div>`).join('')}
    </div>`;
}

// =========================================================
// ACTIVITY LOG
// =========================================================
async function loadActivity() {
  const tbody = document.getElementById('activity-tbody');
  try {
    const [logs, users] = await Promise.all([
      api('activity_log?select=*&order=created_at.desc&limit=100'),
      api('users?select=id,email,full_name')
    ]);
    if (logs.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4" class="td-empty">No activity yet.</td></tr>`;
      return;
    }
    const userMap = new Map(users.map(u => [u.id, u]));
    tbody.innerHTML = logs.map(l => {
      const admin = userMap.get(l.admin_id);
      const details = l.details ? Object.entries(l.details).map(([k,v]) => `<strong>${escapeHtml(k)}:</strong> ${escapeHtml(String(v))}`).join('  ·  ') : '—';
      return `
        <tr>
          <td class="td-secondary">${formatDate(l.created_at, { withTime: true })}</td>
          <td><span class="status-badge status--info">${escapeHtml(l.action)}</span></td>
          <td class="td-secondary">${details}</td>
          <td>${escapeHtml(admin?.email || '—')}</td>
        </tr>`;
    }).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="4" class="td-empty">Failed to load: ${escapeHtml(err.message)}</td></tr>`;
  }
}

// =========================================================
// SETTINGS
// =========================================================
function initSettingsForms() {
  document.getElementById('settings-profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fullName = document.getElementById('settings-name').value.trim();
    const phone    = document.getElementById('settings-phone').value.trim();
    try {
      await api(`users?id=eq.${CURRENT_ADMIN.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ full_name: fullName, phone })
      });
      CURRENT_ADMIN.full_name = fullName;
      document.getElementById('admin-name').textContent = fullName || 'Admin';
      toast('Profile updated', 'success');
    } catch (err) { toast(err.message, 'error'); }
  });

  document.getElementById('settings-password-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const np = document.getElementById('new-password').value;
    const cp = document.getElementById('confirm-password').value;
    if (np.length < 6) return toast('Password must be at least 6 characters', 'error');
    if (np !== cp)     return toast('Passwords don\u2019t match', 'error');
    try {
      const { error } = await supabase.auth.updateUser({ password: np });
      if (error) throw error;
      toast('Password updated', 'success');
      document.getElementById('new-password').value = '';
      document.getElementById('confirm-password').value = '';
    } catch (err) { toast(err.message, 'error'); }
  });
}

function loadSettings() {
  document.getElementById('settings-name').value  = CURRENT_ADMIN.full_name || '';
  document.getElementById('settings-email').value = CURRENT_ADMIN.email || '';
  document.getElementById('settings-phone').value = CURRENT_ADMIN.phone || '';
}
