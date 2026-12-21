-- Notify active organization admins and HR when a staff member checks in.
-- The trigger covers both online check-ins and records replayed from the offline queue.

CREATE OR REPLACE FUNCTION public.notify_org_admins_on_attendance_check_in()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.check_in IS NULL OR NEW.status IS DISTINCT FROM 'PRESENT' THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.notifications (
    organization_id,
    user_id,
    type,
    title,
    message,
    is_read,
    priority,
    reference_id,
    reference_type,
    action_url,
    metadata
  )
  SELECT
    NEW.organization_id,
    recipient.id,
    'ATTENDANCE',
    COALESCE(NULLIF(BTRIM(NEW.employee_name), ''), 'Staff member') || ' checked in',
    'Attendance check-in recorded for ' || NEW.date::text || '.',
    false,
    'NORMAL',
    NEW.id::text,
    'ATTENDANCE',
    'attendance-logs',
    jsonb_build_object(
      'attendanceId', NEW.id,
      'employeeId', NEW.employee_id,
      'employeeName', NEW.employee_name,
      'date', NEW.date,
      'checkIn', NEW.check_in
    )
  FROM public.profiles AS recipient
  WHERE recipient.organization_id = NEW.organization_id
    AND recipient.role IN ('ADMIN', 'HR')
    AND recipient.status <> 'INACTIVE'
    AND recipient.id::text <> NEW.employee_id;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_org_admins_on_attendance_check_in() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_notify_org_admins_on_attendance_check_in ON public.attendance;
CREATE TRIGGER trg_notify_org_admins_on_attendance_check_in
  AFTER INSERT ON public.attendance
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_org_admins_on_attendance_check_in();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END;
$$;
