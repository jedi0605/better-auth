# User Management Flows

This document describes the two ways a platform admin can invite or create users, how login works, and implementation notes that affect security.

---

## Contents

1. [Account types and login](#account-types-and-login)
2. [Flow 1: Email invitation](#flow-1-email-invitation)
3. [Flow 2: Username account creation](#flow-2-username-account-creation)
4. [Login flow](#login-flow)
5. [Notes and known risks](#notes-and-known-risks)

---

## Account types and login

| Account type | How it is created | Login | Password reset |
|--------------|-------------------|-------|----------------|
| Email account | Invitation email | email + password | Self-service reset email |
| Username account | Created directly by a platform admin | username + password | Requires a manual admin reset |

---

## Flow 1: Email invitation

Applicable roles:

- A **platform admin** invites a `clinic_admin`
- A **clinic admin** invites a `provider`

### 1-A Send an invitation

```
Admin (signed in)
  │
  ├─ Scenario A (clinic_member slot already exists)
  │   POST /api/invitations
  │   body: { clinicMemberId, email }
  │   → update the slot's invited_email
  │   → create an invitations row (token, 72h TTL)
  │   → send the invitation email (Nodemailer)
  │
  └─ Scenario B (new invitation)
      POST /api/invitations
      body: { clinicId, role, email, providerId? }
      → create a clinic_members slot (status: 'pending', user_id: null)
      → create an invitations row (token, 72h TTL)
      → send the invitation email (Nodemailer)
```

Token format: `crypto.randomBytes(32).toString('hex')` (64 characters)

### 1-B Invitee opens the email and accepts

```
Invitee opens the invitation link
  │
  GET /api/invitations/:token
  → validate the token (exists, pending, unexpired)
  → return { email, role, clinicName, provider? }
  │
  ├─ Account already exists (signed in)
  │   → show a "Join clinic" button
  │
  └─ No account yet
      → show a name + password form

Invitee submits
  │
  POST /api/invitations/:token/accept
  body: { name?, password? }
  │
  ├─ A user with the same email already exists
  │   → bind the existing account (do not create a duplicate)
  │
  └─ No account
      → auth.api.signUpEmail (create the account)
      → set emailVerified: true (the invitation email already proved control of the address)
      → clinic_members.user_id = new user.id
      → clinic_members.status = 'active'
      → invitations.status = 'accepted'
```

### 1-C Token validation rules

| Condition | Result |
|-----------|--------|
| Token does not exist | 400 Invalid token |
| Status is not `pending` | 400 Invitation already used |
| `expires_at` is in the past | 400 Invitation expired |
| All checks pass | 200, invitation details returned |

### 1-D When email is written, and to which table

Email strings and `user` accounts are written at different times:

| Moment | Action | Email destination | `user` table |
|--------|--------|-------------------|--------------|
| **Send invitation** | `POST /api/invitations` | Written to `clinic_members.invited_email` | **Unchanged** |
| **Accept invitation** | `POST /api/invitations/:token/accept` | `signUpEmail` creates the account; `user.email` is first written | **Created now** |

Sending an invitation records the email on the business table, but the `user` account is created only when the invitee accepts. Unaccepted invitations do not leave rows in `user`.

---

## Flow 2: Username account creation

Used when a person has **no email**. A platform admin creates the account and shares the credentials out of band.

```
Platform admin (signed in)
  │
  POST /api/users
  body: { username, name, password }
  Requires: requireAuth + isPlatformAdmin
  │
  ├─ username already exists → 409 Username already taken
  ├─ missing required fields → 400
  ├─ password shorter than 8 characters → 400
  │
  └─ validation passes
      → auth.api.signUpEmail with a username (placeholder email is cleared so the stored account has email = null)
      → 201 { message: 'User created', userId }

Admin shares username + initial password with the user (out of band)
```

> Username accounts have no email, so they cannot use "forgot password". Password reset currently requires an admin action; an admin reset endpoint is not implemented.

---

## Login flow

The login page (`login.html`) uses a single "Email or User ID" field.

```
User enters identifier + password
  │
  Frontend check (identifier.includes('@'))
  │
  ├─ contains @ (treated as email)
  │   POST /api/auth/sign-in/email
  │   body: { email: identifier, password }
  │   → better-auth emailAndPassword
  │   → requires emailVerified: true
  │
  └─ no @ (treated as username)
      POST /api/auth/sign-in/username
      body: { username: identifier, password }
      → better-auth username plugin
      → not subject to email verification

Login succeeds
  → session cookie is created
  → if MFA_ENABLED=true and MFA is enabled for the user → mfa.html
  → otherwise dashboard.html
```

---

## Notes and known risks

### Race: concurrent invitation accepts for the same email

**Scenario**: the same email is invited to two clinics, and the invitee accepts both invitations in two tabs at nearly the same time.

**Problem**: both requests observe `user = null`, then both try to create the account. The second insert hits the `email UNIQUE` constraint and currently surfaces as an unhandled 500.

**Current behavior**: the unique constraint prevents data corruption, but the user sees an error.

**Suggested fix** (`routes/invitations.ts` accept handler):

```typescript
try {
  await auth.api.signUpEmail({ body: { email: invitedEmail, password, name } })
  await prisma.user.update({ where: { email: invitedEmail }, data: { emailVerified: true } })
} catch {
  // Concurrent create; email already exists, fall through and load the existing user
}
user = await prisma.user.findUnique({ where: { email: invitedEmail } })
```

### Risk: compromised admin account

If a `clinic_admin` account is compromised, an attacker can call `POST /api/invitations` with fake emails and create unused `user` rows through the accept flow.

**Existing mitigations**:

- `requireEmailVerification: true`: unused email accounts cannot sign in unless verification was skipped by the invitation accept path
- Invitations require a valid admin session

**Not implemented yet**:

- Per-clinic daily invitation caps
- Rejecting a resend when a pending invitation already exists for the same email
- Periodic cleanup of unverified accounts older than N days

### UUID collisions

`user.id` uses UUID v4. Collision probability is negligible at this application's scale.

### Duplicate emails

`user.email` has a `UNIQUE` constraint. Even if application logic fails, the database will reject a second user row with the same email.

### Username users cannot self-reset a password

Username-only accounts have no email, so they cannot start the forgot-password flow. A platform admin must reset the password manually; an admin reset endpoint is not implemented.

### `email` is nullable

After `sql/006_add_username_support.sql`, `user.email` is nullable. Code that reads `user.email` must allow `null` (the TypeScript type is `string | null`). `emailVerification` and `sendResetPassword` callbacks run only for email users.
