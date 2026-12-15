BEGIN;

ALTER TABLE notifications ADD COLUMN dispatched_at timestamptz;
DROP INDEX due_notifications;
CREATE INDEX due_notifications ON notifications(due_at)
    WHERE dispatched_at IS NULL AND sent_at IS NULL AND cancelled_at IS NULL;

-- The old placeholders have no provider, encryption format or session binding.
-- Refuse to convert unknown registrations silently.
LOCK TABLE devices IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
    IF EXISTS (SELECT FROM devices) THEN
        RAISE EXCEPTION 'Existing devices require explicit re-registration before migration';
    END IF;
END $$;
DROP TABLE live_activities;
DROP TABLE devices;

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
COMMIT;
