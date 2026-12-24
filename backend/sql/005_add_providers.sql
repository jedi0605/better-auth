PRAGMA foreign_keys = OFF;

-- 1. providers table (NPI records)
CREATE TABLE IF NOT EXISTS "providers" (
  "id"         TEXT NOT NULL PRIMARY KEY,
  "npi"        TEXT NOT NULL UNIQUE,
  "name"       TEXT NOT NULL,
  "specialty"  TEXT,
  "created_at" TEXT NOT NULL
);

-- 2. Rebuild clinic_members: nullable user_id, plus status, invited_email, and provider_id
CREATE TABLE "clinic_members_new" (
  "id"             TEXT NOT NULL PRIMARY KEY,
  "clinic_id"      TEXT NOT NULL REFERENCES "clinics"("id"),
  "user_id"        TEXT,
  "invited_email"  TEXT,
  "status"         TEXT NOT NULL DEFAULT 'active'
                   CHECK("status" IN ('pending', 'active')),
  "role"           TEXT NOT NULL CHECK("role" IN ('clinic_admin', 'provider', 'platform_admin')),
  "provider_id"    TEXT REFERENCES "providers"("id"),
  "specialty"      TEXT,
  "license_no"     TEXT,
  "joined_at"      TEXT NOT NULL
);

INSERT INTO "clinic_members_new"(id, clinic_id, user_id, role, specialty, license_no, joined_at)
  SELECT id, clinic_id, user_id, role, specialty, license_no, joined_at FROM "clinic_members";

DROP TABLE "clinic_members";
ALTER TABLE "clinic_members_new" RENAME TO "clinic_members";

-- 3. Rebuild invitations: simplify to token + clinic_member_id
CREATE TABLE "invitations_new" (
  "id"               TEXT NOT NULL PRIMARY KEY,
  "token"            TEXT NOT NULL UNIQUE,
  "clinic_member_id" TEXT NOT NULL REFERENCES "clinic_members"("id"),
  "invited_by"       TEXT NOT NULL,
  "status"           TEXT NOT NULL DEFAULT 'pending'
                     CHECK("status" IN ('pending','accepted','expired')),
  "expires_at"       TEXT NOT NULL,
  "created_at"       TEXT NOT NULL
);

DROP TABLE "invitations";
ALTER TABLE "invitations_new" RENAME TO "invitations";

PRAGMA foreign_keys = ON;
