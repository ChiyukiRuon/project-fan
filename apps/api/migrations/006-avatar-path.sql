BEGIN;

ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_path text;

-- 旧版约束由 PostgreSQL 自动命名，仅替换检查完整 COS 对象键的那一条。
DO $$
DECLARE
    old_constraint name;
BEGIN
    SELECT conname INTO old_constraint FROM pg_constraint
    WHERE conrelid = 'users'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%avatar_path%^fan/avatar/%';
    IF old_constraint IS NOT NULL THEN
        EXECUTE format('ALTER TABLE users DROP CONSTRAINT %I', old_constraint);
    END IF;
END $$;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_avatar_path_check;
ALTER TABLE users ADD CONSTRAINT users_avatar_path_check CHECK (avatar_path IS NULL OR
    (avatar_url IS NULL AND avatar_path ~ '^avatars/[0-9a-f-]{36}[.]jpg$'));

COMMIT;
