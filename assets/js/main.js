// =========================================================
// ShipTrack — Shared Dashboard Logic
// Sidebar nav, mobile drawer, view switching, touch support
// =========================================================

(function () {
  'use strict';

  const sidebar  = document.getElementById('sidebar');
  const overlay  = document.getElementById('sidebar-overlay');
  const menuBtn  = document.getElementById('menu-toggle');
  const navLinks = document.querySelectorAll('.nav-link[data-section]');
  const views    = document.querySelectorAll('.view[data-view]');

  // ================================================================
  // View switching
  // ================================================================
  function showView(name) {
    // Update nav links
    navLinks.forEach((link) => {
      link.classList.toggle('is-active', link.dataset.section === name);
    });

    // Update views
    views.forEach((view) => {
      const active = view.dataset.view === name;
      if (active) {
        view.classList.add('is-active');
        // Re-trigger animation by removing and re-adding class
        view.style.animation = 'none';
        void view.offsetWidth; // reflow
        view.style.animation = '';
      } else {
        view.classList.remove('is-active');
      }
    });

    // Update URL hash (no page jump)
    if (history.replaceState) {
      history.replaceState(null, '', '#' + name);
    }
  }

  // Wire nav links
  navLinks.forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const section = link.dataset.section;
      if (!section) return;
      showView(section);
      closeSidebar();
    });
  });

  // "data-jump" buttons (e.g. "New Order" button jumping to create section)
  document.querySelectorAll('[data-jump]').forEach((btn) => {
    btn.addEventListener('click', () => showView(btn.dataset.jump));
  });

  // Hash-based deep linking on load
  function syncFromHash() {
    const hash = window.location.hash.replace('#', '').trim();
    if (hash && document.querySelector(`.view[data-view="${hash}"]`)) {
      showView(hash);
    }
  }
  window.addEventListener('hashchange', syncFromHash);
  syncFromHash();

  // ================================================================
  // Mobile sidebar drawer
  // ================================================================
  function openSidebar() {
    if (!sidebar) return;
    sidebar.classList.add('is-open');
    sidebar.setAttribute('aria-hidden', 'false');
    if (overlay) {
      overlay.classList.add('is-visible');
      overlay.setAttribute('aria-hidden', 'false');
    }
    document.body.style.overflow = 'hidden'; // prevent body scroll
    menuBtn?.setAttribute('aria-expanded', 'true');
  }

  function closeSidebar() {
    if (!sidebar) return;
    sidebar.classList.remove('is-open');
    sidebar.setAttribute('aria-hidden', 'true');
    if (overlay) {
      overlay.classList.remove('is-visible');
      overlay.setAttribute('aria-hidden', 'true');
    }
    document.body.style.overflow = '';
    menuBtn?.setAttribute('aria-expanded', 'false');
  }

  function isDesktop() {
    return window.innerWidth > 860;
  }

  // Hamburger toggle
  menuBtn?.addEventListener('click', () => {
    if (sidebar?.classList.contains('is-open')) {
      closeSidebar();
    } else {
      openSidebar();
    }
  });

  // Overlay click closes sidebar
  overlay?.addEventListener('click', closeSidebar);

  // Close on resize to desktop (avoid locked body scroll)
  window.addEventListener('resize', () => {
    if (isDesktop()) {
      closeSidebar();
    }
  }, { passive: true });

  // Swipe-to-close on sidebar (touch devices)
  let touchStartX = 0;
  let touchStartY = 0;

  sidebar?.addEventListener('touchstart', (e) => {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });

  sidebar?.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = Math.abs(e.changedTouches[0].clientY - touchStartY);
    // Swipe left to close (horizontal swipe, not vertical scroll)
    if (dx < -60 && dy < 40) {
      closeSidebar();
    }
  }, { passive: true });

  // Swipe-from-left-edge to open (mobile gesture)
  let edgeSwipeStartX = 0;
  document.addEventListener('touchstart', (e) => {
    edgeSwipeStartX = e.touches[0].clientX;
  }, { passive: true });

  document.addEventListener('touchend', (e) => {
    if (isDesktop()) return;
    if (sidebar?.classList.contains('is-open')) return;
    const dx = e.changedTouches[0].clientX - edgeSwipeStartX;
    const dy = Math.abs(e.changedTouches[0].clientY - e.touches?.[0]?.clientY || 0);
    // Only open if swipe started within 20px of left edge
    if (edgeSwipeStartX < 20 && dx > 60) {
      openSidebar();
    }
  }, { passive: true });

  // Escape key closes sidebar
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sidebar?.classList.contains('is-open')) {
      closeSidebar();
    }
  });

  // ================================================================
  // Scroll position memory per view
  // ================================================================
  const scrollPositions = {};
  const content = document.getElementById('content');

  navLinks.forEach((link) => {
    link.addEventListener('click', () => {
      // Save current scroll before switching
      const current = document.querySelector('.view.is-active');
      if (current) {
        scrollPositions[current.dataset.view] = content?.scrollTop || window.scrollY;
      }
    });
  });

})();
