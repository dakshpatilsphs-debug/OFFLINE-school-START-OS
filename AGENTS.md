# AGENTS.md

Offline single-user React + Vite school management app. All features live in one file; backend is a local PocketBase instance it talks to over HTTP.

## Architecture

- **Frontend is the whole app.** `src/App.tsx` (~380 KB, single monolith, no router) owns every tab, all PDF/Excel export, and report logic. Tabs are a `Tab` union (`App.tsx:37`) rendered as if-blocks inside one component. New pages are new tab values + render blocks in `App.tsx`, or new self-contained section components in other files (`Attendance.tsx`, `Schedule.tsx`, `CorrectionSection` in `App.tsx`).
- **No backend server.** PocketBase at `http://127.0.0.1:8090` is hardcoded in `src/pocketbase.ts:4` and `src/createCollections.ts:4` (the setup doc's `VITE_POCKETBASE_URL` is stale; code does not read it).
- **All data CRUD goes through `src/pocketbase.ts`** (single data layer). Its `getFullList` helper *silently swallows errors and returns `[]`*. An app that shows no data usually means PocketBase isn't running, not a code bug.
- **Tailwind v4** (CSS-first via `@import "tailwindcss"` in `src/index.css`, no `tailwind.config`). Styling is inline utility classes; most JSX is minified one-liners — match that style.
- `src/PDFHelper.ts`, `src/clUtils.ts`, `src/salarySlipTypes.ts` are shared helpers. All forms/modals live in `src/Modals.tsx`, wired to `App.tsx` through one giant props object (`p.*`).

## Commands

- `npm run dev` — Vite dev server (needs PocketBase running to show data).
- `npm run build` — emits a **single self-contained `dist/index.html` (~2.4 MB)** via `vite-plugin-singlefile`; does NOT typecheck.
- `npx tsc --noEmit` — typecheck (`tsconfig.json` is already `noEmit`; there is no npm script for it).
- `npm run create-collections` — runs `src/createCollections.ts` (ts-node). Requires a running PocketBase and admin login; **admin credentials are hardcoded in that file** — don't print or add new secrets there. It **owns the collection schema**: creates/updates every collection's fields (source of truth in `SCHEMAS` there), relaxes the `id`-field pattern for `attendance`/`holidays`/`school_settings` (their ids are `personId_date`, date-without-dashes, `settings`), and resets all API rules to public. Re-running is idempotent but **overwrites any schema drift**, so edit the schema there, not in the PB admin UI.
- **No tests, no linter, no CI, not a git repo.**

## PocketBase gotchas

- Start it yourself: `pocketbase serve --http="127.0.0.1:8090"`. Install from pocketbase.io.
- Actual collection names (source of truth: `COLLECTIONS` in `src/pocketbase.ts`): `students`, `fees`, `expenses`, `employees`, `attendance`, `holidays`, `subjects`, `teacher_subjects`, `subject_configs`, `timetable`, `equipments`, `causal_leaves`, `salary_slip_audits`, `school_settings`. `POCKETBASE_SETUP.md` labels some of these with camelCase names — use the snake_case names in code.
- Some records rely on **deterministic PocketBase `id`**: attendance id = `personId_date` (sanitized, see `makeAttKey`), holidays id = date without dashes, school settings is a singleton with id `settings`. Don't change these key formats when refactoring.
- `POCKETBASE_SETUP.md` is the field/schema reference (including autoId patterns like `^STU-\d{3}$`).

## Data invariants (easy to break)

- Auto IDs are sequential per collection (`STU-001`, `FEE-001`, `EXP-001`, `EMP-001`, `EQP-…`) computed as max+1. **Deactivated students have `autoId` prefixed with `D-`**; `isDeactivatedStudent` = `autoId.startsWith('D-')` (`App.tsx:695`).
- When an autoId changes (deactivate/reactivate/re-sequence), `updateStudentAutoIdReferences` propagates the new id to fees, attendance, and equipment records. Miss this and reports/records will reference stale student IDs.
- Student lists and register/checklist reports filter with `!isDeactivatedStudent(...)`.

## Casual-leave rules (`src/clUtils.ts`)

- CL quota is **per academic year, June–May**; global default from `localStorage.clQuota` (12), overridden by the employee's `clQuota`.
- `late` consumes 0.5 CL; an **approved** absent consumes 1 CL (not salary-deducted); **disapproved** absent is salary-deducted (no CL); `isClCovered` treats past-month absences without a decision as CL-covered; current/future-month absences without a decision stay `pending`. Read these helpers before touching salary/leave math.

## Persistence quirks

- `schoolClasses`, `schoolPackages`, `schoolDocumentOptions`, `schoolSettings`, `uiTheme`, and schedule layout are kept in **localStorage** (see `App.tsx:123-164`, `Schedule.tsx:65`). `schoolSettings` is also mirrored to PocketBase (`school_settings`). If settings "reset", it's localStorage.
- `uiTheme === 'wrb'` sets `<html data-theme="wrb">` in `src/main.tsx`.

## AI assistant (optional feature)

- `src/components/AIAssistant.tsx` calls the OpenRouter API from the browser using `VITE_OPENROUTER_KEY` from `.env` (a real key exists; never echo or commit it) with default model `google/gemma-4-26b-a4b-it:free`.

## Minor

- `src/salarySlipTypes.ts` is imported lowercase (`./salarySlipTypes`) — works on Windows' case-insensitive filesystem but would break a case-sensitive checkout. Watch when renaming.