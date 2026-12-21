
import React, { useState, useEffect, useRef } from 'react';
import { Loader2, AlertTriangle } from 'lucide-react';

// Hooks
import { useGeoLocation } from '../hooks/attendance/useGeoLocation';
import { useAttendance } from '../hooks/attendance/useAttendance';
import { useSubscription } from '../context/SubscriptionContext';
import { useToast } from '../context/ToastContext';

// UI Components
import { AttendanceHeader } from '../components/attendance/AttendanceHeader';
import { LocationDisplay } from '../components/attendance/LocationDisplay';
import { AttendanceActions } from '../components/attendance/AttendanceActions';

interface AttendanceProps {
  user: any;
  autoStart?: 'OFFICE' | 'FACTORY' | 'FINISH';
  onFinish?: () => void;
}

const Attendance: React.FC<AttendanceProps> = ({ user, autoStart, onFinish }) => {
  const { showToast } = useToast();

  // 1. Logic Hooks
  const {
    currentTime, activeRecord, appConfig, isLoading, status, submitPunch
  } = useAttendance(user, onFinish);

  const {
    location, isLocating, error: locationError, detectLocation
  } = useGeoLocation();

  // Subscription check for write access
  const { canPerformAction, subscription } = useSubscription();
  const canPunch = canPerformAction('write');

  // 2. Local UI State
  const [remarks, setRemarks] = useState('');
  const [dutyType, setDutyType] = useState<'OFFICE' | 'FACTORY'>('OFFICE');
  const locationRequested = useRef(false);

  // Check-out does not save a location. Check-in always requires GPS.
  const isCheckOut = !!activeRecord && !activeRecord.checkOut;
  const locationReady = isCheckOut || !!location;
  const factoryInputMissing = dutyType === 'FACTORY' && !remarks.trim();

  // 3. Request location once when check-in data is ready.
  useEffect(() => {
    if (isLoading || isCheckOut || locationRequested.current) return;
    locationRequested.current = true;
    void detectLocation(true);
  }, [isLoading, isCheckOut, detectLocation]);

  // Update duty type when autoStart or activeRecord changes.
  useEffect(() => {
    if (autoStart === 'FACTORY') setDutyType('FACTORY');
    else if (activeRecord?.dutyType) setDutyType(activeRecord.dutyType);
  }, [autoStart, activeRecord?.dutyType]);

  // 4. Handlers
  const handlePunchSubmit = async () => {
    if (!canPunch) {
      if (subscription?.status === 'EXPIRED') {
        showToast('Your trial has expired. Please upgrade to continue punching attendance.', 'warning');
      } else if (subscription?.status === 'SUSPENDED') {
        showToast('Your account is suspended. Please contact support.', 'error');
      }
      return;
    }

    if (factoryInputMissing) {
      showToast("Mandatory: Please mention the Factory Name and details in remarks.", 'warning');
      return;
    }

    if (status !== 'idle' || !locationReady) return;

    await submitPunch(dutyType, remarks, isCheckOut ? null : location);
  };

  const handleBack = () => {
    if (onFinish) onFinish();
  };

  if (isLoading) return <div className="h-screen flex items-center justify-center bg-white"><Loader2 className="animate-spin text-blue-600" size={48} /></div>;

  return (
    <div className="fixed inset-0 bg-[#fcfdfe] z-[9999] flex flex-col animate-in slide-in-from-bottom-6 duration-500 overflow-hidden">

      <AttendanceHeader
        currentTime={currentTime}
        onBack={handleBack}
      />

      <div className="flex-1 flex flex-col items-center justify-center px-6 min-h-0">
        {!isCheckOut ? (
          <LocationDisplay
            location={location}
            isLocating={isLocating}
            error={locationError}
            onRetry={() => detectLocation(true)}
          />
        ) : (
          <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
            <p className="text-sm font-semibold text-slate-700">Ready to check out</p>
            <p className="mt-1 text-xs text-slate-500">Location is only collected at check-in.</p>
          </div>
        )}
      </div>

      {/* Subscription Warning Banner */}
      {!canPunch && (
        <div className="px-4 py-3 bg-red-50 border-t border-red-200 flex items-center gap-2 text-red-700">
          <AlertTriangle className="w-5 h-5" />
          <span className="text-sm font-medium">
            {subscription?.status === 'EXPIRED'
              ? 'Your trial has expired. Attendance punching is disabled.'
              : 'Your account is suspended. Please contact support.'}
          </span>
        </div>
      )}

      <AttendanceActions
        dutyType={dutyType}
        dutyLabel={dutyType === 'FACTORY' ? (appConfig?.dutyLabel2 || 'Factory') : (appConfig?.dutyLabel1 || 'Office')}
        remarks={remarks}
        setRemarks={setRemarks}
        onSubmit={handlePunchSubmit}
        status={status}
        activeRecord={activeRecord}
        isDisabled={!canPunch || !locationReady || (!isCheckOut && isLocating) || status !== 'idle' || factoryInputMissing}
      />
    </div>
  );
};

export default Attendance;
