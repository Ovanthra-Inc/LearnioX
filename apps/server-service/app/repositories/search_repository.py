import re
from decimal import Decimal
from typing import List, Optional, Tuple
from uuid import UUID
from sqlalchemy import func, select, or_, and_, exists
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.course import Course, CourseCategory, CourseStatus, CourseTag, course_tag_map
from app.models.enrollment import Enrollment
from app.models.institution import Institution, InstitutionStatus
from app.models.member import InstitutionMember, MemberStatus
from app.models.module_installation import InstitutionModuleInstallation
from app.models.user import User


def _clean_search_term(term: str) -> str:
    """Strip special syntax characters (&, |, !, etc.) to prevent query parser exceptions."""
    if not term:
        return ""
    cleaned = re.sub(r"[&|!<>():*'\"]", " ", term).strip()
    return cleaned if cleaned else term.strip()


def _fts_query(term: str):
    """Build a plainto_tsquery expression for full-text search with cleaned query."""
    clean = _clean_search_term(term)
    return func.plainto_tsquery("english", clean or term)


def _ts_rank(vector_col, query):
    """Compute ts_rank for relevance ordering."""
    return func.ts_rank(vector_col, query)


def _learning_module_enabled_condition():
    """Hide courses owned by institutions that explicitly disabled Learning."""
    return ~exists(
        select(1).where(
            InstitutionModuleInstallation.institution_id == Course.institution_id,
            InstitutionModuleInstallation.module_id == "learning.delivery",
            InstitutionModuleInstallation.is_enabled.is_(False),
        )
    )


class SearchRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def search_courses(
        self,
        q: Optional[str] = None,
        category_id: Optional[UUID] = None,
        tag_id: Optional[UUID] = None,
        institution_id: Optional[UUID] = None,
        level: Optional[str] = None,
        access_type: Optional[str] = None,
        min_price: Optional[Decimal] = None,
        max_price: Optional[Decimal] = None,
        sort_by: str = "newest",
        page: int = 1,
        limit: int = 20,
    ) -> Tuple[List[dict], int]:
        # Base filter conditions
        conditions = [
            Course.status == CourseStatus.PUBLISHED,
            _learning_module_enabled_condition(),
        ]
        if category_id:
            conditions.append(Course.category_id == category_id)
        if institution_id:
            conditions.append(Course.institution_id == institution_id)
        if level:
            conditions.append(Course.level == level)
        if access_type:
            conditions.append(Course.access_type == access_type)
        if min_price is not None:
            conditions.append(Course.price >= min_price)
        if max_price is not None:
            conditions.append(Course.price <= max_price)

        ts_query = None
        if q:
            clean_q = _clean_search_term(q)
            ts_query = _fts_query(q)
            fts_match = Course.search_vector.op("@@")(ts_query)
            trgm_match = Course.title.op("%")(clean_q)
            ilike_match = or_(
                Course.title.ilike(f"%{clean_q}%"),
                Course.description.ilike(f"%{clean_q}%"),
            )
            conditions.append(or_(fts_match, trgm_match, ilike_match))

        # PERF-01 FIX: Decoupled, lightweight count query.
        # Avoids joining institutions, categories, and full-table enrollment aggregations just to count matches.
        count_stmt = select(func.count(Course.id)).where(and_(*conditions))
        if tag_id:
            count_stmt = count_stmt.join(course_tag_map, Course.id == course_tag_map.c.course_id).where(
                course_tag_map.c.tag_id == tag_id
            )
        count_res = await self.db.execute(count_stmt)
        total = count_res.scalar_one()

        # Correlated scalar subquery for enrollment count on the paginated slice
        enr_count_col = (
            select(func.count(Enrollment.id))
            .where(Enrollment.course_id == Course.id)
            .scalar_subquery()
            .label("enrollment_count")
        )

        select_cols = [
            Course,
            Institution.name.label("institution_name"),
            CourseCategory.name.label("category_name"),
            enr_count_col,
        ]

        query = (
            select(*select_cols)
            .outerjoin(Institution, Course.institution_id == Institution.id)
            .outerjoin(CourseCategory, Course.category_id == CourseCategory.id)
            .where(and_(*conditions))
        )
        if tag_id:
            query = query.join(course_tag_map, Course.id == course_tag_map.c.course_id).where(
                course_tag_map.c.tag_id == tag_id
            )

        # Apply Sorting — FTS queries sort by relevance first, then by secondary sort
        if q and ts_query is not None:
            secondary = Course.created_at.desc()
            if sort_by == "popular":
                secondary = enr_count_col.desc()
            elif sort_by == "price_asc":
                secondary = Course.price.asc()
            elif sort_by == "price_desc":
                secondary = Course.price.desc()
            query = query.order_by(
                _ts_rank(Course.search_vector, ts_query).desc(),
                secondary,
            )
        elif sort_by == "popular":
            query = query.order_by(enr_count_col.desc(), Course.created_at.desc())
        elif sort_by == "price_asc":
            query = query.order_by(Course.price.asc(), Course.created_at.desc())
        elif sort_by == "price_desc":
            query = query.order_by(Course.price.desc(), Course.created_at.desc())
        else:  # newest
            query = query.order_by(Course.created_at.desc())

        query = query.offset((page - 1) * limit).limit(limit)
        res = await self.db.execute(query)

        items = []
        for row in res.all():
            c = row[0]
            inst_name = row[1]
            cat_name = row[2]
            enr_cnt = row[3] or 0
            items.append(
                {
                    "id": c.id,
                    "title": c.title,
                    "subtitle": c.subtitle,
                    "description": c.description,
                    "institution_id": c.institution_id,
                    "institution_name": inst_name,
                    "category_id": c.category_id,
                    "category_name": cat_name,
                    "price": c.price,
                    "currency": c.currency,
                    "level": c.level.value if hasattr(c.level, "value") else str(c.level),
                    "access_type": c.access_type.value if hasattr(c.access_type, "value") else str(c.access_type),
                    "enrollment_count": enr_cnt,
                    "avg_rating": float(c.avg_rating) if c.avg_rating else 0.0,
                    "review_count": c.review_count or 0,
                    "created_at": c.created_at,
                }
            )

        return items, total

    async def search_institutions(
        self, q: Optional[str] = None, page: int = 1, limit: int = 20
    ) -> Tuple[List[dict], int]:
        conditions = [Institution.status == InstitutionStatus.ACTIVE]
        ts_query = None
        if q:
            clean_q = _clean_search_term(q)
            ts_query = _fts_query(clean_q)
            fts_match = Institution.search_vector.op("@@")(ts_query)
            trgm_match = Institution.name.op("%")(clean_q)
            ilike_match = or_(
                Institution.name.ilike(f"%{clean_q}%"),
                Institution.tagline.ilike(f"%{clean_q}%"),
            )
            conditions.append(or_(fts_match, trgm_match, ilike_match))

        # PERF-01 FIX: Lightweight count query without subqueries
        count_stmt = select(func.count(Institution.id)).where(and_(*conditions))
        total = (await self.db.execute(count_stmt)).scalar_one()

        course_count_col = (
            select(func.count(Course.id))
            .where(
                and_(
                    Course.institution_id == Institution.id,
                    Course.status == CourseStatus.PUBLISHED,
                    _learning_module_enabled_condition(),
                )
            )
            .scalar_subquery()
            .label("course_count")
        )
        mem_count_col = (
            select(func.count(InstitutionMember.id))
            .where(and_(InstitutionMember.institution_id == Institution.id, InstitutionMember.status == MemberStatus.ACTIVE))
            .scalar_subquery()
            .label("member_count")
        )

        query = (
            select(
                Institution,
                course_count_col,
                mem_count_col,
            )
            .where(and_(*conditions))
        )

        if q and ts_query is not None:
            query = query.order_by(
                _ts_rank(Institution.search_vector, ts_query).desc(),
                mem_count_col.desc(),
                Institution.created_at.desc(),
            )
        else:
            query = query.order_by(mem_count_col.desc(), Institution.created_at.desc())

        query = query.offset((page - 1) * limit).limit(limit)
        res = await self.db.execute(query)

        items = []
        for row in res.all():
            inst = row[0]
            c_cnt = row[1]
            m_cnt = row[2]
            items.append(
                {
                    "id": inst.id,
                    "name": inst.name,
                    "slug": inst.slug,
                    "tagline": inst.tagline,
                    "course_count": c_cnt,
                    "member_count": m_cnt,
                    "created_at": inst.created_at,
                }
            )

        return items, total

    async def search_teachers(
        self,
        q: Optional[str] = None,
        institution_id: Optional[UUID] = None,
        page: int = 1,
        limit: int = 20,
    ) -> Tuple[List[dict], int]:
        query = (
            select(User, Institution.name.label("institution_name"), InstitutionMember.institution_id)
            .join(InstitutionMember, User.id == InstitutionMember.user_id)
            .join(Institution, InstitutionMember.institution_id == Institution.id)
            .where(
                and_(
                    User.is_active == True,
                    InstitutionMember.status == MemberStatus.ACTIVE,
                )
            )
        )

        if q:
            term = f"%{q.strip()}%"
            query = query.where(or_(User.name.ilike(term), User.email.ilike(term)))

        if institution_id:
            query = query.where(InstitutionMember.institution_id == institution_id)

        count_stmt = select(func.count()).select_from(query.subquery())
        total = (await self.db.execute(count_stmt)).scalar_one()

        query = query.offset((page - 1) * limit).limit(limit)
        res = await self.db.execute(query)

        items = []
        for row in res.all():
            u = row[0]
            inst_name = row[1]
            inst_id = row[2]
            items.append(
                {
                    "user_id": u.id,
                    "name": u.name,
                    "email": u.email,
                    "institution_id": inst_id,
                    "institution_name": inst_name,
                    "role_name": "Instructor",
                }
            )

        return items, total

    async def get_suggestions(self, q: str) -> dict:
        clean_q = _clean_search_term(q)
        term = f"%{clean_q}%"
        ts_query = _fts_query(clean_q)

        # Course titles — FTS with trgm fallback
        c_res = await self.db.execute(
            select(Course.title)
            .where(
                and_(
                    Course.status == CourseStatus.PUBLISHED,
                    _learning_module_enabled_condition(),
                    or_(
                        Course.search_vector.op("@@")(ts_query),
                        Course.title.ilike(term),
                    ),
                )
            )
            .order_by(_ts_rank(Course.search_vector, ts_query).desc())
            .limit(5)
        )
        course_titles = [row[0] for row in c_res.all()]

        inst_res = await self.db.execute(
            select(Institution.name)
            .where(
                and_(
                    Institution.status == InstitutionStatus.ACTIVE,
                    or_(
                        Institution.search_vector.op("@@")(ts_query),
                        Institution.name.ilike(term),
                    ),
                )
            )
            .limit(5)
        )
        inst_names = [row[0] for row in inst_res.all()]

        tag_res = await self.db.execute(
            select(CourseTag.name).where(CourseTag.name.ilike(term)).limit(5)
        )
        tag_names = [row[0] for row in tag_res.all()]

        return {
            "courses": course_titles,
            "institutions": inst_names,
            "tags": tag_names,
        }
