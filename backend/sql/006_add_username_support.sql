-- SQLite cannot ALTER COLUMN, so rebuild the user table to make email nullable
-- and add a username column for the better-auth username plugin.
-- After applying, run: pnpm db:pull

PRAGMA foreign_keys=OFF;

CREATE TABLE "user_new" (
  "id"            TEXT NOT NULL PRIMARY KEY,
  "name"          TEXT NOT NULL,
  "email"         TEXT UNIQUE,
  "username"      TEXT UNIQUE,
  "emailVerified" BOOLEAN NOT NULL DEFAULT false,
  "image"         TEXT,
  "createdAt"     DATETIME NOT NULL,
  "updatedAt"     DATETIME NOT NULL
);

INSERT INTO "user_new" (id, name, email, emailVerified, image, createdAt, updatedAt)
  SELECT id, name, email, emailVerified, image, createdAt, updatedAt FROM "user";

DROP TABLE "user";
ALTER TABLE "user_new" RENAME TO "user";

PRAGMA foreign_keys=ON;
