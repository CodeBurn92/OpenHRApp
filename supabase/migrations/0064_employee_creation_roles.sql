-- Allow Create Employee Profile to assign application roles during login creation.
ALTER TABLE public.profile_login_link_tokens
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'EMPLOYEE';

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  link_token uuid;
  linked_profile_id uuid;
  linked_username text;
  linked_role text;
  metadata_token text;
BEGIN
  metadata_token := NEW.raw_user_meta_data->>'openhr_login_link_token';
  IF metadata_token IS NOT NULL THEN
    IF metadata_token !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'Invalid employee login link token';
    END IF;

    link_token := metadata_token::uuid;
    SELECT profile_id, username, role
      INTO linked_profile_id, linked_username, linked_role
    FROM public.profile_login_link_tokens
    WHERE token = link_token
      AND expires_at > now()
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Employee login link token is invalid or expired';
    END IF;

    DELETE FROM public.profile_login_link_tokens WHERE token = link_token;

    UPDATE public.profiles
    SET id = NEW.id,
        auth_user_id = NEW.id,
        username = linked_username,
        role = COALESCE(linked_role, 'EMPLOYEE')
    WHERE id = linked_profile_id
      AND auth_user_id IS NULL
      AND status = 'ACTIVE';

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Employee profile is not eligible for login access';
    END IF;
    RETURN NEW;
  END IF;

  INSERT INTO public.profiles (id, auth_user_id, name, email)
  VALUES (
    NEW.id,
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', NEW.email),
    CASE
      WHEN LOWER(NEW.email) NOT LIKE '%@users.openhrapp.invalid' THEN NEW.email
      ELSE NULL
    END
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
