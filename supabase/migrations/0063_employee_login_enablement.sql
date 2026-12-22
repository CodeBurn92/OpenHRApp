-- Allow a directory-only employee profile to become a login-backed profile.
-- Existing session code requires profiles.id to match auth.users.id, so the profile
-- is re-keyed when the Auth identity is created.

ALTER TABLE public.announcements
  DROP CONSTRAINT IF EXISTS announcements_author_id_fkey;
ALTER TABLE public.announcements
  ADD CONSTRAINT announcements_author_id_fkey
  FOREIGN KEY (author_id) REFERENCES public.profiles(id)
  ON UPDATE CASCADE ON DELETE SET NULL;

ALTER TABLE public.blog_posts
  DROP CONSTRAINT IF EXISTS blog_posts_author_id_fkey;
ALTER TABLE public.blog_posts
  ADD CONSTRAINT blog_posts_author_id_fkey
  FOREIGN KEY (author_id) REFERENCES public.profiles(id)
  ON UPDATE CASCADE ON DELETE SET NULL;

ALTER TABLE public.notifications
  DROP CONSTRAINT IF EXISTS notifications_user_id_fkey;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES public.profiles(id)
  ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_line_manager_id_fkey;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_line_manager_id_fkey
  FOREIGN KEY (line_manager_id) REFERENCES public.profiles(id)
  ON UPDATE CASCADE ON DELETE SET NULL;

ALTER TABLE public.teams
  DROP CONSTRAINT IF EXISTS teams_leader_id_fkey;
ALTER TABLE public.teams
  ADD CONSTRAINT teams_leader_id_fkey
  FOREIGN KEY (leader_id) REFERENCES public.profiles(id)
  ON UPDATE CASCADE ON DELETE SET NULL;

ALTER TABLE public.upgrade_requests
  DROP CONSTRAINT IF EXISTS upgrade_requests_processed_by_fkey;
ALTER TABLE public.upgrade_requests
  ADD CONSTRAINT upgrade_requests_processed_by_fkey
  FOREIGN KEY (processed_by) REFERENCES public.profiles(id)
  ON UPDATE CASCADE ON DELETE SET NULL;

CREATE TABLE public.profile_login_link_tokens (
  token uuid PRIMARY KEY,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON UPDATE CASCADE ON DELETE CASCADE,
  username text NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '10 minutes')
);

CREATE INDEX idx_profile_login_link_tokens_expires_at
  ON public.profile_login_link_tokens (expires_at);

ALTER TABLE public.profile_login_link_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_login_link_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.profile_login_link_tokens TO service_role;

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
  metadata_token text;
BEGIN
  metadata_token := NEW.raw_user_meta_data->>'openhr_login_link_token';
  IF metadata_token IS NOT NULL THEN
    IF metadata_token !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'Invalid employee login link token';
    END IF;

    link_token := metadata_token::uuid;
    SELECT profile_id, username
      INTO linked_profile_id, linked_username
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
        username = linked_username
    WHERE id = linked_profile_id
      AND auth_user_id IS NULL
      AND role = 'EMPLOYEE'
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
