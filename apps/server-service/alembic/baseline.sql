-- Frozen PostgreSQL DDL for revisions 0001 and 0002. Add future changes in new revisions.

-- table: users
CREATE TABLE users (
    id UUID NOT NULL,
    email VARCHAR(255) NOT NULL,
    name VARCHAR(255) NOT NULL,
    hashed_password VARCHAR(255),
    picture TEXT,
    avatar_file_id UUID,
    provider VARCHAR(50) NOT NULL,
    provider_id VARCHAR(255),
    signup_method VARCHAR(50) NOT NULL,
    last_login_method VARCHAR(50),
    is_active BOOLEAN NOT NULL,
    is_verified BOOLEAN NOT NULL,
    verification_token VARCHAR(255),
    verification_token_expires_at TIMESTAMP WITH TIME ZONE,
    reset_password_token VARCHAR(255),
    reset_password_token_expires_at TIMESTAMP WITH TIME ZONE,
    last_login TIMESTAMP WITH TIME ZONE,
    language VARCHAR(10) NOT NULL,
    theme VARCHAR(20) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id)
);

-- table: users
CREATE UNIQUE INDEX ix_users_email ON users (email);

-- table: users
CREATE INDEX ix_users_reset_password_token ON users (reset_password_token);

-- table: users
CREATE INDEX ix_users_verification_token ON users (verification_token);

-- table: permissions
CREATE TABLE permissions (
    id UUID NOT NULL,
    name VARCHAR(150) NOT NULL,
    code VARCHAR(150) NOT NULL,
    category VARCHAR(100) NOT NULL,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id)
);

-- table: permissions
CREATE INDEX ix_permissions_category ON permissions (category);

-- table: permissions
CREATE UNIQUE INDEX ix_permissions_code ON permissions (code);

-- table: course_tags
CREATE TABLE course_tags (
    id UUID NOT NULL,
    name VARCHAR(100) NOT NULL,
    PRIMARY KEY (id)
);

-- table: course_tags
CREATE UNIQUE INDEX ix_course_tags_name ON course_tags (name);

-- table: payments
CREATE TABLE payments (
    id UUID NOT NULL,
    provider VARCHAR(50) NOT NULL,
    provider_payment_id VARCHAR(255),
    provider_order_id VARCHAR(255),
    idempotency_key VARCHAR(255),
    amount NUMERIC(10, 2) NOT NULL,
    currency VARCHAR(10) NOT NULL,
    status VARCHAR(8) NOT NULL,
    payment_method VARCHAR(50) NOT NULL,
    metadata_json TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id)
);

-- table: payments
CREATE INDEX ix_payments_provider_payment_id ON payments (provider_payment_id);

-- table: payments
CREATE INDEX ix_payments_provider_order_id ON payments (provider_order_id);

-- table: payments
CREATE INDEX ix_payments_idempotency_key ON payments (idempotency_key);

-- table: platform_plans
CREATE TABLE platform_plans (
    id UUID NOT NULL,
    code VARCHAR(50) NOT NULL,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    monthly_price NUMERIC(10, 2) NOT NULL,
    yearly_price NUMERIC(10, 2) NOT NULL,
    transaction_fee_percent NUMERIC(5, 2) NOT NULL,
    is_active BOOLEAN NOT NULL,
    sort_order INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id)
);

-- table: platform_plans
CREATE UNIQUE INDEX ix_platform_plans_code ON platform_plans (code);

-- table: experiments
CREATE TABLE experiments (
    id UUID NOT NULL,
    key VARCHAR(100) NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    status VARCHAR(30) NOT NULL,
    traffic_percentage INTEGER NOT NULL,
    target_metric VARCHAR(100) NOT NULL,
    variants JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id)
);

-- table: experiments
CREATE UNIQUE INDEX ix_experiments_key ON experiments (key);

-- table: experiments
CREATE INDEX ix_experiments_status ON experiments (status);

