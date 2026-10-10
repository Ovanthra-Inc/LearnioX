# LearnioX Database Architecture & Service Bounded Contexts

---

## 1. Executive Summary & Monorepo Database Landscape

LearnioX follows a modular, microservice-based architecture designed for high developer velocity in local development while maintaining clean architectural isolation boundaries for enterprise-grade horizontal scaling.

This document establishes the official database schema ownership, cross-service dependency boundaries, and evolutionary isolation strategy for **ARCH-01** (Shared Database Architecture).

```
                      ┌─────────────────────────────────────────┐
                      │        NGINX INGRESS (:80 / :443)       │
                      └────────────────────┬────────────────────┘
                                           │
                      ┌────────────────────▼────────────────────┐
                      │          API GATEWAY (BFF :8080)        │
                      │          Stateless (Redis Caching)      │
                      └────────┬───────────┬───────────┬────────┘
                               │           │           │
            ┌──────────────────▼──┐        │     ┌─────▼───────────────┐
            │   SERVER-SERVICE    │        │     │     AI-SERVICE      │
            │   Core Platform     │        │     │   Stateless (LLM)   │
            │   Port :8000        │        │     │   Port :8001        │
            └──────────┬──────────┘        │     └─────────────────────┘
                       │                   │
                       │         ┌─────────▼───────────┐
                       │         │    LIVE-SERVICE     │
                       │         │  Virtual Classroom  │
                       │         │    Port :8003       │
                       │         └─────────┬───────────┘
                       │                   │
                       │   (AsyncSession)  │ (AsyncSession)
                       ▼                   ▼
            ┌───────────────────────────────────────────────────┐
            │            POSTGRESQL CLUSTER (:5432)             │
            │            Database: "learniox"                   │
            │                                                   │
            │   ┌─────────────────────┐ ┌───────────────────┐   │
            │   │ Core Platform Domain│ │ Live Classroom    │   │
            │   │ (35 Tables Owned    │ │ (10 Tables Owned  │   │
            │   │  by server-service) │ │  by live-service) │   │
            │   └─────────────────────┘ └───────────────────┘   │
            └───────────────────────────────────────────────────┘
```

---

## 2. Microservice Database Ownership Matrix

| Microservice | Port | Database Engine | Statefulness | Number of Tables Owned | Primary Data Responsibilities |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`server-service`** | 8000 | PostgreSQL 16 (AsyncPG) | Stateful | 35 Tables | Identity, Multi-Tenancy, RBAC, Courses, Curricula, Enrollments, Progress, Assessments, Payments, Community, Notifications. |
| **`live-service`** | 8003 | PostgreSQL 16 (AsyncPG) + Redis | Stateful | 10 Tables | Virtual Classrooms, Meeting Sessions, Participant Presence, Attendance Reconciliation, In-Room Polls, Q&A, Whiteboard Snapshots. |
| **`ai-service`** | 8001 | None (Redis task queue only) | Stateless | 0 Tables | Prompt synthesis, Assessment Generation, Setup Agent Saga Orchestration, Whisper Transcription. Calls downstream services via REST. |
| **`api-gateway`** | 8080 | None (Redis rate limiting) | Stateless | 0 Tables | Edge JWT claims verification, rate limiting, request/response streaming, inter-service proxy routing. |
| **`marketing-service`**| 8002 | Scaffolding | Stateless | 0 Tables | Reserved for lead funnels and campaign drips. |

---

## 3. Domain & Table Ownership Breakdown

### 3.1 `server-service` Owned Domains (35 Tables)
`server-service` is the system of record for all core business domains:

1. **Authentication & Identity**:
   - `users`: Platform user accounts and global profile settings.
   - `user_auth_audits`: Forensic audit logs for logins, signups, and password changes.
   - `refresh_tokens`: Cryptographic refresh token rotation hashes.
   - `file_records`, `folder_records`: Metadata for media assets and course uploads.
2. **Multi-Tenancy & Institutions**:
   - `institutions`: Tenant workspaces, custom branding, and slugs.
   - `institution_settings`: Academy-specific operational configurations.
   - `institution_social_links`: Social media URLs.
   - `institution_members`: Multi-tenant team memberships and ownership.
   - `institution_invites`: Pending team invitations.
3. **Role-Based Access Control (RBAC)**:
   - `roles`: Custom institutional roles (ADMIN, INSTRUCTOR, TA, MODERATOR, STUDENT).
   - `permissions`: Granular permission nodes (e.g., `course:create`, `live:host`).
   - `role_permissions`: Join table mapping permissions to roles.
   - `member_roles`: Join table mapping roles to tenant members.
4. **Courses & Curricula**:
   - `courses`: Master course metadata, pricing, visibility, and enrollment counters.
   - `course_categories`: Taxonomies for catalog discovery.
   - `course_tags`, `course_tag_map`: Discovery tags.
   - `course_modules`: Course structural sections.
   - `lessons`: Individual learning units.
   - `lesson_contents`: Video URLs, text notes, and code attachments.
   - `lesson_resources`: Downloadable PDFs, slides, and starter code.
5. **Enrollment & Student Progress**:
   - `enrollments`: Active student course registrations and expiration dates.
   - `lesson_progress`: Second-level video playback resume positions and completion milestones.
   - `course_progress`: Aggregate completion percentage and certificate eligibility.
   - `lesson_bookmarks`: Saved student timestamps and study notes.
