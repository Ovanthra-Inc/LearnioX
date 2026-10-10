# LearnioX Database Migration & Schema Management Guide

This document describes the schema migration workflow for LearnioX using **Alembic** and PostgreSQL.

---

## 1. Architecture Overview

- **Engine**: SQLAlchemy 2.0 async engine (`postgresql+asyncpg://...`).
- **Migration Tool**: Alembic (configured in `apps/server-service/alembic.ini` and `apps/server-service/alembic/`).
- **Declarative Metadata**: `app.database.base.Base.metadata`, containing all registered models from `app.models`.
- **Baseline Migration**: `0001_initial_schema.py` encapsulates all initial tables, pg_trgm extension, full-text search indexes (`idx_courses_search_vector`, `idx_institutions_search_vector`), and composite performance indexes.

---

## 2. Environments and Runtime Behavior

### Local Development / Test
- In `ENVIRONMENT=development` or `ENVIRONMENT=test`, `apps/server-service/app/main.py` uses `Base.metadata.create_all` at startup if running standalone, allowing developers and test suites to spin up immediately without manual setup.
- Unbounded runtime table scans and ad-hoc DDL migrations (`ALTER TABLE`, backfill updates) have been removed from the server startup lifespan to eliminate startup lockups.

### Production Environment
- In `ENVIRONMENT=production`, automatic startup DDL is **strictly disabled**.
- Schema changes must be applied out-of-band via CI/CD deployment pipelines or migration jobs before new application containers start.

---

## 3. Standard Migration Commands

All commands should be executed from the `apps/server-service/` directory (or with appropriate path settings).

### Check Migration Status
```bash
cd apps/server-service
python -m alembic current
python -m alembic heads
```

### Apply Pending Migrations (Upgrade to Head)
```bash
cd apps/server-service
python -m alembic upgrade head
```

### Stamp Existing Database as Baseline
If you have an existing PostgreSQL database where tables already exist and you want to register it with Alembic without re-executing table creation:
```bash
cd apps/server-service
python -m alembic stamp 0001_initial_schema
```

### Generate a New Migration
When modifying or adding SQLAlchemy declarative models in `apps/server-service/app/models/`:
```bash
cd apps/server-service
python -m alembic revision --autogenerate -m "describe_change_here"
```
> **Important:** Always review the generated migration file in `apps/server-service/alembic/versions/` before committing. Ensure indexes, constraints, and column defaults match business requirements.

### Rollback (Downgrade)
```bash
cd apps/server-service
python -m alembic downgrade -1
```

---

## 4. Docker Compose & CI Deployment Workflow

In containerized deployments, execute migrations against the database service container:
```bash
docker compose exec server-service python -m alembic upgrade head
```
Or run as a one-shot container in your deployment pipeline:
```bash
docker compose run --rm server-service python -m alembic upgrade head
```
