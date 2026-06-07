// =========================================================
// VAULT — Stylized World Map
// Real, accurate geography sourced from world-atlas TopoJSON CDN
// Uses d3-geo + topojson via ESM imports
// =========================================================

import * as d3      from 'https://esm.sh/d3-geo@3';
import * as topojson from 'https://esm.sh/topojson-client@3';

export const MAP_W = 1000;
export const MAP_H = 500;

// =========================================================
// Cached geo data (fetched once)
// =========================================================
let WORLD_DATA = null;
let LOADING_PROMISE = null;

async function loadWorldData() {
  if (WORLD_DATA) return WORLD_DATA;
  if (LOADING_PROMISE) return LOADING_PROMISE;

  LOADING_PROMISE = (async () => {
    try {
      // World-atlas 110m countries — small, accurate, free
      const res = await fetch('https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json');
      const topology = await res.json();
      const countries = topojson.feature(topology, topology.objects.countries);
      WORLD_DATA = countries;
      return countries;
    } catch (err) {
      console.error('Failed to load world map data:', err);
      WORLD_DATA = { type: 'FeatureCollection', features: [] };
      return WORLD_DATA;
    }
  })();
  return LOADING_PROMISE;
}

// =========================================================
// Projection
// Equirectangular: lng [-180, 180] → x [0, 1000], lat [85, -55] → y [0, 500]
// Slightly clip lat to keep continents centered nicely
// =========================================================
const projection = d3.geoEquirectangular()
  .scale(MAP_W / (2 * Math.PI))
  .translate([MAP_W / 2, MAP_H / 2 - 30]);

const pathGen = d3.geoPath(projection);

export function projectLngLat(lng, lat) {
  const p = projection([lng, lat]);
  if (!p) return { x: MAP_W / 2, y: MAP_H / 2 };
  return { x: p[0], y: p[1] };
}

export function unprojectXY(x, y) {
  const p = projection.invert([x, y]);
  if (!p) return { lng: 0, lat: 0 };
  return { lng: p[0], lat: p[1] };
}

// =========================================================
// Build the map — returns HTML string
// While the world data loads, returns a placeholder; the caller
// can call refreshMaps() later to swap in real continents.
// =========================================================

// Track all rendered maps so we can refresh once data arrives
const RENDERED_MAPS = new WeakMap();

