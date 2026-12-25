# Vijayalaxmi Hospital Management System — Priority Code Changes

This guide is based on the source files in the uploaded project. Apply the changes in order. Do not deploy with real patient records until the P0 items and the authorization tests are complete.

## P0 — Security and patient-data access

### 1. `src/routes/authRoutes.ts` — turn demo accounts OFF by default

Replace the current `isDevDemoEnabled` declaration:

```ts
const isDevDemoEnabled =
  process.env['NODE_ENV'] !== 'production' &&
  process.env['ENABLE_DEMO_ACCOUNTS'] !== 'false';
```

with:

```ts
const isDevDemoEnabled =
  process.env['NODE_ENV'] === 'development' &&
  process.env['ENABLE_DEMO_ACCOUNTS'] === 'true';
```

Make the same change in `src/routes/ehrRoutes.ts`. Replace `DEMO_ENABLED` with:

```ts
const DEMO_ENABLED =
  process.env['NODE_ENV'] === 'development' &&
  process.env['ENABLE_DEMO_ACCOUNTS'] === 'true';
```

Only enable demo accounts on a local development instance. Do not set `ENABLE_DEMO_ACCOUNTS=true` in staging or production.

### 2. `src/db/schema.ts` — make new staff accounts least-privileged

Replace the `staffProfiles` table definition's permission/default section with these fields (keep the existing IDs, references, timestamps, and other columns):

```ts
approvalStatus: staffApprovalStatusEnum('approval_status').notNull().default('pending'),
reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id, {
  onDelete: 'restrict',
}),
reviewedAt: timestamp('reviewed_at'),
reviewNote: text('review_note').notNull().default(''),
canManagePatients: boolean('can_manage_patients').notNull().default(false),
canManageAppointments: boolean('can_manage_appointments').notNull().default(false),
canManageBilling: boolean('can_manage_billing').notNull().default(false),
canViewClinicalRecords: boolean('can_view_clinical_records').notNull().default(false),
canRecordVitals: boolean('can_record_vitals').notNull().default(false),
canAdministerMedication: boolean('can_administer_medication').notNull().default(false),
createdAt: timestamp('created_at').defaultNow().notNull(),
updatedAt: timestamp('updated_at').defaultNow().notNull(),
```

Create a migration file under `drizzle/` (use your next migration number) with:

```sql
ALTER TABLE staff_profiles
  ALTER COLUMN approval_status SET DEFAULT 'pending',
  ALTER COLUMN can_manage_patients SET DEFAULT false,
  ALTER COLUMN can_manage_appointments SET DEFAULT false,
  ALTER COLUMN can_manage_billing SET DEFAULT false;

ALTER TABLE staff_profiles
  ADD COLUMN IF NOT EXISTS can_view_clinical_records boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS can_record_vitals boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS can_administer_medication boolean NOT NULL DEFAULT false;

-- Existing staff permissions should be reviewed and explicitly re-granted by an admin.
UPDATE staff_profiles
SET can_manage_patients = false,
    can_manage_appointments = false,
    can_manage_billing = false,
    can_view_clinical_records = false,
    can_record_vitals = false,
    can_administer_medication = false;
```

This intentionally clears existing staff capabilities. An administrator must re-approve staff and grant only the permissions needed for their job.

### 3. `src/middleware/auth.ts` — return only explicitly granted staff permissions

Add these three properties to `DbUserContext`:

```ts
staffCanViewClinicalRecords: boolean;
staffCanRecordVitals: boolean;
staffCanAdministerMedication: boolean;
```

Replace the current `isApprovedStaff` declaration and the three existing `staffCanManage...` return expressions inside `buildUserContext()` with the following logic:

