"""
seed_service.py — Autonomous Production Database Seeding Service for LearnioX.

Provides:
  - Startup detection: checks if PostgreSQL database lacks core seed entities (users, institutions, courses).
  - Multi-worker concurrency guard: acquires PostgreSQL transaction advisory lock (pg_advisory_xact_lock)
    to safely serialize initialization across multi-process Gunicorn / Uvicorn clusters.
  - Comprehensive 8-phase idempotent data seeder:
      1. Superadmin & Faculty Instructors
      2. Taxonomy (Categories & Tags)
      3. Multi-tenant Institutions, Workspace Settings & System RBAC Roles
      4. Complete 8-Course Production Catalog with Modules & Lessons (video durations, preview flags)
      5. Lecture Discussions & Q&A
      6. Timestamped Study Bookmarks
      7. Learner Enrollments & Progress Feeds
      8. PostgreSQL Full-Text Search TSVectors (FTS)
"""

import asyncio
import logging
from datetime import datetime, timezone
from decimal import Decimal
from typing import Dict, Any

from sqlalchemy import select, func, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.database.session import AsyncSessionLocal, engine
from app.core.config import settings
from app.core.security import get_password_hash
from app.models.user import User
from app.models.institution import (
    Institution,
    InstitutionSettings,
    InstitutionStatus,
    InstitutionVisibility,
)
from app.models.course import (
    Course,
    CourseCategory,
    CourseTag,
    CourseLevel,
    CourseVisibility,
    CourseStatus,
    CourseAccessType,
)
from app.models.curriculum import (
    CourseModule,
    Lesson,
    LessonContent,
    LessonType,
    LessonVisibility,
    LessonStatus,
    ContentType,
)
from app.models.discussion import Discussion
from app.models.enrollment import (
    Enrollment,
    CourseProgress,
    LessonProgress,
    LessonBookmark,
    EnrollmentStatus,
    EnrollmentAccessType,
    LessonProgressStatus,
)
from app.repositories.role_repository import RoleRepository

logger = logging.getLogger("learniox.server-service.seed_service")

# Advisory lock key dedicated for database seeding synchronization
SEED_ADVISORY_LOCK_ID = 987654321


