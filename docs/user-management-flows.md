# 使用者管理流程

本文件說明平台管理員邀請或建立使用者的兩種流程，以及登入機制，並整理實作上需注意的安全細節。

---

## 目錄

1. [帳號類型與登入方式](#帳號類型與登入方式)
2. [流程一：Email 邀請流程](#流程一email-邀請流程)
3. [流程二：Username 帳號建立流程](#流程二username-帳號建立流程)
4. [登入流程](#登入流程)
5. [注意事項與已知風險](#注意事項與已知風險)

---

## 帳號類型與登入方式

| 帳號類型 | 建立方式 | 登入方式 | 密碼重設 |
|---------|---------|---------|---------|
| Email 帳號 | 邀請信流程 | email + 密碼 | 寄重設信（self-service） |
| Username 帳號 | 平台管理員直接建立 | username + 密碼 | 需管理員手動重設 |

---

## 流程一：Email 邀請流程

適用角色：
- **平台管理員** 邀請 `clinic_admin`
- **診所管理員** 邀請 `provider`（醫師）

### 1-A 發送邀請

```
管理員（已登入）
  │
  ├─ 情境 A（已有 clinic_member slot）
  │   POST /api/invitations
  │   body: { clinicMemberId, email }
  │   → 更新 slot 的 invited_email
  │   → 建立 invitations 記錄（token, 72hr 有效）
  │   → 寄出邀請信（Nodemailer）
  │
  └─ 情境 B（全新邀請）
      POST /api/invitations
      body: { clinicId, role, email, providerId? }
      → 建立 clinic_members slot（status: 'pending', user_id: null）
      → 建立 invitations 記錄（token, 72hr 有效）
      → 寄出邀請信（Nodemailer）
```

Token 格式：`crypto.randomBytes(32).toString('hex')`（64 字元）

### 1-B 受邀者收信並接受

```
受邀者點擊邀請連結
  │
  GET /api/invitations/:token
  → 驗證 token（存在、pending、未過期）
  → 回傳 { email, role, clinicName, provider? }
  │
  ├─ 已有帳號（已登入）
  │   → 顯示「加入診所」按鈕
  │
  └─ 沒有帳號
      → 顯示填寫姓名 + 密碼的表單

受邀者提交
  │
  POST /api/invitations/:token/accept
  body: { name?, password? }
  │
  ├─ user 表中已有相同 email 的帳號
  │   → 直接綁定（不重複建立帳號）
  │
  └─ 沒有帳號
      → auth.api.signUpEmail（建立帳號）
      → 強制設定 emailVerified: true（邀請信已驗證身份）
      → clinic_members.user_id = 新 user.id
      → clinic_members.status = 'active'
      → invitations.status = 'accepted'
```

### 1-C Token 驗證規則

| 條件 | 結果 |
|------|------|
| token 不存在 | 400 Invalid token |
| status 不是 `pending` | 400 Invitation already used |
| `expires_at` 已過期 | 400 Invitation expired |
| 通過所有驗證 | 200，回傳邀請資訊 |

### 1-D Email 在哪個時間點、記到哪張表

這是理解後續 race condition 與帳號污染風險的關鍵。Email 字串與 `user` 帳號是**在不同時間點、寫入不同地方**：

| 時間點 | 動作 | email 去向 | `user` 表 |
|--------|------|-----------|----------|
| **發送邀請** | `POST /api/invitations` | 寫入 `clinic_members.invited_email` | **不動** |
| **接受邀請** | `POST /api/invitations/:token/accept` | `signUpEmail` 建立帳號，`user.email` 首次寫入 | **此時才建立** |

換句話說：發送邀請時 email 已被「記錄」（在業務表 `clinic_members`），但 `user` 帳號要等到受邀者實際接受時才建立。未被接受的邀請**不會**在 `user` 表留下任何記錄。這個「延遲建立」是刻意的設計，原因見[為什麼帳號在接受時才建立](#-設計權衡為什麼帳號在接受時才建立而非發送時)。

---

## 流程二：Username 帳號建立流程

適用情境：使用者**沒有 email**，由平台管理員直接建立帳號並告知登入憑證。

```
平台管理員（已登入）
  │
  POST /api/users
  body: { username, name, password }
  需要：requireAuth + isPlatformAdmin
  │
  ├─ username 已存在 → 409 Username already taken
  ├─ 缺少必填欄位 → 400
  ├─ 密碼少於 8 字元 → 400
  │
  └─ 通過驗證
      → auth.api.signUpUsername（建立帳號，email 為 null）
      → 201 { message: 'User created', userId }

管理員將 username + 初始密碼告知使用者（線下）
```

> **注意**：Username 帳號沒有 email，無法使用「忘記密碼」功能。密碼重設需由管理員透過後台操作。

---

## 登入流程

前端登入頁（`login.html`）使用單一輸入欄位「Email 或 User ID」。

```
使用者輸入 identifier + 密碼
  │
  前端判斷（identifier.includes('@')）
  │
  ├─ 含有 @（視為 email）
  │   POST /api/auth/sign-in/email
  │   body: { email: identifier, password }
  │   → better-auth emailAndPassword 處理
  │   → 需要 emailVerified: true 才能登入
  │
  └─ 不含 @（視為 username）
      POST /api/auth/sign-in/username
      body: { username: identifier, password }
      → better-auth username plugin 處理
      → 不受 emailVerification 限制

登入成功
  → 建立 Session（cookie）
  → 若 MFA_ENABLED=true 且已啟用 → 跳轉 mfa.html
  → 否則跳轉 dashboard.html
```

---

## 注意事項與已知風險

### ⚠️ Race Condition：同 email 並發接受邀請

**場景**：同一個 email 被邀請到兩個不同診所，受邀者同時在兩個分頁接受邀請。

**問題**：兩個請求都查到 `user = null`，接著同時嘗試建立帳號，第二個請求會因 `email UNIQUE` 約束觸發未處理的資料庫例外，回傳 500。

**現狀**：資料層不會損壞（UNIQUE 約束保護），但使用者會看到錯誤畫面。

**建議修法**（`routes/invitations.ts` accept handler）：
```typescript
try {
  await auth.api.signUpEmail({ body: { email: invitedEmail, password, name } })
  await prisma.user.update({ where: { email: invitedEmail }, data: { emailVerified: true } })
} catch {
  // 並發建立，email 已存在，fallthrough 取既有 user
}
user = await prisma.user.findUnique({ where: { email: invitedEmail } })
```

---

### ⚠️ 殭屍帳號風險：管理員帳號遭入侵

**場景**：若 `clinic_admin` 帳號被入侵，攻擊者可批量呼叫 `POST /api/invitations` 發送假 email，透過 accept 流程在 `user` 表建立大量無用帳號。

**現有緩解**：
- `requireEmailVerification: true`：殭屍帳號無法登入
- 邀請需要有效的管理員 Session

**建議加強**（目前尚未實作）：
- 每個診所每日邀請數量上限
- 重複 email 有 `pending` 邀請時拒絕重發
- 定期清理超過 N 天未驗證的帳號

---

### ✅ UUID 碰撞：不需擔心

`user.id` 使用 UUID v4（2¹²² 種可能值）。在本平台的使用規模下，碰撞機率可忽略不計。

---

### ✅ Email 重複建立：資料層有保護

`user.email` 欄位設有 `UNIQUE` 約束。即使程式邏輯出現漏洞，資料庫層也會阻止重複 email 的 user 記錄被插入，不會造成資料損壞。

---

### ⚠️ Username 用戶無法自助重設密碼

Username-only 帳號沒有 email，無法觸發「忘記密碼」流程。目前需由平台管理員手動重設，尚未實作管理員重設端點。

---

### ℹ️ email 欄位現為 nullable

執行 `sql/006_add_username_support.sql` 後，`user.email` 從 `NOT NULL` 改為 nullable。
所有存取 `user.email` 的程式碼需注意 null 可能性（TypeScript 型別已更新為 `string | null`）。
`emailVerification`、`sendResetPassword` 等 callback 僅在 email 用戶觸發，不受影響。