```ts
const isApprovedStaff =
  userRow.role === 'admin' || staff?.approvalStatus === 'approved';

// In the returned DbUserContext:
staffApprovalStatus: staff?.approvalStatus ?? null,
staffEmployeeCode: staff?.employeeCode ?? null,
staffDesignation: staff?.designation ?? null,
staffDepartmentId: staff?.departmentId ?? null,

staffCanManagePatients:
  userRow.role === 'admin' ||
  (isApprovedStaff && Boolean(staff?.canManagePatients)),
staffCanManageAppointments:
  userRow.role === 'admin' ||
  (isApprovedStaff && Boolean(staff?.canManageAppointments)),
staffCanManageBilling:
  userRow.role === 'admin' ||
  (isApprovedStaff && Boolean(staff?.canManageBilling)),
staffCanViewClinicalRecords:
  userRow.role === 'admin' ||
  (isApprovedStaff && Boolean(staff?.canViewClinicalRecords)),
staffCanRecordVitals:
  userRow.role === 'admin' ||
  (isApprovedStaff && Boolean(staff?.canRecordVitals)),
staffCanAdministerMedication:
  userRow.role === 'admin' ||
  (isApprovedStaff && Boolean(staff?.canAdministerMedication)),
```

Keep `isStaffApproved()` fail-closed for staff without a profile:

```ts
export function isStaffApproved(user: DbUserContext): boolean {
  if (user.role !== 'staff') return true;
  return user.staffApprovalStatus === 'approved' && user.staffProfileId !== null;
}
```

Do not use `userRow.role === 'staff'` as a fallback for approval or permissions.

### 4. `src/routes/authRoutes.ts` and `src/routes/adminRoutes.ts` — grant staff permissions only after review

In the staff registration insert (around the `staffProfiles` insert in `authRoutes.ts`), replace the three `true` values with `false` and include the new fields:

```ts
approvalStatus: 'pending',
reviewNote: 'Awaiting administrator approval.',
canManagePatients: false,
canManageAppointments: false,
canManageBilling: false,
canViewClinicalRecords: false,
canRecordVitals: false,
canAdministerMedication: false,
```

In `src/routes/adminRoutes.ts`, extend the staff-review Zod schema:

```ts
const schema = z.object({
  decision: z.enum(['approved', 'rejected', 'suspended']),
  note: z.string().trim().max(500).optional().default(''),
  canManagePatients: z.boolean().optional(),
  canManageAppointments: z.boolean().optional(),
  canManageBilling: z.boolean().optional(),
  canViewClinicalRecords: z.boolean().optional(),
  canRecordVitals: z.boolean().optional(),
  canAdministerMedication: z.boolean().optional(),
});
```

In the update `.set({...})`, use:

```ts
approvalStatus: parsed.data.decision,
reviewNote: parsed.data.note,
reviewedByUserId: actor.id,
reviewedAt: new Date(),
canManagePatients:
  parsed.data.decision === 'approved' ? (parsed.data.canManagePatients ?? existing.canManagePatients) : false,
canManageAppointments:
  parsed.data.decision === 'approved' ? (parsed.data.canManageAppointments ?? existing.canManageAppointments) : false,
canManageBilling:
  parsed.data.decision === 'approved' ? (parsed.data.canManageBilling ?? existing.canManageBilling) : false,
canViewClinicalRecords:
  parsed.data.decision === 'approved' ? (parsed.data.canViewClinicalRecords ?? existing.canViewClinicalRecords) : false,
canRecordVitals:
  parsed.data.decision === 'approved' ? (parsed.data.canRecordVitals ?? existing.canRecordVitals) : false,
canAdministerMedication:
  parsed.data.decision === 'approved' ? (parsed.data.canAdministerMedication ?? existing.canAdministerMedication) : false,
updatedAt: new Date(),
```

### 5. `src/middleware/auth.ts` — remove hardcoded automatic administrator promotion

Delete this block entirely:

```ts
const INITIAL_ADMIN_EMAIL = (
  process.env['INITIAL_ADMIN_EMAIL'] || 'kavatkaraditya1@gmail.com'
).toLowerCase();
```

Inside `resolveOrSyncFirebaseUser()`, delete `const isInitialAdmin = ...`. For a new Firebase user, use:

