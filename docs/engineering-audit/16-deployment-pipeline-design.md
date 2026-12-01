# LearnioX CI/CD & Release Management Audit

**Audit Date:** 2026-12-02  
**Auditor Role:** Principal DevOps & Release Engineering Architect  
**Skill Applied:** `deployment-pipeline-design` (`.agents/skills/deployment-pipeline-design/SKILL.md`)  
**Repository:** `https://github.com/Ovanthra-Inc/LearnioX.git`

> [!NOTE]
> No workflow files were modified, no images were built/pushed, and no repository settings were altered during this audit.

---

## 1. Current CI/CD Maturity Assessment

| Dimension | Current State | Maturity |
| :--- | :--- | :--- |
| **Continuous Integration** | Single baseline workflow [ci.yml](file:///c:/Users/ashut/Devlopments/Ovanthra/LearnioX/.github/workflows/ci.yml) running `pytest -q` (4 Python services) and `tsc`/`next build` (`client-service`). | **Initial (2.0 / 5)** |
| **Monorepo Change Detection** | None — every push/PR runs all 5 jobs unconditionally. | **Ad-hoc (1 / 5)** |
| **Code Quality & Coverage Gates** | No `ruff`/`mypy`, no `next lint` step in CI, no `--cov-fail-under` enforcement. | **Missing (1 / 5)** |
| **Security & Supply Chain** | No `gitleaks`, `pip-audit`/`npm audit`, `bandit`, `trivy`, SBOM, or provenance attestation. | **Missing (0 / 5)** |
| **Infra & Migration Validation** | No `alembic upgrade head` against Postgres 16, no `helm lint`, no `docker compose config`. | **Missing (0 / 5)** |
| **Continuous Delivery & Rollback** | No `cd-staging.yml` or `cd-production.yml`; no image publishing, approvals, or smoke tests. | **Missing (0 / 5)** |
| **Runtime Parity Note** | `ci.yml:28` uses `python-version: "3.12"`, while `apps/*/Dockerfile` use `python:3.11-slim`. Align CI to `3.11` (or upgrade Dockerfiles to `3.12`). | **Drift** |

---

## 2. Independently Buildable & Deployable Components

| Component | Path | Build Artifact |
| :--- | :--- | :--- |
| **`server-service`** (also builds `task-worker`) | `apps/server-service/` | `ghcr.io/ovanthra-inc/learniox/server-service` |
| **`api-gateway`** | `apps/api-gateway/` | `ghcr.io/ovanthra-inc/learniox/api-gateway` |
| **`ai-service`** | `apps/ai-service/` | `ghcr.io/ovanthra-inc/learniox/ai-service` |
| **`live-service`** | `apps/live-service/` | `ghcr.io/ovanthra-inc/learniox/live-service` |
| **`client-service`** | `apps/client-service/` | `ghcr.io/ovanthra-inc/learniox/client-service` |
| **`nginx`** | `apps/nginx/` | `ghcr.io/ovanthra-inc/learniox/nginx` |
| **Helm Chart** | `deploy/helm/learniox/` | OCI Helm chart `oci://ghcr.io/ovanthra-inc/charts/learniox` |

*(Note: `apps/marketing-service` is a placeholder with no runtime code.)*

---

## 3. Monorepo Change Detection & Dependency Fanout Strategy

Use `dorny/paths-filter` on PRs so editing one service does not rebuild unrelated services, while propagating changes across coupled boundaries:

| Changed Path | Triggered Validations & Builds |
| :--- | :--- |
| `apps/server-service/**` | `server-service` (lint, pytest + cov, Postgres Alembic check, Docker build) **+** downstream contract/integration tests for `live-service` (`/internal/*` consumer) and `ai-service` (`/internal/institutions/*/ai-access` consumer). |
| `apps/api-gateway/**` | `api-gateway` (lint, pytest + cov, Docker build). |
| `apps/ai-service/**` | `ai-service` (lint, pytest + cov, Docker build). |
| `apps/live-service/**` | `live-service` (lint, pytest + cov, Alembic SQLite/Postgres check, Docker build). |
| `apps/client-service/**` | `client-service` (`next lint`, `tsc --noEmit`, `next build`, Playwright `@smoke`, Docker build). |
| `apps/nginx/**` or `docker-compose.yml` | `nginx` Docker build + `docker compose config -q`. |
| `deploy/helm/**` | `helm lint`, `helm template`, `kubeconform` schema validation. |
| `.github/workflows/**` | Full matrix validation across all services. |

---

## 4. Pull Request Quality Gates (Mandatory vs. Optional)

| Gate | Tooling | Mandatory? | Notes |
| :--- | :--- | :---: | :--- |
| **Secret Scanning** | `gitleaks` (full PR diff) | **Mandatory** | Prevents `.env` / credential leaks like legacy `33777ef`. |
| **Python Lint & Test + Coverage** | `ruff check`, `pytest --cov=app --cov-fail-under=...` | **Mandatory** | Phase 1 floors: `api-gateway` 75%, `ai-service` 70%, `server-service` 52%, `live-service` 50%. |
| **Frontend Lint, Typecheck & Build** | `npm run lint`, `npx tsc --noEmit`, `npm run build` | **Mandatory** | Catches contract/TS drift early. |
| **Alembic Migration Validation** | Postgres 16 service container (`alembic upgrade head`) | **Mandatory** | Catches broken DDL (`0002`) before merge. |
| **Compose & Helm Validation** | `docker compose config -q`, `helm lint`, `kubeconform` | **Mandatory** | Prevents broken manifests/templates. |
| **Dependency & SAST Scans** | `pip-audit`, `npm audit --audit-level=high`, `bandit` | **Mandatory (High/Crit)** | Fail PR on Critical/High CVEs with available fixes. |
| **Playwright `@smoke` E2E** | Playwright against Compose test profile | **Recommended → Mandatory** | Mandatory once Playwright suite (`11-e2e-testing-patterns.md`) is added. |
| **SBOM & Image Vulnerability Scan** | `trivy` + `syft` (on `main` / build) | **Mandatory on Release** | Scans built Docker layers before registry push. |
| **Artifact Provenance & Signing** | `actions/attest-build-provenance` / `cosign` | **Optional (Phase 2)** | OIDC keyless signing for production compliance. |

---

## 5. Proposed Pipeline Architecture & Environment Promotion

```text
PR ──▶ [Path Filter] ──▶ [Lint + Secret Scan + SAST] ──▶ [Unit Tests + Cov + Postgres Alembic] ──▶ [Playwright @smoke]
                                                                                                         │
Push to main ──▶ [Build & Cache Docker Images] ──▶ [Trivy Scan + SBOM + Push ghcr.io (sha-<short>)]     │
                       │                                                                                 │
                       ▼                                                                                 │
               [CD: Staging (Auto)] ──▶ [Pre-Upgrade Alembic Job] ──▶ [Helm Upgrade] ──▶ [Deep /ready + Smoke]
                       │
                       ▼ (Manual Approval + Tag vX.Y.Z)
             [CD: Production (Protected Env)] ──▶ [Snapshot + Alembic Job] ──▶ [Rolling Helm Upgrade] ──▶ [Deep /ready + Canary/Metric Check]
```

### 5.1 Container Registry, Caching & Immutable Tagging
- **Registry:** GitHub Container Registry (`ghcr.io/ovanthra-inc/learniox/<service>`), authenticated via `GITHUB_TOKEN` OIDC.
- **Layer Caching:** Use `docker/setup-buildx-action` + `docker/build-push-action` with `cache-from: type=gha,scope=<service>` and `cache-to: type=gha,mode=max,scope=<service>`. Ensure `COPY requirements.txt` / `package*.json` precedes `COPY . .` in all Dockerfiles (already structured cleanly in multi-stage Dockerfiles).
- **Immutable Tags:**
  - Every `main` build: `sha-<7-char-git-sha>` (never deploy `:latest` in Helm/Compose).
  - Release tags (`vX.Y.Z` SemVer): `vX.Y.Z` + `sha-<7-char-git-sha>`.

### 5.2 Database Migration Sequence & Rollback Strategy
1. **Pre-Upgrade Hook/Step:** Run `server-service` `alembic upgrade head` (via `DIRECT_DATABASE_URL`), then `live-service` `alembic upgrade head`.
2. **Application Rollout:** `helm upgrade --atomic --timeout 5m` (rolling update with `maxUnavailable: 0`, deep `/ready` readiness gates).
3. **Post-Deploy Smoke Tests:** Verify `/health` (`200`), `/ready` (`200` on all 4 services), and synthetic read-only API/auth probe.
4. **Automated Rollback Conditions:**
   - Helm `--atomic` automatically rolls back if pods fail `/ready` within `5m`.
   - Post-deploy smoke test failure triggers `helm rollback <release> 0`.
   - Production `5xx` rate spike (`> 5%` for 2 minutes on `learniox_gateway_requests_total`) triggers automated or runbook `helm rollback` (safe because migrations are additive/backward-compatible per `14-database-migration.md`).

### 5.3 Concurrency, Secrets & Auditability
- **Concurrency:**
  - PRs: `concurrency: { group: ci-${{ github.ref }}, cancel-in-progress: true }`.
  - Deployments (`staging` / `production`): `concurrency: { group: deploy-${{ env.TARGET }}, cancel-in-progress: false }` so active rollouts are never aborted mid-migration.
- **Approvals & Secrets:** Configure GitHub **Environments** (`staging`, `production` with Required Reviewers and `main`/tag branch restrictions). Store cloud/registry/Kubeconfig credentials as environment-scoped OIDC/secrets, never in `.env` files.
- **Release Auditability:** Every production deploy ties a SemVer Git tag (`vX.Y.Z`), immutable `sha-*` image digests, GitHub Environment approval log, SBOM artifact, and migration revision ID together.

---

## 6. Recommended GitHub Actions Workflow Structure

```text
.github/workflows/
  ci.yml                  # PR & main: paths-filter, lint, pytest+cov, Postgres Alembic, tsc/build, helm/compose lint
  security.yml            # Scheduled + PR: gitleaks, pip-audit, npm audit, bandit
  build-and-push.yml      # main + tags: build changed images, trivy scan, push ghcr.io, attach SBOM/provenance
  cd-staging.yml          # Auto on main image push: pre-upgrade migrations + helm upgrade --atomic + smoke tests
  cd-production.yml       # Triggered on v*.*.* tag / workflow_dispatch: GitHub Env approval + backup + helm upgrade --atomic
```

---

## 7. Prioritized CI/CD Implementation Backlog

| Priority | Item | Mandatory? | Action |
| :---: | :--- | :---: | :--- |
| **P0** | Align Python version (`3.11`) & add `next lint` + `ruff` to `ci.yml` | **Mandatory** | Eliminate CI/Dockerfile Python 3.12 vs 3.11 drift and enforce lint gates. |
| **P0** | Add `gitleaks`, `pip-audit`, `npm audit`, and `bandit` | **Mandatory** | Block PRs with leaked secrets or critical/high vulnerabilities. |
| **P0** | Add `dorny/paths-filter` + Postgres 16 Alembic check + `helm lint`/`compose config` | **Mandatory** | Enable fast monorepo PRs with cross-service fanout and real Postgres migration validation. |
| **P1** | Add `--cov-fail-under` thresholds to `pytest` in `ci.yml` | **Mandatory** | Enforce Phase 1 coverage floors (`75%`/`70%`/`52%`/`50%`). |
| **P1** | Add `build-and-push.yml` (`ghcr.io`, `sha-*` tags, `trivy` scan, GHA cache) | **Mandatory (for CD)** | Produce immutable, scanned container images. |
| **P1** | Add `cd-staging.yml` & `cd-production.yml` (`--atomic`, GitHub Env approvals, smoke tests) | **Mandatory (for CD)** | Automate safe environment promotion and rollback. |
| **P2** | Add `syft` SBOM + `actions/attest-build-provenance` | **Optional** | Supply-chain provenance and compliance artifacts. |
| **P2** | Add Playwright `@smoke` job to `ci.yml` | **Recommended** | Gate merges on live browser smoke tests once Playwright is configured. |
