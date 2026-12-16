"use client";
import { SectionLoading } from "@/components/ui/loading";
import { useCallback, useEffect, useRef, useState } from "react";
import { Maximize } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useLocale } from "@/lib/i18n/use-locale";
import { useSiteSettings } from "@/lib/site-settings-context";
import { mediaUrl } from "@/lib/admin-media";
import {
  loadYoutubeApi,
  youtubeVideoId,
  type YoutubePlayer,
} from "@/lib/youtube-player";
import { useVideoInactivity } from "@/hooks/useVideoInactivity";
import {
  ContentWatermarkOverlay,
  type WatermarkIdentity,
} from "./ContentWatermarkOverlay";

export function LessonMedia({
  url,
  title,
  identity,
  onPlayingChange,
  onDuration,
}: {
  url: string;
  title: string;
  identity?: WatermarkIdentity | null;
  onPlayingChange?: (playing: boolean) => void;
  onDuration?: (seconds: number) => void;
}) {
  const { t } = useLocale();
  const d = t.learningUi;
  const { settings } = useSiteSettings();
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const native = useRef<HTMLVideoElement>(null);
  const youtube = useRef<YoutubePlayer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const videoId = youtubeVideoId(url);
  const [readyPlayer, setReadyPlayer] = useState<{
    videoId: string;
    revision: number;
  } | null>(null);
  const pause = useCallback(() => {
    native.current?.pause();
    youtube.current?.pauseVideo();
    setPlaying(false);
  }, []);
  const { idle, dismissIdle } = useVideoInactivity({
    playing,
    seconds: settings.videoIdleTimeoutSeconds,
    pause,
  });
  useEffect(() => {
    void Promise.resolve().then(() =>
      setCanFullscreen(Boolean(document.fullscreenEnabled)),
    );
  }, []);
  useEffect(() => {
    onPlayingChange?.(playing);
  }, [playing, onPlayingChange]);
  useEffect(() => {
    if (!videoId || !host.current) return;
    let disposed = false;
    let player: YoutubePlayer | undefined;
    const fail = () => {
      if (disposed) return;
      disposed = true;
      window.clearTimeout(timeout);
      setPlaying(false);
      setFailed(true);
    };
    const timeout = window.setTimeout(fail, 30000);
    const mount = document.createElement("div");
    host.current.appendChild(mount);
    void loadYoutubeApi()
      .then((api) => {
        if (disposed) return;
        player = new api.Player(mount, {
          videoId,
          width: "100%",
          height: "100%",
          playerVars: { origin: window.location.origin, playsinline: 1, fs: 0 },
          events: {
            onError: fail,
            onReady: (event) => {
              if (disposed) return;
              window.clearTimeout(timeout);
              youtube.current = event.target;
              setReadyPlayer({ videoId, revision });
              event.target.getIframe().title = d.videoTitle(title);
              const length = event.target.getDuration();
              if (Number.isFinite(length) && length > 0) onDuration?.(length);
              if (document.hidden) event.target.pauseVideo();
            },
            onStateChange: (event) => {
              if (!disposed) {
                if (event.data === 1 && document.hidden) player?.pauseVideo();
                else setPlaying(event.data === 1);
              }
            },
          },
        });
      })
      .catch(fail);
    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      youtube.current = null;
      player?.destroy();
      mount.remove();
    };
  }, [videoId, title, d, revision, onDuration]);
  return (
    <>
      <div
        ref={root}
        className="relative mb-8 aspect-video w-full overflow-hidden rounded-xl border bg-foreground text-background"
      >
        {videoId ? (
          <div ref={host} className="absolute inset-0" />
        ) : (
          <video
            key={revision}
            ref={native}
            onError={() => {
              setPlaying(false);
              setFailed(true);
            }}
            src={mediaUrl(url)}
            aria-label={d.videoTitle(title)}
            controls
            controlsList="nodownload nofullscreen"
            disablePictureInPicture
            className="size-full"
            onLoadedMetadata={(event) => {
              const length = event.currentTarget.duration;
              if (Number.isFinite(length) && length > 0) onDuration?.(length);
            }}
            onPlay={() => {
              if (document.hidden) pause();
              else setPlaying(true);
            }}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
          />
        )}
        {videoId &&
        !failed &&
        (readyPlayer?.videoId !== videoId ||
          readyPlayer.revision !== revision) ? (
          <SectionLoading variant="media" className="absolute inset-0" />
        ) : null}
        <ContentWatermarkOverlay identity={identity} tone="on-dark" />
        {canFullscreen ? (
          <Button
            type="button"
            variant="secondary"
            size="icon-sm"
            aria-label={d.fullscreen}
            className="absolute end-2 top-2 z-20 opacity-80"
            onClick={() => {
              if (document.fullscreenElement === root.current) {
                void document.exitFullscreen().catch(() => {});
              } else {
                void root.current?.requestFullscreen().catch(() => {});
              }
            }}
          >
            <Maximize aria-hidden />
          </Button>
        ) : null}
        {failed ? (
          <div
            role="alert"
            className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-card p-4 text-card-foreground"
          >
            <p>{d.playerFailed}</p>
            <Button
              type="button"
              onClick={() => {
                setFailed(false);
                setRevision((value) => value + 1);
              }}
            >
              {t.common.admin.retry}
            </Button>
          </div>
        ) : null}
      </div>
      <AlertDialog
        open={idle}
        onOpenChange={(open) => {
          if (!open) dismissIdle();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{d.idleTitle}</AlertDialogTitle>
            <AlertDialogDescription>{d.idleDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction
              onClick={() => {
                dismissIdle();
                if (!document.hidden) {
                  if (native.current)
                    void native.current.play().catch(() => {});
                  else youtube.current?.playVideo();
                }
              }}
            >
              {d.resumeVideo}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
