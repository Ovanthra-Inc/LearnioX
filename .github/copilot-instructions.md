# LearnioX Project Boundary

LearnioX is a multi-service education platform.

## Service boundaries

- `apps/server-service`: Core REST API, business logic, repositories, models, and migrations
- `apps/api-gateway`: FastAPI BFF, proxying, rate limiting, authentication claims, and request IDs
- `apps/ai-service`: AI providers, tutoring, assessment generation, transcription, and AI agents
- `apps/live-service`: WebSockets, live classrooms, and real-time community communication
- `apps/client-service`: Next.js App Router frontend
- `apps/nginx`: Reverse proxy and security headers
- `deploy/helm`: Kubernetes and Helm deployment configuration

## Required behavior

- Identify the affected service before editing.
- Do not move logic across service boundaries without explicit approval.
- Preserve API contracts, authentication, telemetry, and async behavior.
- Follow the existing router -> service -> repository -> model/schema architecture.
- Never edit generated files, `node_modules`, `.next`, uploads, caches, or build artifacts.
- Never read, expose, or commit secrets from `.env`.
- Update `.env.example` when adding a required environment variable.
- Run the smallest relevant test suite after changes.

## Skill guidance

For FastAPI backend work, use `fastapi`, `fastapi-patterns`, `fastapi-async-patterns`, `python-fact-grounded-coding`, and `python-add-type-annotations`.

For frontend work, use `next-best-practices`, `vercel-react-best-practices`, `vercel-composition-patterns`, `shadcn`, `tailwind-design-system`, and `typescript-advanced-types`.

For AI work, use `microsoft-foundry` and `vscode-microsoft-foundry`.

For testing, use `webapp-testing`, `playwright-best-practices`, and `verification-before-completion`.
