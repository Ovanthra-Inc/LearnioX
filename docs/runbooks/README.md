# LearnioX Incident & Operations Runbooks

## SEV-1: Helm Rollback & Alembic Forward-Fix {#sev-1-helm-rollback}
1. Check recent Helm revisions:
   ```bash
   helm history learniox -n learniox-prod
   ```
2. Roll back application Deployments immediately:
   ```bash
   helm rollback learniox <PREV_REV> -n learniox-prod --wait --timeout 5m
   ```
3. **Never** run `alembic downgrade base` in production. If a schema change caused the regression, deploy an additive forward-fix migration using `DIRECT_DATABASE_URL` with `SET lock_timeout = '3s'`.

## SEV-1 / SEV-2: PgBouncer Pool Saturation
1. Inspect active/waiting clients on PgBouncer admin console:
   ```sql
   SHOW POOLS;
   SHOW CLIENTS;
   ```
2. Confirm `DB_POOL_SIZE=10` and `DB_MAX_OVERFLOW=5` are active in `ConfigMap`, and terminate idle-in-transaction sessions exceeding 30s on PostgreSQL.

## SEV-2: Redis `noeviction` Pressure & DLQ Replay {#redis-noeviction-and-dlq-replay}
1. Check Redis memory usage and DLQ length:
   ```bash
   redis-cli -a "$REDIS_PASSWORD" INFO memory
   redis-cli -a "$REDIS_PASSWORD" LLEN learniox:tasks:dead_letter
   ```
2. Inspect failed payloads with `LRANGE learniox:tasks:dead_letter 0 10` before moving recoverable tasks back to `learniox:tasks:default` via `RPOPLPUSH`.

## SEV-2: AI Provider Failover (`azure` <-> `gemini`)
1. Verify `learniox_ai_provider_requests_total` and circuit breaker logs in `ai-service`.
2. Switch `AI_PROVIDER` between `azure` and `gemini` in `ConfigMap` and trigger `kubectl rollout restart deployment/learniox-ai -n learniox-prod`.

## Quarterly Disaster Recovery Drill (`pg_restore`)
1. Restore the latest PostgreSQL PITR / snapshot backup into an isolated staging database (`learniox_dr_drill`).
2. Run `DIRECT_DATABASE_URL=... alembic current` and verify row counts across `users`, `institutions`, `courses`, `enrollments`, and `payments`.
3. Record total elapsed restore time against the proposed **RPO ≤ 5m / RTO ≤ 30m** target.
