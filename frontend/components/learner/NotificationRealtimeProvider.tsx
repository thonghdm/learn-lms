"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { fetchLearnerNotifications } from "@/lib/api";
import { handleUnauthorizedResponse } from "@/lib/auth-client";
import { useLocale } from "@/lib/i18n/use-locale";

export interface NotificationPrefs {
  realtimeEnabled: boolean;
  soundEnabled: boolean;
  toastEnabled: boolean;
}

const PREFS_STORAGE_KEY = "lets-learn:notification-prefs";
const DEFAULT_PREFS: NotificationPrefs = {
  realtimeEnabled: true,
  soundEnabled: true,
  toastEnabled: true,
};
const prefsListeners = new Set<() => void>();

function emitPrefsChange() {
  for (const listener of prefsListeners) {
    listener();
  }
}

function parseStoredPrefs(raw: string | null): NotificationPrefs {
  if (!raw) return DEFAULT_PREFS;
  try {
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    return {
      realtimeEnabled:
        typeof parsed.realtimeEnabled === "boolean"
          ? parsed.realtimeEnabled
          : true,
      soundEnabled:
        typeof parsed.soundEnabled === "boolean" ? parsed.soundEnabled : true,
      toastEnabled:
        typeof parsed.toastEnabled === "boolean" ? parsed.toastEnabled : true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

/** Synthesizes a soft two-tone notification chime via Web Audio API (no external audio file needed). */
export function playNotificationChime() {
  if (typeof window === "undefined") return;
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
      osc.type = "sine";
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
  const hasAccessToken = Boolean(accessToken);
  const storageKey =
    status === "authenticated" && userId
      ? `${PREFS_STORAGE_KEY}:${userId}`
      : null;

  const subscribePrefs = useCallback(
    (onStoreChange: () => void) => {
      prefsListeners.add(onStoreChange);
      const onStorage = (event: StorageEvent) => {
        if (event.key !== null && event.key !== storageKey) return;
        onStoreChange();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        prefsListeners.delete(onStoreChange);
        window.removeEventListener("storage", onStorage);
      };
    },
    [storageKey],
  );

  const getPrefsSnapshot = useCallback(() => {
    if (!storageKey || typeof window === "undefined") return null;
    try {
      return window.localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  }, [storageKey]);

  const rawPrefs = useSyncExternalStore(
    subscribePrefs,
    getPrefsSnapshot,
    () => null,
  );
  const prefs = useMemo(() => parseStoredPrefs(rawPrefs), [rawPrefs]);

  const [unreadState, setUnreadState] = useState<{
    userId: string | null;
    count: number;
    lastEventAt: number;
  }>({ userId: null, count: 0, lastEventAt: 0 });

  const activeUserIdRef = useRef<string | null>(
    status === "authenticated" ? userId : null,
  );
  const accessTokenRef = useRef<string | null>(accessToken ?? null);
  useEffect(() => {
    activeUserIdRef.current = status === "authenticated" ? userId : null;
    accessTokenRef.current = accessToken ?? null;
  }, [status, userId, accessToken]);

  const unreadSeqRef = useRef(0);
  const unreadAbortRef = useRef<AbortController | null>(null);

  const prefsRef = useRef(prefs);
  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);

  const toastLabelsRef = useRef({ title: n.newToastTitle, viewNow: n.viewNow });
  useEffect(() => {
    toastLabelsRef.current = { title: n.newToastTitle, viewNow: n.viewNow };
  }, [n.newToastTitle, n.viewNow]);

  const updatePrefs = useCallback(
    (patch: Partial<NotificationPrefs>) => {
      if (!storageKey || typeof window === "undefined") return;
      try {
        const current = parseStoredPrefs(
          window.localStorage.getItem(storageKey),
        );
        const next = { ...current, ...patch };
        window.localStorage.setItem(storageKey, JSON.stringify(next));
        emitPrefsChange();
      } catch {
        return;
      }
    },
    [storageKey],
  );

  const setUnreadCount = useCallback(
    (count: number) => {
      if (status !== "authenticated" || !userId) return;
      unreadSeqRef.current += 1;
      unreadAbortRef.current?.abort();
      setUnreadState((prev) => ({
        userId,
        count,
        lastEventAt: prev.userId === userId ? prev.lastEventAt : 0,
      }));
    },
    [status, userId],
  );

  const refreshUnreadCount = useCallback(async () => {
    if (status !== "authenticated" || !userId || !accessTokenRef.current)
      return;
    unreadAbortRef.current?.abort();
    const controller = new AbortController();
    unreadAbortRef.current = controller;
    const seq = ++unreadSeqRef.current;
    const targetUserId = userId;
    try {
      const res = await fetchLearnerNotifications(
        { page: 1, pageSize: 1 },
        controller.signal,
      );
      if (
        controller.signal.aborted ||
        seq !== unreadSeqRef.current ||
        activeUserIdRef.current !== targetUserId
      ) {
        return;
      }
      setUnreadState((prev) => ({
        userId: targetUserId,
        count: res.counts.totalUnread,
        lastEventAt: prev.userId === targetUserId ? prev.lastEventAt : 0,
      }));
    } catch {
      return;
    }
  }, [status, userId]);

  useEffect(() => {
    if (status !== "authenticated" || !userId || !hasAccessToken) {
      unreadAbortRef.current?.abort();
      return;
    }
    unreadAbortRef.current?.abort();
    const controller = new AbortController();
    unreadAbortRef.current = controller;
    const seq = ++unreadSeqRef.current;
    const targetUserId = userId;
    async function run() {
      try {
        const res = await fetchLearnerNotifications(
          { page: 1, pageSize: 1 },
          controller.signal,
        );
        if (
          controller.signal.aborted ||
          seq !== unreadSeqRef.current ||
          activeUserIdRef.current !== targetUserId
        ) {
          return;
        }
        setUnreadState((prev) => ({
          userId: targetUserId,
          count: res.counts.totalUnread,
          lastEventAt: prev.userId === targetUserId ? prev.lastEventAt : 0,
        }));
      } catch {
        return;
      }
    }
    void run();
    return () => {
      controller.abort();
    };
  }, [status, userId, hasAccessToken]);

  useEffect(() => {
    if (
      status !== "authenticated" ||
      !userId ||
      !prefs.realtimeEnabled ||
      !accessToken
    ) {
      return;
    }

    const targetUserId = userId;
    let cancelled = false;
    let controller = new AbortController();
    let activeReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    let reconnectTimer: number | null = null;
    let retryDelay = 1500;
    let hasConnectedOnce = false;
    let needsSyncAfterReconnect = false;

    const handleIncomingEvent = (rawData: string) => {
      if (
        cancelled ||
        controller.signal.aborted ||
        activeUserIdRef.current !== targetUserId
      ) {
        return;
      }
      try {
        const payload = JSON.parse(rawData) as {
          kind?: string;
          createdAt?: string;
          subject?: string;
          preview?: string;
        };
        if (!payload.kind && !payload.subject) return;
        setUnreadState((prev) => ({
          userId: targetUserId,
          count: prev.userId === targetUserId ? prev.count : 0,
          lastEventAt: Date.now(),
        }));
        void refreshUnreadCount();

        if (prefsRef.current.soundEnabled) {
          playNotificationChime();
        }
        if (prefsRef.current.toastEnabled) {
          toast.info(payload.subject || toastLabelsRef.current.title, {
            description: payload.preview || toastLabelsRef.current.title,
            action: {
              label: toastLabelsRef.current.viewNow,
              onClick: () => router.push("/dashboard/notifications"),
            },
          });
        }
      } catch {
        return;
      }
    };

    const connect = async () => {
      const token = accessTokenRef.current;
      if (cancelled || !token || activeUserIdRef.current !== targetUserId)
        return;
      controller = new AbortController();
      try {
        const res = await fetch("/api/bff/learner/notifications/stream", {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "text/event-stream",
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
        if (hasConnectedOnce && needsSyncAfterReconnect) {
          needsSyncAfterReconnect = false;
          void refreshUnreadCount();
          setUnreadState((prev) => ({
            userId: targetUserId,
            count: prev.userId === targetUserId ? prev.count : 0,
            lastEventAt: Date.now(),
          }));
        }
        hasConnectedOnce = true;
        const reader = res.body.getReader();
        activeReader = reader;
        const decoder = new TextDecoder();
        let buffer = "";

        while (!cancelled) {
          const { done, value } = await reader.read();
          if (
            done ||
            cancelled ||
            controller.signal.aborted ||
            activeUserIdRef.current !== targetUserId
          ) {
            break;
          }
          buffer += decoder.decode(value, { stream: true });
          const chunks = buffer.split("\n\n");
          buffer = chunks.pop() ?? "";
          for (const chunk of chunks) {
            const lines = chunk.split("\n");
            let eventType = "message";
            const dataLines: string[] = [];
            for (const line of lines) {
              if (line.startsWith("event:")) eventType = line.slice(6).trim();
              else if (line.startsWith("data:"))
                dataLines.push(line.slice(5).trim());
            }
            if (eventType === "auth-error") {
              cancelled = true;
              void handleUnauthorizedResponse();
              return;
            }
            if (eventType === "sync") {
              void refreshUnreadCount();
              setUnreadState((prev) => ({
                userId: targetUserId,
                count: prev.userId === targetUserId ? prev.count : 0,
                lastEventAt: Date.now(),
              }));
              continue;
            }
            if (eventType === "notification" && dataLines.length > 0) {
              handleIncomingEvent(dataLines.join("\n"));
            }
          }
        }
      } catch {
        needsSyncAfterReconnect = true;
      } finally {
        activeReader = null;
        if (!cancelled) {
          needsSyncAfterReconnect = true;
        }
      }

      if (!cancelled && activeUserIdRef.current === targetUserId) {
        reconnectTimer = window.setTimeout(() => {
          retryDelay = Math.min(30_000, retryDelay * 2);
          void connect();
        }, retryDelay);
      }
    };

    void connect();

    const reconcileIfVisible = () => {
      if (
        !cancelled &&
        document.visibilityState === "visible" &&
        activeUserIdRef.current === targetUserId
      ) {
        void refreshUnreadCount();
        setUnreadState((prev) => ({
          userId: targetUserId,
          count: prev.userId === targetUserId ? prev.count : 0,
          lastEventAt: Date.now(),
        }));
      }
    };
    const reconcileTimer = window.setInterval(reconcileIfVisible, 60_000);
    document.addEventListener("visibilitychange", reconcileIfVisible);

    return () => {
      cancelled = true;
      controller.abort();
      void activeReader?.cancel().catch(() => undefined);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      window.clearInterval(reconcileTimer);
      document.removeEventListener("visibilitychange", reconcileIfVisible);
    };
  }, [
    status,
    userId,
    accessToken,
    prefs.realtimeEnabled,
    router,
    refreshUnreadCount,
  ]);

  const effectiveUnread =
    status === "authenticated" && userId && unreadState.userId === userId
      ? unreadState.count
      : 0;
  const effectiveLastEventAt =
    status === "authenticated" && userId && unreadState.userId === userId
      ? unreadState.lastEventAt
      : 0;

  return (
    <NotificationRealtimeContext.Provider
      value={{
        unreadCount: effectiveUnread,
        lastEventAt: effectiveLastEventAt,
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
