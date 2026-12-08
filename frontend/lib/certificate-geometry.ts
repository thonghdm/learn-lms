import { clamp, type CertificateElement } from "./certificate-layout";
export type ResizeCorner = "nw" | "ne" | "sw" | "se";
export interface SnapGuides {
  x?: number;
  y?: number;
}

export function snapMove(
  element: CertificateElement,
  x: number,
  y: number,
  others: CertificateElement[],
  threshold: { x: number; y: number },
  disabled = false,
) {
  const guides: SnapGuides = {};
  const snap = (
    value: number,
    size: number,
    candidates: number[],
    limit: number,
  ) => {
    let delta = limit,
      target: number | undefined;
    for (const candidate of candidates)
      for (const edge of [value, value + size / 2, value + size]) {
        const difference = candidate - edge;
        if (Math.abs(difference) < Math.abs(delta)) {
          delta = difference;
          target = candidate;
        }
      }
    return { value: target === undefined ? value : value + delta, target };
  };
  if (!disabled) {
    const visible = others.filter(
      (item) => item.id !== element.id && !item.hidden,
    );
    const horizontal = snap(
      x,
      element.width,
      [50, ...visible.flatMap((item) => [item.x, item.x + item.width])],
      threshold.x,
    );
    const vertical = snap(
      y,
      element.height,
      [50, ...visible.flatMap((item) => [item.y, item.y + item.height])],
      threshold.y,
    );
    x = horizontal.value;
    y = vertical.value;
    guides.x = horizontal.target;
    guides.y = vertical.target;
  }
  const finalX = clamp(x, 0, 100 - element.width),
    finalY = clamp(y, 0, 100 - element.height);
  if (finalX !== x) delete guides.x;
  if (finalY !== y) delete guides.y;
  return { x: finalX, y: finalY, guides };
}

export function resizeRotated(
  element: CertificateElement,
  corner: ResizeCorner,
  deltaX: number,
  deltaY: number,
  canvasWidth: number,
  canvasHeight: number,
) {
  const angle = (element.rotation * Math.PI) / 180,
    cos = Math.cos(angle),
    sin = Math.sin(angle);
  const localX = deltaX * cos + deltaY * sin,
    localY = -deltaX * sin + deltaY * cos;
  const sx = corner.includes("e") ? 1 : -1,
    sy = corner.includes("s") ? 1 : -1;
  const oldWidth = (element.width * canvasWidth) / 100,
    oldHeight = (element.height * canvasHeight) / 100;
  let width = clamp(oldWidth + sx * localX, canvasWidth * 0.005, canvasWidth);
  let height = clamp(
    oldHeight + sy * localY,
    canvasHeight * 0.005,
    canvasHeight,
  );
  if (element.type === "image" && element.keepAspect) {
    const factor =
      Math.abs(width / oldWidth - 1) > Math.abs(height / oldHeight - 1)
        ? width / oldWidth
        : height / oldHeight;
    const bounded = clamp(
      factor,
      Math.max(
        (canvasWidth * 0.005) / oldWidth,
        (canvasHeight * 0.005) / oldHeight,
      ),
      Math.min(canvasWidth / oldWidth, canvasHeight / oldHeight),
    );
    width = oldWidth * bounded;
    height = oldHeight * bounded;
  }
  const shiftX = (sx * (width - oldWidth)) / 2,
    shiftY = (sy * (height - oldHeight)) / 2;
  const centerX =
    ((element.x + element.width / 2) * canvasWidth) / 100 +
    shiftX * cos -
    shiftY * sin;
  const centerY =
    ((element.y + element.height / 2) * canvasHeight) / 100 +
    shiftX * sin +
    shiftY * cos;
  const w = (width / canvasWidth) * 100,
    h = (height / canvasHeight) * 100;
  return {
    x: clamp(((centerX - width / 2) / canvasWidth) * 100, 0, 100 - w),
    y: clamp(((centerY - height / 2) / canvasHeight) * 100, 0, 100 - h),
    width: w,
    height: h,
  };
}
