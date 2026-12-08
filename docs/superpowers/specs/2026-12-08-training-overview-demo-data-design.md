# Training Overview Demo Data Design

## Intent

Make the local/development `/admin` training overview and its supported reports
show realistic, useful sample data after running the existing demo seed.

## Scope

- Extend `backend/scripts/seed-demo.cjs`; do not add a competing seed command.
- Use deterministic demo IDs and upserts so rerunning the seed does not duplicate
  or delete unrelated data.
- Seed academic assessment attempts, AI usage, time-distributed audit activity,
  pending certificate/enrollment alerts, repeated lesson views, and telemetry
  metadata needed by the overview cards.
- Keep all academic examples in `default-academic`; keep organization fixtures
  in the existing demo organization.
- Do not add survey-response schema or migrations. Satisfaction stays empty
  because the current schema has `SurveyTemplate` but no response model.
- Do not upload files; media examples are metadata-only local demo records.

## Approaches

1. Extend the existing demo seed with idempotent fixtures for the missing
   overview metrics. This reuses established demo users, courses, and seed
   commands and keeps the schema unchanged. **Chosen.**
2. Add a separate overview-only seed command. This duplicates setup and makes
   fixture ordering harder to reason about.
3. Add a survey-response model and migration so satisfaction can be populated.
   This is a product/schema feature beyond the requested sample data.

## Safety and Verification

Run only against the user-confirmed local/development database. Preserve existing
records, avoid broad deletes, and do not print demo passwords. Run the seed
twice and verify fixture counts remain stable; verify summary KPIs, alerts,
activity, telemetry, and supported report tabs return sample rows. Confirm the
survey tab remains intentionally empty and existing tenant boundaries are
preserved.
