# SaaS Admin Dashboard — Backend

Node.js + Express REST API skeleton.

## Requirements

- Node.js 22+

## Getting started

```bash
npm install
cp .env.example .env   # adjust values as needed
npm run dev            # starts with --watch on http://localhost:5000
```

Health check: `GET /api/v1/health`

## Scripts

| Script          | Description                                  |
| --------------- | -------------------------------------------- |
| `npm run dev`   | Start with auto-reload (`node --watch`)      |
| `npm start`     | Start the server                             |
| `npm test`      | Run tests (`node:test` + supertest)          |
| `npm run lint`  | Lint with ESLint                             |
| `npm run seed:superadmin -- --email <email> --password <pw>` | Create the first super admin, or promote an existing user (password may also be set via `SUPERADMIN_PASSWORD`) |

## Environment variables

| Name          | Default       | Description                 |
| ------------- | ------------- | --------------------------- |
| `NODE_ENV`    | `development` | `development`/`production`/`test` |
| `PORT`        | `5000`        | HTTP port                   |
| `CORS_ORIGIN` | `*`           | Allowed CORS origin         |
