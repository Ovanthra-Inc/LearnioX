# LearnioX Asynchronous Programming & Concurrency Audit

**Audit Date:** 2026-12-02  
**Auditor Role:** Principal Python Performance Engineer (Asyncio, FastAPI, Distributed Workers)  
**Skill Applied:** `async-python-patterns` (`.agents/skills/async-python-patterns/SKILL.md`)  
**Scope:** Static source-code and configuration audit of `server-service`, `task-worker`, `api-gateway`, `ai-service`, and `live-service`.

> [!NOTE]
> No throughput, latency, or maximum concurrent-user numbers are fabricated. All resource budgets are derived strictly from configured pool sizes and worker counts in source/Compose/Helm files.

---

## 1. Async Execution Inventory & Worker Topology

| Service | ASGI / Worker Server | Configured Workers (Compose / Dockerfile / Helm) | Primary Event-Loop Workloads |
| :--- | :--- | :--- | :--- |
| **`server-service`** | Gunicorn + `UvicornWorker` | Compose: `4` \| Dockerfile default: `2` \| Helm: `3–15` pods | Async SQLAlchemy (`asyncpg`), Redis (`redis.asyncio`), `httpx`, `asyncio.to_thread` (`bcrypt`, local disk chunk writes) |
| **`task-worker`** | `asyncio.run(run_worker())` | Compose: `1` \| Helm: `2` pods | Redis `BLPOP` queue, email (`run_in_executor`), HLS transcode (`asyncio.create_subprocess_exec` + 120s timeout) |
| **`api-gateway`** | Uvicorn | Compose: `4` \| Dockerfile: `2` \| Helm: `2–10` pods | `httpx.AsyncClient` proxy + SSE streaming, SlowAPI Redis/in-memory rate limit |
| **`ai-service`** | Uvicorn | Compose: `4` \| Dockerfile: `2` \| Helm: `2–8` pods | Async LLM SDKs (`AsyncAzureOpenAI`, `genai.Client.aio`), SSE streaming, transcription background tasks, **sync `subprocess.run` (`ffmpeg`)** |
| **`live-service`** | Uvicorn | Compose: `4` \| Dockerfile: `2` \| Helm: `2–8` pods | Classroom & Community WebSockets, Redis Pub/Sub subscriber tasks, `httpx` internal client, async SQLAlchemy |

---

## 2. Blocking-Operation Register (Verified Against Current Source)

| ID | Service & Location | Operation & Pattern | Blocks Event Loop? | Assessment & Recommendation |
| :---: | :--- | :--- | :---: | :--- |
| **BLK-01** | `ai-service`: `app/modules/transcription/audio_utils.py:112` | `subprocess.run(cmd, ..., timeout=120)` inside `extract_audio_from_media` called by `asyncio.create_task` (`router.py:57`) | **Yes (Up to 120s)** | **High:** Freezes the entire Uvicorn worker's event loop during video/audio extraction. Replace with `asyncio.create_subprocess_exec` + `asyncio.wait_for(..., timeout=120.0)` + `proc.kill()` cleanup (matching `server-service/storage_service.py:633`). |
| **BLK-02** | `ai-service`: `app/modules/transcription/router.py:47`, `service.py:92,168`, `providers/whisper.py:59` | Synchronous `with open(...)` file reads/writes inside `async def` handlers/tasks | **Yes (Disk I/O)** | **Medium:** Large media uploads (`router.py:47`) should stream chunks via `await asyncio.to_thread(...)` (matching `server-service/storage_provider.py:95`). |
| **BLK-03** | `ai-service`: `app/core/redis_client.py:15-21` | Synchronous `redis.from_url(...)` + `.ping()` | **Yes (Sync Redis)** | **Medium:** Blocks loop on initial connect and any sync Redis call. Migrate to `redis.asyncio.Redis` or keep strictly for sync startup if unused on hot paths. |
| **BLK-04** | `server-service`: `app/services/storage_service.py:525` | `shutil.move(str(old_path), str(new_path))` in `async def` | **Minor (Same-FS)** / **Yes (Cross-FS)** | Offload with `await asyncio.to_thread(shutil.move, ...)` when moving across filesystems. |
| **OK-01** | `server-service`: `app/core/security.py:34,39` | `get_password_hash_async` / `verify_password_async` via `asyncio.to_thread` | **No** | Properly offloaded in WP-11. Sync `get_password_hash` remains only for CLI/seed scripts. |
| **OK-02** | `server-service`: `app/services/payment_provider.py:94,187,228` | `RazorpayProvider` & `StripeProvider` sync SDKs wrapped in `loop.run_in_executor(None, ...)` | **No** | Properly offloaded to default thread pool. |
| **OK-03** | `server-service`: `app/services/email_service.py:150` | `smtplib.SMTP` wrapped in `loop.run_in_executor(None, _send_sync)` | **No** | Properly offloaded to default thread pool. |

