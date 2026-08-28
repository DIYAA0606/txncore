# TxnCore

A high-performance, distributed, ACID-compliant financial ledger and transaction processing platform built with Node.js, Express, PostgreSQL, Redis, and React.

TxnCore demonstrates mission-critical backend engineering principles under concurrent load: multi-threaded worker pools for CPU-bound risk scoring, deterministic row-level locking to prevent deadlocks, distributed cache-aside with immediate multi-key invalidation, idempotency guarantees, and comprehensive failure-path testing.

---

## Architecture Overview

```mermaid
flowchart TD
    Client["Browser / Client (React 18 + Vite)"] -->|"HTTP :5173"| Nginx["Frontend Nginx / SPA Proxy"]
    Nginx -->|"REST /auth, /accounts, /transactions, /notifications"| Gateway["API Gateway (:4000)<br>• JWT Auth Verification<br>• - Helmet Security Headers<br>• Secret Header Injection<br>• Reverse Proxy Routing"]

    subgraph Microservices ["Microservices Layer"]
        Gateway -->|"Proxy (:4001)<br>x-gateway-secret"| AccountSvc["Account Service (:4001)<br>• User Auth & Registration<br>• Rate Limiting on Auth Endpoints<br>• Account Provisioning<br>• Balance Lookups (Redis + DB)"]
        Gateway -->|"Proxy (:4002)<br>x-gateway-secret"| TxnSvc["Transaction Service (:4002)<br>• Idempotent Transfer Orchestration<br>• Rate Limiting on Transfers<br>• Worker Pool Dispatch<br>• Cache Invalidation Trigger"]
        Gateway -->|"Proxy (:4003)<br>x-gateway-secret"| NotifSvc["Notification Service (:4003)<br>• User Notification Feeds<br>• Read/Unread State Management"]
    end

    subgraph Workers ["Async Execution & Risk Engine"]
        TxnSvc -->|"Dispatch Job"| WorkerPool["Worker Thread Pool<br>(transferWorker.js)<br>• Synthetic CPU Risk Analysis<br>• Isolated Pooled DB Client"]
    end

    subgraph DataStorage ["Data & Caching Layer"]
        AccountSvc <-->|"Cache Read / Write<br>(account:{id} - TTL 300s)"| Redis[("Redis Cache (:6379)<br>Hot Balance Reads")]
        TxnSvc -->|"Purge Keys on Transfer<br>DEL account:{from} account:{to}"| Redis

        AccountSvc -->|"Users & Accounts"| Postgres[("PostgreSQL 16 (:5432)<br>• Row-Level Locks (SELECT ... FOR UPDATE)<br>• Atomic Transactions (BEGIN/COMMIT)<br>• Non-negative Constraints<br>• Audit Logs")]
        WorkerPool -->|"Ordered Row Locks & Transfer Ledger"| Postgres
        NotifSvc -->|"Notifications Table"| Postgres
    end
```

---

## Key Engineering Decisions & Guarantees

### 1. Concurrency Handling & Deadlock Prevention
- **Deterministic Lock Ordering**: When transferring funds between Account A and Account B, row locks are acquired via `SELECT ... FOR UPDATE` in ascending ID order (`MIN(from, to)` then `MAX(from, to)`). This eliminates cyclic lock waits and guarantees deadlock-free concurrent bidirectional transfers (e.g. A→B and B→A executing simultaneously).
- **Post-Lock Balance Checks**: Balances are evaluated inside the transaction *after* the exclusive row lock is granted. This strictly prevents overdraft races under burst traffic.

### 2. Idempotency & Overdraft Protection
- **Idempotency Keys**: Transfers accept a unique `Idempotency-Key` header (or generated key) stored with a database unique constraint. Retried network calls safely return the completed transfer record without executing duplicate debits.
- **Fail-Safe Constraints**: Database-level `CHECK (balance_cents >= 0)` constraints act as a final guardrail ensuring negative balances can never be committed.

