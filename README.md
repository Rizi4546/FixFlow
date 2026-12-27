# FixFlow AI

**An intelligent maintenance ledger for organisations that cannot afford a lost request.**
A working full-stack prototype, plus the Scrum product backlog and sprint review that go with it.

![Manager dispatch](presentation/img/dispatch.png)

![Intake with AI proposal](presentation/img/intake-ai.png)

---

## Run it

Requires **Node 18+** (developed on Node 22.23).

```bash
npm install
npm run dev
```

Open **http://localhost:5173**. The API runs beside it on `5178` and Vite proxies `/api`.

### Clean installation (ready for a customer)

`server/data/db.sqlite` is created automatically on first start as a clean installation:

- one **built-in Super Admin** — user **`admin`**, password **`admin`**;
- the 10 default fault categories;
- no other users, spaces, tickets, notifications or uploads.

Sign in as Super Admin and set the system up for the customer:

1. **Buildings** page (or `npm run admin -- add-building …`) creates a whole building and all its rooms.
2. **Settings → Team** adds the customer's administrators, managers, technicians and requesters. Give each person an **initial password** (at least 6 characters) or leave it blank to use the default **`fixflow`**.
3. Administrators can then adjust spaces and the category taxonomy in **Settings**, and update or remove people in **Settings → Team**.

The Super Admin is permanent: it cannot be deleted, disabled, renamed, demoted or duplicated through the API, and the store restores it automatically on load and before every save if it is ever missing or altered in the database. In **Settings → Team** it is marked **Built-in**, has no Remove button, and its password is controlled only by `SUPERADMIN_PASSWORD`.

### Accounts and security

- **Passwords** are stored as salted scrypt hashes (older SHA-256 hashes are upgraded automatically on the next sign-in).
- **Sessions** are HMAC-signed tokens valid for 7 days. The signing key comes from `FIXFLOW_SECRET` or is generated once into `server/data/.secret` (ignored by git, rotated by `npm run clean` / `npm run seed`).
- **Login throttling**: after 10 failed attempts for the same account from the same address within 10 minutes, sign-in is paused briefly (`429`).
- **Every account can change its own password** from the lock button in the top bar. The built-in Super Admin is the exception: use `SUPERADMIN_PASSWORD` and restart.
- **Administrators** can rename a person, change their email, set a new password, mark them available/unavailable, or **Remove** them. Removing a user signs them out immediately; a technician with open tickets must be reassigned first. Tickets they filed or worked on stay in the ledger. Administrators cannot remove themselves or the built-in Super Admin.
- **Demo sign-in** (`/api/auth/demo`, password-less quick login) is disabled by default. It only turns on when the server is started with `FIXFLOW_DEMO=1` (useful with `npm run seed` for presentations).

Optional environment variables for deployment:

| Variable | Default | Purpose |
|---|---|---|
| `ORG_NAME` | `Your Organisation` | Organisation name in the top bar |
| `SUPERADMIN_USER` | `admin` | Built-in Super Admin login |
| `SUPERADMIN_PASSWORD` | `admin` | Built-in Super Admin password |
| `FIXFLOW_SECRET` | random, persisted in `server/data/.secret` | Session token signing key (set this when running more than one instance) |
| `FIXFLOW_DEMO` | unset | Set to `1` to enable password-less demo sign-in |
| `PORT` | `5178` | API / production web port |

**Production build**

```bash
npm run build
npm start          # http://localhost:5178 — Express serves the built client
```

**Reset the ledger** (stop the server first)

```bash
npm run clean      # back to a clean, sell-ready installation (built-in Super Admin + default categories only)
npm run seed       # loads the demo dataset for presentations (demo users, Shop A and ~100+ tickets)
```

Both commands delete and rebuild `server/data/db.sqlite`, rotate the session key and clear `server/uploads`.

**Super Admin terminal tool**

```bash
npm run admin -- list
npm run admin -- add-building --name "Building B" --floors 7 --offices 6 --washrooms 2 --halls 1 --zone north
```

Works whether or not the server is running (uses the API when it is up, the SQLite ledger directly when it is down).

### Demo dataset (loaded by `npm run seed`, not present in a clean installation)

Every demo account uses the password **`fixflow`**. The login page shows only the sign-in form; type one of these emails.

