# LearnioX Modular Platform Architecture

## Goal

LearnioX should behave like a suite of connected education apps: an academy can start with the pieces it needs, add modules later, and connect approved external providers such as Google Cloud. Modules share identity, tenant isolation, permissions, and learner/institution data without requiring users to stitch together separate accounts or duplicate records.

This means separating two concepts:

- **Product modules** are user-facing apps and capabilities, such as Learning, Creator Studio, Community, Commerce, Live Classroom, and AI.
- **Provider integrations** implement a capability behind a stable LearnioX interface, such as Gemini or Vertex AI for language models, Whisper or Google Speech for transcription, S3/R2/GCS for files, and Stripe or Razorpay for payments.

The API services (`server-service`, `ai-service`, `live-service`) are deployment boundaries. They are not the product modules themselves. Several user-facing modules already span more than one service.

## Current code flow

```text
Next.js client
  -> Nginx ingress
     -> API Gateway
        -> server-service  (auth, institutions/RBAC, learning, commerce, community)
        -> ai-service      (AI endpoints and provider adapters)
        -> live-service    (live classrooms and realtime connections)
```

The relevant implementation is already partly modular:

- FastAPI routers group AI functions by domain under `apps/ai-service/app/modules/`.
- AI implementations use `BaseLLMProvider` and `BaseTranscriptionProvider`, with Azure, Gemini, Whisper, and mock adapters.
- Server services have provider boundaries for payments and storage (Razorpay/Stripe/mock and local/R2/S3).
- Gateway service routes are registered in `apps/api-gateway/app/registry/routes.py`.
- `apps/*/manifest.json` describe deployed services. The legacy Tools Hub catalog remains separately curated for compatibility; `/api/v1/plugins` is the new product-module/integration catalog.

The first persisted tenant module registry now lives in `server-service`. It lists the built-in module catalog for an institution, records version/enabled state and non-secret settings, and provides an owner/admin activation endpoint. AI activation uses that registry and remains synchronized with the existing `enable_ai` setting. AI requests verify that the caller owns, belongs to, or is enrolled in the institution. Server route gates are being added for tenant-resolved Learning, Community, and Commerce operations, and Live Classroom checks its tenant module state in its HTTP and WebSocket paths. These modules keep their historical enabled behavior and their toggles remain locked until all global discovery/list routes, workers, gateway, and navigation paths are covered. AI, storage, and payment provider selection is deployment-wide today. Independent apps and scripts can call the AI API by supplying their user's JWT and institution UUID.

Some supplied overview notes describe completed and planned work differently. Treat runtime code and tests as the implementation source of truth. The catalog marks AI tenant-configurable because its existing institution setting now gates institution-scoped requests; other modules remain descriptive until the generalized registry is implemented.

## Module boundaries

The initial catalog in `GET /api/v1/plugins` groups existing code into these product modules:

| Product module | Main responsibility | Dependencies |
| --- | --- | --- |
| Academy Foundation | Identity, institution workspaces, tenant boundaries, RBAC | None; always present |
| Learning and Course Delivery | Discovery, curriculum, enrollment/progress, assessments, certificates | Academy Foundation |
| Creator Studio | Course authoring, learner operations, analytics | Academy Foundation, Learning |
| Community | Channels, discussions, realtime interaction | Academy Foundation |
| Education Commerce | Purchases, memberships, subscriptions, coupons | Academy Foundation, Learning |
| Live Classroom | Scheduled realtime classroom and attendance | Academy Foundation, Learning |
| AI Learning and Creator Tools | Tutor, generation/grading, curriculum assistance, transcription | Academy Foundation, Learning |

AI capabilities should remain separable behind task-oriented interfaces so institutions can enable the overall AI module and later select just the capabilities their policies allow: tutor and study coach, assessment authoring, submission feedback, curriculum planning, lecture transcription, video summaries, retrieval over course materials, and creator workflow agents. The current institution-level `enable_ai` flag switches the module as a whole; capability-level switches and entitlements belong in the generalized module registry phase.

An institution should be able to buy/use a single **business app** while Foundation dependencies are included automatically. A module toggle must change navigation, API authorization, background jobs, event subscriptions, and billing entitlements together; hiding a menu item alone is not module activation.

## Integration model

Each provider adapter implements a domain interface rather than exposing vendor SDKs to product code. The first stable interfaces should cover:

1. `LLMProvider`: text, structured output, streaming, model/capability metadata.
2. `TranscriptionProvider`: transcript text, timestamped segments, language, duration.
3. `ObjectStorageProvider`: upload, stream/download URL, delete, multipart operations.
4. `PaymentProvider`: create order/session, verify callback, refunds, webhook normalization.
5. `LiveMediaProvider`: room lifecycle, join credentials, provider webhook normalization.

