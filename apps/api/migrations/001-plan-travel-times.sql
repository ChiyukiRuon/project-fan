CREATE TABLE plan_travel_times (
    plan_id uuid NOT NULL,
    user_id uuid NOT NULL,
    mode text NOT NULL CHECK (mode IN ('walking','bicycling','transit','driving')),
    duration_seconds integer NOT NULL CHECK (duration_seconds >= 0),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (plan_id,user_id),
    FOREIGN KEY (plan_id,user_id) REFERENCES plan_members(plan_id,user_id) ON DELETE CASCADE
);
