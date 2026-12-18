CREATE TABLE users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    display_name text NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 64),
    has_custom_name boolean NOT NULL DEFAULT false,
    avatar_url text,
    avatar_path text CONSTRAINT users_avatar_path_check CHECK (avatar_path IS NULL OR
        (avatar_url IS NULL AND avatar_path ~ '^avatars/[0-9a-f-]{36}[.]jpg$')),
    notify_enabled boolean NOT NULL DEFAULT true,
    notify_invitations boolean NOT NULL DEFAULT true,
    notify_changes boolean NOT NULL DEFAULT true,
    notify_reminders boolean NOT NULL DEFAULT true,
    preferred_route_mode text NOT NULL DEFAULT 'driving'
        CHECK (preferred_route_mode IN ('walking','bicycling','transit','driving')),
    created_at timestamptz NOT NULL DEFAULT now(),
    oidc_issuer text,
    oidc_subject text,
    CHECK ((oidc_issuer IS NULL) = (oidc_subject IS NULL)),
    UNIQUE (oidc_issuer, oidc_subject)
);

CREATE TABLE login_challenges (
    state text PRIMARY KEY,
    provider text NOT NULL,
    verifier_hash bytea NOT NULL,
    nonce text NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE INDEX login_challenges_expiry ON login_challenges(expires_at);

CREATE TABLE browser_sessions (
    session_hash bytea PRIMARY KEY CHECK (octet_length(session_hash) = 32),
    user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    CHECK (last_seen_at >= created_at)
);
CREATE INDEX browser_sessions_expiry ON browser_sessions(expires_at);

CREATE TABLE access_tokens (
    token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    expires_at timestamptz NOT NULL,
    browser_hash bytea REFERENCES browser_sessions ON DELETE CASCADE
);
CREATE INDEX access_tokens_browser ON access_tokens(browser_hash) WHERE browser_hash IS NOT NULL;
CREATE INDEX access_tokens_user ON access_tokens(user_id);
CREATE INDEX access_tokens_expiry ON access_tokens(expires_at);

CREATE TABLE mcp_tokens (
    user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
    nonce text NOT NULL UNIQUE
);

CREATE TABLE friendships (
    user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    friend_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id,friend_id),
    CHECK (user_id <> friend_id)
);

CREATE TABLE plans (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    invite_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    meal_at timestamptz,
    meeting_at timestamptz,
    meeting_place jsonb,
    meeting_place_id uuid NOT NULL DEFAULT gen_random_uuid(),
    CHECK (meeting_at <= meal_at),
    CHECK (meeting_place IS NULL OR (
        jsonb_typeof(meeting_place) = 'object'
        AND jsonb_typeof(meeting_place->'placeName') = 'string'
        AND coalesce(length(trim(meeting_place->>'placeName')),0) BETWEEN 1 AND 160
    )),
    owner_id uuid NOT NULL REFERENCES users,
    title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 100),
    time_zone text NOT NULL DEFAULT 'Asia/Shanghai',
    status text NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft','discussing','confirmed','completed','cancelled','archived')),
    selected_option_id uuid,
    outcome text CHECK (outcome IN ('completed','cancelled')),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (CASE WHEN status = 'archived' THEN outcome IS NOT NULL
                WHEN status IN ('completed','cancelled') THEN outcome IS NOT DISTINCT FROM status
                ELSE outcome IS NULL END),
    CHECK (CASE
        WHEN status = 'draft' THEN selected_option_id IS NULL OR meal_at IS NULL
        WHEN status = 'discussing' THEN selected_option_id IS NULL
        WHEN status = 'confirmed' OR outcome = 'completed'
            THEN selected_option_id IS NOT NULL AND meal_at IS NOT NULL
        ELSE true END)
);
CREATE INDEX plans_owner ON plans(owner_id,updated_at DESC);

CREATE TABLE plan_members (
    plan_id uuid NOT NULL REFERENCES plans,
    user_id uuid NOT NULL REFERENCES users,
    inviter_id uuid,
    -- Only the accepted member without an inviter can satisfy the plan's owner FK.
    owner_plan_id uuid GENERATED ALWAYS AS (CASE WHEN inviter_id IS NULL THEN plan_id END) STORED UNIQUE,
    invite_method text CHECK (invite_method IN ('friend','link','qr')),
    response text NOT NULL DEFAULT 'invited' CHECK (response IN ('invited','accepted','declined')),
    invited_at timestamptz NOT NULL DEFAULT now(),
    responded_at timestamptz,
    PRIMARY KEY (plan_id,user_id),
    UNIQUE (owner_plan_id,user_id),
    FOREIGN KEY (plan_id,inviter_id) REFERENCES plan_members(plan_id,user_id),
    CHECK (inviter_id <> user_id),
    CHECK ((inviter_id IS NULL) = (invite_method IS NULL)),
    CHECK (response='accepted' OR invite_method IS NOT DISTINCT FROM 'friend'),
    CHECK ((response='invited') = (responded_at IS NULL))
);
CREATE INDEX member_plans ON plan_members(user_id,response,plan_id);
ALTER TABLE plans ADD CONSTRAINT plans_owner_member
    FOREIGN KEY (id,owner_id) REFERENCES plan_members(owner_plan_id,user_id)
    DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE plan_invite_tags (
    plan_id uuid NOT NULL,
    user_id uuid NOT NULL,
    method text NOT NULL CHECK (method IN ('link','qr')),
    tag uuid NOT NULL DEFAULT gen_random_uuid(),
    PRIMARY KEY (plan_id,user_id,method),
    UNIQUE (plan_id,tag),
    FOREIGN KEY (plan_id,user_id) REFERENCES plan_members(plan_id,user_id) ON DELETE CASCADE
);