```ts
const initialRole: UserRole = docMatch[0] ? 'doctor' : 'patient';
```

Delete the `else if (isInitialAdmin && userRow.role !== 'admin')` promotion block. A login must never silently grant an administrator role based on an email address.

For one-time administrator setup, create the account normally, then run a controlled database operation as the database owner, replacing the placeholder with the actual verified administrator email:

```sql
UPDATE users
SET role = 'admin', updated_at = NOW()
WHERE lower(email) = lower('<verified-admin-email>');
```

Check the affected row before proceeding. Do not expose this SQL as a public API endpoint.

### 6. `src/middleware/auth.ts` — require a verified Firebase email before account linking

In `requireAuth`, immediately after:

```ts
const decoded = await adminAuth.verifyIdToken(token);
```

add:

```ts
if (decoded.email_verified !== true) {
  res.status(403).json({ error: 'Please verify your email address before using this account.' });
  return;
}
```

Then keep the existing missing-email check. In `resolveOrSyncFirebaseUser()`, when a database user is found by email, do not replace an already-linked Firebase UID. Replace the current `if (byEmail[0])` branch with:

```ts
if (byEmail[0]) {
  const matchedUser = byEmail[0];

  // Local password accounts may be linked to Firebase after the email is verified.
  // An account already linked to a different Firebase UID must not be reassigned.
  if (!matchedUser.uid.startsWith('local-') && matchedUser.uid !== uid) {
    throw new Error('This email is already linked to another sign-in identity.');
  }

  const [updated] = await db
    .update(users)
    .set({ uid, updatedAt: new Date() })
    .where(eq(users.id, matchedUser.id))
    .returning();

  userRow = updated;
} else {
  // Keep the existing new-user insertion branch here, using role 'doctor' only
  // when a matching doctor profile exists; otherwise use 'patient'.
}
```

Keep the existing doctor's unlinked profile association logic in the new-user branch. If `resolveOrSyncFirebaseUser()` throws the identity-conflict error, handle it without leaking the database error. Replace the existing Firebase catch with:

```ts
} catch (err) {
  if (err instanceof Error && err.message.includes('already linked')) {
    res.status(403).json({ error: 'This account is linked to a different sign-in identity. Contact support.' });
    return;
  }
  res.status(401).json({ error: 'Invalid or expired sign-in session. Please sign in again.' });
}
```

### 7. `src/routes/authRoutes.ts` — consume password-reset tokens atomically

In `POST /auth/reset-password`, replace the existing lookup before the transaction and the transaction body that updates the password/token/sessions with this single transaction:

```ts
const tokenHash = hashOpaqueToken(parsed.data.token);
const consumedUserId = await db.transaction(async (tx) => {
  const [row] = await tx
    .select()
    .from(passwordResetTokens)
    .where(
      and(
        eq(passwordResetTokens.tokenHash, tokenHash),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, new Date()),
      ),
    )
    .limit(1)
    .for('update');

  if (!row) return null;

  const [usedToken] = await tx
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(passwordResetTokens.id, row.id),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, new Date()),
      ),
    )
    .returning({ id: passwordResetTokens.id });

  if (!usedToken) return null;

  await tx
    .update(users)
    .set({ passwordHash: hashPassword(parsed.data.newPassword), updatedAt: new Date() })
    .where(eq(users.id, row.userId));

  await tx
    .update(userSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(userSessions.userId, row.userId), isNull(userSessions.revokedAt)));

  return row.userId;
});

if (consumedUserId === null) {
  res.status(400).json({ error: 'This reset token is invalid, expired, or already used.' });
  return;
}
```

After this block, update the existing audit entry to use `consumedUserId` for both `actorUserId` and `resourceId`. Keep the existing success response. This ensures only one concurrent request can consume a token.

### 8. `src/routes/ehrRoutes.ts` — restrict EHR reads to authorized relationships

Replace the synchronous `canReadPatientEhr()` function with this asynchronous function:

```ts
async function canReadPatientEhr(user: DbUserContext, patientId: number): Promise<boolean> {
  if (user.role === 'admin') return true;

  if (user.role === 'patient') {
    return user.patientProfileId === patientId;
  }

  if (user.role === 'staff') {
    return isStaffApproved(user) && user.staffCanViewClinicalRecords;
  }

  if (user.role === 'doctor') {
    if (
      user.doctorStatus !== 'approved' ||
      !user.doctorIsActive ||
      !user.doctorProfileId
    ) {
      return false;
    }

    const [appointmentAccess] = await db
      .select({ id: appointments.id })
      .from(appointments)
      .where(
        and(
          eq(appointments.patientId, patientId),
          eq(appointments.doctorId, user.doctorProfileId),
        ),
      )
      .limit(1);

    if (appointmentAccess) return true;

    const [consultationAccess] = await db
      .select({ id: consultations.id })
      .from(consultations)
      .where(
        and(
          eq(consultations.patientId, patientId),
          eq(consultations.doctorId, user.doctorProfileId),
        ),
      )
      .limit(1);

    return Boolean(consultationAccess);
  }

  return false;
}
```

In the `GET /ehr/patients/:id` route, change:

```ts
if (!canReadPatientEhr(user, patientId)) {
```

to:

```ts
if (!(await canReadPatientEhr(user, patientId))) {
```

This allows a doctor to read records only for patients linked to that doctor's appointments or consultations. Staff need the explicit `canViewClinicalRecords` permission.

**Apply patient-level authorization to write endpoints too.** Role permission alone is not enough. For example, in `POST /ehr/patients/:id/vitals`, after validating the patient exists, add:

```ts
if (user.role === 'doctor' && !(await canReadPatientEhr(user, patientId))) {
  res.status(403).json({ error: 'You are not assigned to this patient.' });
  return;
}
```

Do the same in `POST /ehr/patients/:id/conditions` and `POST /ehr/patients/:id/medications`. In ID-only routes such as `PATCH /ehr/conditions/:cid`, first load the condition, then check access using `existing.patientId` before updating it. Apply the same pattern to report creation/review and any other clinical route that takes a record ID. For staff, require the exact capability for the action; do not let `canManagePatients` act as a substitute for clinical privileges.

### 9. `src/routes/ehrRoutes.ts` — gate vitals recording and medication administration

Add these helpers near the existing EHR permission helpers:

```ts
function canRecordVitals(user: DbUserContext): boolean {
  if (user.role === 'admin') return true;
  if (user.role === 'doctor') {
    return user.doctorStatus === 'approved' && user.doctorIsActive;
  }
  return user.role === 'staff' && isStaffApproved(user) && user.staffCanRecordVitals;
}

function canAdministerMedication(user: DbUserContext): boolean {
  if (user.role === 'admin') return true;
  if (user.role === 'doctor') {
    return user.doctorStatus === 'approved' && user.doctorIsActive;
  }
  return (
    user.role === 'staff' &&
    isStaffApproved(user) &&
    user.staffCanAdministerMedication
  );
}
```

Inside the vitals POST handler, immediately after `const user = req.authUser!;`, add:

```ts
if (!canRecordVitals(user)) {
  res.status(403).json({ error: 'You do not have permission to record clinical vitals.' });
  return;
}
```

Add a paired blood-pressure validation to the vitals schema by chaining `.superRefine()` after the existing `z.object({...})`:

```ts
}).superRefine((data, ctx) => {
  const hasSystolic = data.systolicBp !== undefined && data.systolicBp !== null;
  const hasDiastolic = data.diastolicBp !== undefined && data.diastolicBp !== null;

  if (hasSystolic !== hasDiastolic) {
    ctx.addIssue({
      code: 'custom',
      path: [hasSystolic ? 'diastolicBp' : 'systolicBp'],
      message: 'Enter both systolic and diastolic blood pressure values.',
    });
  }

  if (hasSystolic && hasDiastolic && data.systolicBp! <= data.diastolicBp!) {
    ctx.addIssue({
      code: 'custom',
      path: ['systolicBp'],
      message: 'Systolic pressure must be greater than diastolic pressure.',
    });
  }
});
```