---

## 3. Concurrency, Race Conditions & Task Lifecycle Findings

1. **Untracked Fire-and-Forget `asyncio.create_task` (Task Loss & Unhandled Exceptions):**
   - **Evidence:** `apps/ai-service/app/modules/transcription/router.py:57`, `apps/server-service/app/services/assessment_service.py:850,980`, and `apps/server-service/app/core/task_queue.py:151` (`BackgroundTasks` fallback).
   - **Risk:** In Python `asyncio`, tasks without a strong reference can be garbage-collected mid-execution, exceptions are only logged on GC, and rolling pod restarts (`SIGTERM`) drop in-flight tasks.
   - **Remediation:** Route `assessment_service.py` background grading/generation through `DurableTaskQueue.enqueue(...)` (executed by `task-worker`), and track `transcription` tasks in a strong-reference `set` or move transcription jobs to a durable Redis queue.

2. **Process-Local Mutable State Across Multiple Workers (`--workers 4`):**
   - **`ai-service/app/middleware/auth.py:17`:** `_user_rate_limits: Dict[str, Tuple[float, int]] = {}` is in-memory per process. With 4 Uvicorn workers in Compose (or 2–8 pods in Helm), each worker enforces `AI_RATE_LIMIT_PER_MINUTE` independently, multiplying effective burst allowance by `N_workers * N_replicas`.
   - **`api-gateway` Circuit Breakers:** Per-process breaker state means one worker can trip `OPEN` while sibling workers remain `CLOSED`.
   - **Multi-Worker WebSockets (`live-service`):** `ClassroomConnectionManager` (`connection_manager.py:76`) and `CommunityConnectionManager` (`community_connection_manager.py:51`) correctly use Redis Pub/Sub (`_redis_room_subscriber` / `_redis_channel_subscriber`) to fan out messages across workers, with graceful cancellation on `shutdown()`.

3. **Distributed Locking & Idempotency:**
   - `server-service` `payment_service.py` uses Redis `acquire_lock(self.redis, lock_key, ttl=15)` + `release_lock` around webhook reconciliation and checks `PaymentStatus.SUCCESS` / `PaymentStatus.REFUNDED` before mutating.
   - `seed_service.py` and `main.py` use PostgreSQL `pg_advisory_xact_lock` during startup initialization/seeding to prevent multi-worker race conditions.

4. **HTTP Client Reuse & Timeout Enforcement:**
   - `server-service`: Shared `httpx.AsyncClient` (`app/core/http_client.py`) closed on lifespan shutdown.
   - `ai-service`: Shared `_tenant_check_client` (`middleware/auth.py:22`) with `Timeout(5.0, connect=2.0)` and `Limits(max_keepalive_connections=20, max_connections=100)`; `AzureAIFoundryProvider` (`45.0s`) and `WhisperTranscriptionProvider` (`60.0s`) enforce explicit timeouts (WP-09).
   - `live-service`: `internal_client.py:55` creates a per-call `async with httpx.AsyncClient(timeout=5.0)`. Under high WebSocket join spikes, reusing a shared `httpx.AsyncClient` (closed on shutdown) will eliminate per-request TCP/TLS handshake overhead.

5. **Unbounded Concurrency in Batch AI Operations:**
   - LLM provider calls in `setup_agent` / `assessments` / `transcription` do not bound concurrent outbound LLM requests with an `asyncio.Semaphore`. Adding a bounded `asyncio.Semaphore` per worker protects upstream Azure/Gemini rate limits during bursts.

---

## 4. Multi-Worker & Multi-Replica Compatibility Matrix

| Component / State | Single Worker | Multi-Worker (`--workers 4`) | Multi-Replica (K8s HPA) | Verdict |
| :--- | :---: | :---: | :---: | :--- |
| **Auth Refresh & Revocation (`server-service`)** | Safe | Safe (Postgres + Redis JTI) | Safe | **Compatible** |
| **Payment Webhook Reconciliation (`server-service`)** | Safe | Safe (Redis distributed lock + DB status guard) | Safe | **Compatible** |
| **Gateway Rate Limiter (`api-gateway`)** | Safe | Safe when Redis is up (SlowAPI Redis backend) | Safe when Redis is up | **Compatible (Redis-backed)** |
| **Gateway Circuit Breaker (`api-gateway`)** | Safe | Per-process state | Per-pod state | **Degraded (Per-Worker State)** |
| **AI Per-User Rate Limiter (`ai-service`)** | Safe | `4x` effective limit | `N_pods * N_workers` limit | **Incompatible (Process-Local Dict)** |
| **Transcription Jobs (`ai-service`)** | Safe | In-process task + local `/tmp` or disk | Local pod disk only | **Single-Pod Bound** |
| **Live Classroom & Community WS (`live-service`)** | Safe | Safe (Redis Pub/Sub fanout) | Safe (Redis Pub/Sub fanout) | **Compatible** |
| **Distributed Task Worker (`task-worker`)** | Safe | Safe (Redis `BLPOP` atomic pop + `SIGTERM` retry drain) | Safe | **Compatible** |

