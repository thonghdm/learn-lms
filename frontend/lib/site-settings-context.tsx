"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { useLocale } from "./i18n/use-locale";
import { DEFAULT_SITE_SETTINGS } from "./site-settings";
import type { PublicSiteSettings } from "@/types/admin-settings";

type SettingsValue = {
  settings: PublicSiteSettings;
  loaded: boolean;
  refreshSiteSettings: (saved?: PublicSiteSettings) => Promise<boolean>;
};
const SettingsContext = createContext<SettingsValue>({
  settings: DEFAULT_SITE_SETTINGS,
  loaded: false,
  refreshSiteSettings: async () => false,
});

const SETTINGS_TIMEOUT_MS = 10_000;
const FOCUS_REFRESH_COOLDOWN_MS = 60_000;
const SETTINGS_CHANNEL = "lets-learn-site-settings";
const SETTINGS_SYNC_STORAGE_KEY = "lets-learn-site-settings-sync";

type SettingsSyncPayload = {
  id?: string;
  senderId?: string;
  ts?: number;
  settings?: Partial<PublicSiteSettings>;
};

function createSyncToken() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function SiteSettingsProvider({ children }: { children: ReactNode }) {
  const { locale } = useLocale();
  const pathname = usePathname();
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  const [settings, setSettings] = useState(DEFAULT_SITE_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const mountedRef = useRef(true);
  const sequence = useRef(0);
  const lastFetchedAt = useRef(0);
  const tabIdRef = useRef("");
  const lastSyncIdRef = useRef<string | null>(null);
  const pending = useRef<{
    revision: number;
    controller: AbortController;
    promise: Promise<PublicSiteSettings>;
  } | null>(null);
  const abortPending = useCallback(() => {
    if (pending.current) {
      pending.current.controller.abort();
      pending.current = null;
    }
  }, []);
  const applySettings = useCallback((next: PublicSiteSettings) => {
    if (!mountedRef.current) return;
    sequence.current += 1;
    lastFetchedAt.current = Date.now();
    setSettings(next);
    setLoaded(true);
  }, []);
  const broadcastChange = useCallback((next: PublicSiteSettings) => {
    if (!tabIdRef.current) tabIdRef.current = createSyncToken();
    const syncId = createSyncToken();
    lastSyncIdRef.current = syncId;
    const message: SettingsSyncPayload = {
      id: syncId,
      senderId: tabIdRef.current,
      ts: Date.now(),
      settings: next,
    };
    try {
      if (typeof BroadcastChannel !== "undefined") {
        const channel = new BroadcastChannel(SETTINGS_CHANNEL);
        channel.postMessage(message);
        channel.close();
      }
    } catch {}
    try {
      window.localStorage.setItem(
        SETTINGS_SYNC_STORAGE_KEY,
        JSON.stringify(message),
      );
    } catch {}
  }, []);
  const refreshSiteSettings = useCallback(
    async (saved?: PublicSiteSettings) => {
      if (saved) {
        const next = { ...DEFAULT_SITE_SETTINGS, ...saved };
        abortPending();
        applySettings(next);
        broadcastChange(next);
        return true;
      }
      if (!pending.current) {
        const revision = ++sequence.current;
        const controller = new AbortController();
        const timer = window.setTimeout(
          () => controller.abort(),
          SETTINGS_TIMEOUT_MS,
        );
        const promise = fetch("/api/bff/site-settings/public", {
          cache: "no-store",
          signal: controller.signal,
        })
          .then(async (response) => {
            if (!response.ok) throw new Error("Public settings unavailable");
            const data: Partial<PublicSiteSettings> = await response.json();
            return { ...DEFAULT_SITE_SETTINGS, ...data };
          })
          .finally(() => {
            window.clearTimeout(timer);
          });
        pending.current = { revision, controller, promise };
      }
      const request = pending.current;
      try {
        const data = await request.promise;
        if (mountedRef.current && request.revision === sequence.current) {
          lastFetchedAt.current = Date.now();
          setSettings(data);
        }
        return true;
      } catch {
        return false;
      } finally {
        if (pending.current === request) pending.current = null;
        if (mountedRef.current && request.revision === sequence.current) {
          setLoaded(true);
        }
      }
    },
    [abortPending, applySettings, broadcastChange],
  );
  useEffect(() => {
    mountedRef.current = true;
    if (!tabIdRef.current) tabIdRef.current = createSyncToken();
    void refreshSiteSettings();
    return () => {
      mountedRef.current = false;
      abortPending();
    };
  }, [abortPending, refreshSiteSettings]);
  useEffect(() => {
    const maybeRefresh = () => {
      if (document.visibilityState === "hidden") return;
      if (Date.now() - lastFetchedAt.current < FOCUS_REFRESH_COOLDOWN_MS) return;
      void refreshSiteSettings();
    };
    const receiveSync = (raw: unknown) => {
      if (!raw || typeof raw !== "object") return;
      const payload = raw as SettingsSyncPayload;
      if (payload.senderId && payload.senderId === tabIdRef.current) return;
      if (payload.id && payload.id === lastSyncIdRef.current) return;
      const nextSettings =
        payload.settings && typeof payload.settings === "object"
          ? payload.settings
          : !("settings" in payload)
            ? (raw as Partial<PublicSiteSettings>)
            : null;
      if (!nextSettings) return;
      if (payload.id) lastSyncIdRef.current = payload.id;
      abortPending();
      applySettings({ ...DEFAULT_SITE_SETTINGS, ...nextSettings });
    };
    window.addEventListener("focus", maybeRefresh);
    document.addEventListener("visibilitychange", maybeRefresh);
    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        channel = new BroadcastChannel(SETTINGS_CHANNEL);
        channel.onmessage = (event: MessageEvent<unknown>) => {
          receiveSync(event.data);
        };
      }
    } catch {}
    const onStorage = (event: StorageEvent) => {
      if (event.key !== SETTINGS_SYNC_STORAGE_KEY || !event.newValue) return;
      try {
        receiveSync(JSON.parse(event.newValue));
      } catch {}
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("focus", maybeRefresh);
      document.removeEventListener("visibilitychange", maybeRefresh);
      window.removeEventListener("storage", onStorage);
      channel?.close();
    };
  }, [abortPending, applySettings, refreshSiteSettings]);
  useEffect(() => {
    const defaultName = DEFAULT_SITE_SETTINGS.siteName;
    const brandName = settings.siteName.trim() || defaultName;
    const addBrand = (title: string) => {
      if (title === defaultName) return brandName;
      const suffix = ` · ${defaultName}`;
      return title.endsWith(suffix) ? `${title.slice(0, -suffix.length)} · ${brandName}` : title;
    };
    let original = document.title;
    let lastWritten: string | undefined;
    const synchronize = () => {
      if (document.title !== lastWritten) original = document.title;
      const title = addBrand(original);
      if (document.title !== title) {
        lastWritten = title;
        document.title = title;
      }
    };
    synchronize();
    const observer = new MutationObserver(synchronize);
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    const bodyObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (
            node instanceof Element &&
            (node.tagName === "TITLE" || node.querySelector("title"))
          ) {
            synchronize();
            return;
          }
        }
      }
    });
    if (document.body) {
      bodyObserver.observe(document.body, { childList: true, subtree: true });
    }
    return () => {
      observer.disconnect();
      bodyObserver.disconnect();
      if (lastWritten === document.title) document.title = original;
    };
  }, [settings.siteName, pathname]);
  const value = useMemo(
    () => ({ settings, loaded, refreshSiteSettings }),
    [settings, loaded, refreshSiteSettings],
  );
  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
}

export const useSiteSettings = () => useContext(SettingsContext);