class SeedService:
    """Production automated database seeding service."""

    @classmethod
    async def is_database_empty(cls, db: AsyncSession) -> bool:
        """
        Determines whether the database lacks core seed data.
        Returns True if users, institutions, or courses are absent.
        """
        try:
            user_count = await db.scalar(select(func.count(User.id)))
            inst_count = await db.scalar(select(func.count(Institution.id)))
            course_count = await db.scalar(select(func.count(Course.id)))

            is_empty = (user_count == 0) or (inst_count == 0) or (course_count == 0)
            logger.debug(
                "Database seed status check",
                extra={
                    "user_count": user_count,
                    "institution_count": inst_count,
                    "course_count": course_count,
                    "is_empty": is_empty,
                },
            )
            return is_empty
        except Exception as e:
            logger.warning(
                f"Error checking if database is seeded (tables may be uninitialized): {e}",
                extra={"error": str(e)},
            )
            return False

    @classmethod
    async def seed_all(cls, db: AsyncSession, verbose: bool = False) -> Dict[str, Any]:
        """
        Executes complete 8-phase idempotent database seeding.
        Safe to re-run multiple times without duplicate key violations.
        """
        role_repo = RoleRepository(db)
        summary: Dict[str, Any] = {
            "users_seeded": 0,
            "categories_seeded": 0,
            "institutions_seeded": 0,
            "courses_seeded": 0,
            "discussions_seeded": 0,
            "bookmarks_seeded": 0,
            "enrollments_seeded": 0,
        }

        # -------------------------------------------------------------
        # 1. USERS & FACULTY INSTRUCTORS
        # -------------------------------------------------------------
        import os
        seed_password = os.getenv("SEED_ADMIN_PASSWORD") or getattr(settings, "SEED_ADMIN_PASSWORD", None)
        if not seed_password:
            raise RuntimeError(
                "SEED_ADMIN_PASSWORD environment variable must be set to run SeedService.seed_all()"
            )

        if verbose:
            print("\n[1/8] Seeding Users & Faculty...")
        hashed_seed_password = get_password_hash(seed_password)
        users_data = [
            {
                "email": "ashutoshsidhya69@gmail.com",
                "name": "Asutosh Sidhya",
                "password": hashed_seed_password,
                "is_active": True,
                "is_verified": True,
            },
            {
                "email": "david.k@learniox.com",
                "name": "David K.",
                "password": hashed_seed_password,
                "is_active": True,
                "is_verified": True,
            },
            {
                "email": "elena.rostova@learniox.com",
                "name": "Elena Rostova",
                "password": hashed_seed_password,
                "is_active": True,
                "is_verified": True,
            },
            {
                "email": "alex.chen@learniox.com",
                "name": "Alex Chen",
                "password": hashed_seed_password,
                "is_active": True,
                "is_verified": True,
            },
        ]

        users_by_email = {}
        for u in users_data:
            res = await db.execute(select(User).where(User.email == u["email"]))
            existing_user = res.scalar_one_or_none()
            if existing_user:
                existing_user.hashed_password = u["password"]
                existing_user.is_active = u["is_active"]
                existing_user.is_verified = u["is_verified"]
                users_by_email[u["email"]] = existing_user
                if verbose:
                    print(f"  Existing user updated: {u['email']} ({existing_user.id})")
            else:
                new_user = User(
                    email=u["email"],
                    name=u["name"],
                    hashed_password=u["password"],
                    is_active=u["is_active"],
                    is_verified=u["is_verified"],
                    provider="email_password",
                )
                db.add(new_user)
                await db.flush()
                users_by_email[u["email"]] = new_user
                summary["users_seeded"] += 1
                if verbose:
                    print(f"  Created user: {u['email']} ({new_user.id})")

        admin_user = users_by_email["ashutoshsidhya69@gmail.com"]

        # -------------------------------------------------------------
        # 2. CATEGORIES & TAGS (TAXONOMY)
        # -------------------------------------------------------------
        if verbose:
            print("\n[2/8] Seeding Categories & Tags...")
        categories_data = [
            {"name": "Full-Stack Web Development", "slug": "full-stack"},
            {"name": "Artificial Intelligence & ML", "slug": "ai-ml"},
            {"name": "Cloud & DevOps Engineering", "slug": "cloud-devops"},
            {"name": "Database Systems & Internals", "slug": "databases"},
            {"name": "Quantum Computing & Hardware", "slug": "quantum-computing"},
            {"name": "Cybersecurity & Authorization", "slug": "cybersecurity"},
            {"name": "Data Structures & Algorithms", "slug": "dsa"},
        ]

        categories_by_slug = {}
        for c in categories_data:
            res = await db.execute(select(CourseCategory).where(CourseCategory.slug == c["slug"]))
            existing_cat = res.scalar_one_or_none()
            if existing_cat:
                categories_by_slug[c["slug"]] = existing_cat
            else:
                new_cat = CourseCategory(name=c["name"], slug=c["slug"])
                db.add(new_cat)
                await db.flush()
                categories_by_slug[c["slug"]] = new_cat
                summary["categories_seeded"] += 1
                if verbose:
                    print(f"  Created category: {c['name']}")

        tags_data = [
            "Next.js 14", "FastAPI", "Python", "TypeScript", "PostgreSQL",
            "Redis", "Docker", "Kubernetes", "LangChain", "RAG",
            "Qiskit", "Kafka", "Microservices", "Security", "Algorithms"
        ]
        tags_by_name = {}
        for t_name in tags_data:
            res = await db.execute(select(CourseTag).where(CourseTag.name == t_name))
            existing_tag = res.scalar_one_or_none()
            if existing_tag:
                tags_by_name[t_name] = existing_tag
            else:
                new_tag = CourseTag(name=t_name)
                db.add(new_tag)
                await db.flush()
                tags_by_name[t_name] = new_tag

        # -------------------------------------------------------------
        # 3. INSTITUTIONS (MULTI-TENANT WORKSPACES)
        # -------------------------------------------------------------
        if verbose:
            print("\n[3/8] Seeding Institutions...")
        institutions_data = [
            {
                "name": "Ovanthra Institute of Technology",
                "slug": "ovanthra-tech",
                "tagline": "Pioneering the Next Generation of Cloud & Autonomous Software Engineering",
                "description": "Ovanthra Institute of Technology is an elite technical academy providing deep, battle-tested curricula on distributed microservices, multi-tenant cloud platforms, and autonomous systems.",
                "owner": admin_user,
            },
            {
                "name": "Distributed Systems & Cloud Collective",
                "slug": "cloud-collective",
                "tagline": "High-Throughput Distributed Topologies & Site Reliability",
                "description": "A collaborative collective of cloud architects and SREs dedicated to high-availability cluster design, Kubernetes self-healing, and event-driven backbones.",
                "owner": users_by_email["alex.chen@learniox.com"],
            },
            {
                "name": "Applied AI Research Academy",
                "slug": "ai-research-academy",
                "tagline": "Enterprise LLM Engineering, Vector Embeddings & Agentic Systems",
                "description": "Cutting-edge research academy translating theoretical machine learning and retrieval-augmented generation into scalable production infrastructure.",
                "owner": users_by_email["elena.rostova@learniox.com"],
            },
        ]

        institutions_by_slug = {}
        for inst_info in institutions_data:
            res = await db.execute(select(Institution).where(Institution.slug == inst_info["slug"]))
            existing_inst = res.scalar_one_or_none()
            if existing_inst:
                institutions_by_slug[inst_info["slug"]] = existing_inst
                if verbose:
                    print(f"  Existing institution: {inst_info['name']}")
            else:
                new_inst = Institution(
                    owner_id=inst_info["owner"].id,
                    name=inst_info["name"],
                    slug=inst_info["slug"],
                    tagline=inst_info["tagline"],
                    description=inst_info["description"],
                    email=inst_info["owner"].email,
                    status=InstitutionStatus.ACTIVE,
                    visibility=InstitutionVisibility.PUBLIC,
                    is_verified=True,
                    currency="USD",
                )
                db.add(new_inst)
                await db.flush()

                # Add institution settings
                settings_record = InstitutionSettings(
                    institution_id=new_inst.id,
                    allow_comments=True,
                    allow_reviews=True,
                    allow_public_courses=True,
                    allow_memberships=True,
                    allow_certificates=True,
                    enable_ai=True,
                )
                db.add(settings_record)
                await db.flush()

                # Seed system roles for RBAC
                try:
                    await role_repo.seed_system_roles_for_institution(new_inst.id)
                except Exception:
                    pass

                institutions_by_slug[inst_info["slug"]] = new_inst
                summary["institutions_seeded"] += 1
                if verbose:
                    print(f"  Created institution: {inst_info['name']} (Owner: {inst_info['owner'].name})")

        # -------------------------------------------------------------
        # 4. COURSES CATALOG
        # -------------------------------------------------------------
        if verbose:
            print("\n[4/8] Seeding Course Catalog...")
        courses_data = [
            {
                "title": "Full-Stack Web Development & Microservices Mastery",
                "slug": "full-stack-microservices",
                "subtitle": "Build production multi-tenant architectures with Next.js 14, Python FastAPI, PostgreSQL, Redis and Docker.",
                "description": "Comprehensive, production-grade guide to building scalable, enterprise SaaS platforms. You will design asynchronous microservices with FastAPI, implement Redis rate-limiting and session caches, configure PgBouncer connection pooling with PostgreSQL 16, and build high-contrast responsive user interfaces with Next.js 14 App Router, Tailwind CSS, and Shadcn UI.",
                "institution": institutions_by_slug["ovanthra-tech"],
                "creator": admin_user,
                "category": categories_by_slug["full-stack"],
                "level": CourseLevel.INTERMEDIATE,
                "access_type": CourseAccessType.FREE,
                "price": Decimal("0.00"),
                "duration": Decimal("18.5"),
                "tags": [tags_by_name["Next.js 14"], tags_by_name["FastAPI"], tags_by_name["PostgreSQL"], tags_by_name["Redis"], tags_by_name["Docker"]],
                "modules": [
                    {
                        "title": "MODULE 1: ARCHITECTURAL INVARIANTS & INGRESS TOPOLOGY",
                        "lessons": [
                            {
                                "title": "The Two-Tier Ingress Pattern: Nginx & API Gateway",
                                "description": "Understanding edge SSL termination, header sanitization (SEC-04), and SlowAPI sliding window rate limiting.",
                                "duration": 1110,
                                "is_preview": True,
                            },
                            {
                                "title": "Edge Identity Propagation & Verified Bearer Claims",
                                "description": "How the API Gateway BFF decodes JWTs, injects X-User-ID / X-User-Role headers, and isolates downstream services.",
                                "duration": 1455,
                                "is_preview": True,
                            },
                            {
                                "title": "Connection Multiplexing with PgBouncer & PostgreSQL 16",
                                "description": "Configuring transaction pooling mode on port 6432 to handle 1,000+ concurrent connections without worker starvation.",
                                "duration": 1260,
                                "is_preview": False,
                            },
                        ],
                    },
                    {
                        "title": "MODULE 2: ASYNCHRONOUS MICROSERVICES WITH FASTAPI",
                        "lessons": [
                            {
                                "title": "The Five-Layer Backend Separation of Concerns",
                                "description": "Implementing strict router, service, repository, model, and schema layers with async SQLAlchemy 2.0 sessions.",
                                "duration": 1380,
                                "is_preview": False,
                            },
                            {
                                "title": "Atomic Payment Locks & Idempotency Keys in Redis",
                                "description": "Preventing double-charge race conditions during high-concurrency checkout bursts with distributed lock primitives.",
                                "duration": 1680,
                                "is_preview": False,
                            },
                        ],
                    },
                    {
                        "title": "MODULE 3: MODERN CLIENT ARCHITECTURE WITH NEXT.JS 14",
                        "lessons": [
                            {
                                "title": "Server Components, Client Interceptors & Token Rotation",
                                "description": "Configuring Axios automatic 401 refresh queues and seamless HttpOnly cookie rotation in Next.js 14.",
                                "duration": 1520,
                                "is_preview": False,
                            },
                        ],
                    },
                ],
            },
            {
                "title": "Applied AI, LLMs & Retrieval Augmented Generation (RAG)",
                "slug": "applied-ai-llm-rag",
                "subtitle": "Master enterprise embeddings, vector databases, LangChain pipelines, fine-tuning and agentic AI systems.",
                "description": "End-to-end masterclass on deploying cognitive intelligence into production applications. Covers high-dimensional vector embeddings, hybrid semantic and keyword search, context window optimization, reranking algorithms, structured JSON schema enforcement, and autonomous agent loops.",
                "institution": institutions_by_slug["ai-research-academy"],
                "creator": users_by_email["elena.rostova@learniox.com"],
                "category": categories_by_slug["ai-ml"],
                "level": CourseLevel.ADVANCED,
                "access_type": CourseAccessType.FREE,
                "price": Decimal("0.00"),
                "duration": Decimal("14.0"),
                "tags": [tags_by_name["Python"], tags_by_name["LangChain"], tags_by_name["RAG"], tags_by_name["PostgreSQL"]],
                "modules": [
                    {
                        "title": "MODULE 1: EMBEDDINGS & VECTOR KNOWLEDGE RETRIEVAL",
                        "lessons": [
                            {
                                "title": "High-Dimensional Vector Spaces & Cosine Distance",
                                "description": "Deep dive into dense vector embeddings, tokenization limits, and vector normalization.",
                                "duration": 1200,
                                "is_preview": True,
                            },
                            {
                                "title": "Chunking Strategies for Complex Source Documentation",
                                "description": "Recursive character splitters, semantic paragraph boundaries, and markdown header preservation.",
                                "duration": 1350,
                                "is_preview": False,
                            },
                        ],
                    },
                    {
                        "title": "MODULE 2: AUTONOMOUS AGENT DECISION LOOPS",
                        "lessons": [
                            {
                                "title": "Tool Calling with Google GenAI & Pydantic Schema Enforcement",
                                "description": "Configuring deterministic JSON outputs and multi-step agent reasoning loops.",
                                "duration": 1620,
                                "is_preview": False,
                            },
                        ],
                    },
                ],
            },
            {
                "title": "Distributed Systems & Cloud DevOps Engineering",
                "slug": "distributed-systems-devops",
                "subtitle": "Kubernetes orchestration, CI/CD automated deployment pipelines, Nginx ingress proxy, and observability.",
                "description": "From zero to production cloud infrastructure. Learn container security scanning, multi-stage Docker builds, Kubernetes manifests, Helm chart packaging, Prometheus and OpenTelemetry distributed tracing, and automated GitOps workflows.",
                "institution": institutions_by_slug["cloud-collective"],
                "creator": users_by_email["alex.chen@learniox.com"],
                "category": categories_by_slug["cloud-devops"],
                "level": CourseLevel.INTERMEDIATE,
                "access_type": CourseAccessType.FREE,
                "price": Decimal("0.00"),
                "duration": Decimal("16.0"),
                "tags": [tags_by_name["Docker"], tags_by_name["Kubernetes"], tags_by_name["Microservices"]],
                "modules": [
                    {
                        "title": "MODULE 1: HARDENED CONTAINER IMAGES & REVERSE PROXY",
                        "lessons": [
                            {
                                "title": "Multi-Stage Dockerfiles for Minimal Attack Surfaces",
                                "description": "Non-root execution, distroless runtimes, and layer cache optimization.",
                                "duration": 1100,
                                "is_preview": True,
                            },
                        ],
                    },
                    {
                        "title": "MODULE 2: KUBERNETES SELF-HEALING & TRAFFIC SHAPING",
                        "lessons": [
                            {
                                "title": "Liveness & Readiness Probes for Zero-Downtime Deploys",
                                "description": "Configuring pod disruption budgets and rolling updates under high client load.",
                                "duration": 1420,
                                "is_preview": False,
                            },
                        ],
                    },
                ],
            },
            {
                "title": "High Performance Database Design & Indexing",
                "slug": "high-performance-database-design",
                "subtitle": "PostgreSQL 16 optimization, async SQLAlchemy 2.0 sessions, query execution plan analysis, and caching.",
                "description": "Demystify relational databases under extreme concurrency. Master B-tree, GIN, and GiST indexes, EXPLAIN ANALYZE query plan deconstruction, transaction isolation anomalies, advisory locks for distributed purchases, and partitioned tables.",
                "institution": institutions_by_slug["ovanthra-tech"],
                "creator": admin_user,
                "category": categories_by_slug["databases"],
                "level": CourseLevel.INTERMEDIATE,
                "access_type": CourseAccessType.FREE,
                "price": Decimal("0.00"),
                "duration": Decimal("11.5"),
                "tags": [tags_by_name["PostgreSQL"], tags_by_name["FastAPI"], tags_by_name["Python"]],
                "modules": [
                    {
                        "title": "MODULE 1: POSTGRESQL INDEXING & QUERY PLANS",
                        "lessons": [
                            {
                                "title": "B-Tree vs GIN Trigram Indexing for Fast Keyword Search",
                                "description": "Optimizing tsvector columns and pg_trgm similarity search queries.",
                                "duration": 1320,
                                "is_preview": True,
                            },
                        ],
                    },
                ],
            },
            {
                "title": "Quantum Computing: From Theory to Implementation",
                "slug": "quantum-computing-masterclass",
                "subtitle": "Master the principles of quantum mechanics and learn to program real quantum hardware using Qiskit, Cirq, and cloud compilers.",
                "description": "Master quantum superposition, Bell states, unitary transformations, and quantum circuits on IBM Quantum hardware. Includes in-browser Qiskit sandbox simulation and quantum phase estimation.",
                "institution": institutions_by_slug["ovanthra-tech"],
                "creator": users_by_email["david.k@learniox.com"],
                "category": categories_by_slug["quantum-computing"],
                "level": CourseLevel.INTERMEDIATE,
                "access_type": CourseAccessType.FREE,
                "price": Decimal("0.00"),
                "duration": Decimal("12.0"),
                "tags": [tags_by_name["Qiskit"], tags_by_name["Python"], tags_by_name["Algorithms"]],
                "modules": [
                    {
                        "title": "MODULE 1: INTRODUCTION TO QUANTUM MECHANICS",
                        "lessons": [
                            {
                                "title": "The Quantum Revolution & Classical Limits",
                                "description": "Exploring computational limits of classical Turing machines and the mathematical necessity of quantum superposition.",
                                "duration": 1110,
                                "is_preview": True,
                            },
                            {
                                "title": "Wave-Particle Duality & State Vector Superposition",
                                "description": "Formalizing qubits on the Bloch sphere, unitary transformations, and complex probability amplitudes.",
                                "duration": 1455,
                                "is_preview": False,
                            },
                            {
                                "title": "Quantum Entanglement, Bell States & Non-Locality",
                                "description": "Constructing canonical Bell states using Hadamard and CNOT gates to demonstrate non-local correlations.",
                                "duration": 1260,
                                "is_preview": False,
                            },
                        ],
                    },
                    {
                        "title": "MODULE 2: QUBITS, QUANTUM GATES & CIRCUIT ARCHITECTURES",
                        "lessons": [
                            {
                                "title": "Single-Qubit Rotations: Pauli X, Y, Z, and Phase Gates",
                                "description": "Analyzing unitary matrix representations of single-qubit gates and visualizing arbitrary rotations.",
                                "duration": 1360,
                                "is_preview": False,
                            },
                            {
                                "title": "Multi-Qubit Entangling Gates & Hamiltonian Simulation",
                                "description": "Simulating quantum time evolution using Trotter-Suzuki decomposition on Aer backend.",
                                "duration": 1690,
                                "is_preview": False,
                            },
                        ],
                    },
                ],
            },
            {
                "title": "Cybersecurity & Multi-Tenant Authorization (RBAC/ABAC)",
                "slug": "cybersecurity-auth-rbac",
                "subtitle": "Implement strict HttpOnly dual-cookie JWT rotation, OAuth2 SSO, Casbin authorization, and audit logging.",
                "description": "Architect zero-trust access control. Learn cryptographic signing, token revocation blacklists in Redis, multi-tenant isolation, and forensic audit logging.",
                "institution": institutions_by_slug["ovanthra-tech"],
                "creator": admin_user,
                "category": categories_by_slug["cybersecurity"],
                "level": CourseLevel.ADVANCED,
                "access_type": CourseAccessType.FREE,
                "price": Decimal("0.00"),
                "duration": Decimal("9.5"),
                "tags": [tags_by_name["Security"], tags_by_name["FastAPI"], tags_by_name["Redis"]],
                "modules": [
                    {
                        "title": "MODULE 1: TOKEN CRYPTOGRAPHY & SECURE COOKIES",
                        "lessons": [
                            {
                                "title": "Dual-Cookie JWT Authentication & Refresh Queue",
                                "description": "Mitigating XSS and CSRF with SameSite=Lax HttpOnly cookie pairing.",
                                "duration": 1240,
                                "is_preview": True,
                            },
                        ],
                    },
                ],
            },
            {
                "title": "Event-Driven Microservices with Apache Kafka & Redis",
                "slug": "event-driven-microservices-kafka",
                "subtitle": "Stream processing, pub/sub topologies, consumer group scalability, and message idempotency.",
                "description": "Architect fault-tolerant event streams with partitioned topics, dead-letter queues, idempotent consumer deduplication, and real-time WebSocket broadcast.",
                "institution": institutions_by_slug["cloud-collective"],
                "creator": users_by_email["alex.chen@learniox.com"],
                "category": categories_by_slug["cloud-devops"],
                "level": CourseLevel.ADVANCED,
                "access_type": CourseAccessType.FREE,
                "price": Decimal("0.00"),
                "duration": Decimal("10.0"),
                "tags": [tags_by_name["Kafka"], tags_by_name["Redis"], tags_by_name["Microservices"]],
                "modules": [
                    {
                        "title": "MODULE 1: MESSAGE TOPOLOGIES & PARTITIONING",
                        "lessons": [
                            {
                                "title": "Partition Keys & Consumer Group Scaling",
                                "description": "Achieving guaranteed in-order processing with horizontal worker scaling.",
                                "duration": 1350,
                                "is_preview": True,
                            },
                        ],
                    },
                ],
            },
            {
                "title": "Modern React & Next.js App Router Architecture",
                "slug": "modern-react-nextjs",
                "subtitle": "Deep dive into Server Components, TanStack Query, Redux Toolkit, and Tailwind CSS design systems.",
                "description": "Master modern enterprise React 18 / Next.js 14 development with typed server actions, route handlers, accessible Shadcn UI components, and resilient error boundaries.",
                "institution": institutions_by_slug["ovanthra-tech"],
                "creator": admin_user,
                "category": categories_by_slug["full-stack"],
                "level": CourseLevel.BEGINNER,
                "access_type": CourseAccessType.FREE,
                "price": Decimal("0.00"),
                "duration": Decimal("13.0"),
                "tags": [tags_by_name["Next.js 14"], tags_by_name["TypeScript"], tags_by_name["Microservices"]],
                "modules": [
                    {
                        "title": "MODULE 1: APP ROUTER & SERVER COMPONENTS",
                        "lessons": [
                            {
                                "title": "RSC Boundaries & Streaming with Suspense",
                                "description": "Eliminating client bundle bloat by keeping heavy dependencies on the server.",
                                "duration": 1280,
                                "is_preview": True,
                            },
                        ],
                    },
                ],
            },
        ]

        courses_by_slug = {}
        all_created_lessons = []

        for c_data in courses_data:
            res = await db.execute(
                select(Course).where(
                    Course.institution_id == c_data["institution"].id,
                    Course.slug == c_data["slug"],
                )
            )
            existing_course = res.scalar_one_or_none()
            if existing_course:
                courses_by_slug[c_data["slug"]] = existing_course
                if verbose:
                    print(f"  Existing course: {c_data['title']}")
            else:
                new_course = Course(
                    institution_id=c_data["institution"].id,
                    created_by=c_data["creator"].id,
                    title=c_data["title"],
                    slug=c_data["slug"],
                    subtitle=c_data["subtitle"],
                    description=c_data["description"],
                    category_id=c_data["category"].id,
                    level=c_data["level"],
                    visibility=CourseVisibility.PUBLIC,
                    status=CourseStatus.PUBLISHED,
                    access_type=c_data["access_type"],
                    price=c_data["price"],
                    currency="USD",
                    estimated_duration=c_data["duration"],
                    published_at=datetime.now(timezone.utc),
                )
                new_course.tags = c_data["tags"]
                db.add(new_course)
                await db.flush()
                courses_by_slug[c_data["slug"]] = new_course
                summary["courses_seeded"] += 1
                if verbose:
                    print(f"  Created course: {c_data['title']} (Institution: {c_data['institution'].name})")

                # Seed Modules and Lessons
                for mod_idx, mod_data in enumerate(c_data["modules"], start=1):
                    new_module = CourseModule(
                        course_id=new_course.id,
                        title=mod_data["title"],
                        position=mod_idx,
                        is_published=True,
                        created_by=c_data["creator"].id,
                    )
                    db.add(new_module)
                    await db.flush()

                    for les_idx, les_data in enumerate(mod_data["lessons"], start=1):
                        new_lesson = Lesson(
                            module_id=new_module.id,
                            title=les_data["title"],
                            description=les_data["description"],
                            lesson_type=LessonType.VIDEO,
                            duration=les_data["duration"],
                            position=les_idx,
                            visibility=LessonVisibility.PUBLIC if les_data.get("is_preview") else LessonVisibility.ENROLLED,
                            status=LessonStatus.PUBLISHED,
                            is_preview=les_data.get("is_preview", False),
                            created_by=c_data["creator"].id,
                        )
                        db.add(new_lesson)
                        await db.flush()
                        all_created_lessons.append((new_course, new_lesson))

        # -------------------------------------------------------------
        # 5. DISCUSSIONS (CLASSROOM Q&A)
        # -------------------------------------------------------------
        if verbose:
            print("\n[5/8] Seeding Classroom Discussions...")
        quantum_course = courses_by_slug.get("quantum-computing-masterclass")
        if quantum_course:
            res = await db.execute(
                select(Lesson)
                .join(CourseModule, Lesson.module_id == CourseModule.id)
                .where(CourseModule.course_id == quantum_course.id)
                .order_by(CourseModule.position, Lesson.position)
            )
            q_lessons = res.scalars().all()
            if q_lessons:
                l1 = q_lessons[0]
                disc_res = await db.execute(select(Discussion).where(Discussion.lesson_id == l1.id))
                if not disc_res.scalars().first():
                    d1 = Discussion(
                        course_id=quantum_course.id,
                        lesson_id=l1.id,
                        user_id=users_by_email["david.k@learniox.com"].id,
                        content="How do decoherence times affect two-qubit gate fidelities on superconducting hardware?",
                        upvotes=12,
                    )
                    db.add(d1)
                    await db.flush()

                    d1_reply = Discussion(
                        course_id=quantum_course.id,
                        lesson_id=l1.id,
                        user_id=admin_user.id,
                        parent_id=d1.id,
                        content="T1 and T2 relaxation times dictate the maximum circuit depth before state fidelity collapses. We will simulate this in Module 2 using Qiskit Aer noise models.",
                        upvotes=6,
                        is_resolved=True,
                    )
                    db.add(d1_reply)

                    d2 = Discussion(
                        course_id=quantum_course.id,
                        lesson_id=l1.id,
                        user_id=users_by_email["elena.rostova@learniox.com"].id,
                        content="What transpiler optimization level is recommended when targeting heavy noise environments?",
                        upvotes=8,
                    )
                    db.add(d2)
                    await db.flush()
                    summary["discussions_seeded"] += 3
                    if verbose:
                        print(f"  Seeded discussions on quantum lecture: '{l1.title}'")

        # -------------------------------------------------------------
        # 6. TIMESTAMPED STUDY BOOKMARKS
        # -------------------------------------------------------------
        if verbose:
            print("\n[6/8] Seeding Lesson Bookmarks...")
        if quantum_course and q_lessons:
            l1 = q_lessons[0]
            bm_res = await db.execute(select(LessonBookmark).where(LessonBookmark.lesson_id == l1.id))
            if not bm_res.scalars().first():
                bm1 = LessonBookmark(
                    user_id=admin_user.id,
                    lesson_id=l1.id,
                    timestamp_seconds=252,  # 04:12
                    note="State superposition transforms binary registers to continuous Hilbert vectors.",
                )
                bm2 = LessonBookmark(
                    user_id=admin_user.id,
                    lesson_id=l1.id,
                    timestamp_seconds=765,  # 12:45
                    note="CNOT gate creates maximal entanglement between control and target qubits.",
                )
                db.add_all([bm1, bm2])
                await db.flush()
                summary["bookmarks_seeded"] += 2
                if verbose:
                    print(f"  Seeded timestamped bookmarks on: '{l1.title}'")

        # -------------------------------------------------------------
        # 7. LEARNER ENROLLMENTS & PROGRESS
        # -------------------------------------------------------------
        if verbose:
            print("\n[7/8] Seeding Learner Enrollments...")
        enroll_courses = [
            courses_by_slug.get("full-stack-microservices"),
            courses_by_slug.get("quantum-computing-masterclass"),
        ]
        for c in enroll_courses:
            if not c:
                continue
            en_res = await db.execute(
                select(Enrollment).where(
                    Enrollment.user_id == admin_user.id,
                    Enrollment.course_id == c.id,
                )
            )
            existing_en = en_res.scalar_one_or_none()
            if not existing_en:
                new_en = Enrollment(
                    user_id=admin_user.id,
                    course_id=c.id,
                    institution_id=c.institution_id,
                    status=EnrollmentStatus.ACTIVE,
                    access_type=EnrollmentAccessType.FREE,
                )
                db.add(new_en)
                await db.flush()

                first_les_res = await db.execute(
                    select(Lesson)
                    .join(CourseModule, Lesson.module_id == CourseModule.id)
                    .where(CourseModule.course_id == c.id)
                    .order_by(CourseModule.position, Lesson.position)
                )
                first_les = first_les_res.scalars().first()

                cp = CourseProgress(
                    user_id=admin_user.id,
                    course_id=c.id,
                    completed_lessons=1,
                    total_lessons=4,
                    progress_percentage=25.0,
                    last_lesson_id=first_les.id if first_les else None,
                )
                db.add(cp)

                if first_les:
                    lp = LessonProgress(
                        user_id=admin_user.id,
                        lesson_id=first_les.id,
                        status=LessonProgressStatus.IN_PROGRESS,
                        watch_time=240,
                        last_position=240,
                        progress_percentage=25,
                    )
                    db.add(lp)

                summary["enrollments_seeded"] += 1
                if verbose:
                    print(f"  Enrolled {admin_user.name} in '{c.title}'")

        # -------------------------------------------------------------
        # 8. POSTGRESQL FULL-TEXT SEARCH VECTORS
        # -------------------------------------------------------------
        if verbose:
            print("\n[8/9] Updating FTS Search Vectors...")
        await db.execute(
            text("""
                UPDATE courses
                SET search_vector = to_tsvector(
                    'english',
                    coalesce(title, '') || ' ' ||
                    coalesce(subtitle, '') || ' ' ||
                    coalesce(description, '')
                );
            """)
        )
        await db.execute(
            text("""
                UPDATE institutions
                SET search_vector = to_tsvector(
                    'english',
                    coalesce(name, '') || ' ' ||
                    coalesce(tagline, '') || ' ' ||
                    coalesce(description, '')
                );
            """)
        )

        # -------------------------------------------------------------
        # 9. PLATFORM SUBSCRIPTION PLANS & ENTITLEMENTS
        # -------------------------------------------------------------
        if verbose:
            print("\n[9/9] Seeding Platform Subscription Plans & Entitlements...")
        from app.services.subscription_service import SubscriptionService
        sub_service = SubscriptionService(db)
        await sub_service.seed_default_platform_plans()
        summary["plans_seeded"] = 4

        await db.commit()
        if verbose:
            print("\nAll database seeds successfully committed to PostgreSQL!")
            print("=" * 60)

        return summary

    @classmethod
    async def auto_seed_if_needed(cls) -> bool:
        """
        Invoked on application startup during lifespan.
        Acquires a PostgreSQL transaction advisory lock to serialize workers,
        checks if the database lacks core seed entities, and executes seeding automatically.
        """
        logger.info("Evaluating database seed status for auto-seeding...")
        async with AsyncSessionLocal() as db:
            # Transaction-level advisory lock serializes multi-worker startup
            bind_url = str(db.bind.url) if db.bind else str(engine.url)
            if "postgresql" in bind_url:
                try:
                    await db.execute(text(f"SELECT pg_advisory_xact_lock({SEED_ADVISORY_LOCK_ID})"))
                except Exception as lock_err:
                    logger.debug(f"pg_advisory_xact_lock notice during startup seed: {lock_err}")

            is_empty = await cls.is_database_empty(db)
            if not is_empty:
                # Ensure platform subscription plans are seeded even if base DB is populated
                from app.models.subscription import PlatformPlan
                try:
                    plan_count = await db.scalar(select(func.count(PlatformPlan.id)))
                    if plan_count == 0:
                        logger.info("Platform subscription plans not yet seeded. Initializing plans...")
                        from app.services.subscription_service import SubscriptionService
                        sub_service = SubscriptionService(db)
                        await sub_service.seed_default_platform_plans()
                        logger.info("Platform subscription plans successfully seeded during startup!")
                except Exception as e:
                    logger.warning(f"Failed to check/seed platform plans on startup: {e}")

                logger.info("Database already contains seed data. Startup auto-seeding completed.")
                return False

            logger.info("Database has no seeding data! Commencing automated initial seeding on startup...")
            summary = await cls.seed_all(db, verbose=False)
            logger.info(
                "Automatic database seeding completed successfully on startup!",
                extra={"seed_summary": summary},
            )
            return True

    @classmethod
    async def run_manual_seed(cls):
        """CLI entrypoint for manual seed script."""
        print("=" * 60)
        print("  LearnioX — Database Seeder Starting...")
        print("=" * 60)
        async with AsyncSessionLocal() as db:
            await cls.seed_all(db, verbose=True)