Inside the medication-administer POST handler, immediately after `const user = req.authUser!;`, add:

```ts
if (!canAdministerMedication(user)) {
  res.status(403).json({ error: 'You do not have permission to administer medication.' });
  return;
}
```

After loading `med` and confirming it exists, add:

```ts
const today = new Date().toISOString().slice(0, 10);

if (med.status !== 'active') {
  res.status(409).json({ error: 'This medication is not active.' });
  return;
}

if (med.startDate > today || (med.endDate && med.endDate < today)) {
  res.status(409).json({ error: 'This medication is outside its prescribed date range.' });
  return;
}
```

Also update the medication creation schema to use actual calendar-date validation. Add `isValidDateYyyyMmDd` to the existing import from `hospitalRules.ts`, then change the date fields to:

```ts
startDate: z.string().refine(isValidDateYyyyMmDd, 'Invalid medication start date.'),
endDate: z.string().refine(isValidDateYyyyMmDd, 'Invalid medication end date.').nullable().optional(),
```

Chain this validation to the medication schema:

```ts
}).superRefine((data, ctx) => {
  if (data.endDate && data.endDate < data.startDate) {
    ctx.addIssue({
      code: 'custom',
      path: ['endDate'],
      message: 'End date cannot be earlier than start date.',
    });
  }
});
```

### 10. `src/routes/ehrRoutes.ts` — prevent users marking someone else's notification as read

Replace the notification update `.where(eq(notifications.id, id))` with:

```ts
.where(
  and(
    eq(notifications.id, id),
    or(
      eq(notifications.userId, req.authUser!.id),
      and(
        isNull(notifications.userId),
        eq(notifications.role, req.authUser!.role),
      ),
    ),
  ),
)
```

After `.returning()`, handle an empty result:

```ts
if (!updated) {
  res.status(404).json({ error: 'Notification not found.' });
  return;
}
```

This matches the ownership rule already used by the notification GET endpoint.

## P1 — data integrity and concurrency

### 11. `src/routes/ehrRoutes.ts` — serialize bed allocation

In the room assignment transaction, add `.for('update')` to the room lookup:

```ts
const [room] = await tx
  .select()
  .from(hospitalRooms)
  .where(eq(hospitalRooms.id, roomId))
  .limit(1)
  .for('update');
```

Immediately after checking that the room exists, check whether the patient already has an active room assignment:

```ts
const [activePatientAssignment] = await tx
  .select({ id: roomAssignments.id })
  .from(roomAssignments)
  .where(
    and(
      eq(roomAssignments.patientId, parsed.data.patientId),
      eq(roomAssignments.status, 'active'),
    ),
  )
  .limit(1);

if (activePatientAssignment) throw new Error('PATIENT_ALREADY_ADMITTED');
```

Keep the existing room capacity check and increment in the same transaction. Add this catch branch:

```ts
if (msg === 'PATIENT_ALREADY_ADMITTED') {
  res.status(409).json({ error: 'This patient already has an active room assignment.' });
  return;
}
```

For defence in depth, add partial unique indexes through a migration (first check and resolve any existing duplicate active rows):

```sql
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_room_bed
  ON room_assignments (room_id, bed_label)
  WHERE status = 'active';

CREATE UNIQUE INDEX IF NOT EXISTS uq_active_patient_room_assignment
  ON room_assignments (patient_id)
  WHERE status = 'active';

ALTER TABLE hospital_rooms
  ADD CONSTRAINT chk_room_bed_counts
  CHECK (occupied_beds >= 0 AND occupied_beds <= bed_count);
```

The discharge transaction should also lock the active assignment row and its room row before changing either one. This prevents two simultaneous discharge requests from decrementing the bed count twice.

In the discharge transaction, add `.for('update')` after `.limit(1)` on the active assignment select. Then load and lock the room in the same transaction before decrementing it:

