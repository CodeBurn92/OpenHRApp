import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import Attendance from '../pages/Attendance';

const submitPunch = vi.fn();
const detectLocation = vi.fn();
let geo: { location: any; isLocating: boolean; error: string | null };
let attendance: { activeRecord: any; appConfig: any };

vi.mock('../hooks/attendance/useAttendance', () => ({
  useAttendance: () => ({
    currentTime: new Date(),
    isLoading: false,
    status: 'idle',
    submitPunch,
    ...attendance,
  }),
}));
vi.mock('../hooks/attendance/useGeoLocation', () => ({
  useGeoLocation: () => ({ ...geo, detectLocation }),
}));
vi.mock('../context/SubscriptionContext', () => ({
  useSubscription: () => ({ canPerformAction: () => true, subscription: { status: 'ACTIVE' } }),
}));
vi.mock('../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../components/ads/AdBanner', () => ({ AdFrame: () => null }));
vi.mock('../components/attendance/AttendanceHeader', () => ({ AttendanceHeader: () => null }));
vi.mock('../components/attendance/LocationDisplay', () => ({
  LocationDisplay: ({ location, error }: { location: { address: string } | null; error: string | null }) => (
    <div>{location?.address || error || 'Detecting location'}</div>
  ),
}));

const punchButton = (name: RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('location-only attendance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    geo = { location: null, isLocating: false, error: null };
    attendance = { activeRecord: undefined, appConfig: { allowCheckInWithoutLocation: true } };
  });
  afterEach(cleanup);

  it('requires and saves location for check-in without camera capture', async () => {
    const location = { lat: 23.8, lng: 90.4, address: 'Head Office' };
    geo = { location, isLocating: false, error: null };
    render(<Attendance user={{ id: 'E1', name: 'Employee' }} />);

    expect(await screen.findByText('Head Office')).toBeTruthy();
    expect(detectLocation).toHaveBeenCalledWith(true);
    expect(screen.queryByText(/face ready|camera/i)).toBeNull();

    fireEvent.click(punchButton(/^check in$/i));
    await waitFor(() => expect(submitPunch).toHaveBeenCalledWith('OFFICE', '', location));
  });

  it('blocks check-in when location is unavailable, even if the old bypass setting is enabled', () => {
    geo = { location: null, isLocating: false, error: 'Location permission denied.' };
    render(<Attendance user={{ id: 'E1', name: 'Employee' }} />);

    expect(screen.getByText('Location permission denied.')).toBeTruthy();
    expect(punchButton(/^check in$/i).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: /check in without location/i })).toBeNull();
    expect(submitPunch).not.toHaveBeenCalled();
  });

  it('keeps check-out independent of location and camera', async () => {
    attendance.activeRecord = { id: 'A1', employeeId: 'E1', date: '2026-11-09', status: 'PRESENT' };
    render(<Attendance user={{ id: 'E1', name: 'Employee' }} />);

    expect(detectLocation).not.toHaveBeenCalled();
    const checkOut = punchButton(/^check out$/i);
    expect(checkOut.disabled).toBe(false);
    fireEvent.click(checkOut);
    await waitFor(() => expect(submitPunch).toHaveBeenCalledWith('OFFICE', '', null));
  });
});
