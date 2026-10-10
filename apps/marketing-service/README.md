# LearnioX Marketing Service (`marketing-service`) — Scaffold Status

> **Status**: **RESERVED ARCHITECTURAL SCAFFOLD (PHASE 2 ROADMAP)**  
> This directory structure is intentionally preserved as a modular scaffold for future marketing, campaign analytics, and lead capture workflows. It contains no running services in Phase 1 and is **strictly decoupled** from the active runtime stack.

---

## 📌 Architectural Isolation & Runtime Status

1. **Excluded from `docker-compose.yml`**:
   - To ensure fast, zero-failure local development boots, `marketing-service` is deliberately omitted from active containers in `docker-compose.yml`.
2. **Commented in API Gateway Registry**:
   - In `apps/api-gateway/app/registry/routes.py`, the `/api/v1/marketing` route definition remains commented out (`# TODO(Phase 2): Uncomment when marketing-service is scaffolded`).
3. **No Database Dependencies**:
   - The shared PostgreSQL database has no foreign keys or tables tied to `marketing-service`.

---

## 📢 Planned Domain Capabilities (Phase 2)

- **Marketing Landing Pages**: Dynamic promotional banners, UTM tracking, and campaign landing pages.
- **Lead Capture & Funnels**: Prospective student lead scoring, newsletter subscription, and conversion attribution.
- **Marketing Automation**: Drip campaigns, announcements, and promotional email blasts.

---

## 🛠 Phase 2 Activation Guide

When implementation begins:
1. Initialize `app/main.py` using the standard LearnioX 5-layer FastAPI pattern (`api`, `services`, `repositories`, `models`, `schemas`).
2. Add `Dockerfile` based on the standard Python 3.11 slim image (similar to `apps/server-service/Dockerfile`).
3. Uncomment the route registration in `apps/api-gateway/app/registry/routes.py`:
   ```python
   ServiceRoute(
       path_prefix="/api/v1/marketing",
       target=settings.MARKETING_SERVICE_URL,
       name="marketing-service",
       description="Marketing landing pages and lead conversion tracking",
       strip_prefix=False,
   )
   ```
4. Add the service block to `docker-compose.yml`:
   ```yaml
   marketing-service:
     build:
       context: ./apps/marketing-service
       dockerfile: Dockerfile
     environment:
       - PORT=8002
     networks:
       - learniox-network
   ```
5. Ensure `MARKETING_SERVICE_URL=http://marketing-service:8002` in `.env`.

