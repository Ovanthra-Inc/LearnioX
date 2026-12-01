# LearnioX — PostgreSQL Architecture & Query Performance Audit

**Audit Date:** 2026-12-02  
**Audit Type:** Read-Only Database Architecture & Performance Audit (No DB Writes, No Production Connections)  
**Methodology:** `sql-optimization-patterns` (`.agents/skills/sql-optimization-patterns/SKILL.md`)

---

## 1. Ownership, Pooling & PgBouncer Budget

- **Ownership:** `server-service` owns 21 SQLAlchemy model modules (`0001`–`0003` Alembic). `live-service` owns 10 classroom tables (0 migrations) and executes raw `SELECT` SQL against 8 `server-service` tables. `api-gateway` and `ai-service` have no SQL DB.
- **Direct Connection Bypass:** `.env` `DATABASE_URL` currently targets **`postgres:5432`**, bypassing `pgbouncer:6432`.
- **Connection Budget (`pool_size=25 + max_overflow=15 = 40` per worker):**
  - **Docker Compose:** `server-service` (4×40=160) + `live-service` (4×40=160) + `task-worker` (1×40=40) = **360** (exceeds Postgres `max_connections=250` by 110 if direct).
  - **Helm Baseline:** `3×2×40 + 2×2×40 + 2×40` = **480** (exceeds `250` by 230 if direct).
  - **Helm HPA Max:** `15×2×40 + 8×2×40 + 2×40` = **1,920** (exceeds PgBouncer `MAX_CLIENT_CONN=1000` by 920).
- **Transaction-Pooling Compatibility:** `statement_cache_size=0` and `pg_advisory_xact_lock` are compatible, **but** `server_settings: {"statement_timeout": "15000"}` in `session.py` risks PgBouncer startup parameter rejection unless `IGNORE_STARTUP_PARAMETERS` or role-level/`SET LOCAL` is used.

## 2. Migrations, Indexes & Query Findings

1. **Broken Index DDLs in `0002_subscriptions_automations_analytics.py`:** `idx_institution_automations_inst_active` (`is_active` vs `is_enabled`), `idx_analytics_events_inst_type_created` (`institution_id` vs `tenant_id`), and `idx_experiments_inst_status` (`Experiment` has no `institution_id`). `0001`/`0002` also use `Base.metadata.create_all` and locking `CREATE INDEX`. `live-service` has zero migrations.
2. **Redundant & Missing Indexes:** 17 `unique=True, index=True` duplicates + 18 leading-column composite duplicates (35 redundant indexes); 26+ unindexed Foreign Keys; 15+ missing composite indexes (e.g., `courses(institution_id, is_deleted, status, created_at)`, `notifications(user_id, is_read, created_at)`, `institution_members(institution_id, status)`).
3. **20+ N+1 Queries & 20+ Unbounded `.all()` Reads:** Hotspots in `analytics_repository.py` (`get_cohort_retention` O(N^2), `record_events_batch`), `curriculum_service.py:440-460`, `enrollment_repository.py:309-341`, `community_repository.py:81-120`, `live-service` `classroom_service.py:166-171,619-651`.
4. **Expensive Search & Text Casts:** `storage_service.py:303` (`cast(CommunityMessage.attachments, Text).ilike(...)`), plus widespread leading-wildcard `ILIKE '%...%'` and `OFFSET` + double `COUNT(*)` pagination.
5. **Long-Held Transactions & Blocking Event Loop Calls:** `payment_service.py:490-566` holds `FOR UPDATE` locks across external Stripe/Razorpay calls (`storage_service.py` S3 & `auth_service.py` OAuth also hold open `get_db()` sessions); `security.py:13-28` runs synchronous `bcrypt` on the async event loop.
6. **Cache Invalidation Bugs:** `review_service.py:91` deletes non-existent `inst:{id}:courses:list` (cache uses `search:course_list:*`); `inst:{id}:member:{uid}:perms` (RBAC, 60s) and `inst:{id}:profile` (600s) are never invalidated on mutations.
