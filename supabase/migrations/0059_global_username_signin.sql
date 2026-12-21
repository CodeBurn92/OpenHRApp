-- Make usernames globally unique so username/password sign-in needs no organization code.
DO $$
DECLARE
  invalid_count bigint;
  duplicate_count bigint;
  crypto_schema text;
BEGIN
  SELECT COUNT(*) INTO invalid_count
  FROM public.profiles
  WHERE username IS NOT NULL
    AND LOWER(BTRIM(username)) !~ '^[a-z0-9](?:[a-z0-9._-]{1,28}[a-z0-9])$';

  IF invalid_count > 0 THEN
    RAISE EXCEPTION 'Cannot enable global username sign-in: % usernames are invalid. Correct them before applying this migration.', invalid_count;
  END IF;

  SELECT COUNT(*) INTO duplicate_count
  FROM (
    SELECT LOWER(BTRIM(username))
    FROM public.profiles
    WHERE username IS NOT NULL
    GROUP BY LOWER(BTRIM(username))
    HAVING COUNT(*) > 1
  ) AS collisions;

  IF duplicate_count > 0 THEN
    RAISE EXCEPTION 'Cannot enable global username sign-in: % usernames are duplicated across organizations. Rename the duplicates before applying this migration.', duplicate_count;
  END IF;

  UPDATE public.profiles
  SET username = LOWER(BTRIM(username))
  WHERE username IS NOT NULL
    AND username IS DISTINCT FROM LOWER(BTRIM(username));

  DROP INDEX IF EXISTS public.idx_profiles_org_username;
  CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_global
    ON public.profiles (LOWER(username))
    WHERE username IS NOT NULL;

  SELECT namespace.nspname INTO crypto_schema
  FROM pg_extension extension
  JOIN pg_namespace namespace ON namespace.oid = extension.extnamespace
  WHERE extension.extname = 'pgcrypto';

  IF crypto_schema IS NULL THEN
    EXECUTE 'CREATE EXTENSION pgcrypto WITH SCHEMA public';
    crypto_schema := 'public';
  END IF;

  EXECUTE format($query$
    UPDATE auth.identities AS identity
    SET provider_id = 'u' || encode(%1$I.digest(convert_to(LOWER(BTRIM(profile.username)), 'UTF8'), 'sha256'), 'hex') || '@users.openhrapp.invalid',
        identity_data = jsonb_set(
          COALESCE(identity.identity_data, '{}'::jsonb),
          '{email}',
          to_jsonb('u' || encode(%1$I.digest(convert_to(LOWER(BTRIM(profile.username)), 'UTF8'), 'sha256'), 'hex') || '@users.openhrapp.invalid'),
          true
        ),
        updated_at = now()
    FROM public.profiles AS profile
    WHERE identity.user_id = profile.id
      AND identity.provider = 'email'
      AND profile.username IS NOT NULL
  $query$, crypto_schema);

  EXECUTE format($query$
    UPDATE auth.users AS auth_user
    SET email = 'u' || encode(%1$I.digest(convert_to(LOWER(BTRIM(profile.username)), 'UTF8'), 'sha256'), 'hex') || '@users.openhrapp.invalid',
        updated_at = now()
    FROM public.profiles AS profile
    WHERE auth_user.id = profile.id
      AND profile.username IS NOT NULL
  $query$, crypto_schema);
END;
$$;
