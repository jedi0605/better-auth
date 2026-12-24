PRAGMA foreign_keys = OFF;

CREATE TABLE "clinic_members_new" (
  "id"         TEXT NOT NULL PRIMARY KEY,
  "clinic_id"  TEXT NOT NULL REFERENCES "clinics"("id"),
  "user_id"    TEXT NOT NULL,
  "role"       TEXT NOT NULL CHECK("role" IN ('clinic_admin', 'doctor', 'platform_admin')),
  "specialty"  TEXT,
  "license_no" TEXT,
  "joined_at"  TEXT NOT NULL
);

INSERT INTO "clinic_members_new" SELECT * FROM "clinic_members";
DROP TABLE "clinic_members";
ALTER TABLE "clinic_members_new" RENAME TO "clinic_members";

PRAGMA foreign_keys = ON;