Adapters should declare capabilities and configuration schema. For example, Vertex AI can implement `LLMProvider`; Google Cloud Storage can implement `ObjectStorageProvider`. A tenant chooses an adapter and model/bucket within policy. LearnioX stores secret references, not raw credentials in ordinary settings rows. The first deployment-level integration catalog is in place; tenant-level secret storage and selection are later phases.

Provider choice should resolve in this order once tenant configuration exists:

```text
request/task context -> tenant integration policy -> platform default -> safe unavailable/fallback behavior
```

For AI, this permits a school to require its own Vertex AI project while a solo creator uses Gemini or the platform default. Add quotas, allowed-model lists, region/data-residency policy, cost attribution, timeout/retry policy, and audit records at the integration boundary. Never accept a raw endpoint URL or arbitrary credentials from an untrusted client.

## AI capability extensions to prioritize

Research checked against provider documentation on 2026-10-27. These are capability options, not claims that LearnioX has already integrated them.

| Use case | Useful extension | Candidate provider/tool options | LearnioX boundary |
| --- | --- | --- | --- |
| Grounded tutor and course Q&A | Ingest course files, chunk and embed them, retrieve with course/institution ACL filters, return citations | Vertex AI RAG, OpenAI file search, Gemini File Search, Bedrock Knowledge Bases | `KnowledgeRetrievalProvider`; every document and result is tenant scoped; cite source lesson/file IDs |
| Creator research | Search approved web sources and attach evidence to lesson drafts | Gemini Google Search grounding, OpenAI web search, or an explicitly selected search connector | `ResearchTool`; treat fetched pages as untrusted input and require source links in generated drafts |
| Assessment authoring and grading | Structured output with schema validation, rubric generation, calibrated scoring and instructor review | Azure AI Foundry evaluators, Vertex AI evaluation, Bedrock model/RAG evaluation | Keep gradebook writes deterministic and require a human review/override path |
| Coding practice and lab feedback | Explain code, run submitted examples, generate hints and check tests | Gemini Code Execution, OpenAI Code Interpreter, LearnioX-managed coding sandboxes | Execute untrusted code only in isolated ephemeral sandboxes with resource limits; never expose service credentials or internal networks |
| Lecture ingestion | Speech recognition, language detection, timestamps, speaker diarization, searchable transcripts | OpenAI transcription, Google Cloud Speech-to-Text, Gemini audio models | Extend the existing transcription interface; return normalized segments so vendors can be replaced |
| Live oral practice | Streaming speech in/out, interruptions, turn-taking and tool calls | Gemini Live API, OpenAI Realtime | Separate realtime media transport from tutor policy; require explicit consent and retention controls |
| Safe workflow agents | Approved function calls such as draft course, create quiz, or schedule session | Azure AI Foundry, Gemini/Vertex function calling, Bedrock Agents/AgentCore | AI proposes typed actions; LearnioX services enforce RBAC and confirm writes; never grant model credentials directly |
| Personalization | Learner skill model, mastery estimates, next lesson and remediation suggestions | Platform-owned rules plus embeddings/LLM providers | Store explainable, revocable learning signals; keep core recommendations usable without a model |

