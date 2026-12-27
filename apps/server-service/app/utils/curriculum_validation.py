from app.models.curriculum import ContentType, LessonContent, LessonType
from app.utils.url_validation import is_http_url


def has_usable_lesson_content(
    lesson_type: LessonType,
    content: LessonContent,
    *,
    has_published_quiz_questions: bool = False,
    file_mime_type: str | None = None,
) -> bool:
    if lesson_type == LessonType.VIDEO:
        return (
            content.content_type == ContentType.VIDEO
            and bool(content.file_id)
            and bool(file_mime_type and file_mime_type.lower().startswith("video/"))
        )
    if lesson_type == LessonType.PDF:
        return (
            content.content_type == ContentType.PDF
            and bool(content.file_id)
            and file_mime_type == "application/pdf"
        )
    if lesson_type == LessonType.LINK:
        return content.content_type == ContentType.LINK and is_http_url(content.external_url)
    if lesson_type == LessonType.QUIZ:
        return content.content_type == ContentType.TEXT and has_published_quiz_questions
    if lesson_type in {LessonType.ASSIGNMENT, LessonType.LIVE}:
        return bool(
            (content.text_content and content.text_content.strip())
            or is_http_url(content.external_url)
            or content.file_id
        )
    return False
