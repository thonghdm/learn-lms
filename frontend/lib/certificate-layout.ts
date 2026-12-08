export const CERTIFICATE_FIELDS = [
  "studentName",
  "employeeCode",
  "orgUnitName",
  "courseTitle",
  "courseHours",
  "issuedDate",
  "expiryDate",
  "certificateCode",
] as const;
export type CertificateField = (typeof CERTIFICATE_FIELDS)[number];
export const STARTER_TYPES = ["classic", "modern", "internal"] as const;
export type StarterType = (typeof STARTER_TYPES)[number];
export type CertificateBorder = "none" | "classic" | "modern";
export type ElementKind = "field" | "text" | "image";
export interface CertificateElement {
  id: string;
  type: ElementKind;
  field?: CertificateField;
  text: string;
  url: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  fontSize: number;
  fontFamily: "sans" | "serif" | "mono";
  bold: boolean;
  italic: boolean;
  align: "left" | "center" | "right";
  color: string;
  opacity: number;
  locked: boolean;
  hidden: boolean;
  keepAspect: boolean;
}
export interface CertificateLayout extends Record<string, unknown> {
  version: 1;
  elements: CertificateElement[];
  border: CertificateBorder;
  validityMonths: number | null;
}
export type CertificateValues = Record<CertificateField, string>;
export interface StarterCopy {
  title: string;
  awardedTo: string;
  completion: string;
  signature: string;
  internal: string;
}
export const PAPER_WIDTH = 1122.52;
export const PAPER_RATIO = 297 / 210;
export const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));
const number = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value)
    ? clamp(value, min, max)
    : fallback;
export const elementId = () => crypto.randomUUID();

export function createElement(
  type: ElementKind,
  patch: Partial<CertificateElement> = {},
): CertificateElement {
  return {
    id: elementId(),
    type,
    text: "",
    url: "",
    x: 20,
    y: 40,
    width: 60,
    height: 10,
    rotation: 0,
    fontSize: 30,
    fontFamily: "sans",
    bold: false,
    italic: false,
    align: "center",
    color: "#172554",
    opacity: 100,
    locked: false,
    hidden: false,
    keepAspect: true,
    ...patch,
  };
}

export function normalizeLayout(
  raw: Record<string, unknown>,
  fallback?: CertificateLayout,
): CertificateLayout {
  const source = Array.isArray(raw.elements)
    ? raw.elements
    : (fallback?.elements ?? []);
  const ids = new Set<string>();
  const elements = source.slice(0, 100).flatMap((value) => {
    if (!value || typeof value !== "object") return [];
    const item = value as Record<string, unknown>;
    if (!["text", "field", "image"].includes(String(item.type))) return [];
    const id =
      typeof item.id === "string" && item.id && !ids.has(item.id)
        ? item.id
        : elementId();
    ids.add(id);
    const width = number(item.width, 60, 0.5, 100),
      height = number(item.height, 10, 0.5, 100);
    const field = CERTIFICATE_FIELDS.includes(item.field as CertificateField)
      ? (item.field as CertificateField)
      : "studentName";
    return [
      {
        id,
        type: item.type as ElementKind,
        field,
        text: typeof item.text === "string" ? item.text.slice(0, 2000) : "",
        url: typeof item.url === "string" ? item.url : "",
        x: number(item.x, 20, 0, 100 - width),
        y: number(item.y, 40, 0, 100 - height),
        width,
        height,
        rotation: number(item.rotation, 0, -360, 360),
        fontSize: number(item.fontSize, 30, 8, 200),
        fontFamily: (["sans", "serif", "mono"].includes(String(item.fontFamily))
          ? item.fontFamily
          : "sans") as CertificateElement["fontFamily"],
        align: (["left", "center", "right"].includes(String(item.align))
          ? item.align
          : "center") as CertificateElement["align"],
        color:
          typeof item.color === "string" &&
          /^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(item.color)
            ? item.color
            : "#172554",
        bold: item.bold === true,
        italic: item.italic === true,
        hidden: item.hidden === true,
        locked: item.locked === true,
        keepAspect: item.keepAspect !== false,
        opacity: number(item.opacity, 100, 0, 100),
      },
    ];
  });
  return {
    ...raw,
    version: 1,
    elements,
    border: ["none", "classic", "modern"].includes(String(raw.border))
      ? (raw.border as CertificateBorder)
      : (fallback?.border ?? "none"),
    validityMonths:
      typeof raw.validityMonths === "number" &&
      Number.isInteger(raw.validityMonths) &&
      raw.validityMonths > 0
        ? Math.min(1200, raw.validityMonths)
        : null,
  };
}

export function starterLayout(
  type: StarterType,
  copy: StarterCopy,
): CertificateLayout {
  const modern = type === "modern";
  const base = {
    fontFamily: modern ? ("sans" as const) : ("serif" as const),
    align: modern ? ("left" as const) : ("center" as const),
    x: modern ? 12 : 10,
    width: modern ? 76 : 80,
  };
  const text = (
    value: string,
    y: number,
    size: number,
    extra: Partial<CertificateElement> = {},
  ) =>
    createElement("text", {
      ...base,
      text: value,
      y,
      fontSize: size,
      ...extra,
    });
  const field = (
    value: CertificateField,
    y: number,
    size: number,
    extra: Partial<CertificateElement> = {},
  ) =>
    createElement("field", {
      ...base,
      field: value,
      y,
      fontSize: size,
      ...extra,
    });
  const elements = [
    text(type === "internal" ? copy.internal : copy.title, 13, 42, {
      bold: true,
      color: modern ? "#1d4ed8" : "#946b17",
    }),
    text(copy.awardedTo, 27, 21),
    field("studentName", 37, 48, { bold: true }),
    text(copy.completion, 50, 20),
    field("courseTitle", 59, 30, { bold: true }),
    field("issuedDate", 77, 18, { x: 12, width: 32, height: 6, align: "left" }),
    field("certificateCode", 85, 14, {
      x: 12,
      width: 50,
      height: 5,
      align: "left",
      fontFamily: "mono",
    }),
    text(copy.signature, 82, 18, { x: 68, width: 21, height: 8 }),
  ];
  if (type === "internal") {
    elements.push(
      field("employeeCode", 30, 17, {
        x: 12,
        width: 30,
        height: 5,
        align: "left",
      }),
      field("orgUnitName", 30, 17, {
        x: 52,
        width: 36,
        height: 5,
        align: "right",
      }),
      field("courseHours", 70, 18, {
        x: 12,
        width: 30,
        height: 5,
        align: "left",
      }),
      field("expiryDate", 77, 18, {
        x: 53,
        width: 35,
        height: 6,
        align: "right",
      }),
    );
  }
  return {
    version: 1,
    elements,
    border: modern ? "modern" : "classic",
    validityMonths: null,
  };
}

export function patchElement(
  layout: CertificateLayout,
  id: string,
  patch: Partial<CertificateElement>,
): CertificateLayout {
  return {
    ...layout,
    elements: layout.elements.map((item) =>
      item.id === id ? { ...item, ...patch } : item,
    ),
  };
}

export function duplicateElement(item: CertificateElement): CertificateElement {
  return {
    ...item,
    id: elementId(),
    x: clamp(item.x + 2, 0, 100 - item.width),
    y: clamp(item.y + 2, 0, 100 - item.height),
    locked: false,
  };
}
