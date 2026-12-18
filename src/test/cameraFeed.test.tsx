import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CameraFeed } from '../components/attendance/CameraFeed';

const renderCameraFeed = () =>
  render(
    <CameraFeed
      videoRef={{ current: null }}
      stream={null}
      error="Camera permission denied."
      facingMode="user"
      isMobile={true}
      isTorchOn={false}
      toggleTorch={vi.fn()}
      toggleCamera={vi.fn()}
      showSuccess={false}
    />
  );

describe('CameraFeed', () => {
  afterEach(cleanup);

  it('shows an in-page camera error without offering a native file picker', () => {
    renderCameraFeed();

    expect(screen.getByText(/camera permission denied/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /open camera/i })).toBeNull();
  });
});
