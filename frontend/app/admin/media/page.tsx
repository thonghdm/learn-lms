"use client";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import { MediaBrowser } from "@/components/admin/media/MediaBrowser";
import { useLocale } from "@/lib/i18n/use-locale";

export default function MediaPage() {
  const { t } = useLocale();
  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={t.media.title}
        description={t.media.description}
      />
      <MediaBrowser />
    </div>
  );
}
