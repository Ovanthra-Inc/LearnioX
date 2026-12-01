---
name: LearnioX Backend Instructions
description: "Use when modifying LearnioX FastAPI, Python, SQLAlchemy, Alembic, Redis, REST API, authentication, gateway, AI-service, or live-service backend code."
applyTo: "apps/{server-service,api-gateway,ai-service,live-service}/**/*.py"
---

# LearnioX Backend Rules

- Identify the affected service before editing.
- Preserve service boundaries and existing API contracts.
- Follow router -> service -> repository -> model/schema separation.
- Use async FastAPI and SQLAlchemy 2.0 patterns already present in the service.
- Keep authentication, RBAC, rate limiting, response handling, and telemetry intact.
- Do not put database queries directly in endpoint functions.
- Add or update focused tests for changed behavior.
- Never read, expose, or commit `.env` secrets.
- Do not edit generated files, caches, uploads, `node_modules`, or `.next`.