-- table: user_auth_audits
CREATE TABLE user_auth_audits (
    id UUID NOT NULL,
    user_id UUID NOT NULL,
    event_type VARCHAR(50) NOT NULL,
    method VARCHAR(50) NOT NULL,
    ip_address VARCHAR(64),
    user_agent VARCHAR(512),
    status VARCHAR(20) NOT NULL,
    details JSON,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- table: user_auth_audits
CREATE INDEX ix_user_auth_audits_event_type ON user_auth_audits (event_type);

-- table: user_auth_audits
CREATE INDEX ix_user_auth_audits_user_id ON user_auth_audits (user_id);

-- table: refresh_tokens
CREATE TABLE refresh_tokens (
    id UUID NOT NULL,
    user_id UUID NOT NULL,
    token_hash VARCHAR(255) NOT NULL,
    device_name VARCHAR(255),
    device_ip VARCHAR(50),
    user_agent TEXT,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    revoked_at TIMESTAMP WITH TIME ZONE,
    PRIMARY KEY (id),
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- table: refresh_tokens
CREATE INDEX ix_refresh_tokens_user_id ON refresh_tokens (user_id);

-- table: refresh_tokens
CREATE UNIQUE INDEX ix_refresh_tokens_token_hash ON refresh_tokens (token_hash);

-- table: files
CREATE TABLE files (
    id UUID NOT NULL,
    original_name VARCHAR(255) NOT NULL,
    stored_name VARCHAR(255) NOT NULL,
    extension VARCHAR(50) NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    size BIGINT NOT NULL,
    storage_type VARCHAR(50) NOT NULL,
    path TEXT NOT NULL,
    folder TEXT NOT NULL,
    checksum VARCHAR(255),
    uploaded_by UUID NOT NULL,
    is_public BOOLEAN NOT NULL,
    is_deleted BOOLEAN NOT NULL,
    deleted_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(uploaded_by) REFERENCES users (id) ON DELETE CASCADE
);

-- table: files
CREATE UNIQUE INDEX ix_files_stored_name ON files (stored_name);

-- table: files
CREATE INDEX ix_files_uploaded_by ON files (uploaded_by);

-- table: file_folders
CREATE TABLE file_folders (
    id UUID NOT NULL,
    name VARCHAR(255) NOT NULL,
    parent_id UUID,
    created_by UUID NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(parent_id) REFERENCES file_folders (id) ON DELETE CASCADE,
    FOREIGN KEY(created_by) REFERENCES users (id) ON DELETE CASCADE
);

-- table: file_folders
CREATE INDEX ix_file_folders_created_by ON file_folders (created_by);

-- table: file_folders
CREATE INDEX ix_file_folders_parent_id ON file_folders (parent_id);

-- table: notifications
CREATE TABLE notifications (
    id UUID NOT NULL,
    user_id UUID NOT NULL,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    type VARCHAR(18) NOT NULL,
    link VARCHAR(500),
    is_read BOOLEAN NOT NULL,
    read_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- table: notifications
CREATE INDEX ix_notifications_user_id ON notifications (user_id);

-- table: notifications
CREATE INDEX ix_notifications_created_at ON notifications (created_at);

-- table: notifications
CREATE INDEX ix_notifications_is_read ON notifications (is_read);

-- table: plan_entitlements
CREATE TABLE plan_entitlements (
    id UUID NOT NULL,
    plan_id UUID NOT NULL,
    feature_key VARCHAR(100) NOT NULL,
    value_type VARCHAR(7) NOT NULL,
    numeric_quota NUMERIC(20, 2) NOT NULL,
    boolean_flag BOOLEAN NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(plan_id) REFERENCES platform_plans (id) ON DELETE CASCADE
);

-- table: plan_entitlements
CREATE UNIQUE INDEX idx_plan_entitlements_plan_feature ON plan_entitlements (plan_id, feature_key);

-- table: plan_entitlements
CREATE INDEX ix_plan_entitlements_feature_key ON plan_entitlements (feature_key);

-- table: plan_entitlements
CREATE INDEX ix_plan_entitlements_plan_id ON plan_entitlements (plan_id);

-- table: institutions
CREATE TABLE institutions (
    id UUID NOT NULL,
    owner_id UUID NOT NULL,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(255) NOT NULL,
    tagline VARCHAR(255),
    description TEXT,
    search_vector TSVECTOR,
    email VARCHAR(255),
    phone VARCHAR(30),
    website VARCHAR(255),
    logo_file_id UUID,
    banner_file_id UUID,
    favicon_file_id UUID,
    country VARCHAR(100),
    state VARCHAR(100),
    city VARCHAR(100),
    address TEXT,
    timezone VARCHAR(50) NOT NULL,
    language VARCHAR(50) NOT NULL,
    currency VARCHAR(10) NOT NULL,
    visibility VARCHAR(8) NOT NULL,
    status VARCHAR(9) NOT NULL,
    is_verified BOOLEAN NOT NULL,
    is_deleted BOOLEAN NOT NULL,
    deleted_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(owner_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY(logo_file_id) REFERENCES files (id) ON DELETE SET NULL,
    FOREIGN KEY(banner_file_id) REFERENCES files (id) ON DELETE SET NULL,
    FOREIGN KEY(favicon_file_id) REFERENCES files (id) ON DELETE SET NULL
);

-- table: institutions
CREATE INDEX ix_institutions_owner_id ON institutions (owner_id);

-- table: institutions
CREATE UNIQUE INDEX ix_institutions_slug ON institutions (slug);

-- table: institution_settings
CREATE TABLE institution_settings (
    id UUID NOT NULL,
    institution_id UUID NOT NULL,
    allow_comments BOOLEAN NOT NULL,
    allow_reviews BOOLEAN NOT NULL,
    allow_public_courses BOOLEAN NOT NULL,
    allow_memberships BOOLEAN NOT NULL,
    allow_certificates BOOLEAN NOT NULL,
    enable_ai BOOLEAN NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

-- table: institution_settings
CREATE UNIQUE INDEX ix_institution_settings_institution_id ON institution_settings (institution_id);

-- table: institution_social_links
CREATE TABLE institution_social_links (
    id UUID NOT NULL,
    institution_id UUID NOT NULL,
    platform VARCHAR(50) NOT NULL,
    url TEXT NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

-- table: institution_social_links
CREATE INDEX ix_institution_social_links_institution_id ON institution_social_links (institution_id);

-- table: institution_members
CREATE TABLE institution_members (
    id UUID NOT NULL,
    institution_id UUID NOT NULL,
    user_id UUID NOT NULL,
    role_id UUID,
    status VARCHAR(9) NOT NULL,
    joined_at TIMESTAMP WITH TIME ZONE,
    last_active_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE,
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- table: institution_members
CREATE INDEX ix_institution_members_user_id ON institution_members (user_id);

-- table: institution_members
CREATE INDEX ix_institution_members_institution_id ON institution_members (institution_id);

-- table: institution_invites
CREATE TABLE institution_invites (
    id UUID NOT NULL,
    institution_id UUID NOT NULL,
    email VARCHAR(255) NOT NULL,
    invited_by UUID NOT NULL,
    invite_token VARCHAR(255) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    status VARCHAR(9) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE,
    FOREIGN KEY(invited_by) REFERENCES users (id) ON DELETE CASCADE
);

-- table: institution_invites
CREATE UNIQUE INDEX ix_institution_invites_invite_token ON institution_invites (invite_token);

-- table: institution_invites
CREATE INDEX ix_institution_invites_institution_id ON institution_invites (institution_id);

-- table: institution_invites
CREATE INDEX ix_institution_invites_email ON institution_invites (email);

-- table: roles
CREATE TABLE roles (
    id UUID NOT NULL,
    institution_id UUID,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    is_system BOOLEAN NOT NULL,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE,
    FOREIGN KEY(created_by) REFERENCES users (id) ON DELETE SET NULL
);

-- table: roles
CREATE INDEX ix_roles_institution_id ON roles (institution_id);

-- table: course_categories
CREATE TABLE course_categories (
    id UUID NOT NULL,
    institution_id UUID,
    name VARCHAR(150) NOT NULL,
    slug VARCHAR(150) NOT NULL,
    description TEXT,
    icon_name VARCHAR(50),
    color_token VARCHAR(50),
    parent_id UUID,
    PRIMARY KEY (id),
    FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE,
    FOREIGN KEY(parent_id) REFERENCES course_categories (id) ON DELETE SET NULL
);

-- table: course_categories
CREATE INDEX ix_course_categories_institution_id ON course_categories (institution_id);

-- table: course_categories
CREATE INDEX ix_course_categories_slug ON course_categories (slug);

-- table: membership_plans
CREATE TABLE membership_plans (
    id UUID NOT NULL,
    institution_id UUID NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    price NUMERIC(10, 2) NOT NULL,
    billing_cycle VARCHAR(8) NOT NULL,
    is_active BOOLEAN NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

-- table: membership_plans
CREATE INDEX ix_membership_plans_institution_id ON membership_plans (institution_id);

-- table: coupons
CREATE TABLE coupons (
    id UUID NOT NULL,
    institution_id UUID NOT NULL,
    code VARCHAR(50) NOT NULL,
    discount_type VARCHAR(10) NOT NULL,
    discount_value NUMERIC(10, 2) NOT NULL,
    max_usage INTEGER NOT NULL,
    used_count INTEGER NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE,
    is_active BOOLEAN NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

-- table: coupons
CREATE UNIQUE INDEX ix_coupons_code ON coupons (code);

-- table: coupons
CREATE INDEX ix_coupons_institution_id ON coupons (institution_id);

-- table: coupons
COMMENT ON COLUMN coupons.max_usage IS '0 = unlimited';

-- table: institution_automations
CREATE TABLE institution_automations (
    id UUID NOT NULL,
    institution_id UUID NOT NULL,
    automation_id VARCHAR(100) NOT NULL,
    is_enabled BOOLEAN NOT NULL,
    autonomy_level VARCHAR(30) NOT NULL,
    config JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

-- table: institution_automations
CREATE INDEX ix_institution_automations_automation_id ON institution_automations (automation_id);

-- table: institution_automations
CREATE INDEX ix_institution_automations_institution_id ON institution_automations (institution_id);

-- table: automation_execution_logs
CREATE TABLE automation_execution_logs (
    id UUID NOT NULL,
    institution_id UUID NOT NULL,
    automation_id VARCHAR(100) NOT NULL,
    trigger_type VARCHAR(50) NOT NULL,
    status VARCHAR(30) NOT NULL,
    action_taken VARCHAR(255) NOT NULL,
    records_affected INTEGER NOT NULL,
    details JSONB NOT NULL,
    duration_ms INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

-- table: automation_execution_logs
CREATE INDEX ix_automation_execution_logs_automation_id ON automation_execution_logs (automation_id);

-- table: automation_execution_logs
CREATE INDEX ix_automation_execution_logs_created_at ON automation_execution_logs (created_at);

-- table: automation_execution_logs
CREATE INDEX ix_automation_execution_logs_institution_id ON automation_execution_logs (institution_id);

-- table: automation_execution_logs
CREATE INDEX ix_automation_execution_logs_status ON automation_execution_logs (status);

-- table: platform_subscriptions
CREATE TABLE platform_subscriptions (
    id UUID NOT NULL,
    institution_id UUID NOT NULL,
    plan_id UUID NOT NULL,
    status VARCHAR(9) NOT NULL,
    billing_cycle VARCHAR(20) NOT NULL,
    current_period_start TIMESTAMP WITH TIME ZONE NOT NULL,
    current_period_end TIMESTAMP WITH TIME ZONE,
    cancel_at_period_end BOOLEAN NOT NULL,
    cancelled_at TIMESTAMP WITH TIME ZONE,
    provider VARCHAR(50) NOT NULL,
    provider_subscription_id VARCHAR(255),
    provider_customer_id VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE,
    FOREIGN KEY(plan_id) REFERENCES platform_plans (id) ON DELETE RESTRICT
);

-- table: platform_subscriptions
CREATE INDEX ix_platform_subscriptions_provider_subscription_id ON platform_subscriptions (provider_subscription_id);

-- table: platform_subscriptions
CREATE INDEX ix_platform_subscriptions_provider_customer_id ON platform_subscriptions (provider_customer_id);

-- table: platform_subscriptions
CREATE UNIQUE INDEX ix_platform_subscriptions_institution_id ON platform_subscriptions (institution_id);

-- table: platform_subscriptions
CREATE INDEX ix_platform_subscriptions_plan_id ON platform_subscriptions (plan_id);

-- table: tenant_usage_ledger
CREATE TABLE tenant_usage_ledger (
    id UUID NOT NULL,
    institution_id UUID NOT NULL,
    metric_key VARCHAR(100) NOT NULL,
    quantity NUMERIC(20, 2) NOT NULL,
    billing_period VARCHAR(20) NOT NULL,
    idempotency_key VARCHAR(255),
    recorded_at TIMESTAMP WITH TIME ZONE NOT NULL,
    metadata_json TEXT,
    PRIMARY KEY (id),
    FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

-- table: tenant_usage_ledger
CREATE INDEX ix_tenant_usage_ledger_billing_period ON tenant_usage_ledger (billing_period);

-- table: tenant_usage_ledger
CREATE INDEX idx_usage_tenant_period_metric ON tenant_usage_ledger (institution_id, billing_period, metric_key);

-- table: tenant_usage_ledger
CREATE INDEX ix_tenant_usage_ledger_metric_key ON tenant_usage_ledger (metric_key);

-- table: tenant_usage_ledger
CREATE INDEX ix_tenant_usage_ledger_idempotency_key ON tenant_usage_ledger (idempotency_key);

-- table: tenant_usage_ledger
CREATE INDEX ix_tenant_usage_ledger_institution_id ON tenant_usage_ledger (institution_id);

-- table: analytics_events
CREATE TABLE analytics_events (
    id UUID NOT NULL,
    tenant_id UUID,
    user_id UUID,
    anonymous_id VARCHAR(100),
    session_id VARCHAR(100),
    event_name VARCHAR(100) NOT NULL,
    event_type VARCHAR(50) NOT NULL,
    properties JSONB NOT NULL,
    context JSONB NOT NULL,
    idempotency_key VARCHAR(128),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(tenant_id) REFERENCES institutions (id) ON DELETE SET NULL,
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL
);

-- table: analytics_events
CREATE INDEX ix_analytics_events_anon_time ON analytics_events (anonymous_id, created_at);

-- table: analytics_events
CREATE INDEX ix_analytics_events_anonymous_id ON analytics_events (anonymous_id);

-- table: analytics_events
CREATE UNIQUE INDEX ix_analytics_events_idempotency_key ON analytics_events (idempotency_key);

-- table: analytics_events
CREATE INDEX ix_analytics_events_session_id ON analytics_events (session_id);

-- table: analytics_events
CREATE INDEX ix_analytics_events_user_id ON analytics_events (user_id);

-- table: analytics_events
CREATE INDEX ix_analytics_events_event_name ON analytics_events (event_name);

-- table: analytics_events
CREATE INDEX ix_analytics_events_created_at ON analytics_events (created_at);

-- table: analytics_events
CREATE INDEX ix_analytics_events_tenant_event_time ON analytics_events (tenant_id, event_name, created_at);

-- table: analytics_events
CREATE INDEX ix_analytics_events_tenant_id ON analytics_events (tenant_id);

-- table: analytics_events
CREATE INDEX ix_analytics_events_user_time ON analytics_events (user_id, created_at);

-- table: experiment_exposures
CREATE TABLE experiment_exposures (
    id UUID NOT NULL,
    experiment_id UUID NOT NULL,
    user_id UUID,
    anonymous_id VARCHAR(100),
    tenant_id UUID,
    variant_id VARCHAR(50) NOT NULL,
    exposed_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(experiment_id) REFERENCES experiments (id) ON DELETE CASCADE,
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id) REFERENCES institutions (id) ON DELETE SET NULL
);

-- table: experiment_exposures
CREATE INDEX ix_experiment_exposures_exp_anon ON experiment_exposures (experiment_id, anonymous_id);

-- table: experiment_exposures
CREATE INDEX ix_experiment_exposures_user_id ON experiment_exposures (user_id);

-- table: experiment_exposures
CREATE INDEX ix_experiment_exposures_exposed_at ON experiment_exposures (exposed_at);

-- table: experiment_exposures
CREATE INDEX ix_experiment_exposures_experiment_id ON experiment_exposures (experiment_id);

-- table: experiment_exposures
CREATE INDEX ix_experiment_exposures_tenant_id ON experiment_exposures (tenant_id);

-- table: experiment_exposures
CREATE INDEX ix_experiment_exposures_exp_user ON experiment_exposures (experiment_id, user_id);

-- table: experiment_exposures
CREATE INDEX ix_experiment_exposures_anonymous_id ON experiment_exposures (anonymous_id);

-- table: institution_module_installations
CREATE TABLE institution_module_installations (
    id UUID NOT NULL,
    institution_id UUID NOT NULL,
    module_id VARCHAR(120) NOT NULL,
    version VARCHAR(40) NOT NULL,
    is_enabled BOOLEAN NOT NULL,
    enabled_at TIMESTAMP WITH TIME ZONE,
    settings_json JSON NOT NULL,
    installed_by UUID,
    updated_by UUID,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_tenant_module_installation UNIQUE (institution_id, module_id),
    FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE,
    FOREIGN KEY(installed_by) REFERENCES users (id) ON DELETE SET NULL,
    FOREIGN KEY(updated_by) REFERENCES users (id) ON DELETE SET NULL
);

-- table: institution_module_installations
CREATE INDEX idx_tenant_modules_enabled ON institution_module_installations (institution_id, is_enabled);

-- table: institution_module_installations
CREATE INDEX ix_institution_module_installations_institution_id ON institution_module_installations (institution_id);

-- table: role_permissions
CREATE TABLE role_permissions (
    role_id UUID NOT NULL,
    permission_id UUID NOT NULL,
    PRIMARY KEY (role_id, permission_id),
    FOREIGN KEY(role_id) REFERENCES roles (id) ON DELETE CASCADE,
    FOREIGN KEY(permission_id) REFERENCES permissions (id) ON DELETE CASCADE
);

-- table: member_roles
CREATE TABLE member_roles (
    member_id UUID NOT NULL,
    role_id UUID NOT NULL,
    PRIMARY KEY (member_id, role_id),
    FOREIGN KEY(member_id) REFERENCES institution_members (id) ON DELETE CASCADE,
    FOREIGN KEY(role_id) REFERENCES roles (id) ON DELETE CASCADE
);

-- table: courses
CREATE TABLE courses (
    id UUID NOT NULL,
    institution_id UUID NOT NULL,
    created_by UUID NOT NULL,
    title VARCHAR(255) NOT NULL,
    slug VARCHAR(255) NOT NULL,
    subtitle VARCHAR(255),
    description TEXT NOT NULL,
    search_vector TSVECTOR,
    avg_rating NUMERIC(3, 2),
    review_count INTEGER,
    thumbnail_file_id UUID,
    intro_video_file_id UUID,
    language VARCHAR(30) NOT NULL,
    level VARCHAR(12) NOT NULL,
    category_id UUID,
    visibility VARCHAR(8) NOT NULL,
    status VARCHAR(9) NOT NULL,
    access_type VARCHAR(11) NOT NULL,
    price NUMERIC(10, 2) NOT NULL,
    discount_price NUMERIC(10, 2),
    currency VARCHAR(10) NOT NULL,
    estimated_duration NUMERIC(10, 2) NOT NULL,
    certificate_enabled BOOLEAN NOT NULL,
    allow_reviews BOOLEAN NOT NULL,
    allow_download BOOLEAN NOT NULL,
    published_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    is_deleted BOOLEAN NOT NULL,
    deleted_at TIMESTAMP WITH TIME ZONE,
    PRIMARY KEY (id),
    CONSTRAINT uq_course_slug_per_institution UNIQUE (institution_id, slug),
    FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE,
    FOREIGN KEY(created_by) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY(thumbnail_file_id) REFERENCES files (id) ON DELETE SET NULL,
    FOREIGN KEY(intro_video_file_id) REFERENCES files (id) ON DELETE SET NULL,
    FOREIGN KEY(category_id) REFERENCES course_categories (id) ON DELETE SET NULL
);

-- table: courses
CREATE INDEX idx_courses_institution_status ON courses (institution_id, status);

-- table: courses
CREATE INDEX ix_courses_institution_id ON courses (institution_id);

-- table: courses
CREATE INDEX ix_courses_slug ON courses (slug);

-- table: subscriptions
CREATE TABLE subscriptions (
    id UUID NOT NULL,
    user_id UUID NOT NULL,
    plan_id UUID NOT NULL,
    status VARCHAR(9) NOT NULL,
    started_at TIMESTAMP WITH TIME ZONE NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE,
    cancelled_at TIMESTAMP WITH TIME ZONE,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY(plan_id) REFERENCES membership_plans (id) ON DELETE CASCADE
);

-- table: subscriptions
CREATE INDEX ix_subscriptions_user_id ON subscriptions (user_id);

-- table: subscriptions
CREATE INDEX ix_subscriptions_plan_id ON subscriptions (plan_id);

-- table: course_tag_map
CREATE TABLE course_tag_map (
    course_id UUID NOT NULL,
    tag_id UUID NOT NULL,
    PRIMARY KEY (course_id, tag_id),
    FOREIGN KEY(course_id) REFERENCES courses (id) ON DELETE CASCADE,
    FOREIGN KEY(tag_id) REFERENCES course_tags (id) ON DELETE CASCADE
);

-- table: course_modules
CREATE TABLE course_modules (
    id UUID NOT NULL,
    course_id UUID NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    position INTEGER NOT NULL,
    is_free BOOLEAN NOT NULL,
    is_published BOOLEAN NOT NULL,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(course_id) REFERENCES courses (id) ON DELETE CASCADE,
    FOREIGN KEY(created_by) REFERENCES users (id) ON DELETE SET NULL
);

-- table: course_modules
CREATE INDEX ix_course_modules_position ON course_modules (position);

-- table: course_modules
CREATE INDEX ix_course_modules_course_id ON course_modules (course_id);

-- table: enrollments
CREATE TABLE enrollments (
    id UUID NOT NULL,
    user_id UUID NOT NULL,
    course_id UUID NOT NULL,
    institution_id UUID NOT NULL,
    status VARCHAR(9) NOT NULL,
    access_type VARCHAR(13) NOT NULL,
    enrolled_at TIMESTAMP WITH TIME ZONE NOT NULL,
    completed_at TIMESTAMP WITH TIME ZONE,
    expires_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_user_course_enrollment UNIQUE (user_id, course_id),
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY(course_id) REFERENCES courses (id) ON DELETE CASCADE,
    FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

-- table: enrollments
CREATE INDEX ix_enrollments_user_id ON enrollments (user_id);

-- table: enrollments
CREATE INDEX ix_enrollments_course_id ON enrollments (course_id);

-- table: enrollments
CREATE INDEX idx_enrollments_user_status ON enrollments (user_id, status);

-- table: enrollments
CREATE INDEX ix_enrollments_institution_id ON enrollments (institution_id);

-- table: membership_plan_courses
CREATE TABLE membership_plan_courses (
    plan_id UUID NOT NULL,
    course_id UUID NOT NULL,
    PRIMARY KEY (plan_id, course_id),
    FOREIGN KEY(plan_id) REFERENCES membership_plans (id) ON DELETE CASCADE,
    FOREIGN KEY(course_id) REFERENCES courses (id) ON DELETE CASCADE
);

-- table: course_purchases
CREATE TABLE course_purchases (
    id UUID NOT NULL,
    user_id UUID NOT NULL,
    course_id UUID NOT NULL,
    payment_id UUID,
    amount NUMERIC(10, 2) NOT NULL,
    currency VARCHAR(10) NOT NULL,
    status VARCHAR(8) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY(course_id) REFERENCES courses (id) ON DELETE CASCADE,
    FOREIGN KEY(payment_id) REFERENCES payments (id) ON DELETE SET NULL
);

-- table: course_purchases
CREATE INDEX ix_course_purchases_user_id ON course_purchases (user_id);

-- table: course_purchases
CREATE INDEX idx_course_purchases_user_course ON course_purchases (user_id, course_id);

-- table: course_purchases
CREATE INDEX ix_course_purchases_course_id ON course_purchases (course_id);

-- table: course_reviews
CREATE TABLE course_reviews (
    id UUID NOT NULL,
    course_id UUID NOT NULL,
    user_id UUID NOT NULL,
    rating INTEGER NOT NULL,
    title VARCHAR(255),
    comment TEXT NOT NULL,
    is_approved BOOLEAN NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_course_user_review UNIQUE (course_id, user_id),
    FOREIGN KEY(course_id) REFERENCES courses (id) ON DELETE CASCADE,
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- table: course_reviews
CREATE INDEX ix_course_reviews_course_id ON course_reviews (course_id);

-- table: course_reviews
CREATE INDEX ix_course_reviews_user_id ON course_reviews (user_id);

-- table: certificates
CREATE TABLE certificates (
    id UUID NOT NULL,
    certificate_number VARCHAR(100) NOT NULL,
    user_id UUID NOT NULL,
    course_id UUID NOT NULL,
    institution_id UUID NOT NULL,
    recipient_name VARCHAR(255) NOT NULL,
    course_title VARCHAR(255) NOT NULL,
    issued_at TIMESTAMP WITH TIME ZONE NOT NULL,
    pdf_file_id UUID,
    verification_url VARCHAR(500) NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY(course_id) REFERENCES courses (id) ON DELETE CASCADE,
    FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE,
    FOREIGN KEY(pdf_file_id) REFERENCES files (id) ON DELETE SET NULL
);

-- table: certificates
CREATE UNIQUE INDEX ix_certificates_certificate_number ON certificates (certificate_number);

-- table: certificates
CREATE INDEX ix_certificates_user_id ON certificates (user_id);

-- table: certificates
CREATE INDEX ix_certificates_course_id ON certificates (course_id);

-- table: certificates
CREATE INDEX ix_certificates_institution_id ON certificates (institution_id);

-- table: community_channels
CREATE TABLE community_channels (
    id UUID NOT NULL,
    institution_id UUID,
    course_id UUID,
    title VARCHAR(100) NOT NULL,
    slug VARCHAR(100) NOT NULL,
    description TEXT,
    type VARCHAR(50) NOT NULL,
    category VARCHAR(50) NOT NULL,
    access_level VARCHAR(50) NOT NULL,
    is_public BOOLEAN NOT NULL,
    is_free_accessible BOOLEAN NOT NULL,
    is_voice BOOLEAN NOT NULL,
    banner_color VARCHAR(50),
    channel_lead_id UUID,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE,
    FOREIGN KEY(course_id) REFERENCES courses (id) ON DELETE SET NULL,
    FOREIGN KEY(channel_lead_id) REFERENCES users (id) ON DELETE SET NULL
);

-- table: community_channels
CREATE INDEX ix_community_channels_institution_id ON community_channels (institution_id);

-- table: community_channels
CREATE INDEX ix_community_channels_slug ON community_channels (slug);

-- table: community_channels
CREATE INDEX ix_community_channels_course_id ON community_channels (course_id);

-- table: lessons
CREATE TABLE lessons (
    id UUID NOT NULL,
    module_id UUID NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    lesson_type VARCHAR(10) NOT NULL,
    duration INTEGER NOT NULL,
    position INTEGER NOT NULL,
    visibility VARCHAR(10) NOT NULL,
    status VARCHAR(9) NOT NULL,
    scheduled_at TIMESTAMP WITH TIME ZONE,
    is_preview BOOLEAN NOT NULL,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(module_id) REFERENCES course_modules (id) ON DELETE CASCADE,
    FOREIGN KEY(created_by) REFERENCES users (id) ON DELETE SET NULL
);

-- table: lessons
CREATE INDEX ix_lessons_position ON lessons (position);

-- table: lessons
CREATE INDEX idx_lessons_module_status ON lessons (module_id, status);

-- table: lessons
CREATE INDEX ix_lessons_module_id ON lessons (module_id);

-- table: community_channel_members
CREATE TABLE community_channel_members (
    id UUID NOT NULL,
    channel_id UUID NOT NULL,
    user_id UUID NOT NULL,
    role VARCHAR(50) NOT NULL,
    is_muted BOOLEAN NOT NULL,
    last_read_at TIMESTAMP WITH TIME ZONE,
    joined_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_channel_user UNIQUE (channel_id, user_id),
    FOREIGN KEY(channel_id) REFERENCES community_channels (id) ON DELETE CASCADE,
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- table: community_channel_members
CREATE INDEX ix_community_channel_members_user_id ON community_channel_members (user_id);

-- table: community_channel_members
CREATE INDEX ix_community_channel_members_channel_id ON community_channel_members (channel_id);

-- table: community_messages
CREATE TABLE community_messages (
    id UUID NOT NULL,
    channel_id UUID NOT NULL,
    sender_id UUID,
    sender_role VARCHAR(50) NOT NULL,
    content TEXT NOT NULL,
    content_type VARCHAR(50) NOT NULL,
    language VARCHAR(50),
    reply_to_id UUID,
    is_pinned BOOLEAN NOT NULL,
    is_deleted BOOLEAN NOT NULL,
    attachments JSON,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(channel_id) REFERENCES community_channels (id) ON DELETE CASCADE,
    FOREIGN KEY(sender_id) REFERENCES users (id) ON DELETE SET NULL,
    FOREIGN KEY(reply_to_id) REFERENCES community_messages (id) ON DELETE SET NULL
);

-- table: community_messages
CREATE INDEX idx_community_messages_channel_created ON community_messages (channel_id, created_at);

-- table: community_messages
CREATE INDEX ix_community_messages_created_at ON community_messages (created_at);

-- table: community_messages
CREATE INDEX ix_community_messages_channel_id ON community_messages (channel_id);

-- table: community_messages
CREATE INDEX ix_community_messages_sender_id ON community_messages (sender_id);

-- table: community_rules
CREATE TABLE community_rules (
    id UUID NOT NULL,
    channel_id UUID NOT NULL,
    title VARCHAR(150) NOT NULL,
    description TEXT,
    position INTEGER NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(channel_id) REFERENCES community_channels (id) ON DELETE CASCADE
);

-- table: community_rules
CREATE INDEX ix_community_rules_channel_id ON community_rules (channel_id);

-- table: lesson_contents
CREATE TABLE lesson_contents (
    id UUID NOT NULL,
    lesson_id UUID NOT NULL,
    file_id UUID,
    external_url TEXT,
    text_content TEXT,
    content_type VARCHAR(5) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(lesson_id) REFERENCES lessons (id) ON DELETE CASCADE,
    FOREIGN KEY(file_id) REFERENCES files (id) ON DELETE SET NULL
);

-- table: lesson_contents
CREATE UNIQUE INDEX ix_lesson_contents_lesson_id ON lesson_contents (lesson_id);

-- table: lesson_resources
CREATE TABLE lesson_resources (
    id UUID NOT NULL,
    lesson_id UUID NOT NULL,
    file_id UUID NOT NULL,
    title VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(lesson_id) REFERENCES lessons (id) ON DELETE CASCADE,
    FOREIGN KEY(file_id) REFERENCES files (id) ON DELETE CASCADE
);

-- table: lesson_resources
CREATE INDEX ix_lesson_resources_lesson_id ON lesson_resources (lesson_id);

-- table: lesson_progress
CREATE TABLE lesson_progress (
    id UUID NOT NULL,
    user_id UUID NOT NULL,
    lesson_id UUID NOT NULL,
    status VARCHAR(11) NOT NULL,
    watch_time INTEGER NOT NULL,
    progress_percentage INTEGER NOT NULL,
    last_position INTEGER NOT NULL,
    started_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_user_lesson_progress UNIQUE (user_id, lesson_id),
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY(lesson_id) REFERENCES lessons (id) ON DELETE CASCADE
);

-- table: lesson_progress
CREATE INDEX ix_lesson_progress_user_id ON lesson_progress (user_id);

-- table: lesson_progress
CREATE INDEX ix_lesson_progress_lesson_id ON lesson_progress (lesson_id);

-- table: course_progress
CREATE TABLE course_progress (
    id UUID NOT NULL,
    user_id UUID NOT NULL,
    course_id UUID NOT NULL,
    completed_lessons INTEGER NOT NULL,
    total_lessons INTEGER NOT NULL,
    progress_percentage FLOAT NOT NULL,
    last_lesson_id UUID,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_user_course_progress UNIQUE (user_id, course_id),
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY(course_id) REFERENCES courses (id) ON DELETE CASCADE,
    FOREIGN KEY(last_lesson_id) REFERENCES lessons (id) ON DELETE SET NULL
);

-- table: course_progress
CREATE INDEX ix_course_progress_user_id ON course_progress (user_id);

-- table: course_progress
CREATE INDEX ix_course_progress_course_id ON course_progress (course_id);

-- table: lesson_bookmarks
CREATE TABLE lesson_bookmarks (
    id UUID NOT NULL,
    user_id UUID NOT NULL,
    lesson_id UUID NOT NULL,
    timestamp_seconds INTEGER NOT NULL,
    note VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY(lesson_id) REFERENCES lessons (id) ON DELETE CASCADE
);

-- table: lesson_bookmarks
CREATE INDEX ix_lesson_bookmarks_user_id ON lesson_bookmarks (user_id);

-- table: lesson_bookmarks
CREATE INDEX ix_lesson_bookmarks_lesson_id ON lesson_bookmarks (lesson_id);

-- table: quizzes
CREATE TABLE quizzes (
    id UUID NOT NULL,
    lesson_id UUID NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    passing_marks INTEGER NOT NULL,
    total_marks INTEGER NOT NULL,
    time_limit INTEGER NOT NULL,
    attempt_limit INTEGER NOT NULL,
    shuffle_questions BOOLEAN NOT NULL,
    show_result BOOLEAN NOT NULL,
    status VARCHAR(9) NOT NULL,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(lesson_id) REFERENCES lessons (id) ON DELETE CASCADE,
    FOREIGN KEY(created_by) REFERENCES users (id) ON DELETE SET NULL
);

-- table: quizzes
CREATE INDEX ix_quizzes_lesson_id ON quizzes (lesson_id);

-- table: quizzes
COMMENT ON COLUMN quizzes.time_limit IS 'In minutes';

-- table: quizzes
COMMENT ON COLUMN quizzes.attempt_limit IS '0 = unlimited';

-- table: assignments
CREATE TABLE assignments (
    id UUID NOT NULL,
    lesson_id UUID NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    assessment_type VARCHAR(22) NOT NULL,
    rubric_guidelines TEXT,
    reference_solution TEXT,
    total_marks INTEGER NOT NULL,
    due_date TIMESTAMP WITH TIME ZONE NOT NULL,
    allow_late_submission BOOLEAN NOT NULL,
    status VARCHAR(9) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(lesson_id) REFERENCES lessons (id) ON DELETE CASCADE
);

-- table: assignments
CREATE INDEX ix_assignments_lesson_id ON assignments (lesson_id);

-- table: discussions
CREATE TABLE discussions (
    id UUID NOT NULL,
    course_id UUID NOT NULL,
    lesson_id UUID NOT NULL,
    user_id UUID NOT NULL,
    parent_id UUID,
    content TEXT NOT NULL,
    is_resolved BOOLEAN NOT NULL,
    upvotes INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(course_id) REFERENCES courses (id) ON DELETE CASCADE,
    FOREIGN KEY(lesson_id) REFERENCES lessons (id) ON DELETE CASCADE,
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY(parent_id) REFERENCES discussions (id) ON DELETE CASCADE
);

-- table: discussions
CREATE INDEX ix_discussions_parent_id ON discussions (parent_id);

-- table: discussions
CREATE INDEX ix_discussions_course_id ON discussions (course_id);

-- table: discussions
CREATE INDEX ix_discussions_user_id ON discussions (user_id);

-- table: discussions
CREATE INDEX ix_discussions_lesson_id ON discussions (lesson_id);

-- table: community_reactions
CREATE TABLE community_reactions (
    id UUID NOT NULL,
    message_id UUID NOT NULL,
    user_id UUID NOT NULL,
    emoji VARCHAR(16) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_message_user_emoji UNIQUE (message_id, user_id, emoji),
    FOREIGN KEY(message_id) REFERENCES community_messages (id) ON DELETE CASCADE,
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- table: community_reactions
CREATE INDEX ix_community_reactions_user_id ON community_reactions (user_id);

-- table: community_reactions
CREATE INDEX ix_community_reactions_message_id ON community_reactions (message_id);

-- table: quiz_questions
CREATE TABLE quiz_questions (
    id UUID NOT NULL,
    quiz_id UUID NOT NULL,
    question TEXT NOT NULL,
    question_type VARCHAR(12) NOT NULL,
    marks INTEGER NOT NULL,
    position INTEGER NOT NULL,
    explanation TEXT,
    PRIMARY KEY (id),
    FOREIGN KEY(quiz_id) REFERENCES quizzes (id) ON DELETE CASCADE
);

-- table: quiz_questions
CREATE INDEX ix_quiz_questions_position ON quiz_questions (position);

-- table: quiz_questions
CREATE INDEX ix_quiz_questions_quiz_id ON quiz_questions (quiz_id);

-- table: quiz_attempts
CREATE TABLE quiz_attempts (
    id UUID NOT NULL,
    quiz_id UUID NOT NULL,
    user_id UUID NOT NULL,
    score INTEGER NOT NULL,
    total_marks INTEGER NOT NULL,
    percentage FLOAT NOT NULL,
    status VARCHAR(9) NOT NULL,
    started_at TIMESTAMP WITH TIME ZONE NOT NULL,
    submitted_at TIMESTAMP WITH TIME ZONE,
    PRIMARY KEY (id),
    FOREIGN KEY(quiz_id) REFERENCES quizzes (id) ON DELETE CASCADE,
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- table: quiz_attempts
CREATE INDEX ix_quiz_attempts_user_id ON quiz_attempts (user_id);

-- table: quiz_attempts
CREATE INDEX idx_quiz_attempts_user_quiz ON quiz_attempts (user_id, quiz_id);

-- table: quiz_attempts
CREATE INDEX ix_quiz_attempts_quiz_id ON quiz_attempts (quiz_id);

-- table: assignment_submissions
CREATE TABLE assignment_submissions (
    id UUID NOT NULL,
    assignment_id UUID NOT NULL,
    student_id UUID NOT NULL,
    file_id UUID,
    remarks TEXT,
    marks INTEGER,
    feedback TEXT,
    status VARCHAR(12) NOT NULL,
    submitted_at TIMESTAMP WITH TIME ZONE NOT NULL,
    graded_at TIMESTAMP WITH TIME ZONE,
    PRIMARY KEY (id),
    FOREIGN KEY(assignment_id) REFERENCES assignments (id) ON DELETE CASCADE,
    FOREIGN KEY(student_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY(file_id) REFERENCES files (id) ON DELETE SET NULL
);

-- table: assignment_submissions
CREATE INDEX ix_assignment_submissions_assignment_id ON assignment_submissions (assignment_id);

-- table: assignment_submissions
CREATE INDEX ix_assignment_submissions_student_id ON assignment_submissions (student_id);

-- table: quiz_options
CREATE TABLE quiz_options (
    id UUID NOT NULL,
    question_id UUID NOT NULL,
    option_text TEXT NOT NULL,
    is_correct BOOLEAN NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(question_id) REFERENCES quiz_questions (id) ON DELETE CASCADE
);

-- table: quiz_options
CREATE INDEX ix_quiz_options_question_id ON quiz_options (question_id);

-- table: quiz_answers
CREATE TABLE quiz_answers (
    id UUID NOT NULL,
    attempt_id UUID NOT NULL,
    question_id UUID NOT NULL,
    selected_option_id UUID,
    text_answer TEXT,
    marks_awarded INTEGER NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(attempt_id) REFERENCES quiz_attempts (id) ON DELETE CASCADE,
    FOREIGN KEY(question_id) REFERENCES quiz_questions (id) ON DELETE CASCADE,
    FOREIGN KEY(selected_option_id) REFERENCES quiz_options (id) ON DELETE SET NULL
);

-- table: quiz_answers
CREATE INDEX ix_quiz_answers_question_id ON quiz_answers (question_id);

-- table: quiz_answers
CREATE INDEX ix_quiz_answers_attempt_id ON quiz_answers (attempt_id);

-- table: users
ALTER TABLE users ADD FOREIGN KEY(avatar_file_id) REFERENCES files (id) ON DELETE SET NULL;
