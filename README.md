# Aurum Property Group

Local property sales, inventory and pricing app built with Next.js, Prisma and PostgreSQL. Use Node 26, npm and PostgreSQL 19 for the tested setup. Install PostgreSQL server binaries locally. Set POSTGRES_BIN if the Windows installation is outside the default PostgreSQL 19 bin directory.

## Clean local setup (target under 10 minutes)

Start with Node 26 and npm on PATH, a running PostgreSQL 19 server, an empty database owned by your login, and access to npm and Prisma downloads or a warm cache. Allow extra time for prerequisites or slow downloads. Use a normal user account. Run from the project root. Check that inherited environment variables do not override your new local settings.

1. Create a new empty local PostgreSQL database with a fresh owner. Copy `config.example` to `.env.local` locally or supply those variables in your process environment. Use your new database connection for DATABASE_URL. Choose a fresh DEMO_PASSWORD of at least 12 characters and a separate random INTEGRATION_API_KEY of at least 32 characters. Leave webhook settings unset unless both a receiver and signing secret have been configured. Never include local settings in the submission.
2. From this directory run the following commands. The certificate setting is useful when a trusted root is installed in Windows. If a download still fails, check the trusted CA and network access to npm and Prisma. Keep TLS verification enabled.

```powershell
# Use the Windows certificate store for Prisma downloads in this PowerShell session.
$env:NODE_USE_SYSTEM_CA = "1"
npm ci --prefer-offline --no-audit --no-fund
npm run db:generate
npm run db:migrate:deploy
npm run db:seed
npm run dev -- -H 127.0.0.1 -p 3000
```

3. Open http://127.0.0.1:3000/login. If busy, choose a free port in both the command and URL. The single seed command is `npm run db:seed`. Use `arjun.rao@example.com` (administrator), `mira.desai@example.com` (manager) or `avery.patel@example.com` (representative) and your locally set DEMO_PASSWORD. The three sales representatives have a 1% limit and the manager a 3% limit. Use separate browser profiles for the different roles.

**Measured setup** took 2 minutes 25 seconds on Windows with a warm npm cache, Node 26 and PostgreSQL 19. This covers a fresh dependency install, client generation, migrations, one seed run, starting the Next.js dev server on a free loopback port and seeing the signed-in administrator dashboard in Chrome. Database provisioning and prerequisite installation were outside the timer.

## Verification

After dependency installation and client generation, run `npm test` for both suites. The database suite starts its own loopback cluster, checks the PostgreSQL data directory and port, and applies migrations without using the demo seed. Avoid running the internal test:db entry directly.

- Two concurrent HTTP requests must produce 201 and 409 with one persisted booking.
- A 1% request is approved automatically. A pending 2.5% discount cannot be applied until approved. A manager with a 3% limit cannot approve 4%.
- A single sale raises the next price from INR 21,000,000 to 23,100,000. After the second sale the first record retains both original prices.

Run `npm run test:unit` and `npm run test:isolated`. The latter provisions its own temporary PostgreSQL cluster, test-only credentials and a loopback webhook receiver. Allow disk space for a temporary dependency copy. The HTTP suite includes a simultaneous two-representative race, price snapshots, decisions, expiry, CSV and webhook retry. Use `npm run lint` and `npm run build` for static and production checks.

## Five-scenario rehearsal

Start with a fresh seed. Use test buyers only and keep configuration, browser storage and terminal credentials out of the recording.

1. Compare Inventory as administrator and representative. Elm floors 1 to 4 are Phase 1. A Phase 2 unit on floor 5 must be invisible to the representative and unavailable through the booking API.
2. In Pricing, set Elm's base rate to INR 25,000 per sq ft, one confirmed booking per step and a 10% step. Leave floor and other premiums at zero. Note two available units' prices. Book the first at list price. Show the second price rising and the first booking retaining its original price.
3. Request 2% on another available unit as a representative. Show that the pending request cannot be applied. As the assigned manager approve with a comment. Return to Inventory, apply the approved request, download the estimate and confirm. Check the recorded PDF.
4. Use two representatives on one remaining released unit. Only one may confirm. For repeatable simultaneous HTTP evidence run `npm run test:isolated` separately. Its data is independent of the browser demo.
5. In Reports choose the Monday-to-Monday UTC week containing the bookings. Compare list and realised prices, the representative breakdown and the downloaded weekly CSV with the receipts.

See [API examples](docs/API.md) and [integration notes](docs/integrations.md). Set AURUM_HOLD_HOURS to a positive whole number up to 8760. The default is 2 hours. Authenticated DELETE /api/v1/holds releases elapsed holds during idle periods. Schedule it once a minute if needed.

## Demo data and checks

On a fresh database the seed creates Aurum Gardens, Elm and Maple (196 units), one administrator, one manager and three representatives. Phase 1 starts open. Subsequent phases use a 75% threshold. No existing projects are deleted. Create bookings through Inventory to populate the weekly report.

Both cost sheets use illustrative INR amounts. Parking is 200,000. GST is 5% of the discounted price plus parking, stamp duty is 6% of the discounted price and registration is 1% capped at 30,000. These are demo assumptions. Instalments apply to the realised property price. See [the external reservation contract](docs/API.md#external-reservations).


## Optional private inventory preview

AURUM_REP_GRID_PREVIEW is off by default. Leave it unset for assessment. Representatives see only released, available units in their assigned projects. Administrators and assigned managers can inspect unreleased inventory in blue.

Setting AURUM_REP_GRID_PREVIEW=1 on a private demo server shows every apartment in the unfiltered representative tower grid. Read-only tiles show only a code, grid position and display label. Unreleased units are blue. Released apartments that cannot be booked use their existing status colour. It never adds a unit to search, status totals, reports, detail views or transaction options. Attribute, status and search filters hide previews. The setting does not release any inventory or grant API access.

Administrators can select a blue unit and choose **Release unit** if its underlying status is AVAILABLE. It moves to a compatible open phase. Its previous phase stays closed. Tower geometry, other units and inventory status are unchanged. Blocked, booked, held and cancelled units are ineligible.
