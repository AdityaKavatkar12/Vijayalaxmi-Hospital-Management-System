# Targeted security and logic patch

This archive preserves the original application and applies the following targeted changes from the review:

- Demo accounts now require `NODE_ENV=development` and `ENABLE_DEMO_ACCOUNTS=true`.
- New staff profiles default to pending approval and no capabilities; staff registration grants no capabilities.
- Staff permission fields for clinical-record viewing, vitals recording, and medication administration were added.
- Staff authorization now fails closed when a staff profile is missing; admin privileges are no longer automatically granted by a hardcoded email.
- Firebase token authentication requires `email_verified=true`; email linking refuses to reassign an identity already linked to another Firebase UID.
- EHR reads are scoped to the patient's own account, an approved doctor's appointment/consultation relationship, or explicit staff clinical-record permission.
- Vitals and medication administration require specific capabilities; blood-pressure pairs are cross-validated; medication status and prescribed dates are checked.
- Staff invoice access now requires the billing capability.
- BMI classification uses the unrounded value.
- Added a test script and a staff least-privilege SQL migration.
- Removed the legacy Python patient prototype and sample patient JSON from the public assets directory.

## Required database action

Back up your database, review existing staff access, then apply `drizzle/0001_staff_least_privilege.sql` to the target PostgreSQL database. This migration deliberately clears existing staff permissions. Administrators must explicitly review and re-grant each permission. The Drizzle schema has been updated to match the new columns.

## Important validation status

This is a targeted patch, not a certification of production readiness. Integration tests against your actual Firebase and PostgreSQL configuration have not been run. Review the remaining items in `CODE_CHANGE_GUIDE.md`, especially atomic password-reset consumption, payment/room concurrency, invoice/prescription query scoping, and any other clinical write routes that need patient relationship checks. Do not use real patient data until those checks and deployment-specific tests are complete.