---

## 5. Connection & Resource Budget Estimates (From Source Configs)

Based strictly on `apps/*/app/core/config.py`, `docker-compose.yml`, and `deploy/helm/learniox/values.yaml`:
- **Per-Worker Async SQLAlchemy Pool (`session.py`):** `DB_POOL_SIZE = 25`, `DB_MAX_OVERFLOW = 15` → **up to 40 DB connections per Python worker**.
- **Docker Compose Worst-Case Client Connections:**
  - `server-service` (`4` workers × `40`) + `live-service` (`4` workers × `40`) + `task-worker` (`1` × `40`) = **360 max client connections** → routed into **PgBouncer** (`MAX_CLIENT_CONN=1000`, `DEFAULT_POOL_SIZE=25`, `RESERVE_POOL_SIZE=5`), which multiplexes onto **30 PostgreSQL backend connections** (well within Postgres `max_connections=250`).
- **Kubernetes Helm Worst-Case Client Connections (Max HPA Replicas):**
  - `server-service` (`15` pods × `2` workers × `40` = `1,200`) + `live-service` (`8` pods × `2` workers × `40` = `640`) + `task-worker` (`2` × `40` = `80`) = **1,920 potential client connections**, which exceeds PgBouncer `maxClientConn: 1000` (`values.yaml:216`) if all pods saturate overflow simultaneously. **Recommendation:** Lower per-worker `DB_POOL_SIZE=10` / `DB_MAX_OVERFLOW=5` when running behind PgBouncer in Kubernetes, or raise PgBouncer `maxClientConn` + replicas.

---

## 6. Prioritized Concurrency & Performance Remediation Roadmap

| Priority | Service | Issue & Target | Action |
| :---: | :--- | :--- | :--- |
| **P0** | `ai-service` | **BLK-01:** `subprocess.run` (`ffmpeg`) in `audio_utils.py:112` | Replace with `asyncio.create_subprocess_exec` + `asyncio.wait_for(..., timeout=120.0)` + `proc.kill()`. |
| **P1** | `ai-service` | Process-local `_user_rate_limits` (`middleware/auth.py:17`) | Move sliding-window counter to async Redis (`INCR` + `EXPIRE`) with in-memory fallback. |
| **P1** | `server-service`, `ai-service` | Untracked `asyncio.create_task` (`assessment_service.py:850,980`, `transcription/router.py:57`) | Route assessment async jobs to `DurableTaskQueue`; track transcription tasks in a managed set with shutdown drain. |
| **P1** | `live-service` | Per-request `httpx.AsyncClient` in `internal_client.py:55` | Reuse a module-level `httpx.AsyncClient` with connection pooling, closed on FastAPI lifespan shutdown. |
| **P2** | `ai-service` | Sync file I/O (`router.py:47`) & sync `redis_client.py` | Offload chunked file writes with `asyncio.to_thread` and switch `redis_client.py` to `redis.asyncio`. |
| **P2** | `server-service`, `live-service` | Helm HPA max client connections (`1,920` > PgBouncer `1,000`) | Tune `DB_POOL_SIZE=10` / `DB_MAX_OVERFLOW=5` per worker in Helm ConfigMap and document PgBouncer sizing. |
| **P3** | `ai-service` | Unbounded outbound LLM concurrency | Add an `asyncio.Semaphore` around batch LLM calls in `assessments` and `setup_agent`. |

### Proposed Concurrency & Load-Testing Scenarios (for `tests/stress-test/k6-load-test.js`)
1. **Multi-Worker AI Burst:** Concurrent `POST /api/v1/ai/tutor/ask/stream` + `POST /api/v1/ai/transcription/upload` across 4 workers to verify zero event-loop blocking on `/health` and `/ready`.
2. **PgBouncer Saturation Test:** Concurrent `server-service` + `live-service` DB queries under transaction pooling to verify zero `SET LOCAL` errors and bounded PgBouncer client connections.
3. **Live Classroom Fanout:** Multi-worker `live-service` WebSocket room with concurrent chat, reactions, and `WHITEBOARD_STROKE` broadcasts verifying Redis Pub/Sub cross-worker delivery.
