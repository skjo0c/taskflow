# Taskflow — React, Node.js, PostgreSQL, Redis, Docker & k6

A containerized to-do list workspace built with React, Express/TypeScript, PostgreSQL, and Redis, complete with JWT email/password authentication, multi-criteria task filtering, read-through caching, rate limiting, and k6 load tests.

## Running with Docker Compose

Start PostgreSQL, Redis, and the Taskflow app:

```bash
docker compose up -d --build
```

The application is served at `http://localhost:3000`.

## Running k6 Load Tests

Run the weighted read/write load test inside Docker against the running stack:

```bash
docker compose --profile loadtest run --rm k6 run /scripts/load-test.js
```

Customize virtual users and steady-state duration:

```bash
K6_VUS=50 K6_DURATION=60s docker compose --profile loadtest run --rm k6 run /scripts/load-test.js
```

Run the burst spike & rate-limit test:

```bash
docker compose --profile loadtest run --rm k6 run /scripts/spike-test.js
```