### 3. Multi-Threaded Risk Scoring & Backpressure
- `transaction-service` offloads synthetic CPU-bound risk scoring algorithms to a dedicated Node.js `worker_threads` pool (`src/workers/workerPool.js`).
- The Express event loop remains unblocked and receptive to incoming traffic, while `WORKER_POOL_SIZE` caps maximum concurrent worker executions, providing natural backpressure.

### 4. Cache-Aside with Immediate Multi-Key Invalidation
- Account balance reads (`GET /accounts/:id`) check Redis with a 300-second TTL before falling back to PostgreSQL.
- Upon successful transfer execution, `transaction-service` immediately purges the cache entries for **both** the sender and receiver accounts (`DEL account:{from} account:{to}`), ensuring instant cache consistency without stale reads.

---

## One-Command Setup

### Prerequisites
- [Docker](https://www.docker.com/) and Docker Compose v2+

### Start the Full Stack
To launch PostgreSQL, Redis, all 3 backend microservices, the API Gateway, and the React frontend with healthcheck-gated startup:

```bash
cp .env.example .env
docker compose up --build
```

- **React Frontend**: [http://localhost:5173](http://localhost:5173)
- **API Gateway**: [http://localhost:4000](http://localhost:4000)
- **Account Service**: `http://localhost:4001`
- **Transaction Service**: `http://localhost:4002`
- **Notification Service**: `http://localhost:4003`

---

## Local Development (Without Docker)

1. **Install Dependencies**:
   ```bash
   npm install
   cd frontend && npm install && cd ..
   ```

2. **Start Infrastructure**:
   Ensure PostgreSQL is running on `localhost:5432` with database `txncore` and Redis on `localhost:6379`. Apply the schema:
   ```bash
   npm run db:setup
   ```

3. **Start Microservices & Frontend**:
   ```bash
   # Start all backend services and API Gateway
   npm start

   # In a separate terminal, start the React dev server
   cd frontend && npm run dev
   ```

---

## API Reference

The complete, interactive OpenAPI 3.0.3 specification is available in [`openapi.yaml`](./openapi.yaml).

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/auth/register` | Public | Register user and provision initial checking account |
| `POST` | `/auth/login` | Public | Authenticate user credentials and receive JWT |
| `GET` | `/accounts/me` | Bearer JWT | Retrieve all accounts for the authenticated user |
| `GET` | `/accounts/:id` | Bearer JWT | Get account balance and details (Redis cache-aside) |
| `GET` | `/accounts/by-number/:number` | Bearer JWT | Lookup destination account by 12-char hex number |
| `POST` | `/transactions/transfer` | Bearer JWT | Execute money transfer with idempotency & row locks |
| `GET` | `/accounts/:id/transactions` | Bearer JWT | Paginated transaction ledger (`?page=1&limit=20`) |
| `GET` | `/notifications` | Bearer JWT | Retrieve activity notifications feed |
| `PATCH` | `/notifications/:id` | Bearer JWT | Mark notification as read/unread |
| `GET` | `/health` | Public | API Gateway health check status |

---

## Testing & Verification

### Run Automated Backend Tests
Runs the complete test suite (29 tests across 7 test suites testing concurrency, cache hits/invalidations, auth negative paths, gateway routing, and ledger):
```bash
npm test
```

### Run Frontend Component Tests
```bash
cd frontend && npm test
```

### Database Seeding & EXPLAIN ANALYZE Benchmark
Populate 20 accounts and 20,000 realistic transaction records to benchmark database index performance:
```bash
npm run db:seed
node scripts/benchmark.js
```
*Result: Evaluates `BitmapOr` index scan across `idx_txn_from_account` and `idx_txn_to_account`, completing paginated retrieval in < 0.7ms.*

### End-to-End Verification Flow
Run the automated end-to-end user verification script:
```bash
node scripts/verify-e2e.js
```