| Account | Role | Use it to |
|---|---|---|
| Manager (`manager@shop.example`) | Manager | Triage, override, dispatch, analytics |
| Samiha Tabassum (`samiha@shop.example`) | Requester | File a fault, track, verify or reopen |
| Arif Chowdhury (`arif@shop.example`) | Technician (HVAC, Equipment) | Route sheet, start/resolve jobs, evidence |
| Shanto Barua (`shanto@shop.example`) | Technician (Plumbing, Cleaning) | Second craft queue |
| Farid Ahmed (`farid@shop.example`) | Technician (Electrical, Safety) | Third craft queue |
| Rahim Khan (`rahim@shop.example`) | Technician (HVAC, Plumbing) | Fourth craft queue |
| Mizanur Rahman (`mizan@shop.example`) | Technician (Doors, Furniture, Network; off-shift) | Off-shift example for dispatch scoring |
| Tanvir Hasan / Nusrat Jahan / Rakib Hossain / Khadijatul K. Mridha / Sample User 6–10 | Requesters | Other reporters and their tickets |
| Admin One / Admin Two / Admin Three (`admin1@shop.example` …) | Administrators | People, spaces and categories |

The Super Admin (`admin` / `admin`) is the built-in account and is never part of the demo user list. Demo identities sign in with their email and the password `fixflow`; start the server with `FIXFLOW_DEMO=1` only if you also want the password-less `/api/auth/demo` shortcut.

---

## What works

- **Requester** — file a fault with space, description and optional photograph; see category, severity and confidence update live while typing; get a duplicate warning; track a timeline; verify a repair or reopen it.
- **Manager** — dispatch queue with state/severity filters and overdue marks; KPI strip; accept the AI proposal or override category, severity and priority (override is written to the audit trail); assign with a ranked technician suggestion; six-week volume chart, category distribution, repeat-fault detection and craft workload.
- **Technician** — route sheet ordered by severity; start work; resolve only with a repair note; attach photographic evidence; job history.
- **Administrator** — manage people (add with or without an initial password, rename, reset password, availability, remove), spaces and the category taxonomy.
- **Everywhere** — role-scoped API access, in-app notifications with unread badge, append-only status history, responsive layout down to 390 px, self-service password change from the top bar.
- **Built-in Super Admin** — a permanent vendor account (only `admin` / `admin` in a clean install, never listed among demo accounts) that owns building setup and can open every page. It cannot be removed or altered via the API.
- **Security** — salted scrypt password hashes, signed 7-day sessions with a persisted random secret, login throttling, generic sign-in errors, demo quick-login disabled unless `FIXFLOW_DEMO=1`.

Ticket state path: `reported → review → assigned → in_progress → resolved → closed`, with `reopened` when the reporter rejects the fix. `verified` is recorded as the event that closes a ticket.

### The assist layer

It is deliberately local and deterministic — no API key, no network call, no black box:

| Feature | Approach |
|---|---|
| Category | Weighted lexicon with phrase bonuses, normalised to a confidence |
| Severity | Hazard-signal ladder (sparks, smoke, gas, exposed wiring → Critical) with a written reason |
| Duplicates | Cosine similarity over unresolved tickets, weighted up for the same space |
| Technician | Skill match, live workload, zone proximity and shift availability, each with a stated reason |

Managers can override every field. Overrides are stored as events with the actor, so the recommendation and the human decision both survive.

Known limits: it is a keyword model, not a trained classifier; it will miss unusual phrasing, and the confidence number is a heuristic, not a calibrated probability. The UI says so.

---

## Design notes — the anti-AI brief

The interface is built to look authored, not generated:

- **No component library, no gradients, no glass, no stock illustration.** One typeface pairing, one accent colour and 1px rules do the work.
- **Newsprint and ink.** Warm paper (`#efeae0`), near-black ink (`#17150f`), oxide red (`#c33f1d`), plus a very light paper grain (fixed SVG noise at 4.5%).
- **Editorial type.** Instrument Serif for headlines and large numerals, Instrument Sans for body, IBM Plex Mono for every label, timestamp and ID. All fonts are self-hosted in `client/public/fonts` (no Google Fonts request at runtime).
- **Ledger grammar.** Numbered rail, hairline tables, stamped severity marks rotated a degree, crop-mark frames, tabular numerals, dashed separators.
- **Motion with a purpose.** Status transitions and hovers only; no scroll reveals or floating cards. `prefers-reduced-motion` is honoured.
- **Accessibility.** Visible focus rings, labelled fields, ≥ 24 px hit areas on controls, 4.5:1 text contrast, keyboard-operable drawers and modals.

