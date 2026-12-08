# Certificate and survey studio implementation plan

> **For agentic workers:** Implement directly in the current chat as explicitly requested. Preserve the unfinished live-settings task and finish its verification alongside the final checks.

**Goal:** A usable A4 certificate designer, interactive survey builder, and accurate approval previews/statistics.

**Architecture:** Versioned layout JSON in existing CertificateTemplate.configJson and extended questions in SurveyTemplate.questionsJson. Share one safe renderer between thumbnails, designer, print preview and real approval previews. Keep coordinates in percentages; use Pointer Events and existing AdminSortable. No schema changes for this feature.

**Tech Stack:** React/Next.js, Radix, Tailwind semantic tokens, NestJS/Prisma/PostgreSQL, native print CSS and Pointer Events.

**Spec:** Attachment `51097cf1-8c93-4cb5-9e31-9b6ee037ad14/Pasted text.txt`.

## Audit decisions

- DTOs already accept open configJson/questionsJson. Validate the new known shapes in a small backend helper while preserving legacy config keys and legacy questions without type/options.
- Actual old frontend survey type is CHOICE. Support CHOICE, SINGLE_CHOICE, MULTIPLE_CHOICE, RATING, SCALE/NPS and TEXT without discarding options or IDs.
- Add accurate global approval counts and an authorized, workspace-isolated preview endpoint. Preview uses the active default template and real employee/unit/issue/expiry/id data. Course hours are not recorded in the schema, so return null and display an unavailable label; never fabricate actual certificate values.
- validityMonths is template layout metadata as requested; this feature does not silently rewrite previously issued certificate expiry dates.
- Preserve existing languages and unknown legacy JSON keys on edits. Sample text and all UI strings are translated for vi/en/zh-TW.
- The certificate canvas uses a fixed, print-safe ink/paper palette; all surrounding UI uses semantic Light/Dark colors.
- Do not rebuild backend into dist or run rimraf. Run isolated HTTP tests from TypeScript sources and typecheck backend.

## Tasks

- [ ] Define layout types, normalization, starters and geometry (snap/move/rotated resize); bounded history and keyboard behavior.
- [ ] Implement shared A4 renderer, isolated print modal, inline Studio toolbar, canvas, inspector and sortable layers.
- [ ] Replace certificate table with preview card grid; preserve auto-issue, default/archive/delete protections and add duplication.
- [ ] Implement normalized survey model, three translated presets, option editing, sortable question cards and interactive learner preview.
- [ ] Add backend JSON checks, approval counts/preview; integrate statistics and actual certificate view without changing review rules.
- [ ] Typed translations for every new label, field, preset, canvas hint and sample value.
- [ ] Verify geometry/history/legacy JSON helpers, isolated PostgreSQL round trips and permission/workspace guards; browser checks for interaction, print, previews, surveys and themes/mobile.
- [ ] Finish live-settings refresh-race verification, run frontend/backend types, full frontend lint and verification build; restore config and clean output.

## Review focus

- One undo step per pointer gesture, pointer cancellation, no edits to locked layers, no shortcuts hijacking text inputs.
- Resize rotated layers around the opposite corner; no jumps when responsive canvas size changes. Alt disables snap, guides match final geometry.
- Printing only the preview paper, no dialogs/nav, A4 landscape with zero margins; wait for images/fonts before printing.
- Choice questions retain options across load/save/duplicate and reject blank/duplicate choices; older incomplete templates remain readable.
- Approval counts cover the filtered search across all statuses, not just the current page; preview never leaks private-workspace records.
