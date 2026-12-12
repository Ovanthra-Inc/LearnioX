-- Frozen live-service PostgreSQL schema for 0001. Use new revisions for changes.

-- table: live_classrooms
CREATE TABLE live_classrooms (
    id UUID NOT NULL,
    institution_id UUID NOT NULL,
    course_id UUID,
    lesson_id UUID,
    instructor_id UUID NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    scheduled_start TIMESTAMP WITH TIME ZONE,
    scheduled_end TIMESTAMP WITH TIME ZONE,
    status VARCHAR(9) NOT NULL,
    settings JSON NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id)
);

-- table: live_classrooms
CREATE INDEX ix_live_classrooms_instructor_id ON live_classrooms (instructor_id);

-- table: live_classrooms
CREATE INDEX ix_live_classrooms_institution_id ON live_classrooms (institution_id);

-- table: live_classrooms
CREATE INDEX ix_live_classrooms_course_id ON live_classrooms (course_id);

-- table: live_classrooms
CREATE UNIQUE INDEX ix_live_classrooms_lesson_id ON live_classrooms (lesson_id);

-- table: meeting_sessions
CREATE TABLE meeting_sessions (
    id UUID NOT NULL,
    classroom_id UUID NOT NULL,
    session_code VARCHAR(50) NOT NULL,
    status VARCHAR(6) NOT NULL,
    started_at TIMESTAMP WITH TIME ZONE NOT NULL,
    ended_at TIMESTAMP WITH TIME ZONE,
    peak_participants INTEGER NOT NULL,
    recording_url VARCHAR(500),
    recording_status VARCHAR(10) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(classroom_id) REFERENCES live_classrooms (id) ON DELETE CASCADE
);

-- table: meeting_sessions
CREATE UNIQUE INDEX ix_meeting_sessions_session_code ON meeting_sessions (session_code);

-- table: meeting_sessions
CREATE INDEX ix_meeting_sessions_classroom_id ON meeting_sessions (classroom_id);

-- table: classroom_participants
CREATE TABLE classroom_participants (
    id UUID NOT NULL,
    session_id UUID NOT NULL,
    user_id UUID,
    display_name VARCHAR(150) NOT NULL,
    avatar_url VARCHAR(500),
    role VARCHAR(10) NOT NULL,
    admission_status VARCHAR(8) NOT NULL,
    joined_at TIMESTAMP WITH TIME ZONE NOT NULL,
    left_at TIMESTAMP WITH TIME ZONE,
    total_seconds INTEGER NOT NULL,
    hand_raised BOOLEAN NOT NULL,
    is_muted BOOLEAN NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(session_id) REFERENCES meeting_sessions (id) ON DELETE CASCADE
);

-- table: classroom_participants
CREATE INDEX ix_classroom_participants_session_id ON classroom_participants (session_id);

-- table: classroom_participants
CREATE INDEX ix_classroom_participants_user_id ON classroom_participants (user_id);

-- table: attendance_records
CREATE TABLE attendance_records (
    id UUID NOT NULL,
    session_id UUID NOT NULL,
    user_id UUID NOT NULL,
    course_id UUID,
    first_join_at TIMESTAMP WITH TIME ZONE NOT NULL,
    last_leave_at TIMESTAMP WITH TIME ZONE NOT NULL,
    total_seconds INTEGER NOT NULL,
    attendance_percentage FLOAT NOT NULL,
    status VARCHAR(7) NOT NULL,
    reconciled_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_session_user_attendance UNIQUE (session_id, user_id),
    FOREIGN KEY(session_id) REFERENCES meeting_sessions (id) ON DELETE CASCADE
);

-- table: attendance_records
CREATE INDEX ix_attendance_records_course_id ON attendance_records (course_id);

-- table: attendance_records
CREATE INDEX ix_attendance_records_user_id ON attendance_records (user_id);

-- table: attendance_records
CREATE INDEX ix_attendance_records_session_id ON attendance_records (session_id);

-- table: classroom_chat_messages
CREATE TABLE classroom_chat_messages (
    id UUID NOT NULL,
    session_id UUID NOT NULL,
    sender_id UUID NOT NULL,
    sender_name VARCHAR(150) NOT NULL,
    sender_role VARCHAR(50) NOT NULL,
    message_type VARCHAR(12) NOT NULL,
    recipient_id UUID,
    content TEXT NOT NULL,
    is_pinned BOOLEAN NOT NULL,
    is_deleted BOOLEAN NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(session_id) REFERENCES meeting_sessions (id) ON DELETE CASCADE
);

