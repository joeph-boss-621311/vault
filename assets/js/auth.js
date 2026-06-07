// =========================================================
// ShipTrack — Auth (Sign In)
// =========================================================

import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY, getRoleFromToken, redirectByRole } from './supabase-client.js';

const form           = document.getElementById('signin-form');
const message        = document.getElementById('auth-message');
const passwordToggle = document.querySelector('[data-toggle-password]');
const passwordInput  = document.getElementById('password');

// Already logged in? Redirect immediately (no loop risk — index.html only)
(async function checkSession() {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    const role = getRoleFromToken(session.access_token);
    if (role) redirectByRole(role);
  } catch (_) {}
})();

// Password visibility toggle
if (passwordToggle && passwordInput) {
  passwordToggle.addEventListener('click', () => {
    const isPassword = passwordInput.type === 'password';
    passwordInput.type = isPassword ? 'text' : 'password';
    passwordToggle.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
  });
}

// Sign-in form submit
form?.addEventListener('submit', async (e) => {
  e.preventDefault();

  const email    = form.email.value.trim();
  const password = form.password.value;

  setMessage('Signing in…', '');
  toggleSubmitting(true);

  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;

    const accessToken = data.session.access_token;

    // Step 1: Try JWT (fastest — role baked into token by our SQL fix)
    let role = getRoleFromToken(accessToken);

    // Step 2: JWT doesn't have role yet — fetch from DB with auth header
    if (!role) {
      try {
        const res = await fetch(
          `${SUPABASE_URL}/rest/v1/users?select=role&id=eq.${data.user.id}&limit=1`,
          {
            headers: {
              'apikey':        SUPABASE_ANON_KEY,
              'Authorization': `Bearer ${accessToken}`
            }
          }
        );
        const rows = await res.json();
        role = rows?.[0]?.role ?? null;
      } catch (_) {}
    }

    if (!role) {
      setMessage('Profile not found. Contact your administrator.', 'error');
      toggleSubmitting(false);
      return;
    }

    setMessage('Welcome back. Redirecting…', 'success');
    setTimeout(() => redirectByRole(role), 700);

  } catch (err) {
    setMessage(err.message || 'Unable to sign in. Check your credentials.', 'error');
    toggleSubmitting(false);
  }
});

function setMessage(text, type) {
  if (!message) return;
  message.textContent = text;
  message.classList.remove('is-success');
  if (type === 'success') message.classList.add('is-success');
}

function toggleSubmitting(state) {
  const btn = form?.querySelector('button[type="submit"]');
  if (!btn) return;
  btn.disabled       = state;
  btn.style.opacity  = state ? '0.7' : '1';
  btn.style.cursor   = state ? 'wait' : 'pointer';
}
