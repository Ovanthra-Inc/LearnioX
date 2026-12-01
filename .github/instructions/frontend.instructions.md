---
name: LearnioX Frontend Instructions
description: "Use when modifying LearnioX Next.js, React, TypeScript, Tailwind, shadcn, TanStack Query, dashboard, classroom, or frontend components."
applyTo: "apps/client-service/**/*.{ts,tsx,js,jsx}"
---

# LearnioX Frontend Rules

- Use Next.js App Router conventions.
- Preserve server/client component boundaries.
- Reuse existing components before creating new ones.
- Use the existing API client and TanStack Query patterns.
- Do not introduce mock data when a live API exists.
- Keep API types synchronized with backend response contracts.
- Preserve responsive behavior and accessibility.
- Do not modify backend services unless the task explicitly requires an API contract change.
- Run the client TypeScript check after changes.
