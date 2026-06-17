-- SQLite 不支援 ALTER COLUMN，需重建 user 表才能讓 email 變成 nullable
-- 同時加入 username 欄位供 better-auth username plugin 使用
-- 執行後請跑: pnpm db:pull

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