```ts
const [assign] = await tx
  .select()
  .from(roomAssignments)
  .where(and(eq(roomAssignments.id, id), eq(roomAssignments.status, 'active')))
  .limit(1)
  .for('update');
if (!assign) return null;

const [room] = await tx
  .select()
  .from(hospitalRooms)
  .where(eq(hospitalRooms.id, assign.roomId))
  .limit(1)
  .for('update');
```

When updating the assignment, keep the active-status condition in the `WHERE` clause and require `.returning()` to produce a row before decrementing `occupiedBeds`.

### 12. `src/routes/billingRoutes.ts` — lock invoices during payment operations

In the payment transaction, change the invoice lookup to:

```ts
const [inv] = await tx
  .select()
  .from(invoices)
  .where(eq(invoices.id, invoiceId))
  .limit(1)
  .for('update');
```

Keep the outstanding-balance calculation, payment insert, and invoice update inside that same transaction. This makes simultaneous payments serialize on the invoice row.

Do the same in concession creation/approval: lock the invoice row before calculating and updating the invoice total. In payment reversal, lock the payment row first, then lock its invoice row before recalculating the total of recorded payments. Use conditional updates such as `WHERE status = 'recorded'` when changing a payment to `reversed`, and verify that `.returning()` returned a row.

The invoice and receipt identifiers also use `COUNT(*) + 1`. Those counts can collide on simultaneous requests even when the invoice rows are locked (two users may create invoices for different patients). With the current numbering design, the smallest safe fix is a transaction-level advisory lock before each count:

```ts
// In invoice creation, immediately before counting invoices:
await tx.execute(sql`SELECT pg_advisory_xact_lock(8003)`);

// In payment creation, immediately before counting payments:
await tx.execute(sql`SELECT pg_advisory_xact_lock(8004)`);
```

Use different lock keys for other `COUNT(*) + 1` generators: appointment codes in `clinicalRoutes.ts` (`8001`) and prescription codes (`8002`). Keep the count and insert inside the same transaction. A dedicated PostgreSQL sequence is a better long-term design, but the lock is a minimal change compatible with the current code.

### 13. `src/routes/billingRoutes.ts` — enforce billing permission on invoice listing and concession requests

Inside `GET /invoices`, after reading `user`, add:

```ts
if (user.role === 'staff' && (!isStaffApproved(user) || !user.staffCanManageBilling)) {
  res.status(403).json({ error: 'Your staff account does not have billing access.' });
  return;
}
```

For the concession POST handler, add the same staff billing permission check before reading or changing an invoice. The existing `GET /invoices` currently blocks doctors and unapproved staff, but it does not check `staffCanManageBilling`.

### 14. `src/routes/billingRoutes.ts` — stop loading every invoice's child records

Add `inArray` to the `drizzle-orm` import. After loading `rows` in `GET /invoices`, return an empty list immediately when there are no invoices:

```ts
if (rows.length === 0) {
  res.json({ invoices: [] });
  return;
}

const invoiceIds = rows.map((row) => row.id);
const [allItems, allPayments, allConcessions] = await Promise.all([
  db.select().from(invoiceItems).where(inArray(invoiceItems.invoiceId, invoiceIds)),
  db.select().from(payments)
    .where(inArray(payments.invoiceId, invoiceIds))
    .orderBy(desc(payments.createdAt)),
  db.select().from(concessions)
    .where(inArray(concessions.invoiceId, invoiceIds))
    .orderBy(desc(concessions.createdAt)),
]);
```

Remove the previous unfiltered `select().from(invoiceItems/payments/concessions)` queries. Keep the existing Map grouping code.

### 15. `src/routes/ehrRoutes.ts` and `src/routes/clinicalRoutes.ts` — scope prescription-item queries

Add `inArray` to the Drizzle imports in both files.

In `ehrRoutes.ts`, replace the broad prescription-item fetch and JavaScript filtering with:

