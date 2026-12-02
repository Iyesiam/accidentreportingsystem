# RoadAlert

Report a road accident in a minute, from a phone, **without an account**. The report goes straight to the services it needs (police, ambulance, fire and rescue), each service works its part, and the person who reported it follows every step from a private link. The control room watches everything live on a map and sees where and when accidents happen.

- **[backend/](backend/)**: the API (Node, Express, MySQL).
- **[frontend/](frontend/)**: the website (Next.js). Reporting is built for phones; the staff console for PCs. Each person sees the pages their role allows.
- **[legacy/](legacy/)**: the old PHP version, kept for reference.

Built on the same foundation as DoDs, INDIArts and HelpDesk: the same structure, roles, audit log, UI kit and theme.

| Part | Status |
|---|---|
| Reporting (phone) | Done: one question per screen (what happened, is anyone hurt, where on a map with the phone's location, photos or a video, optional name and phone); waits and sends by itself when there is no signal; the 112 call button on every screen |
| Following a report | Done: a private link (`/r/…`) with where help is, each service's progress, the place, photos, and messages with the services; `/track` finds it again with the reference and phone number |
| Routing | Done: each accident type goes to its services; someone hurt also brings medical services, fire or someone trapped brings fire and rescue; what nothing matches waits in the control room's queue |
| Staff console (PC) | Done: each service's queue, most urgent first; a report's page with each service's next step, take or assign, decline with a reason, call in another service, notes or messages to the reporter, escalation; the control room confirms, closes, rejects false reports and duplicates (with nearby reports suggested); logging a phoned-in accident with a place search |
| Control center | Done: every report in progress on a live map beside the list, refreshed every 10 seconds, new reports flagged |
| Statistics | Done: any period up to a year with filters; reports per day, how badly hurt, hotspots on a map, weekday × hour, by type, how fast each service answers and arrives; Excel (7 sheets) and PDF |
| Services and accident types | Done: create, edit, activate or deactivate, soft delete and restore; staff are put in a service |
| Accounts and access (RBAC) | Done: the first sign-up is the super admin; super admin > admins > agents (service staff) > reporters; custom roles held to their level |
| Audit log | Done: every staff change, automatically |
| Landing page | Done: one screen on a laptop (no scrolling), the report button and emergency numbers first on phones, five turning slides drawn from the app itself (each can take a photo instead) |
| Still to do, with the owner's accounts | SMS to reporters and services; a paid map tile provider before real traffic; the site's own photos for the slides and sign-in page |

## How a report goes

1. **Anyone** opens `/report` on their phone and answers a few big questions; the phone's location is found while they do. No account needed. On sending they get a reference and a private link to follow it.
2. The report is **sent to services** at once (by its type and what was said: someone hurt, fire, someone trapped). Each service sees it in its queue.
3. Each service **moves its own part**: seen it, on the way, at the scene, done (or declines with a reason). Every step is a status plus a comment; staff notes stay among staff unless sent to the reporter. The report's status follows its services, and the reporter sees each step.
4. What a service cannot settle it **escalates** to the control room's queue. The **control room** (admins) confirms reports, routes those no service took, rejects false ones and duplicates, and closes them once cleared.

## Photos and videos

Each file uploads on its own as soon as it is picked, with its progress, then is attached when the report or message is sent; uploads never sent are removed after a day. A file must really be what its name says (its first bytes are checked). Videos play in the page (served in parts, as phones need).

## Backend

Node.js 22, Express, MySQL 8+.

```bash
cd backend
npm install
cp .env.example .env     # set DB_* for your MySQL
npm run dev              # http://localhost:5090
```

There is no setup step. When the server starts it creates the database if needed, applies any new migrations (`migrations/*.sql`, once each, in order), and syncs the roles and permissions defined in `src/config/permissions.js`. Then open the website and sign up: the first account becomes the super admin. Three services (Traffic police, Ambulance, Fire and rescue) and seven accident types come ready; change them under Setup.

- `npm test`: the integration tests. They use their own database (`roadalert_test`), created and emptied by the tests, so your data is never touched.
- `npm run migrate`: apply migrations without starting the server.

### Settings (`backend/.env`)

`.env` holds secrets and is never committed; `.env.example` lists every setting.

| Setting | What it is |
|---|---|
| `NODE_ENV` | `development` or `production` (production makes cookies HTTPS-only) |
| `PORT` | Port the API listens on (default 5090) |
| `FRONTEND_ORIGIN` | The website's address; cookies are only accepted from here (default `http://localhost:3030`) |
| `DB_HOST`, `DB_PORT` | MySQL server address and port |
| `DB_USER`, `DB_PASSWORD` | MySQL login |
| `DB_NAME` | Database name (default `roadalert`); created if missing |
| `SESSION_TTL_HOURS` | How long a sign-in lasts (default 12) |
| `SESSION_REMEMBER_DAYS` | How long with "Keep me signed in" (default 30) |
| `COOKIE_SAMESITE` | `lax` unless the website and API are on different sites |
| `AUTH_RATE_LIMIT` | Sign-in and sign-up attempts per IP address every 15 minutes (default 20) |
| `REPORT_RATE_LIMIT` | Reports (and lost-link lookups) one IP address may send, per hour (default 10) |
| `CONVERSATION_RATE_LIMIT` | Messages one IP address may add on its reports' pages, per hour (default 30) |
| `STORAGE_DIR` | Where photos and videos sent with reports are kept, relative to `backend/` (default `storage`). **Back this folder up** with the database |
| `MAX_UPLOAD_MB` | Largest file, in megabytes (default 50, for videos) |
| `UPLOAD_RATE_LIMIT` | Files one IP address may upload per hour (default 60) |
| `LOCAL_UTC_OFFSET` | Local time for the statistics' days and hours, e.g. `+02:00` (Rwanda, the default) |
| `TRUST_PROXY` | `loopback` when the website's `/api` proxy runs on the same machine; the number of proxies in front when hosted |

## Frontend

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev              # http://localhost:3030
```

The browser only talks to the website: `/api/*` is forwarded to the backend, so the session cookie stays first-party.

| Setting (`frontend/.env.local`) | What it is |
|---|---|
| `API_URL` | Where the backend runs (default `http://localhost:5090`). Read when the site is **built** (`npm run build`): set it before building |

Checks: `npm run typecheck` and `npm run build`.

### Settings (`frontend/.env.local`), maps

`NEXT_PUBLIC_MAP_TILES`, `NEXT_PUBLIC_MAP_TILES_DARK`, `NEXT_PUBLIC_MAP_ATTRIBUTION`, `NEXT_PUBLIC_GEOCODER_URL` and `NEXT_PUBLIC_GEOCODER_COUNTRY`: the map tiles and place-name lookup. By default OpenStreetMap's own, which need no key but are for light use; point them at a tile provider before real traffic. All are documented in `frontend/.env.example`, and read when the site is built.

### Pages

| Who | Pages |
|---|---|
| Anyone, no account | Report an accident (`/report`), a report's private page (`/r/…`), Find my report (`/track`), the landing page |
| Everyone signed in | Home (adapts to the person), My profile, Settings (light or dark mode, accent colour) |
| Reporters with an account | My reports |
| Service staff (agents) | Control center (their service's reports), Reports (their queue), a report's page, Reporters |
| Admins (the control room) | Statistics, Control center, Reports, Reporters, Services, Accident types, Users, Roles, Permissions, Audit log |

## Roles and permissions

Defined in code (`backend/src/config/permissions.js`) and synced at every start; the UI can assign them to roles but never invent new ones. Every role has a level, and each level only manages the ones below it:

- **Super admin**: the first account. Holds everything, makes admins, and is invisible to everyone else.
- **Admin**: made by the super admin. The control room: every report, routing, services and accident types, statistics, users, roles, audit log.
- **Agent**: made by an admin and put in a service (police, ambulance…). Works that service's reports; looks up reporters.
- **Reporter**: optional; signs up on the website to keep their reports together. Their own reports only. Anyone can report without an account.

A custom role can only hold permissions of its level, and nobody can hand out access they do not have themselves.
