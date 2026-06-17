# Better Auth 資料表說明

Better Auth 的核心資料表共有 5 張，負責處理身份驗證、登入狀態、多種登入方式、驗證碼，以及雙因素驗證。

---

## 1. `user` — 使用者基本資料

每一個帳號對應一筆 `user` 記錄，是整個認證系統的核心。

| 欄位 | 說明 |
|---|---|
| `id` | 主鍵，Better Auth 自動產生的 UUID |
| `name` | 顯示名稱 |
| `email` | 電子信箱（唯一） |
| `emailVerified` | 信箱是否已驗證 |
| `image` | 頭像 URL（來自 OAuth 或手動設定） |
| `createdAt` / `updatedAt` | 建立與更新時間 |

> 這張表只存最基本的身份資訊，登入憑證（密碼、OAuth token）都在 `account` 表。

---

## 2. `session` — 登入 Session

使用者每次成功登入，都會產生一筆 session 記錄。

| 欄位 | 說明 |
|---|---|
| `id` | 主鍵 |
| `token` | Session token，存在 cookie 中，每次請求帶上來驗證身份（唯一） |
| `expiresAt` | 過期時間，過期後此 session 失效 |
| `ipAddress` | 使用者登入時的 IP |
| `userAgent` | 使用者的瀏覽器 / 裝置資訊 |
| `userId` | 關聯到哪位使用者（FK → user） |

> 刪除 user 時，cascade 會自動清除該使用者的所有 session。

---

## 3. `account` — 登入方式（Credential / OAuth）

一個 `user` 可以有多個 `account`，代表不同的登入方式（例如：密碼登入、Google 登入、GitHub 登入）。

| 欄位 | 說明 |
|---|---|
| `accountId` | 在該 provider 上的使用者 ID（如 Google sub） |
| `providerId` | 登入方式識別碼，例如 `"credential"`、`"google"`、`"github"` |
| `accessToken` / `refreshToken` | OAuth 的存取 token（密碼登入時為空） |
| `accessTokenExpiresAt` / `refreshTokenExpiresAt` | Token 過期時間 |
| `idToken` | OpenID Connect 的 ID token（如 Google） |
| `scope` | OAuth 授權範圍 |
| `password` | 密碼 hash（只有 `providerId = "credential"` 時才有值） |
| `userId` | 關聯到哪位使用者（FK → user） |

> 同一個 email 帳號可以同時支援密碼登入 + Google 登入，兩筆 account 都指向同一個 user。

---

## 4. `verification` — 驗證碼 / 魔法連結

暫時性的驗證記錄，用於信箱驗證、密碼重設、Magic Link 等一次性操作。

| 欄位 | 說明 |
|---|---|
| `identifier` | 驗證對象，通常是 email 地址 |
| `value` | 驗證碼或 token |
| `expiresAt` | 過期時間，過期後此筆記錄無效 |

> 使用場景：註冊時的「請驗證你的信箱」連結、「忘記密碼」重設連結、Magic Link 無密碼登入。每次驗證完成後，這筆記錄可以刪除。

---

## 5. `twoFactor` — 雙因素驗證（2FA）

啟用 2FA 的使用者，每人一筆記錄，儲存 TOTP 密鑰與備用碼。

| 欄位 | 說明 |
|---|---|
| `secret` | TOTP 密鑰（用於 Google Authenticator 等 App 產生 6 位數驗證碼） |
| `backupCodes` | 備用碼清單（JSON 字串），當使用者遺失 Authenticator App 時使用 |
| `userId` | 關聯到哪位使用者（FK → user） |

---

## 資料表關聯圖

```
user (1)
 ├──< session      (many)  — 登入 session
 ├──< account      (many)  — 登入方式 (密碼/OAuth)
 └──< twoFactor    (1)     — 2FA 設定

verification                — 獨立存在，不直接 FK 到 user
```

---

## 總結

| 表 | 用途 |
|---|---|
| `user` | 身份核心，每人一筆 |
| `session` | 管理登入狀態，支援多裝置 |
| `account` | 支援多種登入方式（密碼、OAuth） |
| `verification` | 一次性驗證流程（信箱驗證、密碼重設） |
| `twoFactor` | 雙因素驗證的密鑰儲存 |
