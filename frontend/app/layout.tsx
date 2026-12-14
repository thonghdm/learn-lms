import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/components/auth/auth-provider";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { Footer } from "@/components/layout/footer";
import { VisualViewportSync } from "@/components/layout/VisualViewportSync";
import { SkipLink } from "@/components/layout/skip-link";
import { DEFAULT_LOCALE } from "@/lib/i18n/types";
import { DEFAULT_SITE_SETTINGS } from "@/lib/site-settings";
import { SiteSettingsProvider } from "@/lib/site-settings-context";
import { NotificationRealtimeProvider } from "@/components/learner/NotificationRealtimeProvider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin", "vietnamese"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: DEFAULT_SITE_SETTINGS.siteName,
    template: `%s · ${DEFAULT_SITE_SETTINGS.siteName}`,
  },
  description:
    "A focused platform for learning and teaching practical skills online.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e8ebf0" },
    { media: "(prefers-color-scheme: dark)", color: "#111317" },
  ],
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang={DEFAULT_LOCALE} suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} flex min-h-screen flex-col antialiased`}
      >
        <ThemeProvider>
          <SkipLink />
          <AuthProvider>
            <SiteSettingsProvider>
              <NotificationRealtimeProvider>
                <VisualViewportSync />
                <div className="flex flex-1 flex-col">{children}</div>
                <Footer />
                <Toaster richColors closeButton position="top-right" />
              </NotificationRealtimeProvider>
            </SiteSettingsProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
