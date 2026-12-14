'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { fetchLearnerNotifications } from '@/lib/api';
import { handleUnauthorizedResponse } from '@/lib/auth-client';
import { useLocale } from '@/lib/i18n/use-locale';

export interface NotificationPrefs {
  realtimeEnabled: boolean;
  soundEnabled: boolean;
  toastEnabled: boolean;
}

const PREFS_STORAGE_KEY = 'lets-learn:notification-prefs';
const DEFAULT_PREFS: NotificationPrefs = {
  realtimeEnabled: true,
  soundEnabled: true,
  toastEnabled: true,
};

function readStoredPrefs(storageKey: string | null): NotificationPrefs {
  if (typeof window === 'undefined' || !storageKey) return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    return {
      realtimeEnabled:
        typeof parsed.realtimeEnabled === 'boolean' ? parsed.realtimeEnabled : true,
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      toastEnabled:
        typeof parsed.toastEnabled === 'boolean' ? parsed.toastEnabled : true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

/** Synthesizes a soft two-tone notification chime via Web Audio API (no external audio file needed). */
export function playNotificationChime() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [
      { freq: 880, start: 0, duration: 0.14 },
      { freq: 1174.66, start: 0.11, duration: 0.22 },
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.start);
      gain.gain.setValueAtTime(0.001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.14, now + note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + note.start + note.duration,
      );
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.duration + 0.02);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 600);
  } catch {
    // Ignore autoplay restriction errors before first user gesture.
  }
}

interface NotificationRealtimeContextValue {
  unreadCount: number;
  lastEventAt: number;
  prefs: NotificationPrefs;
  setUnreadCount: (count: number) => void;
  updatePrefs: (patch: Partial<NotificationPrefs>) => void;
  refreshUnreadCount: () => Promise<void>;
  playTestSound: () => void;
}

const NotificationRealtimeContext =
  createContext<NotificationRealtimeContextValue>({
    unreadCount: 0,
    lastEventAt: 0,
    prefs: DEFAULT_PREFS,
    setUnreadCount: () => undefined,
    updatePrefs: () => undefined,
    refreshUnreadCount: async () => undefined,
    playTestSound: () => undefined,
  });

export function useNotificationRealtime() {
  return useContext(NotificationRealtimeContext);
}

export function NotificationRealtimeProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { data: session, status } = useSession();
  const { t } = useLocale();
  const n = t.learningCenter.notifications;

  const userId = session?.user?.id ?? null;
  const accessToken = session?.accessToken;
  const storageKey =
    status === 'authenticated' && userId
      ? `${PREFS_STORAGE_KEY}:${userId}`
      : null;

  const [prefs, setPrefs] = useState<NotificationPrefs>(DEFAULT_PREFS);
  const [unreadCount, setUnreadCount] = useState(0);
  const [lastEventAt, setLastEventAt] = useState(0);

  const prefsRef = useRef(prefs);
  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);

  const toastLabelsRef = useRef({ title: n.newToastTitle, viewNow: n.viewNow });
  useEffect(() => {
    toastLabelsRef.current = { title: n.newToastTitle, viewNow: n.viewNow };
  }, [n.newToastTitle, n.viewNow]);

  useEffect(() => {
    const sync = (event?: StorageEvent) => {
      if (event && event.key !== null && event.key !== storageKey) return;
      setPrefs(readStoredPrefs(storageKey));
    };
    const init = window.setTimeout(() => sync(), 0);
    window.addEventListener('storage', sync);
    return () => {
      window.clearTimeout(init);
      window.removeEventListener('storage', sync);
    };
  }, [storageKey]);

  const updatePrefs = useCallback(
    (patch: Partial<NotificationPrefs>) => {
      setPrefs((prev) => {
        const next = { ...prev, ...patch };
        if (storageKey) {
          try {
            window.localStorage.setItem(storageKey, JSON.stringify(next));
          } catch {
            // ignore storage quota errors
          }
        }
        return next;
      });
    },
    [storageKey],
  );

  const refreshUnreadCount = useCallback(async () => {
    if (status !== 'authenticated' || !userId || !accessToken) return;
    try {
      const res = await fetchLearnerNotifications({ page: 1, pageSize: 1 });
      setUnreadCount(res.counts.totalUnread);
    } catch {
      return;
    }
  }, [status, userId, accessToken]);

  useEffect(() => {
    if (status !== 'authenticated' || !userId || !accessToken) return;
    const controller = new AbortController();
    async function run() {
      setUnreadCount(0);
      try {
        const res = await fetchLearnerNotifications({ page: 1, pageSize: 1 }, controller.signal);
        if (!controller.signal.aborted) {
          setUnreadCount(res.counts.totalUnread);
        }
      } catch {
        return;
      }
    }
    void run();
    return () => controller.abort();
  }, [status, userId, accessToken]);

  useEffect(() => {
    if (status !== 'authenticated' || !prefs.realtimeEnabled || !accessToken) return;

    let cancelled = false;
    let controller = new AbortController();
    let reconnectTimer: number | null = null;
    let retryDelay = 1500;

    const handleIncomingEvent = (rawData: string) => {
      try {
        const payload = JSON.parse(rawData) as {
          subject?: string;
          preview?: string;
        };
        if (!payload.subject) return;
        setUnreadCount((prev) => prev + 1);
        setLastEventAt(Date.now());

        if (prefsRef.current.soundEnabled) {
          playNotificationChime();
        }
        if (prefsRef.current.toastEnabled) {
          toast.info(payload.subject, {
            description: payload.preview || toastLabelsRef.current.title,
            action: {
              label: toastLabelsRef.current.viewNow,
              onClick: () => router.push('/dashboard/notifications'),
            },
          });
        }
      } catch {
        return;
      }
    };

    const connect = async () => {
      if (cancelled) return;
      controller = new AbortController();
      try {
        const res = await fetch('/api/bff/learner/notifications/stream', {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'text/event-stream',
          },
          signal: controller.signal,
        });
        if (res.status === 401) {
          void handleUnauthorizedResponse();
          return;
        }
        if (res.status === 403) return;
        if (!res.ok || !res.body) {
          throw new Error(`SSE HTTP ${res.status}`);
        }
        retryDelay = 1500;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const chunks = buffer.split('\n\n');
          buffer = chunks.pop() ?? '';
          for (const chunk of chunks) {
            const lines = chunk.split('\n');
            let eventType = 'message';
            const dataLines: string[] = [];
            for (const line of lines) {
              if (line.startsWith('event:')) eventType = line.slice(6).trim();
              else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
            }
            if (eventType === 'notification' && dataLines.length > 0) {
              handleIncomingEvent(dataLines.join('\n'));
            }
          }
        }
      } catch {
        // fall through to reconnect
      }

      if (!cancelled) {
        reconnectTimer = window.setTimeout(() => {
          retryDelay = Math.min(30_000, retryDelay * 2);
          void connect();
        }, retryDelay);
      }
    };

    void connect();

    return () => {
      cancelled = true;
      controller.abort();
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    };
  }, [status, accessToken, prefs.realtimeEnabled, router]);

  const effectiveUnread = status === 'authenticated' ? unreadCount : 0;

  return (
    <NotificationRealtimeContext.Provider
      value={{
        unreadCount: effectiveUnread,
        lastEventAt,
        prefs,
        setUnreadCount,
        updatePrefs,
        refreshUnreadCount,
        playTestSound: playNotificationChime,
      }}
    >
      {children}
    </NotificationRealtimeContext.Provider>
  );
}
