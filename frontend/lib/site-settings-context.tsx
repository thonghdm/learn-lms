"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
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

export function SiteSettingsProvider({ children }: { children: ReactNode }) {
  const { locale } = useLocale();
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  const [settings, setSettings] = useState(DEFAULT_SITE_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const sequence = useRef(0);
  const pending = useRef<{
    revision: number;
    promise: Promise<PublicSiteSettings>;
  } | null>(null);
  const refreshSiteSettings = useCallback(
    async (saved?: PublicSiteSettings) => {
      if (saved) {
        setSettings({ ...DEFAULT_SITE_SETTINGS, ...saved });
        pending.current = null;
      }
      if (!pending.current) {
        const revision = ++sequence.current;
        const origin = (
          process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
        ).replace(/\/$/, "");
        const promise = fetch(`${origin}/site-settings/public`, {
          cache: "no-store",
        }).then(async (response) => {
          if (!response.ok) throw new Error("Public settings unavailable");
          const data: Partial<PublicSiteSettings> = await response.json();
          return { ...DEFAULT_SITE_SETTINGS, ...data };
        });
        pending.current = { revision, promise };
      }
      const request = pending.current;
      try {
        const data = await request.promise;
        if (request.revision === sequence.current) setSettings(data);
        return true;
      } catch {
        return false;
      } finally {
        if (pending.current === request) pending.current = null;
        if (request.revision === sequence.current) setLoaded(true);
      }
    },
    [],
  );
  useEffect(() => {
    void refreshSiteSettings();
  }, [refreshSiteSettings]);
  useEffect(() => {
    const defaultName = DEFAULT_SITE_SETTINGS.siteName;
    const addBrand = (title: string) => {
      if (title === defaultName) return settings.siteName;
      const suffix = ` · ${defaultName}`;
      return title.endsWith(suffix) ? `${title.slice(0, -suffix.length)} · ${settings.siteName}` : title;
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
    return () => {
      observer.disconnect();
      if (lastWritten === document.title) document.title = original;
    };
  }, [settings.siteName]);
  return (
    <SettingsContext.Provider value={{ settings, loaded, refreshSiteSettings }}>
      {children}
    </SettingsContext.Provider>
  );
}

export const useSiteSettings = () => useContext(SettingsContext);
