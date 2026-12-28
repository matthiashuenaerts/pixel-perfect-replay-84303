# KitchenFlow — Phase 1 foundation

## Scope
Build Phase 1 only: external Supabase connection, authentication, multi-tenant foundation, roles, application shell and public commercial website. Stop after verification and report what is complete and what remains; do not begin the library or later phases without confirmation.

## Approval needed before implementation
This project's application framework is fixed. Two differences from the uploaded brief require your approval:
- Use **TanStack Router**, rather than React Router, while retaining React, TypeScript, Vite, Tailwind and shadcn/ui.
- Use **TanStack server functions and server routes**, rather than creating Supabase Edge Functions, for application server logic. Your external Supabase remains the sole database, authentication and storage service; no Lovable Cloud or Lovable AI gateway will be introduced. This changes where server logic executes, so it is not identical to your requested all-Supabase backend.

If these differences are not approved, hold implementation rather than silently changing the brief. Confirm the separate profile-storage question before writing authentication code.

## What to build
1. **Connection and setup:** repair the currently missing Supabase SDK dependency, validate the existing external Supabase connection, and document setup and required configuration.
2. **Authentication:** email/password registration and login, email verification states, magic-link login, logout, forgot-password and a public reset-password page. Do not disable email confirmation. Google login is optional and requires your provider configuration; do not display a nonfunctional Google button.
3. **Tenant foundation:** organizations, profiles if confirmed, memberships, separately protected organization-scoped user roles, invitations, editable permission matrix and sensitive-action audit records. Create versioned migrations with explicit grants, RLS, indexes and timestamp triggers. Prevent cross-tenant reads and writes and self-promotion. New organizations receive their initial owner through a protected transactional operation.
4. **Organization setup:** create/select an organization and configure regional defaults and client-document language. Scope navigation and permissions to the selected organization. Support the six requested roles: owner, admin, designer, sales, production and viewer.
5. **Public website:** Home, Features, Pricing and About/Contact, with login and signup access. Use premium interior photography, neutral surfaces, strong typography and English/Dutch/French text infrastructure. Provide distinct page metadata and a sitemap. Avoid fabricated testimonials, customer logos, prices or working-product screenshots. Request your real commercial prices before presenting numerical offers.
6. **Working contact flow:** save contact submissions to Supabase and deliver notifications through a configured email provider. Provider credentials and recipient details are prerequisites for verifying delivery; never claim success before delivery is tested.
7. **Application shell:** protected Dashboard and organization/account settings, sidebar, organization switcher, accessible controls, theme support and real empty states. Later-phase modules remain out of the Phase 1 working navigation rather than pretending their functions are available. Dashboard figures show only real information available from Phase 1.

## Technical details
- Keep the existing TanStack Start bootstrap and routing conventions. Put signed-in content under the client-gated authenticated layout; public pages retain shareable metadata.
- Use the connected Supabase Auth and Storage directly; use authenticated server functions for app operations if the architecture differences are approved.
- Store roles separately from profiles, scoped by organization; use secure membership/role helpers and enforce the permission matrix in database policies, not merely by hiding controls.
- Use private Storage buckets with membership-aware access and signed URLs when Phase 1 includes organization logos. Create buckets through the Storage API and policies through migrations.
- Keep application data free of mocks. Do not create all later-phase tables or 40+ cabinets now; the full realistic demo seed belongs with the library and complete sample project in their respective phases.
- No recurring jobs are needed for this foundation. Quote expiry and later scheduling requirements will be evaluated in their own phases; no silent substitution of the requested scheduling architecture.

## Verification and completion
- Run the existing routing tests and add focused permission tests for the six roles, tenant isolation and blocked self-promotion.
- Exercise registration/confirmation, login/logout, password recovery, organization creation/switching and contact submission with real inputs. Email flows require confirmed provider configuration and a usable test inbox.
- Verify desktop/mobile pages, accessibility states, metadata and current build diagnostics; run the database security checks.
- Update setup documentation and report verified outcomes separately from anything blocked by external configuration.

## Not included
Library, pricing/cost engine, project editor, rendering, quotes, production, finance, CRM automation, billing, AI and all other later phases. No later-phase functionality will be implemented until you confirm continuation.
