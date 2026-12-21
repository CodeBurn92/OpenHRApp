import React, { useEffect, useState } from 'react';
import { getSupabaseSignedUrl } from '../services/supabase';

type AvatarImageProps = Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> & {
  src?: string;
  fallbackSrc?: string;
};

const AVATAR_STORAGE_MARKER = '/storage/v1/object/public/avatars/';

function getAvatarStoragePath(source: string): string | null {
  if (source.startsWith('data:') || source.startsWith('blob:')) return null;

  try {
    const url = new URL(source, window.location.origin);
    const storageOrigin = import.meta.env.VITE_SUPABASE_URL
      ? new URL(import.meta.env.VITE_SUPABASE_URL).origin
      : '';
    const markerIndex = url.pathname.indexOf(AVATAR_STORAGE_MARKER);

    if (markerIndex >= 0 && url.origin === storageOrigin) {
      return decodeURIComponent(url.pathname.slice(markerIndex + AVATAR_STORAGE_MARKER.length));
    }

    if (!/^[a-z][a-z\d+.-]*:/i.test(source) && !source.startsWith('/')) {
      return source;
    }
  } catch {
    return null;
  }

  return null;
}

const AvatarImage: React.FC<AvatarImageProps> = ({ src, fallbackSrc, onError, ...imageProps }) => {
  const [resolvedSrc, setResolvedSrc] = useState<string | undefined>(fallbackSrc);
  const [refreshCount, setRefreshCount] = useState(0);
  const [refreshedSource, setRefreshedSource] = useState<string | undefined>();

  useEffect(() => {
    let active = true;
    if (!src) {
      setResolvedSrc(fallbackSrc);
      return () => { active = false; };
    }

    const storagePath = getAvatarStoragePath(src);
    if (!storagePath) {
      setResolvedSrc(src);
      return () => { active = false; };
    }

    setResolvedSrc(undefined);
    void getSupabaseSignedUrl('avatars', storagePath, 60 * 60 * 24)
      .then(url => {
        if (active) setResolvedSrc(url || fallbackSrc);
      })
      .catch(error => {
        console.error('[AvatarImage] Could not resolve private profile image:', error);
        if (active) setResolvedSrc(fallbackSrc);
      });

    return () => { active = false; };
  }, [src, fallbackSrc, refreshCount]);

  const handleError: React.ReactEventHandler<HTMLImageElement> = event => {
    onError?.(event);
    if (src && getAvatarStoragePath(src) && refreshedSource !== src) {
      setRefreshedSource(src);
      setRefreshCount(count => count + 1);
      return;
    }
    setResolvedSrc(fallbackSrc);
  };

  return <img {...imageProps} src={resolvedSrc} onError={handleError} />;
};

export default AvatarImage;
