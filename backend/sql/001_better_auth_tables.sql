CREATE TABLE IF NOT EXISTS "user" (
  "id"            TEXT NOT NULL PRIMARY KEY,
  "name"          TEXT NOT NULL,
  "email"         TEXT NOT NULL UNIQUE,
  "emailVerified" BOOLEAN NOT NULL DEFAULT false,
  "image"         TEXT,
  "createdAt"     DATETIME NOT NULL,
  "updatedAt"     DATETIME NOT NULL
);

CREATE TABLE IF NOT EXISTS "session" (
  "id"          TEXT NOT NULL PRIMARY KEY,
  "expiresAt"   DATETIME NOT NULL,
  "token"       TEXT NOT NULL UNIQUE,
  "createdAt"   DATETIME NOT NULL,
  "updatedAt"   DATETIME NOT NULL,
  "ipAddress"   TEXT,
  "userAgent"   TEXT,
  "userId"      TEXT NOT NULL,
  FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "account" (
  "id"                      TEXT NOT NULL PRIMARY KEY,
  "accountId"               TEXT NOT NULL,
  "providerId"              TEXT NOT NULL,
  "userId"                  TEXT NOT NULL,
  "accessToken"             TEXT,
  "refreshToken"            TEXT,
  "idToken"                 TEXT,
  "accessTokenExpiresAt"    DATETIME,
  "refreshTokenExpiresAt"   DATETIME,
  "scope"                   TEXT,
  "password"                TEXT,
  "createdAt"               DATETIME NOT NULL,
  "updatedAt"               DATETIME NOT NULL,
  FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "verification" (
  "id"         TEXT NOT NULL PRIMARY KEY,
  "identifier" TEXT NOT NULL,
  "value"      TEXT NOT NULL,
  "expiresAt"  DATETIME NOT NULL,
  "createdAt"  DATETIME,
  "updatedAt"  DATETIME
);

CREATE TABLE IF NOT EXISTS "twoFactor" (
  "id"          TEXT NOT NULL PRIMARY KEY,
  "secret"      TEXT NOT NULL,
  "backupCodes" TEXT NOT NULL,
  "userId"      TEXT NOT NULL,
  FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE
);
