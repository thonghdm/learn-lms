import { Bell, Volume2 } from "lucide-react";
import { useNotificationRealtime } from "@/components/learner/NotificationRealtimeProvider";
import { useLocale } from "@/lib/i18n/use-locale";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
export function NotificationSettings() {
  const { t } = useLocale();
  const { prefs, updatePrefs, playTestSound } = useNotificationRealtime();
  const n = t.learningCenter.notifications;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bell aria-hidden="true" className="size-5 text-muted-foreground" />
          {n.prefsTitle}
        </CardTitle>
        <p className="text-sm text-muted-foreground">{n.prefsDescription}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <NotificationToggleRow
          title={n.prefRealtime}
          description={n.prefRealtimeHint}
          checked={prefs.realtimeEnabled}
          onChange={(checked) => updatePrefs({ realtimeEnabled: checked })}
        />
        <Separator />
        <NotificationToggleRow
          title={n.prefSound}
          description={n.prefSoundHint}
          checked={prefs.soundEnabled}
          onChange={(checked) => updatePrefs({ soundEnabled: checked })}
          extra={
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={playTestSound}
              className="gap-1.5 text-xs"
            >
              <Volume2 aria-hidden="true" className="size-3.5" />
              {n.testSound}
            </Button>
          }
        />
        <Separator />
        <NotificationToggleRow
          title={n.prefToast}
          description={n.prefToastHint}
          checked={prefs.toastEnabled}
          onChange={(checked) => updatePrefs({ toastEnabled: checked })}
        />
      </CardContent>
    </Card>
  );
}
function NotificationToggleRow({
  title,
  description,
  checked,
  onChange,
  extra,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-0.5">
        <h4 className="text-sm font-semibold text-foreground">{title}</h4>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2.5">
        {extra}
        <Switch
          aria-label={title}
          checked={checked}
          onCheckedChange={onChange}
        />
      </div>
    </div>
  );
}
