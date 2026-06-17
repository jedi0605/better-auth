# 業務邏輯文件

## 平台概覽

這是一個診所管理平台，採**邀請制**。角色分為三層：

| 角色 | 說明 |
|------|------|
| `caipa_admin` | 平台管理員，負責建立診所、邀請診所管理員 |
| `clinic_admin` | 診所管理員，負責管理診所成員、邀請醫師 |
| `provider` | 醫師 / Provider，擁有 NPI 號碼 |

---

## 平台管理員識別方式

平台管理員**不是**透過 BetterAuth 的 role 欄位標示，而是透過 `clinic_members` 表判斷：

- 系統存在一個 sentinel 診所：**CAIPA Platform Clinic**（`id = '1'`）
- 若某使用者在此診所的 `clinic_members` 中有 `role = 'caipa_admin'` 且 `status = 'active'`，即為平台管理員
- `GET /api/me` 回傳的 `isPlatformAdmin: true` 即根據此邏輯產生

**潛在風險：** 所有診所清單查詢需過濾掉 `clinic_id = '1'`，避免 CAIPA 診所被一般使用者看見。

---

## 資料模型

### `providers`（NPI 資料）

| 欄位 | 型別 | 說明 |
|------|------|------|
| `id` | TEXT PK | UUID |
| `npi` | TEXT UNIQUE | 10 位 National Provider Identifier |
| `name` | TEXT | 醫師姓名 |
| `specialty` | TEXT? | 專科（選填） |
| `created_at` | TEXT | ISO 8601 |

Provider 是**獨立於診所**的實體，同一個 NPI 可在多個診所執業（透過多筆 `clinic_members` 關聯）。

### `clinic_members`（診所成員關係）

| 欄位 | 型別 | 說明 |
|------|------|------|
| `id` | TEXT PK | UUID |
| `clinic_id` | TEXT FK | 所屬診所 |
| `user_id` | TEXT? | BetterAuth user id，帳號開通前為 NULL |
| `invited_email` | TEXT? | 被邀請的 email，用於接受邀請時驗證 |
| `status` | TEXT | `'pending'` \| `'active'` |
| `role` | TEXT | `'clinic_admin'` \| `'provider'` \| `'caipa_admin'` |
| `provider_id` | TEXT? FK | 關聯的 NPI 資料（provider 角色才有） |
| `specialty` | TEXT? | 診所內專科覆寫（選填） |
| `license_no` | TEXT? | 執照號碼（選填） |
| `joined_at` | TEXT | ISO 8601 |

**重要：** `status = 'active'` 的記錄才被視為有效成員。所有授權 middleware 必須加上此條件。

### `invitations`（邀請 token）

| 欄位 | 型別 | 說明 |
|------|------|------|
| `id` | TEXT PK | UUID |
| `token` | TEXT UNIQUE | 隨機 32 bytes hex |
| `clinic_member_id` | TEXT FK | 對應的 clinic_member slot |
| `invited_by` | TEXT | 發送邀請者的 user id |
| `status` | TEXT | `'pending'` \| `'accepted'` \| `'expired'` |
| `expires_at` | TEXT | ISO 8601（建立後 72 小時） |
| `created_at` | TEXT | ISO 8601 |

---

## Provider 邀請流程

### 前提：Pending Slot 概念

系統中的 `clinic_member` 記錄**不一定**對應到一個已開通的帳號。可以存在 `user_id = NULL, status = 'pending'` 的記錄，代表一個「等待填入的位置」。

這些 pending slots 有兩種來源：
1. **平台初始化匯入**：系統啟動時批次建立（含 Clinic + NPI），等待日後邀請啟用
2. **邀請時當場建立**：Admin 在邀請流程中選角色、選 NPI，後端即時建立

---

### 情境 A：從現有 Pending Slot 邀請

適用於：系統初始化時已預先匯入診所成員資料（含 NPI），需要逐一發送邀請啟用帳號。

```
Admin 選取 pending slot（NPI + 姓名 已知）
  → 填入受邀者 email
  → POST /api/invitations { clinicMemberId, email }

後端：
  1. 驗 slot 存在、status='pending'、user_id=NULL
  2. 驗 Admin 有權限管理此診所
  3. 更新 clinic_member.invited_email = email
  4. 建立 invitation（token, clinic_member_id）
  5. 寄送邀請信（含 accept link）
```

---

### 情境 B：全新邀請（當場建立 Slot）

適用於：邀請一個系統中原本沒有記錄的新醫師。

```
Admin 選角色（clinic_admin / provider）
  若 provider：選現有 NPI 或新增 NPI
  → 填入受邀者 email
  → POST /api/invitations { clinicId, providerId?, email, role }

後端：
  1. 驗 Admin 有權限（clinic_admin 需要 platform admin 才能邀請）
  2. 建立 clinic_member（pending, user_id=NULL, provider_id）
  3. 更新 clinic_member.invited_email = email
  4. 建立 invitation（token, clinic_member_id）
  5. 寄送邀請信
```

**API 判斷邏輯：** `POST /api/invitations` body 含 `clinicMemberId` → 情境 A；含 `clinicId` → 情境 B。

---

### 接受邀請流程（兩種情境共用）

```
使用者點擊邀請信連結 → accept-invite.html?token=...
  → GET /api/invitations/:token
    回傳：{ email, role, clinicName, provider: { npi, name, specialty } | null }

若已有帳號（session 存在）：
  → 直接點擊「加入診所」

若無帳號：
  → 填寫姓名 + 密碼 → 建立 BetterAuth 帳號（emailVerified=true）

→ POST /api/invitations/:token/accept { name?, password? }

後端：
  1. 驗 invitation 未過期且 status='pending'
  2. 若 user 不存在：建立帳號
  3. 驗 user.email === clinic_member.invited_email（安全防護）
  4. 更新 clinic_member：user_id = user.id, status = 'active'
  5. 更新 invitation：status = 'accepted'
```

**安全防護：** 即使 token 洩漏，只有 `email` 與 `invited_email` 吻合的帳號才能成功接受。

---

## 授權架構

BetterAuth 負責**認證**（Authentication）：登入、session 管理、知道「我是誰」。

我們的 middleware 負責**授權**（Authorization）：「我有什麼權限」。

```
每次 API 請求：
  requireAuth      → 呼叫 BetterAuth 取得 session，得知 user.id
  isPlatformAdmin  → 查 clinic_members WHERE user_id=? AND clinic_id='1' AND role='caipa_admin' AND status='active'
  isClinicAdmin    → 查 clinic_members WHERE user_id=? AND clinic_id=:id AND role='clinic_admin' AND status='active'
```

每次請求都查 `clinic_members` 表，**不在 token/session 中快取角色**，確保角色變更即時生效。

---

## NPI 管理

- `GET /api/providers`：列出所有 NPI（requireAuth）
- `POST /api/providers`：新增 NPI（requireAuth）
- NPI 全域唯一（UNIQUE constraint on `npi` column）
- 同一 NPI 可透過多個 `clinic_members.provider_id` 出現在不同診所

---

## 種子資料（Seed）

執行 `pnpm seed` 會：
1. 建立平台管理員帳號（由 `.env` 的 `ADMIN_EMAIL` / `ADMIN_PASSWORD` 決定）
2. 確保 CAIPA Platform Clinic（`id='1'`）存在
3. 建立管理員的 `clinic_member`（`role='caipa_admin'`, `status='active'`）

Seed 設計為**冪等**：重複執行不會產生重複資料。
