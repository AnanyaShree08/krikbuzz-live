# Krikbuzz Live

## Run locally
1. Install Node 22 and Postgres, then create a database named `krikbuzz`.
2. `cp .env.example .env` and edit the values.
3. `npm install && npm run dev`
4. Open http://localhost:3000/api/health

## Deploy
Create a Postgres database and a Node web service on your host.
- Build command: `npm install --include=dev && npm run build`
- Start command: `npm start`
- Environment: `DATABASE_URL`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`
