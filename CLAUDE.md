# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npm run dev` — run with auto-reload (`node --watch`), loads `.env` if present
- `npm start` — run the server
- `npm test` — run all tests (Node's built-in `node:test` runner with supertest; loads `.env.test`)
- Single test file: `node --env-file=.env.test --test tests/app.test.js`
- Single test by name: `node --env-file=.env.test --test --test-name-pattern="health" tests/`
- `npm run lint` / `npm run lint:fix` — ESLint (flat config in `eslint.config.js`)
- `npm run seed:superadmin -- --email <email> [--password <pw>] [--name <name>]` — create or promote a super admin (the password can come from `SUPERADMIN_PASSWORD` instead). It is the only way to create the first super admin; the logic is `seedSuperAdmin()` in `src/services/admin.service.js`.

`npm run dev`/`npm start` need a reachable MongoDB at `MONGODB_URI` and a `JWT_ACCESS_SECRET` (config throws at import without it, except in test). Tests don't need MongoDB: they use `mongodb-memory-server`, which downloads a `mongod` binary on first run.

The auth/authz design, build phases and progress are in `docs/plan.md` (local only: it is git-ignored).

No build step. Plain JavaScript, ES modules (`"type": "module"`), so relative imports must include the `.js` extension. Requires Node 22+ (uses `--env-file-if-exists`; there is no dotenv dependency).

## Architecture

- `src/app.js` exports `createApp()`, which builds the Express app without listening. `src/server.js` is the only place that calls `listen()` and handles shutdown signals. Tests import `createApp()` and pass it to supertest directly. No port is bound.
- Middleware order in `createApp`: helmet → cors (with credentials) → JSON body parser → cookie-parser → morgan (skipped in test) → routes mounted at `/api/v1` → `notFound` → `errorHandler`.
- Request flow: `src/routes/index.js` aggregates feature routers (`<feature>.routes.js`), which map paths to handlers in `src/controllers/<feature>.controller.js`. To add a feature, create both files and mount the router in `routes/index.js`.
- Errors: throw or `next()` an `ApiError` (`src/utils/ApiError.js`, with `statusCode` and optional `details`). The central `errorHandler` turns it into `{ error: { message, details?, stack? } }`. It hides 5xx messages in production and includes stacks outside production. Express 5 is installed, so rejected promises from async handlers reach the error handler automatically, without wrappers.
- Database: Mongoose models live in `src/models/*.model.js`. `src/server.js` awaits `connectDB()` (`src/lib/db.js`) before `listen()` and disconnects on shutdown. `createApp()` never touches the DB connection. Models give `toJSON` an `id` field instead of `_id`, and `User.passwordHash` is `select: false`, so it must be requested with `.select('+passwordHash')`. Org roles and their ranking (`ORG_ROLES`, `roleRank`) live in `membership.model.js`. `errorHandler` maps Mongo duplicate-key errors (code 11000) to 409.
- Layering: routes → controllers (HTTP only: cookies, status codes) → services in `src/services/` (business logic, throw `ApiError`) → models. Request bodies are validated with zod schemas (`src/validators/`) through `validate({ body, params, query })`. Parsed values go to `req.validated.*`, and the parsed body also replaces `req.body`.
- Auth (`/api/v1/auth`):
  - The access token is an HS256 JWT `{ sub, sa }` sent as a Bearer header. `authenticate` verifies it, reloads the user (must be `active`) and sets `req.user`.
  - The refresh token is an opaque value in the httpOnly cookie `rt`, scoped to path `/api/v1/auth`. Only its SHA-256 is stored.
  - Each refresh atomically revokes the token and issues a new one in the same `familyId`. Presenting a revoked token revokes the whole family.
  - Cookie-authenticated routes use `requireTrustedOrigin` (checks against `CORS_ORIGIN`). Register and login use `authRateLimiter` (`AUTH_RATE_LIMIT_MAX`).
  - Token and cookie helpers are in `src/lib/tokens.js`.
- Authorization (`src/middleware/authorize.js`, org routes under `/api/v1/orgs`):
  - Org-scoped routes chain `authenticate` → `validate({ params })` → `loadMembership` → `requireOrgRole(minRole)`.
  - `loadMembership` sets `req.organization` and `req.membership`. It answers 404 (never 403) for non-members.
  - Super admins who aren't members get a synthetic `req.membership` with `role: 'owner'` and `viaSuperAdmin: true`, which is never saved.
  - Roles are reloaded from `Membership` on every request and are never stored in the JWT.
  - Rules that depend on the target member (only owners manage owners/admins, the org must keep at least one owner, members may leave) live in `org.service.js` (`assertCanManage`, `assertNotLastOwner`), not in middleware.
- Platform admin (`/api/v1/admin`): the whole router sits behind `authenticate` and `requireSuperAdmin`. `admin.service.js` blocks super admins from disabling or demoting themselves, and revokes all refresh tokens when it disables a user.
- DB tests: call `setupTestDB()` from `tests/helpers/db.js` at the top of the test file. It starts an in-memory MongoDB for that file, syncs indexes, and empties every collection before each test.
- Config: all env access goes through `src/config/index.js`, which is read once at import time. Set `NODE_ENV` before the process starts (that's why tests use `.env.test` instead of setting it in code).
