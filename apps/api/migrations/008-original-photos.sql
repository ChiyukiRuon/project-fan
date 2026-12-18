ALTER TABLE plan_photos ADD COLUMN extension text NOT NULL DEFAULT 'jpg' CHECK (extension IN ('jpg','png','webp','gif','heic','heif','avif'));
