# LearnioX — Resilience & Error-Handling Audit

**Audit Date:** 2026-12-02  
**Audit Type:** Read-Only Static Reliability & Failure-Mode Audit  
**Methodology:** `error-handling-patterns` (`.agents/skills/error-handling-patterns/SKILL.md`)

---

## 1. Key Reliability & Error-Handling Findings

1. **Silent Webhook Swallowing (`server-service` — CRITICAL):** `apps/server-service/app/api/v1/endpoints/payments.py:108-127` catches `Exception: pass` on `confirm_payment` & `payment.failed` and returns `200 OK`, suppressing payment provider retries.
2. **Misleading Success Toasts & Zero Error Boundaries (`client-service` — HIGH):** Zero `error.tsx` / `global-error.tsx` / `not-found.tsx` files in `src/`. `useCommunity.ts` (`:419-678`), `youtube-studio-view.tsx` (`:175-178`), `dashboard/settings/page.tsx` (`:646-651`), and `institution/slug/[slug]/courses/[courseId]/page.tsx` (`:257-262`) display `toast.success` inside `catch` blocks when API calls fail.
3. **Worker Retry Loss & `ffmpeg` Orphan Risk (`server-service` / `task-worker` — HIGH):** `worker.py:96` fires-and-forgets `_delayed_retry` tasks and closes `redis_client` immediately on `SIGTERM` (`:111`), losing retried jobs. `storage_service.py:633-638` (`transcode_video_to_hls`) runs `ffmpeg` with no timeout or `proc.kill()` cleanup.
4. **Redis Connection Leaks & `allkeys-lru` Eviction (HIGH):** `ai-service/app/modules/assessments/router.py:83-85` and `api-gateway/app/main.py:120-122` leak `Redis.from_url` connections on exception (`no try...finally`). `docker-compose.yml:37` uses `allkeys-lru`, which can evict `learniox:tasks:default`, `learniox:tasks:dead_letter`, `lock:purchase:*` (which also fails open in `redis_client.py:217-219`), `assessment:task:*`, and `transcription:job:*`.
5. **SSE Cancellation & WebSocket Recovery Gaps (MEDIUM–HIGH):**
   - `ai-service/app/modules/tutor/router.py` & `service.py` do not check `request.is_disconnected()` or handle `CancelledError`; `client-service` `ai-tutor-drawer.tsx` has no `AbortController`.
   - `useCommunity.ts:220-222` has no WS reconnection; `useClassroomSocket.ts:160` has no jitter and no state resync on reconnect; `CommunityConnectionManager` has no heartbeat pruning and leaks `connection_meta` on failed `broadcast_local()`.
6. **External Provider Timeouts & Multi-Worker State Divergence (MEDIUM):**
   - `AzureAIFoundryProvider` (`azure_foundry.py:46-59`) and `WhisperTranscriptionProvider` (`whisper.py:29`) have no explicit client timeouts, transient retries, or `close()` methods.
   - Process-local `_TASK_MEMORY_CACHE`, `_ACTIVE_JOBS`, `_circuit_breakers`, `_user_rate_limits`, `SlowAPI` in-memory limiter, `session_clocks`, `reaction_buffer`, and `LocalStorageProvider` diverge across workers/pods.
7. **Inconsistent Error Envelopes (MEDIUM):** `ai-service` and `live-service` lack `HTTPException`/`RequestValidationError` handlers (falling back to FastAPI `{"detail": ...}` on 404/422) and leak `str(exc)` in 500 responses; `server-service` 429 (`main.py:149`) uses SlowAPI default format; `live-service/classroom_repository.py:55-56` swallows DB errors in `is_user_enrolled` and returns `False`.
8. **Permissive `/ready` Probes (MEDIUM):** `api-gateway` and `ai-service` `/ready` always return `200`; `server-service` and `live-service` return `200` when Redis is down.
