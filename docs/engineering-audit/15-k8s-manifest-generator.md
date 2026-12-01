# LearnioX Kubernetes Deployment Readiness Audit

**Audit Date:** 2026-12-02  
**Auditor Role:** Principal Kubernetes Platform Architect & Cloud Infrastructure Engineer  
**Skill Applied:** `k8s-manifest-generator` (`.agents/skills/k8s-manifest-generator/SKILL.md`)  
**Scope:** Read-only audit of `deploy/helm/learniox/`, `docker-compose.yml`, `apps/*/Dockerfile`, `apps/nginx/`, and application multi-replica readiness.

> [!NOTE]
> No cloud resources were created, no Helm releases were installed, no manifests were applied, and no resource numbers were invented beyond the values declared in `values.yaml` and `docker-compose.yml`.

---

## 1. Docker Compose-to-Kubernetes Mapping

| Component | Docker Compose (`docker-compose.yml`) | Helm Chart (`deploy/helm/learniox/`) | Parity & Gap Status |
| :--- | :--- | :--- | :--- |
| **`nginx`** | Container (`nginx:1.25-alpine`, ports 80/443) | `templates/ingress.yaml` (`nginx` IngressClass + TLS) | **Drift:** `values.yaml:21` & `default.conf:78` both strip `X-Institution-ID`; Ingress lacks `proxy-buffering: "off"` for SSE. |
| **`api-gateway`** | `uvicorn --workers 4`, port `8080` | `deployment-gateway.yaml`, `Service`, `HPA` (2–10), `PDB` | **Ready with Gaps:** Lacks `securityContext`, `terminationGracePeriodSeconds`. |
| **`server-service`** | `gunicorn` (`GUNICORN_WORKERS=4`), `uploads_data` volume | `deployment-server.yaml`, `Service`, `HPA` (3–15), `PDB`, `uploads-pvc` (50Gi `RWX`) | **Storage Risk:** `RWX` PVC with `storageClass: "standard"` fails on block-storage clusters. |
| **`task-worker`** | `python -m app.worker`, `uploads_data` volume | `deployment-worker.yaml` (2 replicas, `uploads-pvc`) | **Gaps:** No liveness/healthcheck, no PDB, no KEDA/queue-depth scaling. |
| **`live-service`** | `uvicorn --workers 4`, port `8003` | `deployment-live.yaml`, `Service`, `HPA` (2–8), `PDB` | **Scaling Ready:** Redis Pub/Sub cross-pod WS sync; Ingress routes `/api/v1/live/ws` directly. |
| **`ai-service`** | `uvicorn --workers 4`, `ai_storage_data` volume | `deployment-ai.yaml`, `Service`, `HPA` (2–8), `PDB` | **Gaps:** No PVC for `ai_storage_data` (transcription files); process-local `_user_rate_limits`. |
| **`client-service`** | Next.js standalone, port `3000` | `deployment-client.yaml`, `Service` | **Gaps:** No HPA or PDB; missing `configMap`/public env `NEXT_PUBLIC_LIVE_WS_URL`. |
| **`pgbouncer`** | `edoburu/pgbouncer:latest`, port `6432` | `values.yaml:208-218` (`enabled: true`) | **Missing Template:** Configured in `values.yaml`, **zero `Deployment`/`Service` template exists**. |
| **`postgres`** | `postgres:16-alpine`, `postgres_data` volume | `externalDependencies.postgres` (`values.yaml`) | External / managed DB assumed (recommended). |
| **`redis`** | `redis:7-alpine` (`--requirepass`, `noeviction`) | `externalDependencies.redis` (`values.yaml`) | External / managed Redis assumed (recommended). |

---

## 2. Helm Chart & Kubernetes Resource Audit

### 2.1 Existing Helm Templates Verified
- **`templates/secrets.yaml` & `_helpers.tpl`:** Hardened in WP-07 (`secrets.create: false` by default, `existingSecret` support via `learniox.secretName`, no hardcoded passwords).
- **`templates/configmap.yaml`:** Sets `AUTO_SEED: "false"`, internal service URLs, `PGBOUNCER_PORT: "6432"`, and external dependency hosts.
- **`templates/services.yaml`:** Exposes `ClusterIP` Services for `gateway` (8080), `server` (8000), `live` (8003), `ai` (8001), `client` (3000), and defines `uploads-pvc` (`50Gi`, `ReadWriteMany`, `storageClassName: "standard"`).
- **`templates/hpa.yaml` & `templates/pdb.yaml`:** Configures `autoscaling/v2` (CPU-based) and `policy/v1` PDBs (`minAvailable: 1`) for `gateway`, `server`, `live`, and `ai`.

