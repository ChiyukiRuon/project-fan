CREATE TABLE plan_photos (
    id uuid PRIMARY KEY,
    plan_id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (plan_id,user_id) REFERENCES plan_members(plan_id,user_id) ON DELETE CASCADE
);
CREATE INDEX plan_photos_recent ON plan_photos(plan_id,created_at DESC,id);
