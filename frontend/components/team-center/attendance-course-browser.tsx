"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen, ChevronRight, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatSessionDateTime } from "@/lib/attendance";
import { useLocale } from "@/lib/i18n/use-locale";
import type { OfflineSession } from "@/types/attendance";

type CourseSessions = {
  id: string;
  title: string;
  code?: string | null;
  displayOrder: number;
  createdAt: number;
  active: OfflineSession[];
  upcoming: OfflineSession[];
  past: OfflineSession[];
};

const coursesHref = "/team-center?tab=attendance";

function normalizeSearch(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("đ", "d");
}

function organizeSessions(sessions: OfflineSession[], now: Date) {
  const todayStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const tomorrow = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
  ).getTime();
  const courses = new Map<string, CourseSessions>();
  const today: OfflineSession[] = [];
  const chronological = [...sessions].sort(
    (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt),
  );

  for (const session of chronological) {
    const start = Date.parse(session.startsAt);
    const end = Date.parse(session.endsAt);
    const course = courses.get(session.courseId) ?? {
      id: session.courseId,
      title: session.course?.title ?? session.courseId,
      code: session.course?.code,
      displayOrder:
        session.course?.learnerDisplayOrder ?? Number.MAX_SAFE_INTEGER,
      createdAt: Date.parse(session.course?.createdAt ?? "") || 0,
      active: [],
      upcoming: [],
      past: [],
    };
    courses.set(course.id, course);

    if (
      session.status === "CLOSED" ||
      session.status === "CANCELLED" ||
      session.expired ||
      end < now.getTime()
    ) {
      course.past.push(session);
      continue;
    }
    if (start <= now.getTime()) course.active.push(session);
    else course.upcoming.push(session);
    if (start < tomorrow && end >= todayStart) today.push(session);
  }

  return { today, courses: [...courses.values()] };
}

export function AttendanceCourseBrowser({
  sessions,
  courseId,
  renderSession,
}: {
  sessions: OfflineSession[];
  courseId: string | null;
  renderSession: (session: OfflineSession, compact?: boolean) => ReactNode;
}) {
  const { t, intlTag } = useLocale();
  const d = t.attendance;
  const [query, setQuery] = useState("");
  const now = new Date(sessions[0]?.serverNow ?? new Date());
  const { courses, today } = organizeSessions(sessions, now);

  if (courseId !== null) {
    const course = courses.find((item) => item.id === courseId);
    return (
      <div className="space-y-5">
        <Button asChild variant="outline" size="sm">
          <Link href={coursesHref}>
            <ArrowLeft aria-hidden="true" />
            {d.backToCourses}
          </Link>
        </Button>
        {course ? (
          <>
            <div className="space-y-2 border-b pb-4">
              <h3 className="text-xl font-semibold wrap-anywhere">
                {course.title}
              </h3>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                {course.code ? (
                  <Badge variant="outline">{course.code}</Badge>
                ) : null}
                {d.sessionCount(
                  course.active.length +
                    course.upcoming.length +
                    course.past.length,
                )}
              </div>
            </div>
            {[
              { title: d.inProgress, items: course.active },
              { title: d.upcoming, items: course.upcoming },
            ].map(({ title, items }) =>
              items.length ? (
                <section key={title} className="space-y-3">
                  <h4 className="font-semibold">{title}</h4>
                  {items.map((session) => renderSession(session))}
                </section>
              ) : null,
            )}
            {course.past.length ? (
              <details
                key={course.id}
                className="group rounded-xl border bg-card"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-semibold interactive-row focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden">
                  <span>
                    {d.pastSessions} · {d.sessionCount(course.past.length)}
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 shrink-0 group-open:rotate-90"
                  />
                </summary>
                <div className="space-y-3 border-t p-3">
                  {course.past
                    .toReversed()
                    .map((session) => renderSession(session))}
                </div>
              </details>
            ) : null}
          </>
        ) : (
          <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
            {d.courseUnavailable}
          </p>
        )}
      </div>
    );
  }

  const search = normalizeSearch(query.trim());
  const visible = courses
    .filter((course) =>
      normalizeSearch(`${course.title} ${course.code ?? ""}`).includes(search),
    )
    .sort(
      (a, b) =>
        a.displayOrder - b.displayOrder ||
        a.createdAt - b.createdAt ||
        a.id.localeCompare(b.id),
    );

  return (
    <div className="space-y-7">
      <section className="space-y-3">
        <h3 className="font-semibold">{d.today}</h3>
        {today.length ? (
          <div className="grid gap-3">
            {today.map((session) => renderSession(session, true))}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed bg-muted/20 p-4 text-sm text-muted-foreground">
            {d.noSessionsToday}
          </p>
        )}
      </section>
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-semibold">{d.assignedCourses}</h3>
          <div className="relative w-full sm:max-w-xs">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              className="ps-9"
              aria-label={d.searchCourses}
              placeholder={d.searchCourses}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        </div>
        {visible.length ? (
          <ul className="divide-y rounded-xl border bg-card">
            {visible.map((course) => {
              const next = course.upcoming[0];
              const preview = next ?? course.active[0] ?? course.past.at(-1);
              return (
                <li key={course.id}>
                  <Link
                    href={`${coursesHref}&attendanceCourse=${encodeURIComponent(course.id)}`}
                    className="flex items-center gap-3 rounded-lg px-4 py-3.5 interactive-row focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2"
                  >
                    <BookOpen
                      aria-hidden="true"
                      className="size-5 shrink-0 text-muted-foreground"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-medium wrap-anywhere">
                          {course.title}
                        </span>
                        {course.code ? (
                          <Badge variant="outline">{course.code}</Badge>
                        ) : null}
                        {course.active.length ? (
                          <Badge dot variant="success">
                            {d.inProgress}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="text-xs text-muted-foreground wrap-anywhere">
                        {d.sessionCount(
                          course.active.length +
                            course.upcoming.length +
                            course.past.length,
                        )}
                        {preview ? (
                          <>
                            {" · "}
                            {next
                              ? d.nextSession
                              : course.active.length
                                ? d.inProgress
                                : d.latestSession}
                            {": "}
                            {preview.title}
                            {" · "}
                            <time dateTime={preview.startsAt}>
                              {formatSessionDateTime(
                                preview.startsAt,
                                intlTag,
                                undefined,
                                "medium",
                              )}
                            </time>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <ChevronRight
                      aria-hidden="true"
                      className="size-4 shrink-0 text-muted-foreground"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p
            role="status"
            className="rounded-xl border bg-card p-4 text-sm text-muted-foreground"
          >
            {d.noMatchingCourses}
          </p>
        )}
      </section>
    </div>
  );
}
