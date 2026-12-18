import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CameraFeed } from '../components/attendance/CameraFeed';

const renderCameraFeed = (onTakePhoto: () => void) =>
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
      onTakePhoto={onTakePhoto}
    />
  );

describe('CameraFeed', () => {
  afterEach(cleanup);

  it('offers the native camera fallback after getUserMedia fails', () => {
    const onTakePhoto = vi.fn();
    renderCameraFeed(onTakePhoto);

    const button = screen.getByRole('button', { name: /tap to open camera/i });
    fireEvent.click(button);

    expect(onTakePhoto).toHaveBeenCalledOnce();
  });
});
