# Add a Persistent Database to LexDocx

All app data (cases, clients, associates, time logs, calendar events) is currently hardcoded in React `useState` hooks across multiple pages. Changes are lost on every page refresh. This plan introduces a **SQLite database** via **Prisma ORM** with **Next.js API Routes**, so all data persists across sessions and pages can read/write in real time.

## User Review Required

> [!IMPORTANT]
> **SQLite** is chosen as the database because it requires **zero setup** — no Docker, no external services, no cloud accounts. The database file lives right inside your project (`prisma/dev.db`). If you later want to scale to PostgreSQL or MySQL, Prisma makes switching a one-line change in `schema.prisma`.

> [!WARNING]
> After this change, the app will **no longer use hardcoded seed data** in component state. On first launch, the database will be empty. A **seed script** will be provided to populate it with the same initial data currently hardcoded in the components.

## Open Questions

> [!IMPORTANT]
> **Authentication**: Should different users see different data, or is this a single-user/single-firm system? The current plan assumes single-firm (no auth).

## Proposed Changes

### Database Layer (Prisma + SQLite)

#### [NEW] [schema.prisma](file:///c:/Users/91958/OneDrive/Desktop/test/prisma/schema.prisma)
Define the full data model:
- **Case** — `id`, `caseNumber` (YYYY-XXXX), `name`, `practiceArea`, `status`, `billingMethod`, `dateOpened`, `description`
- **Client** — `id`, `name`, `email`, `phone`, `address` (one-to-many with Cases)
- **Associate** — `id`, `name`, `role`, `practiceArea`, `email`, `phone`, `avatar`, `maxCaseLoad`
- **CaseTeamAssignment** — junction table linking Associates ↔ Cases
- **TimeLogEntry** — `id`, `date`, `code`, `description`, `hours`, `rate`, `caseId` (FK)
- **CalendarEvent** — `id`, `title`, `date`, `time`, `matterId`, `associate`, `type`

#### [NEW] [db.ts](file:///c:/Users/91958/OneDrive/Desktop/test/lib/db.ts)
Singleton Prisma client instance (prevents hot-reload connection leaks in dev).

#### [NEW] [seed.ts](file:///c:/Users/91958/OneDrive/Desktop/test/prisma/seed.ts)
Seed script that populates the database with all existing hardcoded data (3 cases, 6 associates, 4 time log entries, 4 calendar events, team assignments).

---

### API Routes (Next.js Route Handlers)

#### [NEW] [app/api/cases/route.ts](file:///c:/Users/91958/OneDrive/Desktop/test/app/api/cases/route.ts)
- `GET` — List all cases with client info and team assignments
- `POST` — Create a new case with client details, auto-generate `YYYY-XXXX` case number

#### [NEW] [app/api/cases/[id]/route.ts](file:///c:/Users/91958/OneDrive/Desktop/test/app/api/cases/[id]/route.ts)
- `GET` — Get single case with full details
- `PATCH` — Update case status, details
- `DELETE` — Archive/delete a case

#### [NEW] [app/api/cases/[id]/team/route.ts](file:///c:/Users/91958/OneDrive/Desktop/test/app/api/cases/[id]/team/route.ts)
- `POST` — Assign an associate to a case
- `DELETE` — Remove an associate from a case

#### [NEW] [app/api/associates/route.ts](file:///c:/Users/91958/OneDrive/Desktop/test/app/api/associates/route.ts)
- `GET` — List all associates with current case load counts
- `POST` — Register a new associate

#### [NEW] [app/api/time-logs/route.ts](file:///c:/Users/91958/OneDrive/Desktop/test/app/api/time-logs/route.ts)
- `GET` — List all time log entries
- `POST` — Create a new time log entry (from timer stop)
- `PATCH` — Edit an existing entry

#### [NEW] [app/api/calendar/route.ts](file:///c:/Users/91958/OneDrive/Desktop/test/app/api/calendar/route.ts)
- `GET` — List events with optional date range / associate filters
- `POST` — Create a new calendar event

---

### Data Context Layer (React Context replacement)

#### [NEW] [lib/hooks/useDatabase.ts](file:///c:/Users/91958/OneDrive/Desktop/test/lib/hooks/useDatabase.ts)
Custom React hooks (`useCases`, `useAssociates`, `useTimeLogs`, `useCalendarEvents`) that:
- Fetch data from API routes on mount
- Expose mutation functions (`createCase`, `assignTeamMember`, `addTimeLog`, etc.)
- Return loading/error states
- Invalidate and refetch after mutations for real-time UI updates

#### [MODIFY] [TimerContext.tsx](file:///c:/Users/91958/OneDrive/Desktop/test/components/TimerContext.tsx)
- Remove hardcoded `timeLogData` state initialization
- Load initial time log data from `/api/time-logs` on mount
- `addTimeLogEntry` now POSTs to `/api/time-logs` and refetches
- Timer state (seconds, isRunning) remains in-memory (ephemeral by nature)

---

### Page Updates (consume database hooks instead of hardcoded state)

#### [MODIFY] [app/case-manager/page.tsx](file:///c:/Users/91958/OneDrive/Desktop/test/app/case-manager/page.tsx)
- Replace `useState<CaseItem[]>([...])` with `useCases()` hook
- Replace `useState<Associate[]>([...])` with `useAssociates()` hook
- Replace `useState<Record<string, Associate[]>>({...})` with data from `useCases()` (team assignments embedded)
- `handleCreateNewCase` → calls `createCase()` mutation
- `handleAssignAssociate` → calls `assignTeamMember()` mutation
- `removeTeamMember` → calls `removeTeamMember()` mutation
- `handleAddNewAssociate` → calls `createAssociate()` mutation
- Add loading skeletons while data is fetching

#### [MODIFY] [app/billing/page.tsx](file:///c:/Users/91958/OneDrive/Desktop/test/app/billing/page.tsx)
- Time log table reads from database via `useTimeLogs()` hook
- `handleTimeLogEdit` → calls `updateTimeLog()` mutation
- Invoice generation pulls live time log data

#### [MODIFY] [app/page.tsx](file:///c:/Users/91958/OneDrive/Desktop/test/app/page.tsx)
- Dashboard metrics (case counts, attorney utilization, pipeline) derived from database queries
- Uses `useCases()` and `useAssociates()` for live counts

#### [MODIFY] [app/calendar/page.tsx](file:///c:/Users/91958/OneDrive/Desktop/test/app/calendar/page.tsx)
- Replace `INITIAL_EVENTS` constant with `useCalendarEvents()` hook
- New event creation → calls `createCalendarEvent()` mutation

---

### Package & Config Updates

#### [MODIFY] [package.json](file:///c:/Users/91958/OneDrive/Desktop/test/package.json)
- Add dependencies: `prisma`, `@prisma/client`
- Add script: `"db:seed": "npx prisma db seed"`
- Add `prisma.seed` config pointing to seed script

## Verification Plan

### Automated Tests
```bash
# Generate Prisma client and run migrations
npx prisma generate
npx prisma db push

# Seed the database with initial data
npx prisma db seed

# Type check the entire project
npx tsc --noEmit

# Verify dev server starts without errors
npm run dev
```

### Manual Verification
1. Open Case Manager → verify all 3 seeded cases appear
2. Create a new case → refresh the page → verify it persists
3. Assign an associate → refresh → verify assignment persists
4. Open Billing → verify time logs load from DB
5. Stop the timer → verify new time log entry persists after refresh
6. Open Calendar → verify events load and new events persist
7. Open Dashboard → verify metrics reflect live database counts
