# Business Logic

## Platform overview

This is an invitation-only, multi-tenant clinic platform. Roles are assigned through clinic membership, not through a column on the auth `user` table.

| Role | Description |
|------|-------------|
| `platform_admin` | Platform administrator. Creates clinics and invites clinic admins. |
| `clinic_admin` | Clinic administrator. Manages clinic members and invites providers. |
| `provider` | Clinician / provider with an NPI number. |

---

## How platform admins are identified

Platform admin status is **not** stored on the Better Auth user record. It is derived from `clinic_members`:

- The system keeps a sentinel clinic: **Platform Clinic** (`id = '1'`).
- A user is a platform admin when they have an **active** membership on that clinic with `role = 'platform_admin'`.
- `GET /api/me` returns `isPlatformAdmin: true` from this check.

Clinic list queries must exclude `clinic_id = '1'` so the sentinel clinic is not shown as a tenant clinic.

---

## Data model

### `providers` (NPI records)

| Column | Type | Description |
|--------|------|-------------|
| `id` | TEXT PK | UUID |
| `npi` | TEXT UNIQUE | 10-digit National Provider Identifier |
| `name` | TEXT | Provider name |
| `specialty` | TEXT? | Optional specialty |
| `created_at` | TEXT | ISO 8601 |

A provider is independent of any single clinic. The same NPI can practice at multiple clinics through multiple `clinic_members` rows.

### `clinic_members` (clinic membership)

| Column | Type | Description |
|--------|------|-------------|
| `id` | TEXT PK | UUID |
| `clinic_id` | TEXT FK | Clinic |
| `user_id` | TEXT? | Better Auth user id; `NULL` until the account is activated |
| `invited_email` | TEXT? | Email used when accepting an invitation |
| `status` | TEXT | `'pending'` \| `'active'` |
| `role` | TEXT | `'clinic_admin'` \| `'provider'` \| `'platform_admin'` |
| `provider_id` | TEXT? FK | Linked NPI record (provider role only) |
| `specialty` | TEXT? | Optional clinic-level specialty override |
| `license_no` | TEXT? | Optional license number |
| `joined_at` | TEXT | ISO 8601 |

Only rows with `status = 'active'` count as memberships. Authorization middleware must include this condition.

### `invitations` (invitation tokens)

| Column | Type | Description |
|--------|------|-------------|
| `id` | TEXT PK | UUID |
| `token` | TEXT UNIQUE | Random 32-byte hex string |
| `clinic_member_id` | TEXT FK | Matching clinic-member slot |
| `invited_by` | TEXT | User id of the inviter |
| `status` | TEXT | `'pending'` \| `'accepted'` \| `'expired'` |
| `expires_at` | TEXT | ISO 8601 (72 hours after creation) |
| `created_at` | TEXT | ISO 8601 |

---

## Provider invitation flow

### Pending slots

A `clinic_members` row does not always correspond to an activated account. A row with `user_id = NULL` and `status = 'pending'` is an open slot.

Pending slots come from two sources:

1. **Initialization import**: clinics and NPIs are created in bulk, then invited later.
2. **Invite-time creation**: an admin chooses a role and NPI, and the backend creates the slot immediately.

### Scenario A: invite from an existing pending slot

Used when clinic membership data (including NPI) was imported and accounts still need to be activated.

```
Admin selects a pending slot (NPI + name already known)
  → enters the invitee email
  → POST /api/invitations { clinicMemberId, email }

Backend:
  1. Confirm the slot exists, status='pending', and user_id=NULL
  2. Confirm the admin can manage this clinic
  3. Set clinic_member.invited_email = email
  4. Create an invitation (token, clinic_member_id)
  5. Send the invitation email with the accept link
```

### Scenario B: new invitation (create the slot)

Used when inviting a provider who is not already represented by a pending slot.

```
Admin selects a role (clinic_admin / provider)
  If provider: select an existing NPI or create one
  → enters the invitee email
  → POST /api/invitations { clinicId, providerId?, email, role }

Backend:
  1. Confirm the admin is allowed (clinic_admin invites require a platform admin)
  2. Create a clinic_member (pending, user_id=NULL, provider_id)
  3. Set clinic_member.invited_email = email
  4. Create an invitation (token, clinic_member_id)
  5. Send the invitation email
```

`POST /api/invitations` uses scenario A when the body contains `clinicMemberId`, and scenario B when it contains `clinicId`.

### Accepting an invitation (both scenarios)

```
User opens the email link → accept-invite.html?token=...
  → GET /api/invitations/:token
    Returns: { email, role, clinicName, provider: { npi, name, specialty } | null }

If an account already exists (session present):
  → click "Join clinic"

If no account exists:
  → enter name + password → create a Better Auth account (emailVerified=true)

→ POST /api/invitations/:token/accept { name?, password? }

Backend:
  1. Confirm the invitation is pending and unexpired
  2. Create the user if needed
  3. Confirm user.email === clinic_member.invited_email
  4. Set clinic_member.user_id = user.id and status = 'active'
  5. Set invitation.status = 'accepted'
```

Even if a token leaks, only an account whose email matches `invited_email` can accept it.

---

## Authorization

Better Auth handles **authentication** (login, sessions, identity). Application middleware handles **authorization**.

```
On each API request:
  requireAuth      → load the Better Auth session and user.id
  isPlatformAdmin  → clinic_members WHERE user_id=? AND clinic_id='1' AND role='platform_admin' AND status='active'
  isClinicAdmin    → clinic_members WHERE user_id=? AND clinic_id=:id AND role='clinic_admin' AND status='active'
```

Roles are looked up from `clinic_members` on every request. They are not cached on the session, so membership changes take effect immediately.

---

## NPI management

- `GET /api/providers`: list all NPIs (`requireAuth`)
- `POST /api/providers`: create an NPI (`requireAuth`)
- NPI values are globally unique
- The same NPI can appear in multiple clinics through `clinic_members.provider_id`

---

## Seed data

`pnpm tsx src/seed.ts`:

1. Creates the platform admin account from `ADMIN_EMAIL` / `ADMIN_PASSWORD`
2. Ensures Platform Clinic (`id='1'`) exists
3. Creates the admin `clinic_member` (`role='platform_admin'`, `status='active'`)

The seed is idempotent: running it again does not create duplicate records.
