# LearnioX Database Migration & Schema Evolution Audit

**Audit Date:** 2026-12-02  
**Auditor Role:** Principal PostgreSQL Database Architect (Zero-Downtime Migrations & PgBouncer)  
**Skill Applied:** `database-migration` (`.agents/skills/database-migration/SKILL.md`)  
**Scope:** Read-only audit of all Alembic revisions, ORM models, startup DDL paths, PgBouncer pooling, and cross-service schema ownership across `server-service`, `live-service`, `ai-service`, `api-gateway`, and `deploy/helm/learniox`.

> [!NOTE]
> No migrations were executed against production or PostgreSQL, and no migration files or schemas were modified. Static inconsistencies are explicitly distinguished from runtime-verified drift.

---

## 1. Complete Migration & Schema Inventory

| Service | Owns Tables? | Migration Tooling | Revision Count | Version Table | Startup `create_all` Behavior |
| :--- | :---: | :--- | :---: | :--- | :--- |
| **`server-service`** | **Yes** (39+ tables across 22 model files) | Alembic (`apps/server-service/alembic/`) | 5 (`0001` → `0005`) | `alembic_version` | Skipped in `production`; `pg_advisory_xact_lock(123456789)` in dev (`main.py:85-97`) |
| **`live-service`** | **Yes** (10 tables in `app/models/classroom.py`) | Alembic (`apps/live-service/alembic/`) | 1 (`0001`) | `alembic_version_live` | Skipped in `production`; `pg_advisory_xact_lock(987654321)` in dev (`main.py:27-38`) |
| **`api-gateway`** | **No** | None | 0 | N/A | N/A |
| **`ai-service`** | **No** | None | 0 | N/A | N/A |
| **`marketing-service`** | **No** (Placeholder) | None | 0 | N/A | N/A |

---

## 2. Alembic Revision Dependency Graph

### 2.1 `server-service` (`alembic_version`)
```text
None
 └──▶ 0001_initial_schema (Base.metadata.create_all + pg_trgm + 13 GIN/composite indexes)
       └──▶ 0002_subscriptions_automations_analytics (Base.metadata.create_all + 5 indexes [3 BROKEN DDL])
             └──▶ 0003_institution_module_installations (idempotent has_table guard + table/index)
                   └──▶ 0004_fix_indexes_and_constraints (autocommit_block + CONCURRENTLY fixed indexes)
                         └──▶ 0005_query_indexes_and_gin (autocommit_block + CONCURRENTLY FK/composite + GIN)
```

### 2.2 `live-service` (`alembic_version_live`)
```text
None
 └──▶ 0001_initial_live_schema (idempotent Base.metadata.create_all(checkfirst=True) for 10 live tables)
```

---

## 3. Model-to-Migration Consistency & Static Defects

| ID | Service & Revision | Static Finding | Impact | Classification |
| :---: | :--- | :--- | :--- | :--- |
| **MIG-01** | `server-service` `0002_subscriptions_automations_analytics.py:34-44` | **Broken Index DDL in `0002`:** `0002` still executes `ON institution_automations(institution_id, is_active)` (column is `is_enabled`), `ON analytics_events(institution_id, event_type, created_at)` (columns are `tenant_id, event_name, created_at`), and `ON experiments(institution_id, status)` (`experiments` has no `institution_id`). | Although `0004` creates the corrected indexes, **`alembic upgrade head` from a clean PostgreSQL DB will still crash at `0002`** with `UndefinedColumn` before reaching `0004`. | **Static Inconsistency (Confirmed)** |
| **MIG-02** | `server-service` `0001` & `0002` | **Live `Base.metadata.create_all(bind)` in Historical Revisions:** Both `0001` and `0002` call `Base.metadata.create_all(bind)`, coupling historical revisions to the *current* `app.models` state rather than frozen DDL. | Fresh DBs create future tables during `0001`, requiring `has_table` workarounds in `0003` and making `0001` → `0002` non-hermetic. | **Static Inconsistency (Confirmed)** |
| **MIG-03** | `server-service` `0001` `downgrade()` | `Base.metadata.drop_all(bind)` drops all tables on downgrade to `base`. | Destructive full-schema wipe if `alembic downgrade base` is ever run. | **Destructive Risk** |
| **MIG-04** | `server-service` `0001` | `0001` creates `JSONB` columns (PostgreSQL-specific), preventing SQLite-based offline migration tests for `0001`–`0003`. | CI must test `server-service` migrations against a PostgreSQL 16 service container, not SQLite. | **Test Gap** |
| **MIG-05** | `deploy/helm/learniox` & `docker-compose.yml` | **No Automated Migration Job / Hook:** Helm chart has no `Job` (`helm.sh/hook: pre-upgrade`) or `initContainer` running `alembic upgrade head`. | Deploying new app pods before manually running Alembic risks runtime `UndefinedColumn` / `UndefinedTable` errors. | **Orchestration Gap** |
| **MIG-06** | `.env.example` / `docker-compose.yml` | **PgBouncer vs. Direct Postgres for Alembic:** `DATABASE_URL` now points to `pgbouncer:6432` (WP-07/WP-08). Running Alembic (`CONCURRENTLY` / DDL) through PgBouncer `transaction` pooling can fail or leak session state. | Migrations require a direct `DIRECT_DATABASE_URL` (`postgres:5432`) separate from runtime `DATABASE_URL` (`pgbouncer:6432`). | **Pooling Compatibility** |

*(Runtime verification against a live PostgreSQL 16 instance is required to confirm whether any pre-existing staging/production databases already have schema drift relative to `0001`–`0005`.)*

