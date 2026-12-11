"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import { ProgressLoading } from "@/components/ui/loading";
import { Button } from "@/components/ui/button";
import { AttendanceDialog } from "@/components/team-center/attendance-dialog";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import api from "@/lib/api";
import { formatSessionDateTime } from "@/lib/attendance";
import { useLocale } from "@/lib/i18n/use-locale";
import type { AttendanceRoster, OfflineSession } from "@/types/attendance";
import styles from "./attendance-sheet.module.css";

type Sheet = { roster: AttendanceRoster; signatures: Record<string, string> };
export function AttendanceSheetPreview({
  basePath,
  session,
  onClose,
}: {
  basePath: string;
  session: OfflineSession;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const o = t.offlineCourseAdmin;
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [failed, setFailed] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const urls: string[] = [];
    const load = async () => {
      setFailed(false);
      setSheet(null);
      setProgress({ current: 0, total: 0 });
      try {
        const { data: roster } = await api.get<AttendanceRoster>(
          `${basePath}/attendance-sheet`,
          { signal },
        );
        const paths = roster.items
          .filter((r) => r.learnerSigned)
          .map((r) => ({
            id: r.userId,
            path: `roster/${encodeURIComponent(r.userId)}/signature`,
          }));
        if (roster.sessionMeta.proctorSigned)
          paths.push({ id: "proctor", path: "proctor-signature" });
        if (signal.aborted) return;
        setProgress({ current: 0, total: paths.length });
        const signatures: Record<string, string> = {};
        // Limit simultaneous protected image requests for large classes.
        for (let start = 0; start < paths.length && !signal.aborted; start += 8) {
          await Promise.all(
            paths.slice(start, start + 8).map(async ({ id, path }) => {
              // A missing signature image leaves its cell blank instead of blocking the sheet.
              try {
                const { data } = await api.get<Blob>(`${basePath}/${path}`, {
                  responseType: "blob",
                  signal,
                });
                if (signal.aborted) return;
                const url = URL.createObjectURL(data);
                urls.push(url);
                const image = new Image();
                image.src = url;
                await image.decode();
                signatures[id] = url;
              } catch {}
            }),
          );
          if (!signal.aborted) setProgress({ current: Math.min(start + 8, paths.length), total: paths.length });
        }
        await document.fonts.ready;
        if (!signal.aborted) setSheet({ roster, signatures });
      } catch {
        if (!signal.aborted) setFailed(true);
      }
    };
    void load();
    return () => {
      controller.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [basePath, version]);
  return (
    <AttendanceDialog
      title={o.previewSheet}
      description={o.sheetHint}
      className="sm:max-w-6xl"
      onClose={onClose}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted-foreground">{o.printHint}</p>
        <Button disabled={!sheet || failed} onClick={() => window.print()}>
          <Printer aria-hidden="true" className="size-4" />
          {o.printPdf}
        </Button>
      </div>
      {failed ? (
        <div role="alert" className="space-y-3 rounded-lg border p-4">
          <p>{o.printError}</p>
          <Button variant="outline" onClick={() => setVersion((v) => v + 1)}>
            {t.teamCenter.refresh}
          </Button>
        </div>
      ) : !sheet ? (
        <ProgressLoading {...progress} label={t.common.loading.section} />
      ) : (
        <div className="max-h-[65dvh] overflow-auto rounded-lg border bg-muted/40 p-3 sm:p-6">
          <div className={styles.paper}>
            <SheetContent sheet={sheet} session={session} />
          </div>
        </div>
      )}
      {sheet
        ? createPortal(
            <div className={styles.printRoot}>
              <div className={styles.paper}>
                <SheetContent sheet={sheet} session={session} />
              </div>
            </div>,
            document.body,
          )
        : null}
    </AttendanceDialog>
  );
}
function SheetContent({
  sheet,
  session,
}: {
  sheet: Sheet;
  session: OfflineSession;
}) {
  const { t, locale, intlTag } = useLocale();
  const o = t.offlineCourseAdmin,
    d = t.attendance;
  const meta = sheet.roster.sessionMeta;
  const date = (s: string | null) =>
    s
      ? formatSessionDateTime(s, intlTag, session.course?.timezone ?? "UTC")
      : "—";
  const proctor =
    [session.proctor?.firstName, session.proctor?.lastName]
      .filter(Boolean)
      .join(" ") ||
    session.proctor?.username ||
    t.teamCenter.unknown;
  const image = (key: string, alt: string) =>
    sheet.signatures[key] ? (
      // Protected, decoded blob URLs are used directly in the printable sheet.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={sheet.signatures[key]} alt={alt} />
    ) : null;
  return (
    <>
      <header>
        <p className={styles.eyebrow}>{t.courseBuilder.delivery.OFFLINE}</p>
        <h1>{o.sheetTitle}</h1>
        <h2>{session.course?.title}</h2>
        <p>{meta.title}</p>
      </header>
      <div className={styles.metadata}>
        <p>
          <strong>{d.startsAt}:</strong> {date(meta.startsAt)}
        </p>
        <p>
          <strong>{d.endsAt}:</strong> {date(meta.endsAt)}
        </p>
        <p>
          <strong>{d.location}:</strong> {meta.location || "—"}
        </p>
        <p>
          <strong>{d.proctor}:</strong> {proctor}
        </p>
        <p>
          <strong>{t.teamCenter.status}:</strong> {d.status[meta.status]}
        </p>
        <p>
          <strong>{d.expected}:</strong> {sheet.roster.summary.expected} ·{" "}
          <strong>{d.present}:</strong> {sheet.roster.summary.present} ·{" "}
          <strong>{d.absent}:</strong> {sheet.roster.summary.absent}
        </p>
      </div>
      {meta.note ? (
        <p className={styles.note}>
          <strong>{o.sessionNote}:</strong> {meta.note}
        </p>
      ) : null}
      <table>
        <thead>
          <tr>
            {[
              o.number,
              t.teamCenter.employee,
              t.teamCenter.employeeCode,
              t.teamCenter.unit,
              t.teamCenter.status,
              d.checkedIn,
              d.checkedOut,
              o.signatureColumn,
            ].map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sheet.roster.items.map((r, i) => (
            <tr key={r.id}>
              <td>{i + 1}</td>
              <td>
                {[r.user.firstName, r.user.lastName]
                  .filter(Boolean)
                  .join(" ") || r.user.username}
              </td>
              <td>{r.user.employeeCode || "—"}</td>
              <td>
                {resolveMultiLang(r.user.orgUnit?.nameI18n, locale) || "—"}
              </td>
              <td>{d.status[r.status]}</td>
              <td>{date(r.checkedInAt)}</td>
              <td>{date(r.checkedOutAt)}</td>
              <td>{image(r.userId, o.signatureColumn)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <footer>
        <div>
          <strong>{d.signature}</strong>
          {image("proctor", d.signature)}
          <p>{proctor}</p>
          <p>{meta.proctorSigned ? date(meta.proctorSignedAt) : d.notSigned}</p>
        </div>
      </footer>
    </>
  );
}