-- table: classroom_chat_messages
CREATE INDEX ix_classroom_chat_messages_created_at ON classroom_chat_messages (created_at);

-- table: classroom_chat_messages
CREATE INDEX ix_classroom_chat_messages_session_id ON classroom_chat_messages (session_id);

-- table: classroom_chat_messages
CREATE INDEX ix_classroom_chat_messages_sender_id ON classroom_chat_messages (sender_id);

-- table: classroom_polls
CREATE TABLE classroom_polls (
    id UUID NOT NULL,
    session_id UUID NOT NULL,
    creator_id UUID NOT NULL,
    question TEXT NOT NULL,
    poll_type VARCHAR(15) NOT NULL,
    is_anonymous BOOLEAN NOT NULL,
    status VARCHAR(6) NOT NULL,
    timer_seconds INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    closed_at TIMESTAMP WITH TIME ZONE,
    PRIMARY KEY (id),
    FOREIGN KEY(session_id) REFERENCES meeting_sessions (id) ON DELETE CASCADE
);

-- table: classroom_polls
CREATE INDEX ix_classroom_polls_session_id ON classroom_polls (session_id);

-- table: classroom_qna_questions
CREATE TABLE classroom_qna_questions (
    id UUID NOT NULL,
    session_id UUID NOT NULL,
    asker_id UUID NOT NULL,
    asker_name VARCHAR(150) NOT NULL,
    question TEXT NOT NULL,
    upvotes INTEGER NOT NULL,
    is_answered BOOLEAN NOT NULL,
    answer_text TEXT,
    answered_by UUID,
    answered_by_name VARCHAR(150),
    is_hidden BOOLEAN NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(session_id) REFERENCES meeting_sessions (id) ON DELETE CASCADE
);

-- table: classroom_qna_questions
CREATE INDEX ix_classroom_qna_questions_created_at ON classroom_qna_questions (created_at);

-- table: classroom_qna_questions
CREATE INDEX ix_classroom_qna_questions_asker_id ON classroom_qna_questions (asker_id);

-- table: classroom_qna_questions
CREATE INDEX ix_classroom_qna_questions_session_id ON classroom_qna_questions (session_id);

-- table: classroom_whiteboard_snapshots
CREATE TABLE classroom_whiteboard_snapshots (
    id UUID NOT NULL,
    session_id UUID NOT NULL,
    page_number INTEGER NOT NULL,
    canvas_data JSON NOT NULL,
    updated_by UUID,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_session_whiteboard_page UNIQUE (session_id, page_number),
    FOREIGN KEY(session_id) REFERENCES meeting_sessions (id) ON DELETE CASCADE
);

-- table: classroom_whiteboard_snapshots
CREATE INDEX ix_classroom_whiteboard_snapshots_session_id ON classroom_whiteboard_snapshots (session_id);

-- table: classroom_poll_options
CREATE TABLE classroom_poll_options (
    id UUID NOT NULL,
    poll_id UUID NOT NULL,
    option_text VARCHAR(255) NOT NULL,
    is_correct BOOLEAN NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(poll_id) REFERENCES classroom_polls (id) ON DELETE CASCADE
);

-- table: classroom_poll_options
CREATE INDEX ix_classroom_poll_options_poll_id ON classroom_poll_options (poll_id);

-- table: classroom_poll_responses
CREATE TABLE classroom_poll_responses (
    id UUID NOT NULL,
    poll_id UUID NOT NULL,
    option_id UUID NOT NULL,
    user_id UUID NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_poll_user_response UNIQUE (poll_id, user_id),
    FOREIGN KEY(poll_id) REFERENCES classroom_polls (id) ON DELETE CASCADE,
    FOREIGN KEY(option_id) REFERENCES classroom_poll_options (id) ON DELETE CASCADE
);

-- table: classroom_poll_responses
CREATE INDEX ix_classroom_poll_responses_poll_id ON classroom_poll_responses (poll_id);

-- table: classroom_poll_responses
CREATE INDEX ix_classroom_poll_responses_user_id ON classroom_poll_responses (user_id);
