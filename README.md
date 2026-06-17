# 診所管理平台 — Auth 系統設定手冊

多診所管理平台的後端 auth 系統。better-auth 負責核心認證（登入、Session、Email 驗證、密碼重設），診所管理與邀請機制由自訂資料表與 API 實作。

資料庫採用 **DB First** 方式：開發者先寫 SQL 建立自訂表，再用 `prisma db pull` 讓 Prisma 讀取資料庫結構並產生型別安全的 Client。

---

## 目錄

1. [技術棧](#技術棧)
2. [角色設計](#角色設計)
3. [專案結構](#專案結構)
4. [資料庫設計](#資料庫設計)
5. [Step 1 — 前置需求](#step-1--前置需求)
6. [Step 2 — 建立專案結構](#step-2--建立專案結構)
7. [Step 3 — 安裝套件](#step-3--安裝套件)
8. [Step 4 — 設定 tsconfig.json 與 package.json](#step-4--設定-tsconfigjson-與-packagejson)
9. [Step 5 — 設定 .env](#step-5--設定-env)
10. [Step 6 — 初始化資料庫（DB First）](#step-6--初始化資料庫-db-first)
11. [Step 7 — 設定 better-auth（auth.ts）](#step-7--設定-better-auth-authts)
12. [Step 8 — 設定 Prisma Client（db.ts）](#step-8--設定-prisma-client-dbts)
13. [Step 9 — 設定 Email 輔助函式（email.ts）](#step-9--設定-email-輔助函式-emailts)
14. [Step 10 — 建立平台管理員帳號（seed.ts）](#step-10--建立平台管理員帳號-seedts)
15. [Step 11 — 實作 Middleware](#step-11--實作-middleware)
16. [Step 12 — 實作 API 路由](#step-12--實作-api-路由)
17. [Step 13 — 設定 Express 主程式（index.ts）](#step-13--設定-express-主程式-indexts)
18. [Step 14 — 前端頁面](#step-14--前端頁面)
19. [Step 15 — 測試清單](#step-15--測試清單)
20. [Step 16 — 切換正式 Email 服務（選配）](#step-16--切換正式-email-服務選配)
21. [Troubleshooting](#troubleshooting)

---

## 技術棧

| 層級 | 技術 | 說明 |
|------|------|------|
| Runtime | Node.js 26 | 最新穩定版 |
| 後端框架 | Express 5 | 輕量、設定簡單 |
| Auth 函式庫 | better-auth 1.x | TypeScript-first auth |
| 語言 | TypeScript（tsx） | 開發時不需編譯 |
| 資料庫 | SQLite | 本機開發零設定 |
| ORM | Prisma 7（DB First + prismaAdapter） | 型別安全的資料庫操作，統一管理所有表 |
| Email（開發） | Nodemailer + Ethereal | 攔截信件，不實際寄出 |
| Email（正式） | Resend（選配） | 免費額度寬裕 |
| 前端 | 純 HTML + Fetch API | 無建置步驟 |

---

## 角色設計

| 角色 | 說明 | 識別方式 |
|------|------|---------|
| `platform_admin` | 管理所有診所，可邀請診所管理員 | `seed.ts` 建立，透過獨立機制識別（見 Step 10） |
| `clinic_admin` | 管理單一診所，可邀請醫師 | `clinic_members.role = 'clinic_admin'` |
| `doctor` | 可同時屬於多個診所 | `clinic_members.role = 'doctor'` |

> `user` 表不含 `role` 欄位，診所相關角色均透過 `clinic_members` 表識別。

---

## 專案結構

```
better-auth/
├── backend/
│   ├── sql/
│   │   ├── 001_better_auth_tables.sql  ← better-auth 所需表（user, session, account...）
│   │   ├── 002_custom_tables.sql       ← 自訂業務表（clinics, clinic_members, invitations）
│   │   └── 003_remove_user_role.sql    ← 移除 user.role 欄位（已執行）
│   ├── prisma/
│   │   └── schema.prisma             ← 由 prisma db pull 自動產生，不手動編輯
│   ├── prisma.config.ts              ← Prisma 7 設定（DATABASE_URL 在此，非 schema.prisma）
│   ├── src/
│   │   ├── index.ts                  ← Express 主程式
│   │   ├── auth.ts                   ← better-auth 設定（prismaAdapter）
│   │   ├── db.ts                     ← Prisma Client 單例
│   │   ├── email.ts                  ← Nodemailer 信件輔助函式
│   │   ├── seed.ts                   ← 建立平台管理員帳號（執行一次）
│   │   ├── routes/
│   │   │   ├── clinics.ts            ← 診所 CRUD API
│   │   │   ├── invitations.ts        ← 邀請相關 API
│   │   │   └── me.ts                 ← 目前登入者資訊 API
│   │   └── middleware/
│   │       ├── requireAuth.ts        ← 驗證已登入
│   │       ├── isPlatformAdmin.ts    ← 驗證平台管理員
│   │       └── isClinicAdmin.ts      ← 驗證診所管理員
│   ├── .env
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
├── frontend/
│   ├── login.html
│   ├── forgot-password.html
│   ├── reset-password.html
│   ├── mfa.html                      ← MFA_ENABLED=true 時使用
│   ├── invite.html
│   ├── accept-invite.html
│   └── dashboard.html
└── README.md
```

---

## 資料庫設計

### 資料庫分工

| 表 | 建立方式 | 誰操作 |
|----|---------|--------|
| `user`、`session`、`account`、`verification`、`twoFactor` | `001_better_auth_tables.sql` 手動執行 | better-auth（透過 prismaAdapter） |
| `clinics`、`clinic_members`、`invitations` | `002_custom_tables.sql` 手動執行 | Prisma Client |

全部共用同一個 `dev.db` 檔案，透過 `prismaAdapter` 統一連線，不需要 `better-sqlite3`。

### `clinics` — 診所資料

| 欄位 | 型別 | 說明 |
|------|------|------|
| `id` | TEXT PK | 唯一識別碼 |
| `name` | TEXT | 診所名稱 |
| `address` | TEXT | 地址（選填） |
| `phone` | TEXT | 電話（選填） |
| `created_at` | TEXT | 建立時間 |

### `clinic_members` — 用戶與診所多對多

| 欄位 | 型別 | 說明 |
|------|------|------|
| `id` | TEXT PK | 唯一識別碼 |
| `clinic_id` | TEXT | → clinics.id |
| `user_id` | TEXT | → better-auth user.id |
| `role` | TEXT | `clinic_admin` 或 `doctor` |
| `specialty` | TEXT | 醫師專科（選填） |
| `license_no` | TEXT | 執照號碼（選填） |
| `joined_at` | TEXT | 加入時間 |

### `invitations` — 邀請記錄

| 欄位 | 型別 | 說明 |
|------|------|------|
| `id` | TEXT PK | 唯一識別碼 |
| `token` | TEXT UNIQUE | 邀請連結 token（64 字元隨機） |
| `email` | TEXT | 受邀者 email |
| `role` | TEXT | `clinic_admin` 或 `doctor` |
| `clinic_id` | TEXT | → clinics.id（可 null） |
| `invited_by` | TEXT | → user.id（發送者） |
| `status` | TEXT | `pending` / `accepted` / `expired` |
| `expires_at` | TEXT | 建立後 72 小時 |
| `created_at` | TEXT | 建立時間 |

---

## Step 1 — 前置需求

### Node.js 26

```bash
# nvm
nvm install 26 && nvm use 26

# fnm
fnm install 26 && fnm use 26
```

驗證：`node -v` 應顯示 `v26.x.x`

### pnpm

```bash
npm install -g pnpm
```

驗證：`pnpm -v`

### VS Code（建議）

安裝擴充套件：
- **Prisma** — schema 語法高亮與自動補全
- **ESLint** — TypeScript 錯誤即時提示
- **Live Server** — 一鍵啟動前端靜態伺服器

---

## Step 2 — 建立專案結構

```bash
mkdir -p backend/sql
mkdir -p backend/src/routes backend/src/middleware
mkdir -p frontend

touch backend/src/index.ts backend/src/auth.ts backend/src/db.ts
touch backend/src/email.ts backend/src/seed.ts
touch backend/src/routes/clinics.ts
touch backend/src/routes/invitations.ts
touch backend/src/routes/me.ts
touch backend/src/middleware/requireAuth.ts
touch backend/src/middleware/isPlatformAdmin.ts
touch backend/src/middleware/isClinicAdmin.ts
touch backend/sql/001_better_auth_tables.sql backend/sql/002_custom_tables.sql

touch frontend/login.html frontend/forgot-password.html
touch frontend/reset-password.html frontend/mfa.html
touch frontend/invite.html frontend/accept-invite.html
touch frontend/dashboard.html
```

### 初始化 Node 專案

```bash
cd backend && pnpm init
```

### 建立 .gitignore

在根目錄建立 `.gitignore`：

```
node_modules
.env
dist
*.db
```

---

## Step 3 — 安裝套件

在 `backend/` 目錄內執行：

### 正式依賴

```bash
pnpm add express better-auth nodemailer dotenv cors @prisma/client
```

| 套件 | 用途 |
|------|------|
| `express` | Web 框架 |
| `better-auth` | Auth 函式庫 |
| `nodemailer` | 寄送 Email |
| `dotenv` | 載入 .env 變數 |
| `cors` | 跨來源請求 |
| `@prisma/client` | Prisma 型別安全資料庫 Client |

### 開發依賴

```bash
pnpm add -D typescript tsx prisma @types/express @types/nodemailer @types/cors @types/node
```

### pnpm 原生模組設定

在 `package.json` 加入以下區段，避免安裝時出現 `pnpm approve-builds` 互動式提示：

```json
"pnpm": {
  "onlyBuiltDependencies": ["@prisma/engines", "esbuild", "prisma"]
}
```

---

## Step 4 — 設定 tsconfig.json 與 package.json

### tsconfig.json

執行 `npx tsc --init`，然後設定以下值：

| 設定 | 值 |
|------|----|
| `target` | `ES2022` |
| `module` | `NodeNext` |
| `moduleResolution` | `NodeNext` |
| `strict` | `true` |
| `outDir` | `dist` |
| `rootDir` | `src` |
| `skipLibCheck` | `true` |
| `esModuleInterop` | `true` |

### package.json

加入 `"type": "module"` 與以下 scripts：

| Script | 指令 | 說明 |
|--------|------|------|
| `dev` | `tsx watch src/index.ts` | 開發模式 |
| `build` | `tsc` | 編譯 |
| `start` | `node dist/index.js` | 正式啟動 |
| `db:pull` | `prisma db pull && prisma generate` | 從 DB 更新 Prisma schema |
| `db:studio` | `prisma studio` | 開啟資料庫 GUI |

---

## Step 5 — 設定 .env

建立 `backend/.env`（**不可 commit**）與 `backend/.env.example`（可 commit）。

| 變數 | 說明 | 範例 |
|------|------|------|
| `PORT` | Express 監聽埠 | `3000` |
| `DATABASE_URL` | SQLite 檔案路徑（Prisma 格式） | `file:./dev.db` |
| `BETTER_AUTH_SECRET` | Session 簽章密鑰（至少 32 字元） | 見下方 |
| `BETTER_AUTH_URL` | 後端完整 URL | `http://localhost:3000` |
| `FRONTEND_URL` | 前端完整 URL | `http://localhost:5500` |
| `MFA_ENABLED` | 是否啟用 MFA | `false` |
| `ADMIN_EMAIL` | 平台管理員 email | `admin@example.com` |
| `ADMIN_PASSWORD` | 平台管理員密碼 | 強密碼 |
| `EMAIL_HOST` | SMTP 伺服器 | `smtp.ethereal.email` |
| `EMAIL_PORT` | SMTP 埠 | `587` |
| `EMAIL_USER` | SMTP 帳號 | Ethereal 提供 |
| `EMAIL_PASS` | SMTP 密碼 | Ethereal 提供 |
| `EMAIL_FROM` | 寄件人地址 | Ethereal 提供 |

> **注意**：`DATABASE_URL` 需加 `file:` 前綴，Prisma 才能識別 SQLite 檔案路徑。

### 產生安全密鑰

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 取得 Ethereal SMTP 憑證

1. 前往 [ethereal.email](https://ethereal.email)
2. 點擊 **Create Ethereal Account**（自動產生帳號）
3. 將 Host、Port、Username、Password 填入 `.env`
4. 開發時在 `ethereal.email/messages` 查看攔截的信件

---

## Step 6 — 初始化資料庫（DB First）

DB First 的核心概念：**SQL 是資料庫結構的唯一來源**，Prisma 負責讀取並產生型別，不負責建立或修改表。

```
SQL 檔 → sqlite3 執行 → pnpm db:pull → Prisma Client 型別更新
```

### 6-1. 初始化 Prisma

在 `backend/` 執行：

```bash
pnpm prisma init --datasource-provider sqlite
```

這會建立：
- `prisma/schema.prisma` — schema 定義（由 db:pull 自動維護）
- `prisma.config.ts` — Prisma 7 設定檔（DATABASE_URL 在此）

**Prisma 7 重要改變**：資料庫 URL 從 `schema.prisma` 移至 `prisma.config.ts`。
`schema.prisma` 的 datasource 區塊**不需要** `url` 欄位：

```prisma
datasource db {
  provider = "sqlite"
  // 沒有 url — Prisma 7 從 prisma.config.ts 讀取
}
```

`prisma.config.ts`（自動產生）：

```typescript
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: { url: process.env["DATABASE_URL"] },
});
```

若 `schema.prisma` 中有 `url = env("DATABASE_URL")` 這行，**必須刪除**，否則 Prisma 7 會報錯。

### 6-2. 撰寫 SQL 並建立資料庫

**`sql/001_better_auth_tables.sql`** — better-auth 所需的五張表：

```sql
CREATE TABLE IF NOT EXISTS "user" (
  "id"            TEXT NOT NULL PRIMARY KEY,
  "name"          TEXT NOT NULL,
  "email"         TEXT NOT NULL UNIQUE,
  "emailVerified" BOOLEAN NOT NULL DEFAULT false,   -- 不能用 INTEGER，否則 Prisma 推斷為 Int
  "image"         TEXT,
  "createdAt"     DATETIME NOT NULL,                -- 不能用 TEXT，否則 Prisma 推斷為 String
  "updatedAt"     DATETIME NOT NULL
);
-- session、account、verification、twoFactor 同理（見 sql/001_better_auth_tables.sql）
```

> **重要**：better-auth 的 prismaAdapter 傳入的是 `Boolean` 和 `DateTime`，Prisma 必須用對應型別才能寫入。SQLite 的 `INTEGER` 會被 Prisma 推斷為 `Int`（不是 `Boolean`），`TEXT` 會被推斷為 `String`（不是 `DateTime`），兩者都會導致 `PrismaClientValidationError`。

**`sql/002_custom_tables.sql`** — 自訂業務表：

```sql
CREATE TABLE IF NOT EXISTS "clinics" (
  "id"         TEXT NOT NULL PRIMARY KEY,
  "name"       TEXT NOT NULL,
  "address"    TEXT,
  "phone"      TEXT,
  "created_at" TEXT NOT NULL
);
-- clinic_members、invitations 同理（見 sql/002_custom_tables.sql）
```

> **重要**：所有 id 欄位必須為 `TEXT NOT NULL PRIMARY KEY`，加上 `NOT NULL` Prisma 才能正確推斷為非 nullable（`String` 而非 `String?`），否則 `@id` 會出錯。

### 6-3. 執行 SQL

可用以下任一方式執行兩個 SQL 檔：

**方式 A — 命令列（需安裝 sqlite3 CLI）**
```bash
sqlite3 dev.db < sql/001_better_auth_tables.sql
sqlite3 dev.db < sql/002_custom_tables.sql
```

**方式 B — DB Browser for SQLite（GUI 工具）**
1. 下載 [DB Browser for SQLite](https://sqlitebrowser.org)
2. 開啟 `backend/dev.db`（不存在會自動建立）
3. 切換到「Execute SQL」分頁
4. 依序貼上兩個 SQL 檔的內容並執行

### 6-4. 讓 Prisma 讀取 DB 結構

```bash
pnpm db:pull
```

此指令執行 `prisma db pull`（讀取 `dev.db` 所有表，更新 `prisma/schema.prisma`）再執行 `prisma generate`（產生 TypeScript 型別至 `src/generated/prisma/`）。

執行完成後，`prisma/schema.prisma` 會自動包含所有 8 張表的 model 定義。

> **重要**：`schema.prisma` 由工具自動產生，**不要手動編輯**。每次 SQL 有變動，重新執行 `pnpm db:pull` 即可。

### 6-5. 日後更新 Schema 的流程

當需要修改資料庫結構時：

1. 新增 SQL 檔（如 `sql/004_add_clinic_logo.sql`），寫入 `ALTER TABLE` 或新 `CREATE TABLE`
2. 執行 SQL（同 6-3）
3. 執行 `pnpm db:pull` 更新 Prisma schema 與型別

若 `pnpm db:pull` 因 schema.prisma 內容不一致而失敗，可用 `pnpm prisma db pull --force` 強制覆寫。

---

## Step 7 — 設定 better-auth（auth.ts）

`auth.ts` 建立並匯出 `auth` 物件，Express 主程式用它處理所有 `/api/auth/*` 請求。

better-auth 使用 **prismaAdapter**，透過同一個 Prisma Client 操作所有資料表（auth 表與自訂表共用同一個 DB 連線）。

```typescript
import { betterAuth } from 'better-auth'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import { twoFactor } from 'better-auth/plugins'
import { prisma } from './db.js'

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: 'sqlite' }),
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,
  trustedOrigins: [process.env.FRONTEND_URL!],
  emailAndPassword: { /* ... */ },
  emailVerification: { /* ... */ },
  plugins: process.env.MFA_ENABLED === 'true' ? [twoFactor()] : [],
})
```

### 基本設定

| 設定 | 說明 |
|------|------|
| `database` | `prismaAdapter(prisma, { provider: 'sqlite' })`，共用 Prisma Client |
| `secret` | `BETTER_AUTH_SECRET` |
| `baseURL` | `BETTER_AUTH_URL` |
| `trustedOrigins` | `[FRONTEND_URL]` |

### Plugin 1 — `emailAndPassword`

- **`requireEmailVerification: true`** — 未驗證 email 的帳號無法登入
- **`sendResetPasswordEmail`** — 呼叫 `email.ts` 的 `sendPasswordResetEmail`

### Plugin 2 — `emailVerification`

- **`sendVerificationEmail`** — 呼叫 `email.ts` 的 `sendVerificationEmail`
- **`autoSignInAfterVerification: true`** — 驗證後自動登入

### Plugin 3 — `twoFactor`（MFA，選配）

僅在 `MFA_ENABLED=true` 時載入：

- **`issuer`** — 應用程式名稱
- **`otpOptions.sendOTP`** — 呼叫 `email.ts` 的 `sendMfaOtp`

> MFA 需每個用戶個別啟用，在 dashboard 呼叫 `POST /api/auth/two-factor/enable`。

---

## Step 8 — 設定 Prisma Client（db.ts）

`db.ts` 建立並匯出一個共用的 Prisma Client 實例，同時供 `auth.ts`（prismaAdapter）與所有 routes 使用。

```typescript
import { PrismaClient } from '../generated/prisma/index.js'

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient }

export const prisma = globalForPrisma.prisma ?? new PrismaClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma

export default prisma
```

> **注意 import 路徑**：`'../generated/prisma'`，**不是** `'@prisma/client'`。
> 原因：`schema.prisma` 設定了 `output = "../src/generated/prisma"`，Prisma Client 輸出到專案內部，與 `@prisma/client` 套件無關。

---

## Step 9 — 設定 Email 輔助函式（email.ts）

建立一個共用 Nodemailer transporter，並匯出所有寄信函式。

### Transporter

在模組載入時用 `.env` 的 SMTP 設定建立 transporter，所有信件共用同一個實例。

### 四個信件函式

**`sendVerificationEmail(to, link)`**
- 主旨：「請驗證您的 Email」
- 內容：說明需點擊連結啟用帳號，提供可點擊按鈕與純文字連結

**`sendPasswordResetEmail(to, link)`**
- 主旨：「重設您的密碼」
- 內容：說明密碼重設請求，連結有效期限 1 小時，提醒若未申請可忽略

**`sendClinicAdminInvitation(to, clinicName, inviterName, acceptLink)`**
- 主旨：「您已受邀成為 [診所名稱] 的管理員」
- 內容：說明誰發出邀請、診所名稱，提供接受邀請連結

**`sendDoctorInvitation(to, clinicName, inviterName, acceptLink)`**
- 主旨：「[邀請者] 邀請您加入 [診所名稱]」
- 內容：說明邀請來源與診所，提供接受邀請連結

**`sendMfaOtp(to, code)`**（`MFA_ENABLED=true` 時需要）
- 主旨：「您的登入驗證碼」
- 內容：顯眼展示 6 位數驗證碼，說明有效期限

---

## Step 10 — 建立平台管理員帳號（seed.ts）

better-auth 使用 **argon2** 雜湊密碼，無法直接在資料庫插入明文密碼。`seed.ts` 透過 better-auth 的內部 API 建立帳號，確保密碼正確雜湊。

### 使用方式

確認 `.env` 的 `ADMIN_EMAIL` 和 `ADMIN_PASSWORD` 已填妥，執行：

```bash
pnpm tsx src/seed.ts
```

### seed.ts 的邏輯

1. 先查詢資料庫是否已有該 email 的帳號，若有則跳過
2. 呼叫 `auth.api.signUpEmail` 建立帳號
3. 輸出成功訊息（平台管理員身份透過獨立機制識別，不儲存在 `user.role`）

> `user` 表已移除 `role` 欄位。平台管理員的識別方式待後續決定（例如獨立 `platform_admins` 表）。

> 這個腳本設計為冪等（idempotent）— 重複執行不會產生重複帳號，CI/CD 部署時可放心每次都執行。

### 正式環境的執行時機

在 CI/CD pipeline 的部署步驟中，伺服器啟動前執行一次：

```bash
node dist/seed.js   # 套用 admin 帳號（已存在則跳過）
node dist/index.js  # 啟動伺服器
```

---

## Step 11 — 實作 Middleware

### `requireAuth.ts`

呼叫 `auth.api.getSession` 取得當前 Session。若無 Session，回傳 HTTP 401。若有 Session，將 `user` 物件附加到 `req`，呼叫 `next()`。

### `isPlatformAdmin.ts`

在 `requireAuth` 之後執行。確認當前用戶具有平台管理員權限，若不符合回傳 HTTP 403。

> `user` 表已移除 `role` 欄位，平台管理員識別機制待後續決定（可能是獨立 `platform_admins` 表）。

### `isClinicAdmin.ts`

在 `requireAuth` 之後執行。從路由參數取得 `clinicId`，用 Prisma Client 查詢 `clinic_members` 確認當前用戶的 `role` 為 `'clinic_admin'`，若不符合回傳 HTTP 403。

---

## Step 12 — 實作 API 路由

### 邀請 API（`routes/invitations.ts`）

**`POST /api/invitations`** — 發送邀請

- Middleware：`requireAuth`，再依角色判斷
  - `platform_admin` → 可邀請 `clinic_admin`，需提供 `clinicId`
  - `clinic_admin` → 只能邀請 `doctor`，限自己管理的診所
- 產生 64 字元隨機 token：`crypto.randomBytes(32).toString('hex')`
- 寫入 `invitations` 表，有效期 72 小時
- 根據角色呼叫對應信件函式，連結格式：`FRONTEND_URL/accept-invite.html?token=<token>`

**`GET /api/invitations/:token`** — 驗證 token

- 用 Prisma 查詢 `invitations` 表
- 若 token 不存在、已 accepted、或 `expires_at` 已過期 → HTTP 400
- 成功回傳邀請資訊（診所名稱、角色）

**`POST /api/invitations/:token/accept`** — 接受邀請

1. 驗證 token 有效性
2. 用 Prisma 查詢 `user` 表是否有相同 email 的帳號：
   - **已有帳號**：直接新增一筆 `clinic_members` 記錄，無需建立新帳號
   - **無帳號**：呼叫 `auth.api.signUpEmail` 建立帳號，再新增 `clinic_members`
3. 用 Prisma 更新 `invitations.status` 為 `'accepted'`

### 診所 API（`routes/clinics.ts`）

| Method | Path | Middleware | 說明 |
|--------|------|-----------|------|
| `POST` | `/api/clinics` | `requireAuth`, `isPlatformAdmin` | 建立診所，用 Prisma 寫入 `clinics` |
| `GET` | `/api/clinics` | `requireAuth`, `isPlatformAdmin` | 列出所有診所，用 Prisma 查詢 |
| `GET` | `/api/clinics/:id/members` | `requireAuth`, `isClinicAdmin` | 列出成員，JOIN `user` 取得姓名 email |

### 用戶 API（`routes/me.ts`）

**`GET /api/me`**

- `requireAuth`
- 用 Prisma 查詢 `clinic_members` JOIN `clinics`，取得用戶所屬診所清單
- 回傳：

```json
{
  "id": "...",
  "name": "...",
  "email": "...",
  "clinics": [
    { "id": "...", "name": "...", "role": "clinic_admin | doctor" }
  ]
}
```

### better-auth 自動提供的 Endpoint（參考）

| Method | Path | 功能 |
|--------|------|------|
| `POST` | `/api/auth/sign-in/email` | 登入 |
| `POST` | `/api/auth/sign-out` | 登出 |
| `GET` | `/api/auth/verify-email` | Email 驗證 |
| `POST` | `/api/auth/forget-password` | 申請密碼重設信 |
| `POST` | `/api/auth/reset-password` | 設定新密碼 |
| `POST` | `/api/auth/two-factor/send-otp` | 寄出 MFA 驗證碼 |
| `POST` | `/api/auth/two-factor/verify-otp` | 驗證 MFA 驗證碼 |
| `GET` | `/api/auth/session` | 取得當前 Session |

---

## Step 13 — 設定 Express 主程式（index.ts）

依序設定：

1. **載入環境變數** — `import 'dotenv/config'` 必須在最頂端
2. **建立 Express app**
3. **CORS** — `origin: FRONTEND_URL`，`credentials: true`
4. **JSON body parser** — `express.json()`
5. **better-auth handler** — 掛載到 `/api/auth`
6. **自訂路由** — 掛載 `/api/me`、`/api/clinics`、`/api/invitations`
7. **啟動伺服器** — `app.listen(PORT)`

---

## Step 14 — 前端頁面

所有頁面使用瀏覽器原生 `fetch`，每個 fetch 呼叫必須加 `{ credentials: 'include' }` 才能帶送 Session cookie。

### `login.html` — 登入

表單欄位：Email、密碼

Submit 後呼叫 `POST /api/auth/sign-in/email`：
- 若回應包含 MFA 標記（`twoFactorRedirect: true`）→ 跳轉 `mfa.html`
- 登入成功 → 跳轉 `dashboard.html`
- 錯誤 → 顯示錯誤訊息

### `forgot-password.html` — 忘記密碼

表單欄位：Email

Submit 後呼叫 `POST /api/auth/forget-password`，無論結果統一顯示：「若此 Email 有帳號，重設連結已寄出」（防止帳號枚舉攻擊）。

### `reset-password.html` — 重設密碼

頁面載入時讀取 URL 的 `token` 參數，若無 token 顯示錯誤。

表單欄位：新密碼、確認新密碼

Submit 後驗證兩次密碼相同，呼叫 `POST /api/auth/reset-password`。

### `mfa.html` — MFA 驗證碼（`MFA_ENABLED=true` 時使用）

頁面載入時自動呼叫 `POST /api/auth/two-factor/send-otp`，顯示「驗證碼已寄出」。

表單欄位：6 位數驗證碼

Submit 後呼叫 `POST /api/auth/two-factor/verify-otp`，成功後跳轉 `dashboard.html`。

### `invite.html` — 發送邀請（診所管理員）

頁面載入時呼叫 `GET /api/me`，若 401 → 跳轉 `login.html`。

表單欄位：受邀者 Email

Submit 後呼叫 `POST /api/invitations`。

### `accept-invite.html` — 接受邀請

頁面載入時讀取 URL 的 `token`，呼叫 `GET /api/invitations/:token` 取得邀請資訊。

判斷用戶狀態：
- **已登入**：直接顯示「加入診所」按鈕
- **未登入**：顯示填寫姓名 + 密碼的表單（新用戶）

Submit 後呼叫 `POST /api/invitations/:token/accept`，成功後跳轉 `dashboard.html`。

### `dashboard.html` — 首頁（依角色顯示）

頁面載入時呼叫 `GET /api/me`，若 401 → 跳轉 `login.html`。

依用戶身份顯示不同內容：
- 平台管理員 → 診所管理介面
- `clinic_admin`（透過 `clinics[].role` 判斷）→ 成員列表與邀請醫師功能
- `doctor`（透過 `clinics[].role` 判斷）→ 所屬診所清單

加入**登出**按鈕，呼叫 `POST /api/auth/sign-out`，跳轉 `login.html`。

---

## Step 15 — 測試清單

### 啟動服務

```bash
# 後端（backend/ 目錄）
pnpm dev
```

瀏覽器開啟 `http://localhost:3000/api/auth/session`，應看到 `{ "session": null, "user": null }`。

前端啟動：VS Code 右鍵 `frontend/login.html` → Open with Live Server

---

### 初始設定

- [ ] 執行 `sql/001_better_auth_tables.sql` 建立 auth 表
- [ ] 執行 `sql/002_custom_tables.sql` 建立自訂表
- [ ] `pnpm db:pull` 成功產生 `prisma/schema.prisma`（應有 8 個 model）
- [ ] `pnpm db:studio` 確認所有表都存在
- [ ] `pnpm dev` 啟動後 `GET /api/auth/session` 回傳 `{ session: null, user: null }`
- [ ] `pnpm tsx src/seed.ts` 建立平台管理員帳號

---

### 平台管理員流程

- [ ] 登入 `login.html`，確認跳轉 `dashboard.html`
- [ ] `GET /api/me` 回傳 `role: 'platform_admin'`
- [ ] `POST /api/clinics` 建立診所，確認 DB 有記錄
- [ ] `POST /api/invitations` 邀請診所管理員，確認 Ethereal 收到信

---

### 診所管理員流程

- [ ] 點擊邀請信連結，進入 `accept-invite.html`
- [ ] 填寫姓名與密碼，接受邀請
- [ ] 跳轉 `dashboard.html`，確認顯示所屬診所
- [ ] 邀請醫師（新 email）— 確認建立帳號 + 加入診所
- [ ] 邀請醫師（已有帳號的 email）— 確認直接加入，無重複帳號

---

### 醫師流程

- [ ] 接受來自兩個不同診所的邀請
- [ ] `GET /api/me` 回傳 `clinics` 陣列包含兩個診所

---

### Auth 基本流程

- [ ] 忘記密碼 → Ethereal 收到信 → 重設成功 → 新密碼可登入
- [ ] Email 驗證連結正常運作（Ethereal 收到驗證信）

---

### MFA 流程（`MFA_ENABLED=true` 時）

- [ ] 登入後跳轉 `mfa.html`
- [ ] Ethereal 收到 OTP 信
- [ ] 輸入正確驗證碼後跳轉 `dashboard.html`

---

## Step 16 — 切換正式 Email 服務（選配）

### 使用 Resend（建議）

1. 在 [resend.com](https://resend.com) 建立帳號（免費 3,000 封/月）
2. 驗證寄件網域
3. 產生 API 金鑰
4. 安裝：`pnpm add resend`
5. 在 `email.ts` 將 Nodemailer transporter 替換為 Resend client
6. `.env` 加入 `RESEND_API_KEY`，更新 `EMAIL_FROM`
7. 移除 Ethereal 相關變數

### 使用其他 SMTP 服務

只需更新 `.env` 的四個變數，不需改程式碼：
- `EMAIL_HOST`、`EMAIL_PORT`、`EMAIL_USER`、`EMAIL_PASS`

---

## Troubleshooting

**`datasource property url is no longer supported in schema files`**
Prisma 7 將 URL 設定移至 `prisma.config.ts`。刪除 `schema.prisma` datasource 區塊中的 `url = env("DATABASE_URL")` 這行。

**`prisma db pull` 沒抓到自訂表**
確認已執行 SQL 且 `DATABASE_URL` 指向正確的 `dev.db` 路徑（需有 `file:` 前綴）。

**`pnpm db:pull` 失敗（schema validation error）**
若 `schema.prisma` 內容不一致導致驗證失敗，執行 `pnpm prisma db pull --force` 強制覆寫。

**id 欄位被推斷為 `String?`（nullable）**
SQLite 的 `TEXT PRIMARY KEY`（沒有 `NOT NULL`）會讓 Prisma 推斷為 nullable，導致 `@id` 衝突。
解法：所有 id 欄位改為 `TEXT NOT NULL PRIMARY KEY`，重新執行 SQL 後跑 `pnpm db:pull`。

**瀏覽器出現 CORS 錯誤**
確認 `.env` 的 `FRONTEND_URL` 與瀏覽器網址列完全一致（含埠號，結尾不加 `/`）。

**Ethereal 沒收到信**
確認 `.env` 的 SMTP 設定與 Ethereal 頁面顯示的完全相同。Ethereal 憑證每個 session 不同，重新整理 Ethereal 頁面取得當前憑證。

**`requireEmailVerification` 擋住登入**
預期行為。需先點擊驗證信，至 Ethereal 查看並點擊連結。

**邀請 token 無效**
Token 有效期 72 小時，已過期需重新發送。已接受的 token 不可重複使用。

**fetch 沒帶 cookie**
所有向後端的 `fetch` 呼叫都必須包含 `{ credentials: 'include' }`。

**Prisma Client 型別不對**
執行 `pnpm db:pull` 重新從 DB 同步 schema，確保型別與實際資料表一致。