Design tokens live at the top of `client/src/styles.css`.

---

## Project structure

```
client/
  index.html
  public/fonts/            self-hosted woff2 + @font-face
  src/
    App.jsx                auth, routing, rail, notification drawer
    api.js                 fetch wrapper + token storage
    components.jsx         icons, stamps, panels, charts, timeline, modal, toasts
    styles.css             the design system
    pages/                 Login, Report, Ledger, Dispatch, Ticket, RouteSheet, Settings, Buildings
server/
  index.js                 Express app + static client
  routes.js                API, RBAC, state machine, analytics
  ai.js                    classifier, severity ladder, similarity, dispatch scoring
  builtin.js               built-in Super Admin, default org and default categories
  passwords.js             salted scrypt hashing + legacy SHA-256 check
  seed.js                  demo dataset generator (30 days of tickets)
  reset.js                 wipes the ledger: npm run seed (demo) / npm run clean (clean install)
  cli.js                   Super Admin terminal tool (npm run admin)
  buildings.js             whole-building generator
  store.js                 SQLite persistence, built-in protection, signed 7-day tokens, uploads
presentation/
  index.html               the 54-slide deck (same design language)
  ui-ux.html               the interface review, one slide per page
  diagrams.html            use case, class + sequence diagrams on their own sheets
  FixFlow-AI-Presentation.pdf
  img/                     app captures used in the deck
```

**Stack:** React 18 + Vite · Node 22 + Express · SQLite ledger (`server/data/db.sqlite`, saved transactionally) · scrypt passwords · HMAC-signed session tokens · append-only event log.

Patterns in use: Repository (ledger access), Observer (notifications), Strategy (severity and dispatch scoring), Factory (notification/evidence kinds).

---

## The presentation

Open `presentation/index.html` in a browser, or use the exported **`presentation/FixFlow-AI-Presentation.pdf`** (54 pages, 16:9).

For the interface review on its own, open **`presentation/ui-ux.html`** (16 slides): design language, one slide per page named after the page (Login, Requester, Ledger, Dispatch, Ticket, Route sheet, Settings), the role-coverage matrix, the cross-role experience map, and the three UML diagrams.

The diagrams also stand alone in **`presentation/diagrams.html`** — use case, class diagram and sequence diagram on three printable sheets.

- `←` `→` / `Space` to move, `F` for full screen, `Ctrl/Cmd+P` to print.
- Contents: cover · problem · solution · vision · users · use case diagram · PO / SM / DT · requirements · backlog · MoSCoW · story points · 16 stories · sprint themes · velocity · what shipped · UX map · page-by-page guide · role-coverage matrix · three interface overview slides · **23 interface slides (the set, design language, shared frame, components, one slide per page, five anatomy slides, vocabulary, states, feedback, microcopy, access & motion, review checklist)** · architecture · class diagram · sequence diagram · testing & verification · risks · roadmap · close.
- Sprint numbers are internally consistent: 84 committed points delivered over four sprints (15 / 24 / 24 / 21), 92 points estimated in total, 8 deferred as Could.

---

## Verification performed

- Full API workflow exercised end to end: intake → manager assignment → start → resolve → reporter rejection → reopen → manager override → notifications.
- `GET /api/requests` latency over 60 sequential calls: median **3.0 ms**, p95 **4.3 ms**, cold max 148 ms.
- Cross-role access refused with **403** (requester token against a manager-only endpoint).
- Production build passes (`vite build`), dev server and built server both serve cleanly with no console errors.
- Layouts checked at 1440 px and 390 px.

There is no automated test suite; the checks above were run manually. That is a known gap.

---

## What comes next

1. Move the ledger to PostgreSQL using the entities already modelled (users, locations, requests, assignments, events, attachments, notifications).
2. Replace the lexicon with a trained classifier and keep the reason field plus calibration reporting.
3. Email/SMS notification adapters and cloud object storage for photographs.
4. The two deferred Could items: CSV ledger export, daily SLA-breach digest.
5. Multi-organisation tenancy, since the product is a B2B SaaS.

---

CSE327.3 · Group 9 — Samiha Tabassum · Md. Rizvi Ahmed · Khadijatul Kubra Mridha
