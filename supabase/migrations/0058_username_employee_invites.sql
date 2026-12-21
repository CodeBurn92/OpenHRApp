-- Organization-scoped usernames and one-time employee account invitations.

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS org_code text;

UPDATE public.organizations
SET org_code = UPPER(SUBSTRING(REPLACE(gen_random_uuid()::text, '-', ''), 1, 10))
WHERE org_code IS NULL;

ALTER TABLE public.organizations
  ALTER COLUMN org_code SET DEFAULT UPPER(SUBSTRING(REPLACE(gen_random_uuid()::text, '-', ''), 1, 10)),
  ALTER COLUMN org_code SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_organizations_org_code
  ON public.organizations (UPPER(org_code));

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS username text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_org_username
  ON public.profiles (organization_id, LOWER(username))
  WHERE username IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.employee_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  employee_data jsonb NOT NULL,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL,
  redeemed_at timestamptz,
  created timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employee_invites_org_expiry
  ON public.employee_invites (organization_id, expires_at);

ALTER TABLE public.employee_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.employee_invites FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.employee_invites TO service_role;

-- Internal Auth identities must not overwrite optional contact emails on profiles.
CREATE OR REPLACE FUNCTION public.sync_email_from_auth()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF LOWER(NEW.email) NOT LIKE '%@users.openhrapp.invalid' THEN
    UPDATE public.profiles SET email = NEW.email WHERE id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
