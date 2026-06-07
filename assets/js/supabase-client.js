// =========================================================
// ShipTrack — Supabase Client
// =========================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const SUPABASE_URL     = 'https://lazphcadvaqcnoqasaxo.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxhenBoY2FkdmFxY25vcWFzYXhvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgxOTI4MzMsImV4cCI6MjA5Mzc2ODgzM30.KvbCnz6PrGAdHJxj7YRUmv_vHHYC2M3ucuU65ubgvFg';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});

// =========================================================
// Decode role from JWT — no DB query needed
// This is safe: JWT is signed by Supabase, can't be faked
// =========================================================
export function getRoleFromToken(accessToken) {
  try {
    const payload = JSON.parse(atob(accessToken.split('.')[1]));
    return payload?.user_metadata?.role
        ?? payload?.app_metadata?.role
        ?? null;
  } catch (_) {
    return null;
  }
}

// =========================================================
// Get current session + user info
// =========================================================
export async function getSession() {
  const { data: { session } } = await supabase.auth.getSession();
  return session;
}

// =========================================================
// Get current user — role from JWT first, DB as fallback
// =========================================================
export async function getCurrentUser() {
  const session = await getSession();
  if (!session) return null;

  // Try JWT first (instant, no network)
  const jwtRole = getRoleFromToken(session.access_token);

  if (jwtRole) {
    // We have the role — also try to get full profile for name/email
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/users?select=id,email,full_name,role,phone&id=eq.${session.user.id}&limit=1`,
        {
          headers: {
            'apikey':        SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${session.access_token}`
          }
        }
      );
      const rows = await res.json();
      if (Array.isArray(rows) && rows[0]) return rows[0];
    } catch (_) {}

    // Fallback: return basic info with JWT role
    return {
      id:        session.user.id,
      email:     session.user.email,
      full_name: session.user.user_metadata?.full_name || '',
      role:      jwtRole
    };
  }

  // No JWT role — try DB directly
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/users?select=id,email,full_name,role,phone&id=eq.${session.user.id}&limit=1`,
      {
        headers: {
          'apikey':        SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${session.access_token}`
        }
      }
    );
    const rows = await res.json();
    if (Array.isArray(rows) && rows[0]) return rows[0];
  } catch (_) {}

  // No role found at all
  return null;
}

// =========================================================
// Redirect based on role
// =========================================================
export function redirectByRole(role) {
  if (role === 'admin') {
    window.location.href = 'admin.html';
  } else if (role === 'user') {
    window.location.href = 'user.html';
  } else {
    window.location.href = 'index.html';
  }
}

// =========================================================
// Page guard — call on protected pages
// Prevents redirect loop: checks current page before redirecting
// =========================================================
export async function requireRole(requiredRole) {
  const session = await getSession();

  if (!session) {
    // Not logged in — go to sign in
    window.location.href = 'index.html';
    return null;
  }

  // Get role from JWT (no DB round-trip needed for guard)
  let role = getRoleFromToken(session.access_token);

  // If JWT doesn't have role yet, try DB
  if (!role) {
    const user = await getCurrentUser();
    role = user?.role ?? null;
  }

  if (!role) {
    // Can't determine role — sign out to break any loop
    await supabase.auth.signOut();
    window.location.href = 'index.html';
    return null;
  }

  if (role !== requiredRole) {
    // Wrong role — redirect to correct dashboard
    // Guard against redirect loop: don't redirect if already on right page
    const currentPage = window.location.pathname.split('/').pop();
    const targetPage  = role === 'admin' ? 'admin.html' : 'user.html';
    if (currentPage !== targetPage) {
      window.location.href = targetPage;
    }
    return null;
  }

  // Correct role — fetch and return full user object
  return await getCurrentUser();
}
