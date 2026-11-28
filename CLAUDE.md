# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npm run dev` — run with auto-reload (`node --watch`), loads `.env` if present
- `npm start` — run the server
- `npm test` — run all tests (Node's built-in `node:test` runner with supertest; loads `.env.test`)
- Single test file: `node --env-file=.env.test --test tests/app.test.js`
- Single test by name: `node --env-file=.env.test --test --test-name-pattern="health" tests/`
- `npm run lint` / `npm run lint:fix` — ESLint (flat config in `eslint.config.js`)

No build step. Plain JavaScript, ES modules (`"type": "module"`), so relative imports must include the `.js` extension. Requires Node 22+ (uses `--env-file-if-exists`; there is no dotenv dependency).

## Architecture

- `src/app.js` exports `createApp()`, which builds the Express app without listening. `src/server.js` is the only place that calls `listen()` and handles shutdown signals. Tests import `createApp()` and pass it to supertest directly. No port is bound.
- Middleware order in `createApp`: helmet → cors → JSON body parser → morgan (skipped in test) → routes mounted at `/api/v1` → `notFound` → `errorHandler`.
- Request flow: `src/routes/index.js` aggregates feature routers (`<feature>.routes.js`), which map paths to handlers in `src/controllers/<feature>.controller.js`. To add a feature, create both files and mount the router in `routes/index.js`.
- Errors: throw or `next()` an `ApiError` (`src/utils/ApiError.js`, with `statusCode` and optional `details`). The central `errorHandler` turns it into `{ error: { message, details?, stack? } }`. It hides 5xx messages in production and includes stacks outside production. Express 5 is installed, so rejected promises from async handlers reach the error handler automatically, without wrappers.
- Config: all env access goes through `src/config/index.js`, which is read once at import time. Set `NODE_ENV` before the process starts (that's why tests use `.env.test` instead of setting it in code).
