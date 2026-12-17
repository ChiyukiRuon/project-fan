ALTER TABLE users
    ADD COLUMN notify_enabled boolean NOT NULL DEFAULT true,
    ADD COLUMN notify_invitations boolean NOT NULL DEFAULT true,
    ADD COLUMN notify_changes boolean NOT NULL DEFAULT true,
    ADD COLUMN notify_reminders boolean NOT NULL DEFAULT true;
