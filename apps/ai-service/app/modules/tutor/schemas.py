from typing import List, Optional
from pydantic import BaseModel, Field


class TutorMaterial(BaseModel):
    id: str = Field(..., min_length=1, max_length=100)
    title: str = Field(..., min_length=1, max_length=255)
    text: str = Field(..., min_length=1, max_length=200000)


class DoubtQueryRequest(BaseModel):
    student_question: str = Field(..., min_length=3, max_length=4000, description="The student's doubt or conceptual question")
    course_id: Optional[str] = Field(None, description="Course context UUID")
    lesson_id: Optional[str] = Field(None, description="Lesson context UUID")
    doubt_id: Optional[str] = Field(None, description="Discussion / doubt thread UUID if replying to an existing thread")
    context_snippet: Optional[str] = Field(None, max_length=200000, description="Lecture transcript or textbook excerpt related to the question")
    materials: List[TutorMaterial] = Field(default_factory=list, max_length=100)
    explanation_tone: str = Field("socratic", pattern="^(socratic|concise|detailed)$")


class TutorAnswerResponse(BaseModel):
    doubt_id: Optional[str] = None
    answer: str = Field(..., description="Pedagogical, clear explanation addressing the student's question")
    confidence: float = Field(default=0, ge=0, le=1, description="Model-reported confidence score")
    suggested_followups: List[str] = Field(default_factory=list, description="Follow-up exploration questions")
    citations: List[str] = Field(default_factory=list, description="Lesson timestamps or transcript citations used")
