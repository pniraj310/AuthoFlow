import React, { useEffect, useMemo, useState } from 'react';
import { AuthService } from '../../services/authService';

// In-memory cache of authenticated avatar object URLs keyed by exact avatarUrl (including ?v= cache-buster).
// Ensures avatars load fast across Navbar/Sidebar/Profile/Admin tables without stale images after updates.
const avatarBlobUrlCache = new Map<string, string>();
const avatarInFlightCache = new Map<string, Promise<string>>();
const MAX_CACHED_AVATARS = 100;

function storeCachedAvatar(key: string, objectUrl: string): void {
  if (avatarBlobUrlCache.size >= MAX_CACHED_AVATARS) {
    const oldestKey = avatarBlobUrlCache.keys().next().value;
    if (oldestKey) {
      const oldestUrl = avatarBlobUrlCache.get(oldestKey);
      avatarBlobUrlCache.delete(oldestKey);
      if (oldestUrl) URL.revokeObjectURL(oldestUrl);
    }
  }
  avatarBlobUrlCache.set(key, objectUrl);
}

async function resolveProtectedAvatarUrl(avatarUrl: string): Promise<string> {
  const cached = avatarBlobUrlCache.get(avatarUrl);
  if (cached) return cached;

  const existingPromise = avatarInFlightCache.get(avatarUrl);
  if (existingPromise) return existingPromise;

  const promise = AuthService.fetchAvatarBlob(avatarUrl)
    .then(blob => {
      const objectUrl = URL.createObjectURL(blob);
      storeCachedAvatar(avatarUrl, objectUrl);
      return objectUrl;
    })
    .finally(() => {
      avatarInFlightCache.delete(avatarUrl);
    });

  avatarInFlightCache.set(avatarUrl, promise);
  return promise;
}

export function clearCachedAvatarUrl(avatarUrl?: string | null): void {
  if (!avatarUrl) return;
  const existing = avatarBlobUrlCache.get(avatarUrl);
  if (existing) {
    URL.revokeObjectURL(existing);
    avatarBlobUrlCache.delete(avatarUrl);
  }
}

export interface UserAvatarProps {
  avatarUrl?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  name?: string | null;
  className?: string;
  alt?: string;
}

function getInitials(firstName?: string | null, lastName?: string | null, name?: string | null): string {
  const f = (firstName || '').trim();
  const l = (lastName || '').trim();
  if (f || l) {
    return `${f.charAt(0)}${l.charAt(0)}`.toUpperCase() || 'U';
  }
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return 'U';
}

function isProtectedAvatarEndpoint(url: string): boolean {
  return url.startsWith('/api/profile/avatar/');
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  avatarUrl,
  firstName,
  lastName,
  name,
  className = 'w-9 h-9 rounded-full bg-gradient-to-br from-teal-600 to-teal-700 text-white text-xs font-bold flex items-center justify-center shrink-0 overflow-hidden',
  alt
}) => {
  const trimmedUrl = (avatarUrl || '').trim();
  const isProtected = useMemo(() => Boolean(trimmedUrl && isProtectedAvatarEndpoint(trimmedUrl)), [trimmedUrl]);
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() => {
    if (!trimmedUrl) return null;
    if (isProtected) return avatarBlobUrlCache.get(trimmedUrl) || null;
    return trimmedUrl;
  });
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let active = true;
    setHasError(false);

    if (!trimmedUrl) {
      setResolvedSrc(null);
      return () => {
        active = false;
      };
    }

    if (!isProtected) {
      setResolvedSrc(trimmedUrl);
      return () => {
        active = false;
      };
    }

    const cached = avatarBlobUrlCache.get(trimmedUrl);
    if (cached) {
      setResolvedSrc(cached);
      return () => {
        active = false;
      };
    }

    setResolvedSrc(null);
    resolveProtectedAvatarUrl(trimmedUrl)
      .then(objectUrl => {
        if (active) setResolvedSrc(objectUrl);
      })
      .catch(() => {
        if (active) {
          setResolvedSrc(null);
          setHasError(true);
        }
      });

    return () => {
      active = false;
    };
  }, [trimmedUrl, isProtected]);

  const initials = useMemo(() => getInitials(firstName, lastName, name), [firstName, lastName, name]);
  const computedAlt = alt || `${firstName || ''} ${lastName || ''}`.trim() || name || 'User avatar';

  return (
    <div className={className} aria-label={computedAlt}>
      {resolvedSrc && !hasError ? (
        <img
          src={resolvedSrc}
          alt={computedAlt}
          className="w-full h-full object-cover"
          referrerPolicy={isProtected ? undefined : 'no-referrer'}
          onError={() => {
            if (isProtected) clearCachedAvatarUrl(trimmedUrl);
            setHasError(true);
          }}
        />
      ) : (
        <span aria-hidden="true">{initials}</span>
      )}
    </div>
  );
};
