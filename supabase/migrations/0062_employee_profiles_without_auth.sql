-- Employee profiles are independent records; existing login identities remain linked.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS auth_user_id uuid;

UPDATE public.profiles
SET auth_user_id = id
WHERE auth_user_id IS NULL
  AND EXISTS (SELECT 1 FROM auth.users WHERE auth.users.id = profiles.id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_auth_user_id_fkey'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_auth_user_id_fkey
      FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_auth_user_id
  ON public.profiles (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

DO $$
DECLARE
  profile_id_attnum smallint;
  fk_name text;
BEGIN
  SELECT attnum INTO profile_id_attnum
  FROM pg_attribute
  WHERE attrelid = 'public.profiles'::regclass
    AND attname = 'id'
    AND NOT attisdropped;

  FOR fk_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND contype = 'f'
      AND confrelid = 'auth.users'::regclass
      AND conkey = ARRAY[profile_id_attnum]
  LOOP
    EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT %I', fk_name);
  END LOOP;
END;
$$;

ALTER TABLE public.profiles
  ALTER COLUMN id SET DEFAULT uuid_generate_v4();

COMMENT ON COLUMN public.profiles.auth_user_id IS
  'Auth identity for profiles with sign-in access; NULL for directory-only employee profiles.';

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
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

CREATE OR REPLACE FUNCTION public.require_login_employee_manager()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  manager_org_id uuid;
  manager_auth_user_id uuid;
  manager_status text;
BEGIN
  IF NEW.line_manager_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT organization_id, auth_user_id, status
    INTO manager_org_id, manager_auth_user_id, manager_status
  FROM public.profiles
  WHERE id = NEW.line_manager_id;

  IF NOT FOUND
     OR manager_auth_user_id IS NULL
     OR manager_org_id IS DISTINCT FROM NEW.organization_id
     OR manager_status = 'INACTIVE' THEN
    RAISE EXCEPTION 'Reports To must be an active employee with login access in this organization';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_require_login_employee_manager ON public.profiles;
CREATE TRIGGER trg_require_login_employee_manager
  BEFORE INSERT OR UPDATE OF line_manager_id, organization_id
  ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.require_login_employee_manager();

CREATE OR REPLACE FUNCTION public.require_login_team_leader()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.leader_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = NEW.leader_id
      AND organization_id = NEW.organization_id
      AND auth_user_id IS NOT NULL
      AND status IS DISTINCT FROM 'INACTIVE'
  ) THEN
    RAISE EXCEPTION 'Team lead must be an active employee with login access in this organization';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_require_login_team_leader ON public.teams;
CREATE TRIGGER trg_require_login_team_leader
  BEFORE INSERT OR UPDATE OF leader_id, organization_id
  ON public.teams
  FOR EACH ROW EXECUTE FUNCTION public.require_login_team_leader();

DROP TABLE IF EXISTS public.employee_invites;

NOTIFY pgrst, 'reload schema';
