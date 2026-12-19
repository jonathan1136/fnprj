# SecureExam OS

SecureExam Server baseline for an on-premise examination platform. The current implementation includes a PostgreSQL schema, Prisma migrations, Argon2id authentication, JWT access/refresh tokens, database-backed RBAC, user administration, audit logging, rate limiting, OpenAPI documentation, and security headers.

## Current endpoints

- `GET /api/v1/health`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/refresh`
- `GET /api/v1/auth/me`
- `POST /api/v1/auth/logout-all`
- `GET /api/v1/users` (`users.manage`)
- `POST /api/v1/users` (`users.manage`)
- `GET /api/docs` and `GET /api/openapi.json`
- Course creation, enrollment, and accessible-course listing
- Versioned question banks and immutable published question versions
- Draft exam assembly, publishing, session creation, and proctor status control
- Student join and scoring-key-free paper delivery
- Sequenced autosave with a durable idempotency receipt ledger
- Atomic, repeat-safe exam submission

## Run locally

Requirements: Node.js 20 LTS and PostgreSQL. This workstation uses PostgreSQL on `localhost:5433`.

1. Copy `apps/server/.env.example` to `apps/server/.env` and replace every placeholder. URL-encode special characters in `DATABASE_URL`.
2. Create a database named `secureexam`.
3. Run:

```powershell
npm install
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Open `http://localhost:4000/api/docs`. The seed is idempotent. Change the bootstrap administrator password after the first login by implementing/using the password-management endpoint before production deployment; the local bootstrap credential is not committed because `.env` is ignored.

## SecureExam Studio

The local React Studio provides a complete hands-on test flow: create a course and users, enroll a student, author versioned questions, assemble and publish an exam, open a session, and simulate the student exam experience. The exam editor uses a form-style canvas: questions appear immediately as cards, can be reordered, split into page sections, configured for question/option shuffling, and tested in an interactive multi-page preview before publication.

Start the API and Studio together:

```powershell
npm run dev:all
```

Stop both development servers with `Ctrl+C`. If a Windows terminal was closed without stopping them and a port remains occupied, run `npm run dev:stop` before starting again.

Then open `http://localhost:5173`. Sign in with the bootstrap administrator from `apps/server/.env`. Use the screens in this order: Dashboard → Users → Question Bank → Exam Builder → Student Simulator. The simulator requires a Student account enrolled in the selected course and the one-time access code shown when a session is created.

## Verify

```powershell
npm run lint
npm test
npm audit
npm run build
```

## Deployment notes

`deploy/docker-compose.yml` provides the API and an Nginx TLS reverse proxy while using an existing PostgreSQL server. If PostgreSQL runs on the Docker host, change the database hostname in the deployment environment to `host.docker.internal`. Put the institution-issued certificate and private key at `deploy/certs/fullchain.pem` and `deploy/certs/privkey.pem`. Docker is not installed on the current development workstation, so the Compose path is supplied but has not been executed here.

Before production use: create a dedicated least-privilege database role instead of `postgres`, rotate all secrets, restrict CORS, configure trusted proxy ranges, store refresh-token families for replay detection, configure encrypted backups and restore drills, and add institution TLS certificates.

## Scope status

The database models cover users/RBAC, courses, enrollments, question banks and immutable versions, exams and sessions, attempts, idempotent answer saves, grades/rubrics, devices, security events, and audit logs. Course, question authoring, exam lifecycle, and transaction-safe autosave/submission APIs are implemented. Live monitoring, grading, reporting, password management, refresh-token replay detection, and device enrollment remain subsequent increments.