### 2.2 Missing or Incorrect Kubernetes Resources & Configurations

| ID | Finding | Severity | Evidence | Impact & Remediation |
| :---: | :--- | :---: | :--- | :--- |
| **K8S-01** | **Missing `pgbouncer` Deployment & Service Templates** | **P0** | `values.yaml:208-218` vs `templates/` | `pgbouncer.enabled: true` has no template; pods configured with `pgbouncer:6432` will fail DNS lookup. Add `deployment-pgbouncer.yaml` + `Service` (or disable when using external managed pooler). |
| **K8S-02** | **Ingress Strips `X-Institution-ID` & Lacks SSE Buffering Off** | **P0** | `values.yaml:20-21` | `more_clear_input_headers` strips `X-Institution-ID` (breaking `ai-service` with 400). Remove `X-Institution-ID` from clear list and add `proxy-buffering: "off"` for SSE. |
| **K8S-03** | **`uploads-pvc` `ReadWriteMany` with `"standard"` StorageClass** | **P1** | `services.yaml:88-90`, `values.yaml:9` | Default `"standard"` block StorageClasses only support `RWO`, stalling multi-replica `server-service` + `task-worker` pods in `ContainerCreating`. Use S3/Azure Blob (`STORAGE_PROVIDER=s3`) or an `RWX` StorageClass (EFS/AzureFiles/NFS). |
| **K8S-04** | **Missing `securityContext` on All Deployments** | **P1** | `deployment-*.yaml` | Dockerfiles set `USER appuser` / `USER nextjs`, but K8s pod/container specs omit `runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `capabilities: { drop: ["ALL"] }`, and `seccompProfile: RuntimeDefault`. |
| **K8S-05** | **Missing `NetworkPolicy` & Dedicated `ServiceAccount`** | **P1** | `templates/` | All pods share the default ServiceAccount (with mounted API token) and unrestricted east-west pod traffic. Add `ServiceAccount` (`automountServiceAccountToken: false`) and `NetworkPolicy` isolating backend/DB/Redis ports. |
| **K8S-06** | **Missing Pre-Upgrade Alembic Migration `Job`** | **P1** | `templates/` | Schema migrations (`server-service` `0001`–`0005`, `live-service` `0001`) are not automated before Deployment rollouts. Add Helm `pre-upgrade` Job using `DIRECT_DATABASE_URL`. |
| **K8S-07** | **Missing `terminationGracePeriodSeconds` & `RollingUpdate` Strategy** | **P2** | `deployment-*.yaml` | Default 30s grace period may cut off long-lived SSE/WebSocket drains or `task-worker` retries. Set `terminationGracePeriodSeconds: 60` (`server`, `worker`, `live`) and explicit `maxUnavailable: 0`. |
| **K8S-08** | **Image Tags Hardcoded to `"1.2.0"` with `IfNotPresent`** | **P2** | `values.yaml:51,80,113,141` | Mutable/static tags risk stale node image cache if re-tagged; use immutable commit-SHA/semver tags in CI/CD. |

---

## 3. Service-Wise Multi-Replica Scaling Assessment

| Service | Can Scale Horizontally? | Blocking / Stateful Constraints |
| :--- | :---: | :--- |
| **`api-gateway`** | **Yes (with caveat)** | Rate limiter is Redis-backed; circuit breakers are per-process (acceptable degradation, or move to Redis). |
| **`server-service`** | **Yes (with S3 / RWX)** | Local `/app/uploads` requires `S3` object storage (recommended) or true `RWX` PVC; auth/RBAC/locks are Redis + Postgres backed. |
| **`task-worker`** | **Yes (with S3 / RWX)** | Redis `BLPOP` distributes jobs atomically; HLS transcoding needs shared storage (`S3` or `RWX`) to read uploaded videos. |
| **`live-service`** | **Yes** | Classroom & Community WS managers synchronize across pods via Redis Pub/Sub (`internal_client` caches in Redis). |
| **`ai-service`** | **Partial** | Stateless LLM/tutor/assessment endpoints scale cleanly, **but** `_user_rate_limits` (`auth.py:17`) is process-local and `transcription` stores uploaded media on local pod disk without a shared PVC/S3. |
| **`client-service`** | **Yes** | Stateless Next.js SSR (`output: standalone`); add HPA + PDB for HA. |

---

## 4. Managed vs. In-Cluster PostgreSQL & Redis Assessment

- **Recommendation:** **Use Managed External PostgreSQL and Managed External Redis** (e.g., RDS/Cloud SQL/Azure PostgreSQL + ElastiCache/Azure Cache for Redis) in production Kubernetes rather than running stateful PostgreSQL/Redis inside the cluster.
  - **Rationale:** LearnioX relies on PostgreSQL for transactional commerce/auth state and Redis for both durable `task-worker` queues (`noeviction`) and `live-service` Pub/Sub. Managing replication, automated point-in-time recovery (PITR), failover, and disk IOPS inside K8s StatefulSets adds high operational risk without functional benefit.
  - **PgBouncer:** Keep PgBouncer as a lightweight stateless Deployment (`2+` replicas) inside K8s (or use the cloud provider's built-in proxy), and tune per-worker `DB_POOL_SIZE=10` / `DB_MAX_OVERFLOW=5` so max HPA pods do not exceed PgBouncer `maxClientConn`.

---

## 5. Docker Compose vs. Kubernetes Trade-Off Assessment

- **When Docker Compose is Sufficient:** Single-node deployments, early-stage/pilot institutions, and predictable low-to-moderate traffic. Compose already provides Nginx TLS/reverse proxy, PgBouncer transaction pooling, authenticated `noeviction` Redis, `task-worker`, and all 5 app services with minimal operational overhead.
- **When Kubernetes is Justified:** Multi-AZ high availability, zero-downtime rolling deployments under continuous traffic, and independent horizontal autoscaling for CPU/GPU-heavy `ai-service` or WebSocket-heavy `live-service`. Do **not** migrate to Kubernetes until `K8S-01`–`K8S-06` and `S3` object storage are in place.

---

## 6. Resource Allocation Methodology & Prioritized Backlog

- **Resource Methodology:** Current `values.yaml` CPU/memory requests and limits (`200m–500m` CPU, `256Mi–512Mi` memory requests) are static estimates. Before locking HPA targets, run `k6` (`tests/stress-test/k6-load-test.js`) against staging with Prometheus `container_memory_working_set_bytes` and `container_cpu_usage_seconds_total` to set requests at p95 steady-state and limits with headroom for Python worker memory.

### Prioritized Infrastructure Backlog

| Priority | ID | Action |
| :---: | :--- | :--- |
| **P0** | `K8S-01` | Add `deployment-pgbouncer.yaml` + PgBouncer `Service` (or wire external pooler endpoint). |
| **P0** | `K8S-02` | Remove `X-Institution-ID` from Ingress `more_clear_input_headers` (`values.yaml:21`) and Nginx `default.conf:78`; enable `proxy-buffering: "off"` for SSE. |
| **P1** | `K8S-03` | Switch production media uploads to `STORAGE_PROVIDER=s3` (or provision a true `RWX` StorageClass) and add shared storage/queueing for `ai-service` transcription. |
| **P1** | `K8S-04` | Add Pod & Container `securityContext` (`runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `drop: ["ALL"]`) to all Helm Deployments. |
| **P1** | `K8S-05` | Add dedicated `ServiceAccount` (`automountServiceAccountToken: false`) and `NetworkPolicy` manifests restricting Postgres/Redis/internal ports. |
| **P1** | `K8S-06` | Add Helm `pre-upgrade` Alembic migration `Job` using `DIRECT_DATABASE_URL`. |
| **P2** | `K8S-07` | Add `terminationGracePeriodSeconds: 60`, `RollingUpdate` (`maxUnavailable: 0`), `client-service` HPA/PDB, and `worker` liveness check. |
| **P3** | `K8S-08` | Adopt immutable image tags (`git-sha` / semver) and add `helm lint` + `kubeconform` validation to `.github/workflows/ci.yml`. |