---

## 4. Database Schema Ownership & Cross-Service Dependencies

- **`server-service` (Primary Owner):** Owns all identity (`users`, `refresh_tokens`), tenancy (`institutions`, `institution_members`, `roles`, `institution_module_installations`), catalog (`courses`, `course_modules`, `lessons`, `categories`, `tags`), commerce (`payments`, `course_purchases`, `coupons`, `platform_plans`, `platform_subscriptions`), assessments, community, storage, and analytics tables.
- **`live-service` (Bounded Owner):** Owns `live_classrooms`, `meeting_sessions`, `classroom_participants`, `attendance_records`, `classroom_chat_messages`, `classroom_polls`, `classroom_poll_options`, `classroom_poll_responses`, `classroom_qna_questions`, and `classroom_whiteboard_snapshots`.
- **Cross-Service Isolation (Post-WP-08):** `live-service` no longer executes raw SQL against `server-service` tables (`enrollments`, `institutions`, `institution_members`, `institution_module_installations`, `community_channels`, `users`, `courses`); all cross-service reads go through `/api/v1/internal/*` with Redis caching.

---

## 5. Locking, PgBouncer & Zero-Downtime (Expand-Migrate-Contract) Strategy

### 5.1 Table Locking & Index Strategy
- **`CREATE INDEX CONCURRENTLY` (`0004`, `0005`):** Properly uses `with op.get_context().autocommit_block():` so large tables (`analytics_events`, `enrollments`, `community_messages`, `course_purchases`) are indexed without `SHARE` locks blocking writes.
- **Lock Timeout Guard:** All future `ALTER TABLE` migrations should begin with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked DDL statement aborts cleanly instead of queuing behind long-running queries and stalling all application traffic.

### 5.2 PgBouncer Transaction-Pooling Compatibility
- **Runtime (`session.py`):** `server_settings` startup parameters were removed in WP-08 and replaced with `SET LOCAL statement_timeout = '15000'` inside `get_db()`, which is fully compatible with PgBouncer `POOL_MODE=transaction`.
- **Migration Time:** Introduce `DIRECT_DATABASE_URL` (pointing to `postgres:5432`) for `alembic/env.py` while keeping `DATABASE_URL` on `pgbouncer:6432` for application workers.

### 5.3 Expand-Migrate-Contract Standard for Breaking Changes
For any future column rename, type change, or `NOT NULL` constraint:
1. **Expand:** Add the new nullable column/table in migration `N` (additive, backward-compatible with old app pods).
2. **Migrate (Code + Backfill):** Deploy application code that dual-writes to both old and new columns and reads with fallback; run batched, idempotent backfill (`UPDATE ... WHERE id IN (SELECT id ... LIMIT 1000)` with short sleep).
3. **Contract:** In migration `N+1` (after old pods are drained), add `NOT NULL` using `NOT VALID` + `VALIDATE CONSTRAINT` (avoids full-table `ACCESS EXCLUSIVE` lock), then drop the legacy column.

---

## 6. Recommended Migration Execution, Rollback & Testing Architecture

1. **Pre-Deploy Migration Job (Helm / CI):**
   - Run `alembic upgrade head` in a dedicated Kubernetes Helm `pre-upgrade` / `pre-install` Job (single pod, `backoffLimit: 1`, connecting via `DIRECT_DATABASE_URL`) for `server-service` first, then `live-service`.
   - Application pods never run `create_all` or `alembic` at startup in production.
2. **Rollback & Recovery Strategy:**
   - **Forward-Fix Preferred:** Because `CONCURRENTLY` index drops/creates and additive columns are backward-compatible, roll back the *application* Deployment first while keeping the additive schema intact.
   - **Pre-Migration Snapshot:** Take a verified `pg_dump` / cloud volume snapshot before any destructive or data-transforming migration; test `pg_restore` into an ephemeral database quarterly to verify RTO/RPO.
3. **CI Migration Gate:**
   - Spin up a PostgreSQL 16 service container in GitHub Actions and run:
     - `server-service`: `alembic upgrade head` → `alembic check` (verify zero ORM-to-migration drift).
     - `live-service`: `alembic upgrade head` → `alembic downgrade base` → `alembic upgrade head`.

---

## 7. Prioritized Database Migration Backlog

| Priority | Service | Issue & Target | Recommended Action |
| :---: | :--- | :--- | :--- |
| **P0** | `server-service` | **MIG-01:** Broken index DDLs in `0002_subscriptions_automations_analytics.py:34-44` | Fix the 3 column/table references in `0002` (or guard if already applied) so clean-DB `alembic upgrade head` succeeds on PostgreSQL 16. |
| **P1** | `server-service`, `live-service` | **MIG-06:** Alembic running via `pgbouncer:6432` | Support `DIRECT_DATABASE_URL` in `alembic/env.py` (falling back to `DATABASE_URL`) for direct Postgres DDL execution. |
| **P1** | `deploy/helm/learniox` | **MIG-05:** Missing pre-upgrade migration orchestration | Add Helm `pre-upgrade` migration Job templates for `server-service` and `live-service`. |
| **P2** | `.github/workflows/ci.yml` | **MIG-04:** No live PostgreSQL migration test in CI | Add a Postgres 16 CI job running `alembic upgrade head` + `alembic check` for both services. |
| **P2** | `server-service` | **MIG-02:** `Base.metadata.create_all` in `0001`/`0002` | Freeze `0001`–`0002` or baseline a squashed clean-start revision once production is stamped, and enforce `alembic revision --autogenerate` + manual review for all future changes. |
