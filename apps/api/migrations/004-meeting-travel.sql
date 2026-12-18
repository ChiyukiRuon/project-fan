BEGIN;

ALTER TABLE plans ADD COLUMN meeting_place_id uuid NOT NULL DEFAULT gen_random_uuid();

-- 旧行程均以餐厅为终点。没有保存出发地址，无法自动重算到集合地点的路程。
WITH cleared AS (
    DELETE FROM plan_travel_times t USING plans p
    WHERE t.plan_id = p.id AND p.meeting_place IS NOT NULL
    RETURNING t.plan_id
)
UPDATE push_deliveries j
SET revision = revision + 1, next_attempt_at = now(), attempts = 0
FROM live_activities a
WHERE a.id = j.activity_id AND a.plan_id IN (SELECT plan_id FROM cleared);

COMMIT;