CREATE TABLE plan_photos (
    has_previews boolean NOT NULL DEFAULT false,
    extension text NOT NULL DEFAULT 'jpg' CHECK (extension IN ('jpg','png','webp','gif','heic','heif','avif')),
    id uuid PRIMARY KEY,
    plan_id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (plan_id,user_id) REFERENCES plan_members(plan_id,user_id) ON DELETE CASCADE
);
CREATE INDEX plan_photos_recent ON plan_photos(plan_id,created_at DESC,id);

CREATE TABLE plan_travel_times (
    plan_id uuid NOT NULL,
    user_id uuid NOT NULL,
    mode text NOT NULL CHECK (mode IN ('walking','bicycling','transit','driving')),
    duration_seconds integer NOT NULL CHECK (duration_seconds >= 0),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (plan_id,user_id),
    FOREIGN KEY (plan_id,user_id) REFERENCES plan_members(plan_id,user_id) ON DELETE CASCADE
);

CREATE TABLE plan_options (
    plan_id uuid NOT NULL REFERENCES plans,
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    proposed_by uuid NOT NULL,
    place_name text NOT NULL CHECK (length(trim(place_name)) BETWEEN 1 AND 160),
    address text,
    place_provider text,
    external_id text,
    CHECK ((place_provider IS NULL) = (external_id IS NULL)),
    longitude numeric(9,6) CHECK (longitude BETWEEN -180 AND 180),
    latitude numeric(8,6) CHECK (latitude BETWEEN -90 AND 90),
    CHECK ((longitude IS NULL) = (latitude IS NULL)),
    FOREIGN KEY (plan_id,proposed_by) REFERENCES plan_members(plan_id,user_id),
    PRIMARY KEY (plan_id,id)
);
CREATE UNIQUE INDEX plan_options_reference ON plan_options(plan_id,place_provider,external_id)
    WHERE external_id IS NOT NULL;
ALTER TABLE plans ADD FOREIGN KEY (id,selected_option_id) REFERENCES plan_options(plan_id,id);

CREATE TABLE votes (
    plan_id uuid NOT NULL,
    option_id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (plan_id,option_id,user_id),
    FOREIGN KEY (plan_id,option_id) REFERENCES plan_options(plan_id,id),
    FOREIGN KEY (plan_id,user_id) REFERENCES plan_members(plan_id,user_id)
);

CREATE TABLE plan_events (
    plan_id uuid NOT NULL REFERENCES plans,
    version integer NOT NULL,
    actor_id uuid NOT NULL REFERENCES users,
    kind text NOT NULL CHECK (kind IN (
        'created','joined','invite','respond','vote','transition','propose','setSchedule','confirm'
    )),
    payload jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz,
    PRIMARY KEY (plan_id,version)
);
CREATE INDEX unpublished_events ON plan_events(created_at) WHERE published_at IS NULL;

CREATE TABLE notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users,
    plan_id uuid NOT NULL,
    event_version integer NOT NULL,
    kind text NOT NULL,
    due_at timestamptz NOT NULL,
    dispatched_at timestamptz,
    sent_at timestamptz,
    read_at timestamptz,
    cancelled_at timestamptz,
    FOREIGN KEY (plan_id,event_version) REFERENCES plan_events(plan_id,version),
    UNIQUE (user_id,plan_id,event_version,kind)
);
CREATE INDEX due_notifications ON notifications(due_at)
    WHERE dispatched_at IS NULL AND sent_at IS NULL AND cancelled_at IS NULL;

CREATE INDEX user_notifications ON notifications(user_id,due_at DESC);

CREATE TABLE devices (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    browser_hash bytea REFERENCES browser_sessions ON DELETE CASCADE,
    installation_id uuid NOT NULL,
    provider text NOT NULL CHECK (provider IN ('apns','apns-sandbox','fcm','huawei')),
    endpoint_hash bytea NOT NULL,
    endpoint_ciphertext bytea NOT NULL,
    start_ciphertext bytea,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (provider,installation_id),
    UNIQUE (provider,endpoint_hash)
);
CREATE INDEX user_devices ON devices(user_id);
CREATE INDEX session_devices ON devices(browser_hash);

CREATE TABLE live_activities (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    device_id uuid NOT NULL REFERENCES devices ON DELETE CASCADE,
    plan_id uuid NOT NULL REFERENCES plans ON DELETE CASCADE,
    phase text NOT NULL CHECK (phase IN ('scheduled','waiting','active')),
    token_ciphertext bytea,
    UNIQUE (device_id,plan_id)
);
CREATE INDEX plan_activities ON live_activities(plan_id);

CREATE TABLE push_deliveries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    device_id uuid NOT NULL REFERENCES devices ON DELETE CASCADE,
    notification_id uuid REFERENCES notifications ON DELETE CASCADE,
    activity_id uuid UNIQUE REFERENCES live_activities ON DELETE CASCADE,
    CHECK (num_nonnulls(notification_id,activity_id)=1),
    UNIQUE (notification_id,device_id),
    revision bigint NOT NULL DEFAULT 1,
    attempts integer NOT NULL DEFAULT 0,
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    lease_id uuid,
    lease_until timestamptz,
    result text CHECK (result IN ('sent','skipped','failed')),
    finished_at timestamptz
);
CREATE INDEX due_deliveries ON push_deliveries(next_attempt_at) WHERE finished_at IS NULL;
CREATE INDEX device_deliveries ON push_deliveries(device_id);