```ts
const rxIds = rxRows.map((row) => row.id);
const items = rxIds.length
  ? await db
      .select()
      .from(prescriptionItems)
      .where(inArray(prescriptionItems.prescriptionId, rxIds))
  : [];

const itemsByRx = new Map<number, typeof items>();
for (const item of items) {
  const list = itemsByRx.get(item.prescriptionId) ?? [];
  list.push(item);
  itemsByRx.set(item.prescriptionId, list);
}
```

In `clinicalRoutes.ts`, after loading `rows`, fetch only those prescription items:

```ts
const prescriptionIds = rows.map((row) => row.id);
const allItems = prescriptionIds.length
  ? await db
      .select()
      .from(prescriptionItems)
      .where(inArray(prescriptionItems.prescriptionId, prescriptionIds))
  : [];
```

Then keep the existing Map grouping. Do not select every prescription item in the database for a user's prescription list.

### 16. `src/lib/hospitalRules.ts` — classify BMI before rounding

Replace `computePatientVitals()` with:

```ts
export function computePatientVitals(
  heightM: number,
  weightKg: number,
): { bmi: number; verdict: BmiVerdict } {
  if (!Number.isFinite(heightM) || heightM <= 0) {
    throw new Error('Height must be a positive number in meters.');
  }
  if (!Number.isFinite(weightKg) || weightKg <= 0) {
    throw new Error('Weight must be a positive number in kilograms.');
  }

  const rawBmi = weightKg / (heightM * heightM);
  const displayedBmi = Math.round(rawBmi * 100) / 100;

  return {
    bmi: displayedBmi,
    verdict: classifyBmi(rawBmi),
  };
}
```

Add a boundary test in `src/lib/hospitalRules.test.ts`:

```ts
test('BMI classification uses unrounded value at category boundary', () => {
  const result = computePatientVitals(2, 99.996); // raw BMI = 24.999
  assert.equal(result.bmi, 25);
  assert.equal(result.verdict, 'Normal');
});
```

The displayed value is rounded, but the category is selected from the unrounded BMI.

## P2 — test and environment setup

### 17. `package.json` — add a test script

The project currently has no `test` script. Add:

```json
"test": "tsx --test src/lib/hospitalRules.test.ts"
```

This uses the `tsx` dev dependency already listed in `package.json`.

### 18. `.env.example` — document actual database configuration

Remove the `INITIAL_ADMIN_EMAIL` setting because automatic email-based admin elevation is being removed. Add the variables actually required by `src/db/index.ts` and `src/db/drizzle.config.ts` (keep runtime credentials and migration/admin credentials clearly separated):

```dotenv
NODE_ENV=development
ENABLE_DEMO_ACCOUNTS=false
APP_URL=http://localhost:3000

SQL_HOST=localhost
SQL_DB_NAME=vijayalaxmi_hospital
SQL_USER=app_user
SQL_PASSWORD=replace_me
SQL_ADMIN_USER=migration_user
SQL_ADMIN_PASSWORD=replace_me
```

The application runtime reads `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_DB_NAME`; Drizzle migrations read `SQL_HOST`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`, and `SQL_DB_NAME`. `SQL_PORT` is not currently wired into the connection pool. Retain any Firebase variables required by your deployment.

## Apply and verify

1. Back up the development database.
2. Apply the staff-permission migration and room constraints migration only after checking existing duplicate assignments.
3. Update Drizzle schema and run your migration generation/check process.
4. Apply the code edits in P0 first.
5. Create an administrator manually through a controlled database operation.
6. Run `npm run lint`, `npm test`, and `npm run build` (or the equivalent package manager commands).
7. Add integration tests for patient EHR authorization, staff capability checks, notification ownership, concurrent room allocation, concurrent payment, and reset-token reuse.
8. Only then test with synthetic patient records. Do not use real patient information during development testing.

## Important scope note

These are targeted fixes for the highest-risk issues found in this source snapshot. They are not a substitute for a full clinical safety review, penetration test, or verification against your live Firebase/PostgreSQL configuration. In particular, medication administration rules must be confirmed against the hospital's actual clinical policy before release.
