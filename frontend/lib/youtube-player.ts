export interface YoutubePlayer {
  pauseVideo(): void;
  playVideo(): void;
  destroy(): void;
  getIframe(): HTMLIFrameElement;
  getDuration(): number;
}
interface PlayerOptions {
  videoId: string;
  width: string;
  height: string;
  playerVars: { origin: string; playsinline: number; fs: number };
  events: {
    onError: () => void;
    onReady: (event: { target: YoutubePlayer }) => void;
    onStateChange: (event: { data: number }) => void;
  };
}
interface YoutubeApi {
  Player: new (element: HTMLElement, options: PlayerOptions) => YoutubePlayer;
}
declare global {
  interface Window {
    YT?: YoutubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}
let pending: Promise<YoutubeApi> | null = null;

export function loadYoutubeApi(): Promise<YoutubeApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (pending) return pending;
  pending = new Promise<YoutubeApi>((resolve, reject) => {
    const script = document.createElement("script");
    const previous = window.onYouTubeIframeAPIReady;
    const timeout = window.setTimeout(() => fail(), 15_000);
    const fail = () => {
      clearTimeout(timeout);
      script.remove();
      pending = null;
      reject(new Error("YouTube API unavailable"));
    };
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timeout);
      previous?.();
      if (window.YT?.Player) resolve(window.YT);
      else fail();
    };
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return pending;
}

export function youtubeVideoId(url: string) {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "");
    const id =
      host === "youtu.be"
        ? parsed.pathname.slice(1)
        : ["youtube.com", "m.youtube.com", "youtube-nocookie.com"].includes(
              host,
            )
          ? parsed.searchParams.get("v") ||
            parsed.pathname.match(/^\/(?:embed|shorts|v)\/([^/]+)/)?.[1]
          : null;
    return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}
