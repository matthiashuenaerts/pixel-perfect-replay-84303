# KitchenFlow

Multi-tenant SaaS for kitchen & interior companies. Phase 1 (foundation) is built.

## Stack
TanStack Start (React + TypeScript + Vite), Tailwind v4, shadcn/ui, TanStack Query, your own Supabase (Postgres, Auth, Storage).
Access control and business rules live in Supabase: Row Level Security plus security-definer RPCs
(`create_organization`, `create_invitation`, `accept_invitation`, `revoke_invitation`, `set_member_role`, `remove_member`, `has_permission`).

## Setup
1. Env vars (`.env`): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID`.
2. Migrations live in `supabase/migrations/` — apply in order (`supabase db push`).
3. Supabase dashboard → Authentication → URL Configuration: add your preview and published URLs plus `/reset-password` and `/invite/*` to Redirect URLs.
4. Keep "Confirm email" on. Configure custom SMTP for production auth email volume.
5. Optional Google login: enable the Google provider in Supabase, then ask for the button to be added.

## Tests
`bunx vitest run` — role/permission rules mirror the database functions.

## Not yet wired
- Email notification for contact submissions (stored in `contact_submissions`; needs an email provider).
- Invitation emails: an invite link is generated to copy and send manually until an email provider is chosen.