export function buildMapSVG({
  pins = [],
  draggable = false,
  pulseLast = true,
  showRoute = true,
  showOriginDest = null
} = {}) {

  const continentsHTML = WORLD_DATA
    ? buildContinentsPath()
    : '<g class="map-continents-loading"></g>';

  // Pins
  const pinMarkers = pins.map((pin, i) => {
    const isLast = i === pins.length - 1;
    const { x, y } = projectLngLat(pin.lng, pin.lat);
    const id = pin.id || `pin-${i}`;
    return `
      <g class="map-pin ${isLast && pulseLast ? 'map-pin--pulse' : ''} ${draggable ? 'map-pin--draggable' : ''}"
         data-pin-id="${id}"
         data-pin-idx="${i}"
         transform="translate(${x.toFixed(1)}, ${y.toFixed(1)})">
        ${isLast && pulseLast ? `
          <circle r="10" fill="none" stroke="#D4A24C" stroke-width="1.5" opacity="0.5" class="map-pin__pulse-ring"/>
          <circle r="10" fill="none" stroke="#D4A24C" stroke-width="1.5" opacity="0.3" class="map-pin__pulse-ring map-pin__pulse-ring--delay"/>
        ` : ''}
        <ellipse cx="0" cy="3" rx="7" ry="2" fill="rgba(0,0,0,0.5)"/>
        <circle r="8" fill="#131F3A" stroke="#D4A24C" stroke-width="2"/>
        <circle r="3.5" fill="#D4A24C"/>
        <g transform="translate(0, -18)">
          <rect x="-9" y="-7" width="18" height="14" rx="3" fill="#0A1220" stroke="rgba(212,162,76,0.45)" stroke-width="1"/>
          <text y="3" text-anchor="middle"
                fill="#D4A24C"
                font-family="JetBrains Mono, monospace"
                font-size="9"
                font-weight="700">${i + 1}</text>
        </g>
      </g>
    `;
  }).join('');

  // Origin/Dest overlay
  let originDestHTML = '';
  if (showOriginDest && showOriginDest.origin && showOriginDest.dest) {
    const o = projectLngLat(showOriginDest.origin.lng, showOriginDest.origin.lat);
    const d = projectLngLat(showOriginDest.dest.lng,   showOriginDest.dest.lat);
    originDestHTML = `
      <g class="map-od-route">
        ${buildCurvedSegment(showOriginDest.origin, showOriginDest.dest, 'rgba(96,165,250,0.4)', '5,4')}
      </g>
      <g class="map-od-marker" transform="translate(${o.x.toFixed(1)}, ${o.y.toFixed(1)})">
        <circle r="6" fill="none" stroke="rgba(96,165,250,0.5)" stroke-width="1"/>
        <circle r="3" fill="#60A5FA"/>
      </g>
      <g class="map-od-marker" transform="translate(${d.x.toFixed(1)}, ${d.y.toFixed(1)})">
        <circle r="6" fill="none" stroke="rgba(96,165,250,0.5)" stroke-width="1"/>
        <circle r="3" fill="none" stroke="#60A5FA" stroke-width="1.5"/>
      </g>
    `;
  }

  // Route between checkpoints
  const routeHTML = (showRoute && pins.length >= 2)
    ? pins.slice(0, -1).map((p, i) => buildCurvedSegment(p, pins[i + 1], 'rgba(212,162,76,0.7)', '5,3')).join('')
    : '';

  // Unique id for refresh
  const mapId = `map-${Math.random().toString(36).slice(2, 9)}`;

  const svgHTML = `
    <svg viewBox="0 0 ${MAP_W} ${MAP_H}"
         preserveAspectRatio="xMidYMid meet"
         class="vault-map ${draggable ? 'vault-map--draggable' : ''}"
         data-map-id="${mapId}"
         xmlns="http://www.w3.org/2000/svg">

      <defs>
        <radialGradient id="oceanGrad-${mapId}" cx="50%" cy="50%" r="70%">
          <stop offset="0%"   stop-color="rgba(96,165,250,0.04)"/>
          <stop offset="100%" stop-color="rgba(10,18,32,0)"/>
        </radialGradient>
        <linearGradient id="continentGrad-${mapId}" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%"   stop-color="rgba(212,162,76,0.13)"/>
          <stop offset="100%" stop-color="rgba(212,162,76,0.06)"/>
        </linearGradient>
        <pattern id="dotGrid-${mapId}" x="0" y="0" width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="0.5" fill="rgba(255,255,255,0.04)"/>
        </pattern>
      </defs>

      <!-- Background -->
      <rect width="${MAP_W}" height="${MAP_H}" fill="url(#oceanGrad-${mapId})"/>
      <rect width="${MAP_W}" height="${MAP_H}" fill="url(#dotGrid-${mapId})"/>

      <!-- Graticule -->
      <g class="map-graticule">${buildGraticule()}</g>

      <!-- Continents -->
      <g class="map-continents" data-map-id="${mapId}" data-grad="url(#continentGrad-${mapId})">
        ${continentsHTML}
      </g>

      <!-- Origin/Destination -->
      ${originDestHTML}

      <!-- Checkpoint route -->
      ${routeHTML ? `<g class="map-route">${routeHTML}</g>` : ''}

      <!-- Checkpoint pins -->
      <g class="map-pins">${pinMarkers}</g>
    </svg>
  `;

  // Kick off loading if not already done; refresh maps when ready
  if (!WORLD_DATA) {
    loadWorldData().then(() => {
      // Refresh all maps in the document
      document.querySelectorAll('.map-continents[data-map-id]').forEach(g => {
        g.innerHTML = buildContinentsPath(g.dataset.grad);
      });
    });
  }

  return svgHTML;
}

// =========================================================
// Build continent paths from loaded TopoJSON
// =========================================================
function buildContinentsPath(gradFill = 'url(#continentGrad)') {
  if (!WORLD_DATA || !WORLD_DATA.features) return '';
  return WORLD_DATA.features.map(feature => {
    const d = pathGen(feature);
    if (!d) return '';
    return `<path d="${d}" fill="${gradFill}" stroke="rgba(212,162,76,0.38)" stroke-width="0.5" stroke-linejoin="round"/>`;
  }).join('');
}

// =========================================================
// Curved route segment
// =========================================================
function buildCurvedSegment(from, to, color, dash) {
  const a = projectLngLat(from.lng, from.lat);
  const b = projectLngLat(to.lng,   to.lat);

  const midX = (a.x + b.x) / 2;
  const midY = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist < 1) return '';

  const curveAmount = Math.min(dist * 0.2, 60);
  const perpX = -dy / dist;
  const perpY = -Math.abs(dx / dist);
  const cx = midX + perpX * curveAmount;
  const cy = midY + perpY * curveAmount;

  return `<path d="M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}"
                fill="none"
                stroke="${color}"
                stroke-width="1.5"
                stroke-dasharray="${dash}"
                class="map-route-segment"/>`;
}

