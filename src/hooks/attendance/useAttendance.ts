
import { useState, useEffect, useCallback } from 'react';
import { hrService } from '../../services/hrService';
import { Attendance, AppConfig } from '../../types';
import { useToast } from '../../context/ToastContext';
import { mergeCheckOutRemarks } from '../../utils/attendanceUtils';
import { getLocalDateYmd } from '../../../supabase/functions/_shared/localDateTime';

export const useAttendance = (user: any, onFinish?: () => void) => {
  const { showToast } = useToast();
  const [currentTime, setCurrentTime] = useState(new Date());
  const [activeRecord, setActiveRecord] = useState<Attendance | undefined>(undefined);
  const [appConfig, setAppConfig] = useState<AppConfig | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [status, setStatus] = useState<'idle' | 'loading' | 'success'>('idle');

  // Clock Timer
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const refreshData = useCallback(async () => {
    try {
      // Finish selfie uploads queued by older attendance records. New check-ins
      // no longer capture or upload attendance photos.
      hrService.retryPendingSelfies?.().catch(() => { /* handled inside */ });

      // Drain the core check-in sync queue (offline/5xx check-ins that
      // never created a record). See Others/CHECKIN_SYNC_QUEUE_RECORD.md.
      // Fire-and-forget — failures are reclassified + rescheduled inside.
      hrService.drainCheckInQueue?.().catch(() => { /* handled inside */ });

      const [reconciled, config] = await Promise.all([
        hrService.getActiveAttendanceWithReconciliation(user.id),
        hrService.getConfig(),
      ]);
      const today = getLocalDateYmd(new Date(), config?.timezone || 'UTC');

      const { active, closedPast } = reconciled;

      if (active && active.date !== today) {
        setActiveRecord(undefined);
      } else {
        setActiveRecord(active);
      }
      setAppConfig(config);

      // If the workday session manager just closed any past-date sessions
      // as a client-side fallback, surface a one-time, human-readable toast.
      if (closedPast.length > 0) {
        const dates = closedPast.map(s => s.date).join(', ');
        showToast(
          `We auto-closed your forgotten check-out from ${dates}. Please remember to check out at end of day.`,
          'info'
        );
      }
    } catch (e) {
      console.error('Data sync failed', e);
    }
  }, [user.id, showToast]);

  useEffect(() => {
    const init = async () => {
      setIsLoading(true);
      await refreshData();
      setIsLoading(false);
    };
    init();
  }, [refreshData]);

  const submitPunch = async (
    dutyType: 'OFFICE' | 'FACTORY',
    remarks: string,
    location: { lat: number; lng: number; address: string } | null
  ) => {
    if (!activeRecord && !location) {
      showToast('Location is required to check in. Please enable location access and retry.', 'warning');
      return;
    }

    setStatus('loading');
    try {
      const punchTime = new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });
      const today = getLocalDateYmd(new Date(), appConfig?.timezone || 'UTC');

      if (activeRecord && !activeRecord.checkOut) {
        // Clock Out
        await hrService.updateAttendance(activeRecord.id, {
          checkOut: punchTime,
          remarks: mergeCheckOutRemarks(activeRecord.remarks, remarks),
        });
      } else {
        await hrService.saveAttendance({
          id: '', 
          employeeId: user.id, 
          employeeName: user.name, 
          date: today,
          checkIn: punchTime, 
          status: 'PRESENT', 
          location: location ?? undefined,
          remarks: dutyType === 'FACTORY' ? `[FACTORY] ${remarks}` : remarks,
          dutyType: dutyType
        });
      }
      
      setStatus('success');
      await refreshData();
      
      // Auto-close after success
      setTimeout(() => {
        if (onFinish) onFinish();
      }, 1500);

    } catch (err) {
      console.error(err);
      setStatus('idle');
      showToast("Failed to submit attendance. Please try again.", "error");
    }
  };

  return {
    currentTime,
    activeRecord,
    appConfig,
    isLoading,
    status,
    submitPunch
  };
};
