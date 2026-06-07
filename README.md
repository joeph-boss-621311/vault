# Vault — Discrete Logistics Platform

**Built by JKB Global** · jkbglobal.site

Classified shipping platform with admin-defined checkpoints and code-protected updates.

---

## Project Structure

```
Vault/
├── index.html          ← Sign-in page
├── admin.html          ← Admin dashboard
├── user.html           ← Customer dashboard
└── assets/
    ├── css/styles.css
    └── js/
        ├── supabase-client.js   ← Supabase + auth helpers
        ├── auth.js              ← Sign-in form
        ├── main.js              ← Sidebar nav (shared)
        ├── admin-utils.js       ← API + toasts + modals
        ├── countries-cities.js  ← Location dataset
        ├── admin.js             ← Admin dashboard logic
        └── user.js              ← User dashboard logic
```

---

## Concept

**Vault** is a private courier platform for sensitive, high-value, and confidential shipments.

- Each shipment has a **custom-defined checkpoint route** (not a fixed template)
- Admin adds checkpoints on the fly with custom names, locations, and details
- Each checkpoint generates a **6-character unlock code**
- Customer enters the code on their dashboard to unlock the checkpoint and read its details
- Realtime updates: when admin adds a checkpoint, customer sees it immediately

---

## Tech Stack

- **Frontend**: HTML, CSS, vanilla JavaScript (ES modules)
- **Backend**: Supabase (auth + Postgres + realtime + RLS)
- **Hosting**: Vercel

---

## Phases

- ✅ Phase 1 — Folder structure + sign-in + dashboards
- ✅ Phase 2 — Supabase setup
- ✅ Phase 3 — Admin functionality
- ✅ Phase 4 — User functionality
- 🚧 Vault Migration — In progress: rebuilding admin/user logic for new checkpoint model
- ⏳ Phase 5 — Stylized SVG world map with draggable pins

---

© Vault. Confidential. Always. · Built by JKB Global.