6. **Assessments & Submissions**:
   - `quizzes`, `quiz_questions`, `quiz_options`: Auto-graded quizzes.
   - `quiz_attempts`, `quiz_answers`: Student submission attempts and scoring.
   - `assignments`, `assignment_submissions`: Graded homework and instructor feedback.
7. **Monetization & Orders**:
   - `membership_plans`, `membership_plan_courses`: Tiered subscription plans.
   - `subscriptions`: Recurring student memberships.
   - `course_purchases`: One-time course purchases.
   - `payments`: Razorpay/Stripe transactions, payment locks, and verification hashes.
   - `coupons`: Discount vouchers and redemption counters.
8. **Community & Engagement**:
   - `community_channels`, `community_channel_members`: Academy chat channels.
   - `community_messages`, `community_reactions`: Real-time chat messages and emojis.
   - `community_rules`: Moderation policies.
   - `discussions`: Lecture-specific doubt desks.
   - `course_reviews`: Star ratings and student reviews.
   - `certificates`: Verifiable graduation credentials with cryptographic signatures.
   - `notifications`: Student in-app notifications.

### 3.2 `live-service` Owned Domains (10 Tables)
`live-service` manages real-time classroom sessions and live engagement:
- `live_classrooms`: Virtual classroom rooms, scheduled start/end, and permissions.
- `meeting_sessions`: Distinct live broadcast session runs with peak attendance counters.
- `classroom_participants`: Connection tracking, roles (HOST, INSTRUCTOR, STUDENT), and status.
- `attendance_records`: Automated attendance calculations (PRESENT, LATE, PARTIAL, ABSENT).
- `classroom_chat_messages`: High-frequency in-class chat transcripts.
- `classroom_polls`: Live audience polls.
- `classroom_poll_options`: Poll answer choices.
- `classroom_poll_responses`: Student votes.
- `classroom_qna_questions`: Upvoted audience questions.
- `classroom_whiteboard_snapshots`: Synchronized vector strokes and canvas state.

---

## 4. Cross-Service Dependency Analysis & Invariants

### 4.1 Zero Physical Cross-Service Foreign Keys
A critical architectural invariant enforced in LearnioX is that **no physical foreign key constraints cross the service boundary**:
- `live_classrooms` does **not** declare a ForeignKey to `courses.id`, `institutions.id`, or `users.id`.
- Instead, it stores loose logical UUID references:
  ```python
  institution_id = Column(UUID(as_uuid=True), nullable=False, index=True)
  course_id = Column(UUID(as_uuid=True), nullable=True, index=True)
  lesson_id = Column(UUID(as_uuid=True), nullable=True, unique=True, index=True)
  instructor_id = Column(UUID(as_uuid=True), nullable=False, index=True)
  ```
- **Benefit**: Neither service's schema migrations can block, deadlock, or cascade-delete rows across the other service.

### 4.2 Inter-Service Communication via REST and Redis, Never Cross-DB Joins
- `live-service` verifies teacher permissions by calling `server-service` REST endpoints or validating signed JWT claims forwarded by `api-gateway`.
- `ai-service` orchestrates institution provisioning via HTTP REST endpoints on `server-service:8000` and `live-service:8003`.
- Neither `live-service` nor `ai-service` ever performs cross-database joins against `server-service` tables.

---

## 5. Phased Separation Strategy & Evolutionary Roadmap

### Phase 1: Shared Database with Logical Bounded Context Segregation (Current State)
- **Why this is optimal for local development**:
  - Requires only a single lightweight PostgreSQL container in `docker-compose.yml`.
  - Zero multi-database migration tooling overhead for developers working locally on `localhost`.
  - Preserves local RAM (<250MB for PostgreSQL) while providing full feature fidelity.
- **Enforced Safety Controls**:
  - `server-service` migrations managed exclusively via versioned Alembic scripts in `apps/server-service/alembic/`.
  - `live-service` DDL auto-creation restricted to local development environments (`ENVIRONMENT != "production"`).
  - Explicit connection pool limits per service (`DB_POOL_SIZE=25`, `DB_MAX_OVERFLOW=15`).

### Phase 2: PostgreSQL Schema Isolation (Near-Term Multi-Tenant Hardening)
When preparing for staging or cloud testing, table isolation can be increased with zero application code changes by utilizing PostgreSQL schemas:
- `learniox` database with two separate schemas:
  - `core` schema (owned by `server-service`)
  - `live` schema (owned by `live-service`)
- Each service connects with a dedicated database role granted access only to its own schema:
  - `GRANT ALL ON SCHEMA core TO learniox_server_user;`
  - `GRANT ALL ON SCHEMA live TO learniox_live_user;`

### Phase 3: Physical Database Splitting (Enterprise Production Scale)
When write throughput or compliance mandates independent scaling:
- Separate database connection strings:
  - `SERVER_SERVICE_DATABASE_URL=postgresql+asyncpg://.../learniox_core`
  - `LIVE_SERVICE_DATABASE_URL=postgresql+asyncpg://.../learniox_live`
- Because zero physical Foreign Keys cross the boundary, splitting into distinct physical PostgreSQL clusters requires **zero schema refactoring or data migration choreography**.

---

## 6. Migration & Startup Safety Invariants

1. **Production Startup DDL Disabled**: In production (`ENVIRONMENT=production`), neither service executes `create_all()`. Schema upgrades must be applied through `alembic upgrade head`.
2. **Local Development Self-Healing**: In development (`ENVIRONMENT=development`), models automatically create their missing tables on startup so new developers can spin up the full stack with a single `docker compose up`.