// =========================================================
// Graticule
// =========================================================
function buildGraticule() {
  const lines = [];
  for (let lat = -60; lat <= 60; lat += 30) {
    if (lat === 0) continue;
    const a = projectLngLat(-180, lat);
    const b = projectLngLat(180, lat);
    lines.push(`<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="rgba(255,255,255,0.025)" stroke-width="0.4" stroke-dasharray="2,5"/>`);
  }
  // Equator
  const eqA = projectLngLat(-180, 0);
  const eqB = projectLngLat(180, 0);
  lines.push(`<line x1="${eqA.x.toFixed(1)}" y1="${eqA.y.toFixed(1)}" x2="${eqB.x.toFixed(1)}" y2="${eqB.y.toFixed(1)}" stroke="rgba(212,162,76,0.06)" stroke-width="0.5"/>`);
  // Longitude
  for (let lng = -150; lng <= 150; lng += 30) {
    if (lng === 0) continue;
    const t = projectLngLat(lng, 85);
    const b = projectLngLat(lng, -60);
    lines.push(`<line x1="${t.x.toFixed(1)}" y1="${t.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="rgba(255,255,255,0.025)" stroke-width="0.4" stroke-dasharray="2,5"/>`);
  }
  const pmT = projectLngLat(0, 85);
  const pmB = projectLngLat(0, -60);
  lines.push(`<line x1="${pmT.x.toFixed(1)}" y1="${pmT.y.toFixed(1)}" x2="${pmB.x.toFixed(1)}" y2="${pmB.y.toFixed(1)}" stroke="rgba(212,162,76,0.06)" stroke-width="0.5"/>`);
  return lines.join('');
}

// =========================================================
// Drag support
// =========================================================
export function makeMapDraggable(svgEl, onPinMove) {
  if (!svgEl) return () => {};

  let dragging = null;
  const svgPoint = svgEl.createSVGPoint();

  function getMousePoint(clientX, clientY) {
    svgPoint.x = clientX;
    svgPoint.y = clientY;
    const ctm = svgEl.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const t = svgPoint.matrixTransform(ctm.inverse());
    return { x: t.x, y: t.y };
  }

  function onPointerDown(e) {
    const target = e.target.closest('.map-pin--draggable');
    if (!target) return;
    e.preventDefault?.();
    dragging = { pin: target, pinId: target.dataset.pinId };
    target.classList.add('is-dragging');
    document.body.style.cursor = 'grabbing';
  }

  function onPointerMove(clientX, clientY) {
    if (!dragging) return;
    const { x, y } = getMousePoint(clientX, clientY);
    const cx = Math.max(0, Math.min(MAP_W, x));
    const cy = Math.max(0, Math.min(MAP_H, y));
    dragging.pin.setAttribute('transform', `translate(${cx.toFixed(1)}, ${cy.toFixed(1)})`);
    dragging.lastX = cx;
    dragging.lastY = cy;
  }

  function onPointerUp() {
    if (!dragging) return;
    dragging.pin.classList.remove('is-dragging');
    document.body.style.cursor = '';
    if (dragging.lastX !== undefined && onPinMove) {
      const { lng, lat } = unprojectXY(dragging.lastX, dragging.lastY);
      onPinMove(dragging.pinId, lat, lng);
    }
    dragging = null;
  }

  const mouseDown = (e) => onPointerDown(e);
  const mouseMove = (e) => { if (dragging) { e.preventDefault(); onPointerMove(e.clientX, e.clientY); } };
  const mouseUp   = () => onPointerUp();

  const touchStart = (e) => {
    if (e.touches.length === 1) onPointerDown({ target: e.target, preventDefault: () => e.preventDefault() });
  };
  const touchMove = (e) => {
    if (dragging && e.touches.length === 1) { e.preventDefault(); onPointerMove(e.touches[0].clientX, e.touches[0].clientY); }
  };
  const touchEnd = () => onPointerUp();

  svgEl.addEventListener('mousedown', mouseDown);
  window.addEventListener('mousemove', mouseMove);
  window.addEventListener('mouseup',   mouseUp);
  svgEl.addEventListener('touchstart', touchStart, { passive: false });
  window.addEventListener('touchmove', touchMove,  { passive: false });
  window.addEventListener('touchend',  touchEnd);

  return () => {
    svgEl.removeEventListener('mousedown', mouseDown);
    window.removeEventListener('mousemove', mouseMove);
    window.removeEventListener('mouseup',   mouseUp);
    svgEl.removeEventListener('touchstart', touchStart);
    window.removeEventListener('touchmove', touchMove);
    window.removeEventListener('touchend',  touchEnd);
  };
}
