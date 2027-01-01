-- Keep the internal owner key and all existing credentials. Only an explicit
-- provisioning flow may bind a verified Clerk subject to a legacy user.
ALTER TABLE users
    ADD COLUMN clerk_user_id TEXT COLLATE "C",
    ALTER COLUMN password_hash DROP NOT NULL,
    ADD CONSTRAINT users_clerk_user_id_unique UNIQUE (clerk_user_id),
    ADD CONSTRAINT users_clerk_subject_valid CHECK (
        clerk_user_id IS NULL OR (
            starts_with(clerk_user_id, 'user_')
            AND octet_length(clerk_user_id) BETWEEN 6 AND 128
            AND clerk_user_id !~ '[[:space:][:cntrl:]]'
        )
    ),
    ADD CONSTRAINT users_identity_required CHECK (
        password_hash IS NOT NULL OR clerk_user_id IS NOT NULL
    );

COMMENT ON COLUMN users.clerk_user_id IS
    'Verified Clerk JWT subject. Bind explicitly, never by comparing email addresses.';
