-- The API must authorize the profile before claiming a key, including retries.
CREATE TABLE api_idempotency (
    profile_id TEXT NOT NULL REFERENCES business_profiles(id) ON DELETE RESTRICT,
    operation TEXT NOT NULL CHECK (btrim(operation) <> '' AND octet_length(operation) <= 128),
    idempotency_key TEXT NOT NULL CHECK (btrim(idempotency_key) <> '' AND octet_length(idempotency_key) <= 256),
    request_fingerprint BYTEA NOT NULL CHECK (octet_length(request_fingerprint) = 32),
    response_status INTEGER CHECK (response_status BETWEEN 200 AND 299),
    response_body JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (profile_id, operation, idempotency_key),
    CHECK ((response_status IS NULL) = (response_body IS NULL))
);

-- A claim cannot survive a commit without its result.
CREATE FUNCTION check_api_completion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (
        SELECT FROM api_idempotency
        WHERE profile_id = NEW.profile_id AND operation = NEW.operation
          AND idempotency_key = NEW.idempotency_key AND response_status IS NULL
    ) THEN
        RAISE EXCEPTION 'INCOMPLETE_REQUEST';
    END IF;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER api_completion
AFTER INSERT OR UPDATE ON api_idempotency DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION check_api_completion();

-- Zero rows means the caller owns this write. A concurrent INSERT waits on the PK.
CREATE FUNCTION claim_api_request(
    p_profile TEXT, p_operation TEXT, p_key TEXT, p_target TEXT, p_payload JSONB
) RETURNS TABLE (response_status INTEGER, response_body JSONB) LANGUAGE plpgsql AS $$
DECLARE
    fingerprint BYTEA;
    prior api_idempotency%ROWTYPE;
BEGIN
    IF p_target IS NULL OR btrim(p_target) = '' OR p_payload IS NULL THEN
        RAISE EXCEPTION 'INVALID_REQUEST';
    END IF;
    fingerprint := sha256(convert_to(jsonb_build_array(p_target, p_payload)::text, 'UTF8'));
    INSERT INTO api_idempotency (profile_id, operation, idempotency_key, request_fingerprint)
    VALUES (p_profile, p_operation, p_key, fingerprint)
    ON CONFLICT (profile_id, operation, idempotency_key) DO NOTHING;
    IF FOUND THEN RETURN; END IF;

    SELECT * INTO STRICT prior FROM api_idempotency
    WHERE profile_id = p_profile AND operation = p_operation AND idempotency_key = p_key;
    IF prior.request_fingerprint <> fingerprint OR prior.response_status IS NULL THEN
        RAISE EXCEPTION 'DUPLICATE_REQUEST' USING ERRCODE = 'P0409';
    END IF;
    RETURN QUERY SELECT prior.response_status, prior.response_body;
END;
$$;

CREATE FUNCTION complete_api_request(
    p_profile TEXT, p_operation TEXT, p_key TEXT, p_status INTEGER, p_result JSONB
) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    UPDATE api_idempotency SET response_status = p_status, response_body = p_result
    WHERE profile_id = p_profile AND operation = p_operation AND idempotency_key = p_key
      AND response_status IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'INCOMPLETE_REQUEST'; END IF;
END;
$$;
