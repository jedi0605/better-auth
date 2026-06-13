# 診所管理平台 — Auth 系統設定手冊

多診所管理平台的後端 auth 系統。better-auth 負責核心認證（登入、Session、Email 驗證、密碼重設），診所管理與邀請機制由自訂資料表與 API 實作，不依賴 better-auth 的 organization plugin。

---

## 目錄

1. [技術棧](#技術棧)
2. [角色設計](#角色設計)
3. [專案結構](#專案結構)
4. [資料庫 Schema](#資料庫-schema)
5. [Step 1 — 前置需求](#step-1--前置需求)
6. [Step 2 — 建立專案結構](#step-2--建立專案結構)
7. [Step 3 — 安裝套件](#step-3--安裝套件)
8. [Step 4 — 設定 tsconfig.json 與 package.json](#step-4--設定-tsconfigjson-與-packagejson)
9. [Step 5 — 設定 .env](#step-5--設定-env)
10. [Step 6 — 初始化資料庫（db.ts）](#step-6--初始化資料庫-dbts)
11. [Step 7 — 設定 better-auth（auth.ts）](#step-7--設定-better-auth-authts)
12. [Step 8 — 設定 Email 輔助函式（email.ts）](#step-8--設定-email-輔助函式-emailts)
13. [Step 9 — 建立平台管理員帳號（seed.ts）](#step-9--建立平台管理員帳號-seedts)
14. [Step 10 — 實作 Middleware](#step-10--實作-middleware)
15. [Step 11 — 實作 API 路由](#step-11--實作-api-路由)
16. [Step 12 — 設定 Express 主程式（index.ts）](#step-12--設定-express-主程式-indexts)
17. [Step 13 — 前端頁面](#step-13--前端頁面)
18. [Step 14 — 測試清單](#step-14--測試清單)
19. [Step 15 — 切換正式 Email 服務（選配）](#step-15--切換正式-email-服務選配)
20. [Troubleshooting](#troubleshooting)

---

## 技術棧

| 層級 | 技術 | 說明 |
|------|------|------|
| Runtime | Node.js 26 | 最新穩定版 |
| 後端框架 | Express 5 | 輕量、設定簡單 |
| Auth 函式庫 | better-auth 1.x | TypeScript-first auth |
| 語言 | TypeScript（tsx） | 開發時不需編譯 |
| 資料庫 | SQLite（better-sqlite3） | 本機開發零設定 |
| Email（開發） | Nodemailer + Ethereal | 攔截信件，不實際寄出 |
| Email（正式） | Resend（選配） | 免費額度寬裕 |
| 前端 | 純 HTML + Fetch API | 無建置步驟 |

---

## 角色設計

| 角色 | 說明 | 儲存位置 |
|------|------|---------|
| `platform_admin` | 管理所有診所，可邀請診所管理員 | `users.role` |
| `clinic_admin` | 管理單一診所，可邀請醫師 | `clinic_members.role` |
| `doctor` | 可同時屬於多個診所 | `clinic_members.role` |

`platform_admin` 身份存在 better-auth `users` 表的自訂欄位 `role`。
`clinic_admin` 與 `doctor` 的身份存在自訂的 `clinic_members` 表，與 better-auth 無關。

---

## 專案結構

```
better-auth/
├── backend/
│   ├── src/
│   │   ├── index.ts              ← Express 主程式
│   │   ├── auth.ts               ← better-auth 設定
│   │   ├── db.ts                 ← SQLite 初始化 + 自訂 schema
│   │   ├── email.ts              ← Nodemailer 信件輔助函式
│   │   ├── seed.ts               ← 建立平台管理員帳號（執行一次）
│   │   ├── routes/
│   │   │   ├── clinics.ts        ← 診所 CRUD API
│   │   │   ├── invitations.ts    ← 邀請相關 API
│   │   │   └── me.ts             ← 目前登入者資訊 API
│   │   └── middleware/
│   │       ├── requireAuth.ts    ← 驗證已登入
│   │       ├── isPlatformAdmin.ts ← 驗證平台管理員
│   │       └── isClinicAdmin.ts  ← 驗證診所管理員
│   ├── .env                      ← 環境變數（不可 commit）
│   ├── .env.example              ← 範本（可 commit）
│   ├── package.json
│   └── tsconfig.json
├── frontend/
│   ├── login.html                ← 登入
│   ├── forgot-password.html      ← 忘記密碼
│   ├── reset-password.html       ← 重設密碼
│   ├── mfa.html                  ← MFA 驗證碼（MFA_ENABLED=true 時使用）
│   ├── invite.html               ← 發送邀請（診所管理員）
│   ├── accept-invite.html        ← 接受邀請（新帳號 / 已有帳號）
│   └── dashboard.html            ← 登入後首頁（依角色顯示內容）
└── README.md
```

---

## 資料庫 Schema

### better-auth 自動建立的表

better-auth 在第一次啟動時自動建立以下表，不需要手動建立：

| 表名 | 說明 |
|------|------|
| `user` | 用戶帳號（含自訂欄位 `role`） |
| `session` | 登入 Session |
| `account` | 第三方登入帳號關聯 |
| `verification` | Email 驗證 token |

### 自訂表（在 `db.ts` 手動建立）

**`clinics`** — 診所資料
```sql
id         TEXT PRIMARY KEY
name       TEXT NOT NULL
address    TEXT
phone      TEXT
created_at TEXT
```

**`clinic_members`** — 用戶與診所的多對多關聯
```sql
id         TEXT PRIMARY KEY
clinic_id  TEXT NOT NULL    -- → clinics.id
user_id    TEXT NOT NULL    -- → user.id（better-auth）
role       TEXT NOT NULL    -- 'clinic_admin' | 'doctor'
specialty  TEXT             -- 醫師專科（選填）
license_no TEXT             -- 執照號碼（選填）
joined_at  TEXT
```

**`invitations`** — 邀請記錄
```sql
id          TEXT PRIMARY KEY
token       TEXT UNIQUE NOT NULL  -- 安全隨機 token（64 字元）
email       TEXT NOT NULL         -- 受邀者 email
role        TEXT NOT NULL         -- 'clinic_admin' | 'doctor'
clinic_id   TEXT                  -- → clinics.id
invited_by  TEXT NOT NULL         -- → user.id（發送者）
status      TEXT NOT NULL         -- 'pending' | 'accepted' | 'expired'
expires_at  TEXT NOT NULL         -- 建立後 72 小時
created_at  TEXT
```

---

## Step 1 — 前置需求

### Node.js 26

使用版本管理工具安裝：

- **nvm**：`nvm install 26 && nvm use 26`
- **fnm**：`fnm install 26 && fnm use 26`

驗證：`node -v` 應顯示 `v26.x.x`

> **注意**：`better-sqlite3` 是原生模組。若 v26 的預建二進位不可用，安裝時會從原始碼編譯。macOS 需先安裝 Xcode Command Line Tools：`xcode-select --install`

### pnpm

```
npm install -g pnpm
```

驗證：`pnpm -v`

### VS Code（建議）

安裝擴充套件：
- **ESLint** — 即時顯示 TypeScript 錯誤
- **Live Server** — 一鍵啟動前端靜態伺服器

---

## Step 2 — 建立專案結構

在終端機執行：

```bash
mkdir -p better-auth/backend/src/routes better-auth/backend/src/middleware
mkdir -p better-auth/frontend

# 建立後端來源檔
touch better-auth/backend/src/index.ts
touch better-auth/backend/src/auth.ts
touch better-auth/backend/src/db.ts
touch better-auth/backend/src/email.ts
touch better-auth/backend/src/seed.ts
touch better-auth/backend/src/routes/clinics.ts
touch better-auth/backend/src/routes/invitations.ts
touch better-auth/backend/src/routes/me.ts
touch better-auth/backend/src/middleware/requireAuth.ts
touch better-auth/backend/src/middleware/isPlatformAdmin.ts
touch better-auth/backend/src/middleware/isClinicAdmin.ts

# 建立前端頁面
touch better-auth/frontend/login.html
touch better-auth/frontend/forgot-password.html
touch better-auth/frontend/reset-password.html
touch better-auth/frontend/mfa.html
touch better-auth/frontend/invite.html
touch better-auth/frontend/accept-invite.html
touch better-auth/frontend/dashboard.html
```

### 初始化後端 Node 專案

```bash
cd better-auth/backend
pnpm init
```

### 建立 .gitignore

在根目錄 `better-auth/` 建立 `.gitignore`：

```
node_modules
.env
dist
*.db
```

---

## Step 3 — 安裝套件

在 `backend/` 資料夾內執行：

### 正式依賴

```bash
pnpm add express better-auth better-sqlite3 nodemailer dotenv cors
```

| 套件 | 用途 |
|------|------|
| `express` | Web 框架 |
| `better-auth` | Auth 函式庫 |
| `better-sqlite3` | SQLite 驅動 |
| `nodemailer` | 寄送 Email |
| `dotenv` | 載入 .env 變數 |
| `cors` | 跨來源請求（CORS） |

### 開發依賴

```bash
pnpm add -D typescript tsx @types/express @types/nodemailer @types/cors @types/node @types/better-sqlite3
```

---

## Step 4 — 設定 tsconfig.json 與 package.json

### tsconfig.json

在 `backend/` 資料夾執行 `npx tsc --init` 產生初始設定，然後設定以下值：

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

加入 `"type": "module"` 與以下三個 scripts：

```json
{
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc",
    "start": "node dist/index.js"
  }
}
```

---

## Step 5 — 設定 .env

建立 `backend/.env`（**不可 commit**）與 `backend/.env.example`（可 commit）。

### .env 完整變數

| 變數 | 說明 | 範例 |
|------|------|------|
| `PORT` | Express 監聽埠 | `3000` |
| `DATABASE_URL` | SQLite 檔案路徑 | `./dev.db` |
| `BETTER_AUTH_SECRET` | Session 簽章密鑰（至少 32 字元） | 見下方產生方式 |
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

### 產生安全密鑰

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 取得 Ethereal 憑證（開發用免費假 SMTP）

1. 前往 [ethereal.email](https://ethereal.email)
2. 點擊 **Create Ethereal Account**（自動產生，不需填表單）
3. 將 Host、Port、Username、Password 填入 `.env`
4. 開發時在 `ethereal.email/messages` 查看所有攔截的信件

---

## Step 6 — 初始化資料庫（db.ts）

`db.ts` 負責建立 SQLite 連線，並建立三張自訂表。better-auth 的表（user、session 等）由 auth 物件在 Step 7 自動建立，不需手動處理。

### db.ts 的職責

1. 建立 SQLite 連線，指向 `DATABASE_URL`
2. 用 `CREATE TABLE IF NOT EXISTS` 建立 `clinics`、`clinic_members`、`invitations` 三張表
3. 匯出 `db` 物件供其他模組使用

---

## Step 7 — 設定 better-auth（auth.ts）

`auth.ts` 建立並匯出一個 `auth` 物件，Express 主程式將用它處理所有 `/api/auth/*` 請求。

### 基本設定

| 設定 | 說明 |
|------|------|
| `database` | 指向 `DATABASE_URL` 的 SQLite 檔案 |
| `secret` | `BETTER_AUTH_SECRET` |
| `baseURL` | `BETTER_AUTH_URL` |
| `trustedOrigins` | `[FRONTEND_URL]` |

### 用戶自訂欄位

在 `user.additionalFields` 加入 `role` 欄位，預設值為 `"user"`，平台管理員為 `"platform_admin"`：

```typescript
user: {
  additionalFields: {
    role: {
      type: 'string',
      defaultValue: 'user',
    }
  }
}
```

### Plugin 1 — `emailAndPassword`

啟用 email + 密碼登入與忘記密碼功能。

- **`requireEmailVerification: true`** — 未驗證 email 的帳號無法登入
- **`sendResetPasswordEmail`** — 呼叫 `email.ts` 的 `sendPasswordResetEmail`

### Plugin 2 — `emailVerification`

在帳號建立時寄出驗證信。

- **`sendVerificationEmail`** — 呼叫 `email.ts` 的 `sendVerificationEmail`
- **`autoSignInAfterVerification: true`** — 驗證後自動登入，不需再次手動登入

### Plugin 3 — `twoFactor`（選配，由 `MFA_ENABLED` 控制）

用 `process.env.MFA_ENABLED === 'true'` 動態決定是否載入：

```typescript
const plugins = [
  emailAndPassword({ ... }),
  emailVerification({ ... }),
  ...(process.env.MFA_ENABLED === 'true' ? [twoFactor({ ... })] : [])
]
```

啟用時設定：
- **`issuer`** — 顯示在驗證器 App 的名稱
- **`otpOptions.sendOTP`** — 呼叫 `email.ts` 的 `sendMfaOtp`

> MFA 需每個用戶個別啟用。在 dashboard 提供「啟用 MFA」按鈕，呼叫 `POST /api/auth/two-factor/enable`。

---

## Step 8 — 設定 Email 輔助函式（email.ts）

`email.ts` 建立一個共用 Nodemailer transporter，並匯出所有寄信函式。

### Transporter

在模組載入時用 `.env` 的 SMTP 設定建立一個 transporter 物件，所有信件共用，不要每次寄信都重新建立。

### 信件函式

**`sendVerificationEmail(to: string, link: string)`**
- 主旨：「請驗證您的 Email」
- 內容：說明需點擊連結啟用帳號，提供可點擊按鈕與純文字連結

**`sendPasswordResetEmail(to: string, link: string)`**
- 主旨：「重設您的密碼」
- 內容：說明收到密碼重設請求，連結有效期限（通常 1 小時），提醒若未申請可忽略

**`sendClinicAdminInvitation(to: string, clinicName: string, inviterName: string, acceptLink: string)`**
- 主旨：「您已受邀成為 [clinicName] 的管理員」
- 內容：說明誰發出邀請、診所名稱，提供接受邀請連結

**`sendDoctorInvitation(to: string, clinicName: string, inviterName: string, acceptLink: string)`**
- 主旨：「[inviterName] 邀請您加入 [clinicName]」
- 內容：說明邀請來源與診所，提供接受邀請連結

**`sendMfaOtp(to: string, code: string)`**（`MFA_ENABLED=true` 時需要）
- 主旨：「您的登入驗證碼」
- 內容：顯眼展示 6 位數驗證碼，說明幾分鐘後失效

---

## Step 9 — 建立平台管理員帳號（seed.ts）

better-auth 使用 **argon2** 雜湊密碼，無法直接在資料庫插入明文密碼。`seed.ts` 透過 better-auth 的內部 API 建立帳號，確保密碼正確雜湊。

### 使用方式

確認 `.env` 的 `ADMIN_EMAIL` 和 `ADMIN_PASSWORD` 已填妥，然後執行：

```bash
pnpm tsx src/seed.ts
```

### seed.ts 的邏輯

1. 呼叫 `auth.api.signUpEmail` 建立帳號
2. 直接更新 `user` 表，將 `role` 設為 `'platform_admin'`
3. 輸出成功訊息後結束

> 這個腳本只需執行一次。若重複執行，因 email 唯一約束，第二次建立會失敗，可安全忽略該錯誤。

---

## Step 10 — 實作 Middleware

### `requireAuth.ts`

呼叫 `auth.api.getSession` 取得當前 Session。若無 Session，回傳 HTTP 401。若有 Session，將 `user` 物件附加到 `req`（透過型別擴充），呼叫 `next()`。

### `isPlatformAdmin.ts`

在 `requireAuth` 之後執行。檢查 `req.user.role === 'platform_admin'`，若不符合回傳 HTTP 403。

### `isClinicAdmin.ts`

在 `requireAuth` 之後執行。從路由參數取得 `clinicId`，查詢 `clinic_members` 表確認當前用戶的 `role` 為 `'clinic_admin'`，若不符合回傳 HTTP 403。

---

## Step 11 — 實作 API 路由

### 邀請 API（`routes/invitations.ts`）

**`POST /api/invitations`** — 發送邀請

- 驗證：`requireAuth` + 角色判斷（`platform_admin` 或 `clinic_admin`）
- `platform_admin` 可邀請 `clinic_admin`（需提供 `clinic_id`）
- `clinic_admin` 只能邀請 `doctor`（限自己管理的診所）
- 產生 64 字元隨機 token：`randomBytes(32).toString('hex')`
- 有效期：72 小時
- 寫入 `invitations` 表後，根據角色呼叫對應的信件函式
- 信件連結格式：`FRONTEND_URL/accept-invite.html?token=<token>`

**`GET /api/invitations/:token`** — 驗證 token

- 查詢 `invitations` 表，找出對應 token
- 若不存在、已接受、或已過期，回傳 HTTP 400
- 成功則回傳邀請資訊（診所名稱、角色）供前端顯示

**`POST /api/invitations/:token/accept`** — 接受邀請

1. 驗證 token 有效性
2. 查詢 `user` 表是否有相同 email 的帳號：
   - **已有帳號**：直接新增 `clinic_members` 記錄（用戶不需重新建立帳號）
   - **無帳號**：呼叫 `auth.api.signUpEmail` 建立帳號，再新增 `clinic_members` 記錄
3. 更新 `invitations.status` 為 `'accepted'`
4. 回傳成功

### 診所 API（`routes/clinics.ts`）

| Method | Path | Middleware | 說明 |
|--------|------|-----------|------|
| `POST` | `/api/clinics` | `requireAuth`, `isPlatformAdmin` | 建立診所 |
| `GET` | `/api/clinics` | `requireAuth`, `isPlatformAdmin` | 列出所有診所 |
| `GET` | `/api/clinics/:id/members` | `requireAuth`, `isClinicAdmin` | 列出診所成員 |

### 用戶 API（`routes/me.ts`）

**`GET /api/me`** — 取得目前登入者資訊

- 呼叫 `auth.api.getSession` 取得用戶
- 若無 Session，回傳 HTTP 401
- 成功則回傳：
  ```json
  {
    "id": "...",
    "name": "...",
    "email": "...",
    "role": "platform_admin | user",
    "clinics": [
      { "id": "...", "name": "...", "role": "clinic_admin | doctor" }
    ]
  }
  ```
- `clinics` 陣列由查詢 `clinic_members` JOIN `clinics` 取得

### better-auth 自動提供的 Endpoint（參考）

| Method | Path | 功能 |
|--------|------|------|
| `POST` | `/api/auth/sign-in/email` | 登入 |
| `POST` | `/api/auth/sign-out` | 登出 |
| `GET` | `/api/auth/verify-email` | Email 驗證（token 在 query string） |
| `POST` | `/api/auth/forget-password` | 申請密碼重設信 |
| `POST` | `/api/auth/reset-password` | 設定新密碼 |
| `POST` | `/api/auth/two-factor/send-otp` | 寄出 MFA 驗證碼 |
| `POST` | `/api/auth/two-factor/verify-otp` | 驗證 MFA 驗證碼 |
| `GET` | `/api/auth/session` | 取得當前 Session |

---

## Step 12 — 設定 Express 主程式（index.ts）

依序設定以下內容：

1. **載入環境變數** — `import 'dotenv/config'` 必須在最頂端，在所有使用 `process.env` 的 import 之前
2. **建立 Express app**
3. **CORS** — `origin: FRONTEND_URL`, `credentials: true`（跨來源請求需要帶 cookie）
4. **JSON body parser** — `express.json()`
5. **掛載 better-auth handler** — 處理所有 `/api/auth/*` 請求
6. **掛載自訂路由** — `/api/me`、`/api/clinics`、`/api/invitations`
7. **啟動伺服器** — `app.listen(PORT)`

---

## Step 13 — 前端頁面

所有頁面使用瀏覽器原生 `fetch` API。每個 fetch 呼叫都必須加上 `{ credentials: 'include' }` 才能帶送 Session cookie。

### `login.html` — 登入

表單欄位：Email、密碼

Submit 後：
1. `POST /api/auth/sign-in/email` with `{ email, password }`
2. 若回應包含 MFA 重導標記（`twoFactorRedirect: true`）→ 跳轉 `mfa.html`
3. 登入成功 → 跳轉 `dashboard.html`
4. 錯誤 → 顯示錯誤訊息

### `forgot-password.html` — 忘記密碼

表單欄位：Email

Submit 後：
1. `POST /api/auth/forget-password` with `{ email }`
2. 無論成功或失敗，統一顯示：「若此 Email 有帳號，重設連結已寄出」（防止帳號枚舉攻擊）

### `reset-password.html` — 重設密碼

頁面載入時讀取 URL 的 `token` 參數，若無 token 顯示錯誤。

表單欄位：新密碼、確認新密碼

Submit 後：
1. 驗證兩次密碼相同
2. `POST /api/auth/reset-password` with `{ token, newPassword }`
3. 成功 → 顯示「密碼重設成功」並提供登入頁連結

### `mfa.html` — MFA 驗證碼（`MFA_ENABLED=true` 時使用）

頁面載入時自動呼叫 `POST /api/auth/two-factor/send-otp`，顯示「驗證碼已寄出」。

表單欄位：6 位數驗證碼

Submit 後：
1. `POST /api/auth/two-factor/verify-otp` with `{ code }`
2. 成功 → 跳轉 `dashboard.html`
3. 失敗 → 顯示「無效或已過期的驗證碼」

### `invite.html` — 發送邀請（診所管理員）

頁面載入時呼叫 `GET /api/me`，若 401 → 跳轉 `login.html`。

表單欄位：受邀者 Email

Submit 後：
1. `POST /api/invitations` with `{ email, role: 'doctor', clinicId: '...' }`
2. 成功 → 顯示「邀請已發送」
3. 失敗 → 顯示錯誤訊息

### `accept-invite.html` — 接受邀請

頁面載入時讀取 URL 的 `token` 參數，呼叫 `GET /api/invitations/:token` 取得邀請資訊（診所名稱、角色）。

判斷用戶狀態：
- **已登入**：直接顯示「加入診所」按鈕，呼叫 `POST /api/invitations/:token/accept`
- **未登入**：顯示表單填寫姓名 + 密碼（若新用戶）或僅顯示登入提示（若已有帳號）

Submit 後呼叫 `POST /api/invitations/:token/accept`，成功後跳轉 `dashboard.html`。

### `dashboard.html` — 首頁（依角色顯示）

頁面載入時呼叫 `GET /api/me`，若 401 → 跳轉 `login.html`。

依角色顯示不同內容：
- `platform_admin` → 顯示診所管理介面
- `clinic_admin` → 顯示所屬診所成員列表與邀請醫師功能
- `doctor` → 顯示所屬診所清單

加入**登出**按鈕：呼叫 `POST /api/auth/sign-out`，跳轉 `login.html`。

---

## Step 14 — 測試清單

### 啟動後端

```bash
cd backend
pnpm dev
```

瀏覽器開啟 `http://localhost:3000/api/auth/session`，應看到 `{ "session": null, "user": null }`。

### 啟動前端

**VS Code Live Server（建議）**：右鍵點選 `frontend/login.html` → Open with Live Server

**Terminal**：`npx serve frontend`（調整 `FRONTEND_URL` 對應埠號）

---

### 平台管理員流程

- [ ] 執行 `pnpm tsx src/seed.ts` 建立平台管理員帳號
- [ ] 登入 `login.html`，確認可進入 `dashboard.html`
- [ ] 建立診所（呼叫 `POST /api/clinics`）
- [ ] 邀請診所管理員（呼叫 `POST /api/invitations`）
- [ ] 確認 Ethereal 收到診所管理員邀請信

---

### 診所管理員流程

- [ ] 點擊邀請信連結，進入 `accept-invite.html`
- [ ] 填寫姓名與密碼，接受邀請
- [ ] 確認跳轉 `dashboard.html`，顯示所屬診所
- [ ] 邀請醫師（新 email）
- [ ] 邀請醫師（已有帳號的 email）
- [ ] 確認兩種情況醫師都出現在成員列表

---

### 醫師流程

- [ ] 醫師收到多個診所的邀請信
- [ ] 接受第一個邀請（建立帳號）
- [ ] 接受第二個邀請（已有帳號，直接加入）
- [ ] 確認 `GET /api/me` 回傳兩個診所

---

### Auth 基本流程

- [ ] 忘記密碼 → 收到重設信 → 成功重設 → 新密碼可登入
- [ ] Email 驗證連結正常運作

---

### MFA 流程（`MFA_ENABLED=true` 時）

- [ ] 登入後跳轉 `mfa.html`
- [ ] 確認 Ethereal 收到 OTP 信
- [ ] 輸入正確驗證碼後跳轉 `dashboard.html`
- [ ] 輸入錯誤驗證碼顯示錯誤訊息

---

## Step 15 — 切換正式 Email 服務（選配）

### 使用 Resend（建議）

1. 在 [resend.com](https://resend.com) 建立帳號（免費額度 3,000 封/月）
2. 驗證寄件網域
3. 產生 API 金鑰
4. 安裝套件：`pnpm add resend`
5. 在 `email.ts` 將 Nodemailer transporter 替換為 Resend client
6. 在 `.env` 加入 `RESEND_API_KEY`，更新 `EMAIL_FROM` 為已驗證的寄件地址
7. 移除 `.env` 的 Ethereal 相關變數

### 使用其他 SMTP 服務

只需更新 `.env` 的四個變數，不需改動程式碼：

- `EMAIL_HOST`：如 `smtp.sendgrid.net`、`smtp.mailgun.org`
- `EMAIL_PORT`：`587`（TLS）或 `465`（SSL）
- `EMAIL_USER`、`EMAIL_PASS`：服務商提供的憑證

---

## Troubleshooting

**`Cannot find module 'better-sqlite3'`**
在 `backend/` 執行 `pnpm install`，若仍失敗執行 `pnpm rebuild better-sqlite3`。

**瀏覽器出現 CORS 錯誤**
確認 `.env` 的 `FRONTEND_URL` 與瀏覽器網址列完全一致（包含埠號，結尾不加 `/`）。

**Ethereal 沒收到信**
確認 `.env` 的 `EMAIL_HOST`、`EMAIL_PORT`、`EMAIL_USER`、`EMAIL_PASS` 與 Ethereal 頁面顯示的完全相同。Ethereal 憑證每個 session 不同，重新整理 Ethereal 頁面即可取得當前憑證。

**`requireEmailVerification` 擋住登入**
這是預期行為。必須先點擊驗證信才能登入，至 Ethereal 查看驗證信並點擊連結。

**MFA 頁面沒出現**
MFA 需每個帳號個別啟用。登入後在 dashboard 呼叫 `POST /api/auth/two-factor/enable`，再重新登入測試。

**fetch 沒帶 cookie**
所有向後端的 `fetch` 呼叫都必須包含 `{ credentials: 'include' }`，否則瀏覽器不會在跨來源請求中附加 Session cookie。

**邀請 token 無效**
Token 有效期為 72 小時。若已過期需重新發送邀請。已接受的邀請 token 也無法重複使用。
