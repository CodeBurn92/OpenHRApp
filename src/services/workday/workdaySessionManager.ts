/**
 * Workday Session Manager — client-side attendance session lifecycle.
 *
 * FROZEN MODULE — see Others/CLAUDE.md "Frozen Modules — Change-Control".
 *
 * Responsibilities:
 *   - Given an employee id, fetch their open sessions.
 *   - Close any session from a previous organization-local date at midnight
 *     on the next local date as a client-side fallback.
 *   - Return the current day's active session only.
 *
 * Why client-side fallback:
 *   The server cron (cron-auto-close-sessions) is authoritative. If it
 *   runs, this module finds nothing to close and is a no-op. If the cron is
 *   not deployed or has been disabled (which has happened historically), the
 *   client-side fallback ensures a forgotten check-out is still closed the
 *   next time the employee opens the app — instead of showing as "active"
 *   for days.
 *
 * Design invariants (do not break):
 *   - NEVER mutate today's session from here. Same-day max-time close is
 *     owned by the server cron, and client-side closure would race it.
 *   - Only close sessions older than the current organization-local date.
 *   - Always append a distinct remark so audit trails can distinguish a
 *     client fallback from a server cron close or a manual user close.
 */

import { Attendance } from '../../types';
import { supabase, isSupabaseConfigured } from '../supabase';
import { apiClient } from '../api.client';
import { organizationService } from '../organization.service';
import { ReconcileResult } from './workdaySessionManager.types';
import { getLocalDateYmd, getPastSessionCheckoutAtMidnight } from '../../../supabase/functions/_shared/localDateTime';

const CLIENT_CLOSE_REMARK = ' [System: Auto-closed — no check-out recorded]';

/** Internal mapper — kept local on purpose so this module owns its contract. */
function mapAttendance(r: any): Attendance {
  return {
    id: r.id.toString().trim(),
    employeeId: r.employee_id ? r.employee_id.toString().trim() : '',
    employeeName: r.employee_name,
    date: r.date,
    checkIn: r.check_in,
    checkOut: r.check_out || '',
    status: (r.status === 'LATE' ? 'PRESENT' : r.status) as any,
    location: {
      lat: Number(r.latitude) || 0,
      lng: Number(r.longitude) || 0,
      address: r.location || 'Unknown',
    },
    // selfie stores the storage path; signed URLs resolved by the caller
    // (private bucket — same convention as attendance.service.ts).
    selfie: r.selfie || undefined,
    remarks: r.remarks || '',
    dutyType: r.duty_type as any,
    organizationId: r.organization_id,
  };
}

async function resolveOrganizationTimezone(): Promise<string> {
  try {
    const config = await organizationService.getConfig();
    const timeZone = config?.timezone || 'UTC';
    getLocalDateYmd(new Date(), timeZone);
    return timeZone;
  } catch (error: any) {
    console.error(
      '[WorkdaySessionManager] Failed to resolve organization timezone; using UTC:',
      error?.message || error,
    );
    return 'UTC';
  }
}

export const workdaySessionManager = {
  /**
   * Return today's active session and close any past-date open sessions.
   * This is the public API the attendance service delegates to.
   */
  async reconcileOpenSessions(employeeId: string): Promise<ReconcileResult> {
    const empty: ReconcileResult = { active: undefined, closedPast: [] };
    if (!isSupabaseConfigured()) return empty;

    const timeZone = await resolveOrganizationTimezone();
    const today = getLocalDateYmd(new Date(), timeZone);

    let openRecords: any[];
    try {
      const { data, error } = await supabase
        .from('attendance')
        .select('*')
        .eq('employee_id', employeeId.trim())
        .is('check_out', null)
        .limit(50);
      if (error) throw error;
      openRecords = data ?? [];
    } catch (e: any) {
      console.error('[WorkdaySessionManager] Failed to fetch open sessions:', e?.message || e);
      return empty;
    }

    let active: Attendance | undefined;
    const closedPast: Attendance[] = [];

    for (const rec of openRecords) {
      const date = rec.date as string;
      if (date === today) {
        // Today's open session → return as active, never close here.
        active = mapAttendance(rec);
        continue;
      }
      if (date > today) {
        // Future-dated open record (unexpected). Leave it alone and log.
        console.warn('[WorkdaySessionManager] Future-dated open session ignored:', rec.id);
        continue;
      }

      // Past-date open session → close at midnight in the organization's timezone.
      try {
        const closeIso = getPastSessionCheckoutAtMidnight(date, today, timeZone);
        if (!closeIso) continue;
        const existingRemarks = (rec.remarks as string) || '';
        const { data: updated, error: closeErr } = await supabase
          .from('attendance')
          .update({ check_out: closeIso, remarks: existingRemarks + CLIENT_CLOSE_REMARK })
          .eq('id', rec.id)
          .select()
          .single();
        if (closeErr) throw closeErr;
        closedPast.push(mapAttendance(updated));
        console.log(
          `[WorkdaySessionManager] Client-closed past session ${rec.id} (date: ${date}, timezone: ${timeZone})`
        );
      } catch (e: any) {
        // Do not abort on one failure — continue reconciling the rest.
        console.error(
          `[WorkdaySessionManager] Failed to close past session ${rec.id}:`,
          e?.message || e
        );
      }
    }

    if (closedPast.length > 0) {
      // Invalidate any consumer caches and notify subscribers so the UI
      // refreshes lists/dashboards.
      apiClient.notify();
    }

    // Resolve signed URLs for any selfies on the records we are returning.
    // selfies bucket is private — public URLs would return 403.
    const toSign: Attendance[] = [];
    if (active?.selfie) toSign.push(active);
    for (const r of closedPast) if (r.selfie) toSign.push(r);
    if (toSign.length > 0) {
      try {
        const paths = toSign.map(r => r.selfie as string);
        const { data: signed } = await supabase.storage
          .from('selfies')
          .createSignedUrls(paths, 3600);
        if (signed) {
          const urlMap = new Map(signed.map(s => [s.path, s.signedUrl]));
          toSign.forEach(r => {
            if (r.selfie) r.selfie = urlMap.get(r.selfie) ?? r.selfie;
          });
        }
      } catch (e: any) {
        console.warn('[WorkdaySessionManager] Selfie sign failed:', e?.message || e);
      }
    }

    return { active, closedPast };
  },
};
