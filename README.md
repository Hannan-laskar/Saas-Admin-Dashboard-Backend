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

## Environment variables

| Name          | Default       | Description                 |
| ------------- | ------------- | --------------------------- |
| `NODE_ENV`    | `development` | `development`/`production`/`test` |
| `PORT`        | `5000`        | HTTP port                   |
| `CORS_ORIGIN` | `*`           | Allowed CORS origin         |
