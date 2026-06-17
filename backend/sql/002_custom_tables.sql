CREATE TABLE IF NOT EXISTS "clinics" (
  "id"         TEXT NOT NULL PRIMARY KEY,
  "name"       TEXT NOT NULL,
  "address"    TEXT,
  "phone"      TEXT,
  "created_at" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "clinic_members" (
  "id"         TEXT NOT NULL PRIMARY KEY,
  "clinic_id"  TEXT NOT NULL REFERENCES "clinics"("id"),
  "user_id"    TEXT NOT NULL,
  "role"       TEXT NOT NULL CHECK("role" IN ('clinic_admin', 'doctor')),
  "specialty"  TEXT,
  "license_no" TEXT,
  "joined_at"  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "invitations" (
  "id"         TEXT NOT NULL PRIMARY KEY,
  "token"      TEXT NOT NULL UNIQUE,
  "email"      TEXT NOT NULL,
  "role"       TEXT NOT NULL CHECK("role" IN ('clinic_admin', 'doctor')),
  "clinic_id"  TEXT REFERENCES "clinics"("id"),
  "invited_by" TEXT NOT NULL,
  "status"     TEXT NOT NULL DEFAULT 'pending' CHECK("status" IN ('pending','accepted','expired')),
  "expires_at" TEXT NOT NULL,
  "created_at" TEXT NOT NULL
);
