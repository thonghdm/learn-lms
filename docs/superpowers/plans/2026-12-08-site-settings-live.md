# Live site settings implementation plan

> **For agentic workers:** Implement directly in the current chat as requested.

**Goal:** Four compact settings cards with immediate, global branding, cover, MBTI and learning-protection updates.

**Architecture:** Add one backward-compatible field and accept idle timeout 0 or 60–7200. A nonblocking root context fetches public settings once and refreshes after save/reset. Reuse the media picker and watermark rendering for preview and lessons.

**Tech Stack:** Prisma Migrate/PostgreSQL, NestJS, Next.js/React, Radix, typed vi/en/zh-TW translations.

**Spec:** Attachment `4477fd6c-bd9e-4d4a-84c6-02987e2b650d/Pasted text.txt`.

## Constraints and audit findings

- Preserve auth, workspace isolation and learning data; UUID string IDs.
- The real player is a YouTube iframe. Use the documented IFrame API for playback state and pause/resume; support native video files as well. Visibility pause works even when idle reminders are off.
- Dashboard has Courses/Skills/Coach/Drills/Activity, without Programs/Courses tabs or a public programs endpoint. Persist/expose the default-tab field; do not fabricate a program tab.
- Company subdomain is metadata: saving must not imply a DNS or authentication-routing change.
- All UI copy is translated; media supports HTTPS, /images and /media.
- Restore original tsconfig/next-env bytes and clean verification build output; test PostgreSQL in an isolated schema.

## Tasks

- [ ] Migration and DTO: myCoursesDefaultTab, timeout validation, employeeCode in authenticated self-profile.
- [ ] Safe defaults and deduplicated public settings context; refresh after saves and synchronize document title.
- [ ] Shared brand and default cover helpers: nav, header, sign-in, course covers and existing program display.
- [ ] Compact SettingRow/Card/MediaPicker/segmented controls; four-card form, dirty badge, guarded subdomain editing and reset confirmation.
- [ ] Shared watermark preview/overlay with real identity; inactivity dialog and visibility pause in the real lesson player.
- [ ] Global MBTI toggle in employee fields, table, stats and organization members. Existing self-profile has no MBTI section.
- [ ] Isolated PostgreSQL HTTP tests: public/read/update/reset, permission rejection, 0/range/default-tab validation and schema cleanup.
- [ ] Backend/frontend types/build, frontend lint and browser checks for settings propagation, media fields, watermark, timers, themes and mobile.

## Review focus

- Reject 1–59, decimals, null and values above 7200; preserve 0 through form serialization.
- Failed refresh keeps defaults/previous settings and permits retry; drafts do not leak into global settings.
- Picking a watermark image adds its field; real lessons never fabricate sample personal data.
- Clean timers/player listeners on navigation or setting changes; never auto-resume a hidden tab.
- Official player reference: https://developers.google.com/youtube/iframe_api_reference.