Official provider references: [Gemini API tools](https://ai.google.dev/gemini-api/docs/tools), [Gemini structured outputs](https://ai.google.dev/gemini-api/docs/structured-output), [Gemini Live API](https://ai.google.dev/gemini-api/docs/live-api/tools), [Vertex AI RAG](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/rag-quickstart), [Vertex AI function calling](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/multimodal/function-calling), [Vertex AI agent evaluation](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/agent-engine/evaluate), [OpenAI model catalog](https://platform.openai.com/docs/engines/chat-gpt), [OpenAI audio API](https://platform.openai.com/docs/api-reference/audio), [OpenAI Responses API](https://platform.openai.com/docs/api-reference/responses), [Bedrock Knowledge Bases](https://docs.aws.amazon.com/bedrock/latest/userguide/knowledge-base.html), [Bedrock Guardrails](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-use.html), and [Microsoft Foundry evaluation](https://learn.microsoft.com/en-us/azure/foundry/concepts/evaluation-overview).

Before exposing managed retrieval as a tenant choice, check storage lifecycle and regional guarantees for that specific provider feature. For example, [Gemini File Search](https://ai.google.dev/gemini-api/docs/file-search) says embeddings persist until deleted while uploaded source-file objects expire after 48 hours; [Vertex AI RAG Engine](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/rag-quickstart) currently lists data residency controls as unsupported. Keep local or customer-controlled retrieval available for institutions whose policies require it.

Recommended sequence: add course-grounded retrieval and reliable citations first; then structured assessment generation and evaluation; then searchable lecture transcription and summaries; only then add live voice and action-taking agents. Retrieval, evaluations, and normalized provider interfaces add reusable value to the tutor, course authoring, assessments, and future AI modules.

## Cross-module behavior

Modules communicate through stable APIs and versioned domain events, not imports between service internals. Initial event examples:

- `course.published.v1` -> discovery indexing, optional AI content indexing, notifications.
- `enrollment.created.v1` -> learning access, analytics, optional community membership.
- `payment.succeeded.v1` -> entitlement activation, receipt, analytics.
- `lesson.completed.v1` -> progress, certificates, optional achievement/AI recommendations.

Every event needs an institution/tenant ID, event ID, schema version, actor, timestamp, and correlation/request ID. Consumers must be idempotent. Required entitlement changes should use an outbox or equivalent transaction-safe delivery; optional recommendations and analytics must not block core learning and payment flows.

## Security and extension rules

- Keep one identity and one tenant isolation model across modules; use current RBAC as the policy source.
- Every module route and worker must enforce tenant membership and module entitlement server-side.
- Store provider secrets in a managed secret store (cloud Secret Manager/KMS or equivalent) and persist references plus non-secret settings.
- Do not load arbitrary third-party Python/JavaScript code inside API workers. Start with first-party adapters and a versioned external API/webhook contract. A later app marketplace should require signed packages, review, scopes, sandboxing, version pins, and revocation.
- Keep the catalog public and secret-free. Admin configuration and health checks require authorization and audit logging.
- Optional modules must fail independently. A provider outage should not take down unrelated learning, identity, or course delivery.

## Implementation sequence

### Phase 1 — Catalog and boundaries (started)

- Add an explicit product module and integration catalog at `GET /api/v1/plugins`.
- Keep `GET /api/v1/tools` compatible with the current Tools Hub.
- Separate product module metadata from service deployment manifests.
- Do not include Marketing Service in this stage.

### Phase 2 — Tenant activation and entitlement enforcement (in progress)

- Apply `InstitutionSettings.enable_ai` to institution-scoped AI requests and verify the caller is an owner, active member, or active learner (first AI slice).
- [x] Add institution module-installation records with version, non-secret settings, enabled time, and audit actor fields.
- [x] Add dependency ordering, automatic dependency activation, and dependent-module checks.
- [x] Expose owner/admin endpoints for listing and changing activation; dependency preview remains to be added.
- [ ] Finish activation enforcement across every module’s API, gateway routing, frontend navigation, and workers; retain safe defaults for existing institutions.

**Implemented in this stage:** `institution_module_installations`, Alembic revision `0003_institution_module_installations`, `GET /api/v1/institutions/{institution_id}/modules`, and `PUT /api/v1/institutions/{institution_id}/modules/{module_id}`. The endpoint returns dependency metadata and the effective state for every built-in module. AI is currently the only switchable module. Learning, Community, Commerce, and Live enforcement is in progress; their switches remain locked until global list/discovery routes and asynchronous consumers are covered. Existing tenants retain their current enabled behavior, and pre-existing `enable_ai` values remain authoritative until an AI installation row is written.

### Phase 3 — Provider configuration

- Add provider adapter registry/factories with explicit capability contracts and config validation.
- Resolve provider configuration from tenant context while preserving deployment defaults for existing tenants.
- Add encrypted secret references, connection checks, per-tenant quotas, cost attribution, and audit history.
- Implement GCP Vertex AI and Cloud Storage adapters only after interface contract tests and credential/region policies are settled.

### Phase 4 — Seamless orchestration and admin UX

- Add module app launcher/settings UI, setup wizard, dependency previews, and connection diagnostics.
- Publish versioned events via a transactional outbox and make consumers idempotent.
- Add module health, usage, error, and spend dashboards. Provide tenant-level offboarding/export behavior.

### Phase 5 — External developer ecosystem

- Stabilize a public API, scoped OAuth/API keys, webhooks, SDKs, compatibility rules, and sandbox environment.
- Start with integrations and hosted apps. Consider third-party executable plugins only with isolation and an operational review model.

## Current implementation boundary

The installation API now persists tenant state for the built-in catalog. AI activation is enforced on institution-scoped requests. Server gates cover tenant-resolved Learning, Community, and selected Commerce operations; Live Classroom checks tenant module state for new classroom operations and realtime joins while allowing instructors to stop existing sessions and finish cleanup. Other module switches stay locked until server discovery/list routes, asynchronous workers, gateway routing, and navigation are covered. Tenant-specific provider credentials are not available yet. `GET /api/v1/tools` remains a curated compatibility catalog; consolidating it with service manifests requires a packaging/source-of-truth decision because the gateway Docker build context currently contains only `apps/api-gateway`. Marketing Service is deliberately absent from the catalog and roadmap for this implementation stage.
