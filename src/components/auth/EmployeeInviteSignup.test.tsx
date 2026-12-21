import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import EmployeeInviteSignup from './EmployeeInviteSignup';

const mocks = vi.hoisted(() => ({
  getSignupOrganizations: vi.fn(),
  createEmployeeSignup: vi.fn(),
  acceptEmployeeInvite: vi.fn(),
  loginByUsername: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../services/hrService', () => ({
  hrService: {
    getSignupOrganizations: mocks.getSignupOrganizations,
    createEmployeeSignup: mocks.createEmployeeSignup,
    acceptEmployeeInvite: mocks.acceptEmployeeInvite,
    loginByUsername: mocks.loginByUsername,
  },
}));

vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ showToast: mocks.showToast }),
}));

describe('EmployeeInviteSignup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSignupOrganizations.mockResolvedValue([
      { id: '550e8400-e29b-41d4-a716-446655440000', name: 'OpenHR', country: 'BD' },
    ]);
    mocks.createEmployeeSignup.mockResolvedValue({ success: true });
  });

  afterEach(cleanup);

  it('lets an employee request an account without an invitation and waits for approval', async () => {
    render(<EmployeeInviteSignup onBack={vi.fn()} onLoginSuccess={vi.fn()} />);

    await screen.findByRole('option', { name: 'OpenHR (BD)' });
    expect(screen.getByText(/Admin approval is required before you can sign in/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/invitation link or code/i)).toBeNull();

    fireEvent.change(screen.getByLabelText('Organization'), {
      target: { value: '550e8400-e29b-41d4-a716-446655440000' },
    });
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Alice Smith' } });
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'Alice.Smith' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'safe-password-123' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'safe-password-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Request account' }));

    expect(await screen.findByText('Waiting for approval')).toBeInTheDocument();
    expect(screen.getByText(/is with its Admin/)).toBeInTheDocument();
    expect(mocks.createEmployeeSignup).toHaveBeenCalledWith({
      organizationId: '550e8400-e29b-41d4-a716-446655440000',
      name: 'Alice Smith',
      username: 'alice.smith',
      password: 'safe-password-123',
    });
    expect(mocks.loginByUsername).not.toHaveBeenCalled();
  });

  it('keeps existing invite links optional and completes them without an organization code field', async () => {
    const onLoginSuccess = vi.fn();
    mocks.acceptEmployeeInvite.mockResolvedValue({ success: true });
    mocks.loginByUsername.mockResolvedValue({ user: { id: 'employee-id' } });

    render(
      <EmployeeInviteSignup
        inviteToken="existing-invite-token"
        onBack={vi.fn()}
        onLoginSuccess={onLoginSuccess}
      />,
    );

    expect(screen.queryByLabelText('Organization')).toBeNull();
    expect(screen.queryByLabelText(/invitation link or code/i)).toBeNull();
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Alice Smith' } });
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'alice.smith' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'safe-password-123' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'safe-password-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => expect(onLoginSuccess).toHaveBeenCalledWith({ id: 'employee-id' }));
    expect(mocks.acceptEmployeeInvite).toHaveBeenCalledWith({
      token: 'existing-invite-token',
      name: 'Alice Smith',
      username: 'alice.smith',
      password: 'safe-password-123',
    });
  });
});
