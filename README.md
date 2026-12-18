# VeloCity

Smart Bicycles. Smarter Neighbourhoods. Greener Cities.

Phase 1 establishes the application workspace, development services, PostgreSQL schema, dedicated user sign-up and login by phone OTP, controlled manager login by email/password, rotating refresh sessions, route protection, and responsive account screens.

## Requirements

- Node.js 20 or newer
- Docker Desktop (for PostgreSQL/PostGIS and Redis)

## Local setup

1. Copy `.env.example` to `.env` and set unique secrets for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `OTP_PEPPER`. Set a manager phone, manager email, and a strong bootstrap password.
2. Start dependencies with `docker compose up -d`.
3. Install workspace dependencies with `npm install`.
4. Apply the initial schema with `npm run db:migrate`.
5. Provision the manager with `npm run db:seed`.
6. Start the web and API apps with `npm run dev`.
7. Open `http://localhost:5173`. Manager login is at `/manager/login`.

In development, OTP requests return a `developmentCode` in the API response for demonstration. In production, connect an SMS provider before enabling OTP login; the API intentionally does not return the code. New users sign up at `/signup`; existing users log in at `/login`. The backend checks whether the phone number is registered before issuing the login or signup code. Manager login is at `/manager/login`; manager accounts are provisioned separately and are never created through public registration.

## Bicycle station management

Apply migration `003_stations_fleet_bookings.sql` with `npm run db:migrate`. Manager station management is at `/manager/stations`; user discovery is at `/stations`. Managers can add/edit/activate stations and register platform bicycles into station inventory. No sample stations or availability figures are inserted by default. If sample rows are added for a demo, set `is_sample=true` and provide `sample_label` so they are identified in the UI.

Station inventory and counts are derived from `bicycles` and `bookings`. `target_inventory` is a manager-configured availability threshold; shortage and surplus figures compare currently available platform bicycles against that threshold. PostGIS computes straight-line approximate distance for searches. Database triggers serialize station capacity changes and reject user-owned bicycle assignments. Reservation creation locks both stations and the bicycle, checks active status and inventory, and updates the booking and bicycle status in one transaction.

Key station endpoints:

- `GET /api/v1/stations`, `GET /api/v1/stations/nearby`, `GET /api/v1/stations/:id/bicycles`
- `GET/POST /api/v1/manager/stations`, `GET/PUT /api/v1/manager/stations/:id`, `PATCH /api/v1/manager/stations/:id/status`
- `POST /api/v1/manager/stations/:id/bicycles` (register platform bicycle at station)
- `POST /api/v1/bookings/quote`, `POST /api/v1/bookings`, `POST /api/v1/bookings/:id/cancel`

Platform hourly/daily rates, unlock fees, currency, and overdue grace period are configured in Manager Settings. The discovery cards and booking confirmation use those API rates; the booking stores a rate snapshot and the final fare is calculated from actual ride time. Personal bicycle owners provide bicycle age and pickup information, not a rental price. Existing listing rates are preserved for existing records.

To load hypothetical stations and platform bicycles for local development, set `NODE_ENV=development` in `.env`, apply migrations, then run `npm run db:seed:demo`. This demo-only command labels sample records and coordinates in the UI, is idempotent, and does not create/update manager accounts or alter user-owned or non-sample inventory. It refuses to run when `NODE_ENV` is not `development` or `test`.

## Phase 1 boundaries

The persistent schema currently contains users, refresh sessions, and audit logs. Bicycle, station, booking, and ride tables will arrive in their respective phases. Socket.IO is initialized with authenticated user rooms; event producers are added alongside the modules that own those events. Payment and media providers are not configured yet.

Never deploy with the sample secrets or development OTP behavior. Configure HTTPS, production secrets, an SMS provider, and an explicit manager provisioning process before public use.
