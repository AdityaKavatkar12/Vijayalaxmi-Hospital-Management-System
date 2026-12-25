-- Review existing staff access before applying this migration.
ALTER TABLE staff_profiles
  ALTER COLUMN approval_status SET DEFAULT 'pending',
  ALTER COLUMN can_manage_patients SET DEFAULT false,
  ALTER COLUMN can_manage_appointments SET DEFAULT false,
  ALTER COLUMN can_manage_billing SET DEFAULT false;

ALTER TABLE staff_profiles
  ADD COLUMN IF NOT EXISTS can_view_clinical_records boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS can_record_vitals boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS can_administer_medication boolean NOT NULL DEFAULT false;

-- Existing staff permissions are intentionally revoked pending administrator review.
UPDATE staff_profiles
SET can_manage_patients = false,
    can_manage_appointments = false,
    can_manage_billing = false,
    can_view_clinical_records = false,
    can_record_vitals = false,
    can_administer_medication = false;
