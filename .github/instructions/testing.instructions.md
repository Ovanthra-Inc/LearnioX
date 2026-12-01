---
name: LearnioX Testing Instructions
description: "Use when adding or changing pytest, Playwright, integration, WebSocket, API, or frontend tests in LearnioX."
applyTo: ["apps/**/*.py", "apps/client-service/**/*.{ts,tsx,js,jsx}", "tests/**/*"]
---

# LearnioX Testing Rules

- Test behavior and public contracts rather than implementation details.
- Run the narrowest relevant test command first.
- Preserve existing fixtures and test isolation.
- For API changes, cover validation, authorization, success, and error responses.
- For WebSocket changes, cover connection lifecycle, reconnect behavior, and message handling where applicable.
- For frontend changes, prefer accessible user-facing selectors and verify loading, error, and empty states.
- Do not skip, delete, or weaken existing tests to make a change pass.
