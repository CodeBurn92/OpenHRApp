DROP POLICY IF EXISTS "profiles_select" ON public.profiles;
CREATE POLICY "profiles_select" ON public.profiles FOR SELECT USING (
  public.is_super_admin()
  OR id = auth.uid()
  OR (
    organization_id = public.auth_org_id()
    AND (
      verified IS TRUE
      OR role IS DISTINCT FROM 'EMPLOYEE'
      OR public.auth_role() = 'ADMIN'
    )
  )
);

CREATE OR REPLACE FUNCTION public.prevent_hr_employee_signup_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_role text;
BEGIN
  IF auth.uid() IS NULL
     OR OLD.role IS DISTINCT FROM 'EMPLOYEE'
     OR OLD.verified IS DISTINCT FROM false
     OR NEW.verified IS DISTINCT FROM true THEN
    RETURN NEW;
  END IF;

  SELECT role INTO caller_role
  FROM public.profiles
  WHERE id = auth.uid();

  IF caller_role = 'HR' THEN
    RAISE EXCEPTION 'Only an organization Admin can approve employee account requests';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_restrict_hr_employee_signup_approval ON public.profiles;
CREATE TRIGGER trg_restrict_hr_employee_signup_approval
  BEFORE UPDATE OF verified ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_hr_employee_signup_approval();
