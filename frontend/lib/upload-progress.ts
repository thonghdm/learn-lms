import type { AxiosProgressEvent } from "axios";

export function uploadProgress(callback?: (percent: number) => void) {
  if (!callback) return undefined;
  return ({ loaded, total }: AxiosProgressEvent) => {
    if (total !== undefined && total > 0) callback(Math.round(loaded * 100 / total));
  };
}
