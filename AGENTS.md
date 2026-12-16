<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Business logic and access control live in Supabase (RLS + security-definer RPCs called from the browser client); app server functions only where Supabase cannot do it. Why: user preference, single source of truth.
- Roles are per-organization in `user_roles`, never on profiles; role changes only via `set_member_role` RPC. Why: prevents privilege escalation.
- Permissions are checked with `has_permission(org, perm)`; owners always pass. Why: editable per-organization permission matrix.
- Money uses decimal.js in the frontend and numeric(14,4) in Postgres. Why: no float rounding errors.
- Signed-in pages live under `src/routes/_authenticated/` (client-only gate); marketing pages are top-level SSR routes. Why: session lives in browser storage.
- Project scenes are validated with Zod and saved through the version-checked `save_project_scene` RPC, which atomically records revisions and rebuilds placed items. Why: prevents conflicting edits and keeps cabinet placement synchronized.
- Load the Konva plan surface lazily inside the authenticated editor; keep geometry and DXF processing browser-independent in the planner module. Why: avoids server canvas imports while allowing deterministic geometry tests.
- Keep react-konva on the React-compatible minor release (19.2.x for React 19.2). Why: newer renderer minors can reject React at runtime even when compilation succeeds.
- Keep project finish models, room appearance, decor, cameras and gallery references in the versioned scene; resolve linked material slots before saving and calculating. Why: one model edit updates every linked cabinet without breaking revision restore or normalized pricing rows.
- Load the R3F studio lazily from the authenticated editor, with browser path tracing as a separate on-demand import and private Supabase render uploads. Why: avoids server WebGL imports and keeps GPU work opt-in.
- Cabinet snapping, auto-placement and countertop detection are pure functions in `src/lib/planner`; the 2D plan and the 3D studio both call them and never reimplement placement. Why: one behaviour in both views, testable without a browser.
- Production drawings are paper space: `scene.layouts` holds sheets with viewports (plan, wall, section, cabinet list) and drawn entities in paper millimetres; an entity with `vp` set stores model millimetres and follows that viewport. Scales, slices and paper/model mapping are pure functions in `src/lib/planner/drawing.ts`; `SheetArt.tsx` draws, `PaperSpace.tsx` edits. Why: the screen, print and SVG export show the same sheet, and sheets follow revision restore.
- A cabinet's construction is a `config` object on the placed item (`src/lib/planner/cabinet.ts`); `buildCabinet` turns it into parts and moving groups, and the 3D view only draws that output. New cabinet types, hardware and accessories are added as data there, never as geometry in the view. Why: one configuration drives the 3D model, opening animation, warnings and price counts.
- Cabinet types placed in a project keep a real library item as `snapshot` (same mount). Why: `placed_items.library_item_id` is a foreign key and prices come from that item's components.
- The outdoor view is drawn with a stencil mask per window opening (canvas created with `stencil: true`). Why: the exterior must never appear on walls, doors or cabinets.

- Material CSV imports use the permission-checked, security-invoker `import_materials_csv` RPC for atomic material/price writes; validate CSV before confirmation. Why: failed imports must not leave partial materials.
- Library image and material texture references may be private storage paths or HTTP(S) image URLs; resolve both in catalog and studio. Why: image links must work consistently without storage signing.
- A library cabinet's construction lives in `library_items.config` (same `cabinetConfigSchema`) and is copied onto the placed item; the library builder reuses `CabinetConfigurator` with a one-item scene. Why: one configurator and one build path for library and project.
- Connections and fittings are data in `cabinet.ts`: `cabinetJoints`/`connectorParts` (drawn only with `detail`, ids `cx-`) and `hardwareList`, whose lines carry a quantity formula for the cost structure. Why: rooms stay light while the builder and the price use the same counts.
- Hardware articles live in `hardware` with a category from `HARDWARE_CATEGORIES`; combined articles are rows in `hardware_parts` and `setPrice` (in `src/lib/planner/hardware.ts`) folds sub-articles into the price book. Cabinet hardware lines get their article via `linkLines` (chosen per cabinet in `config.hardware.articles`, else same name). Why: one catalogue prices every fitting and a set is counted once.
- Size-dependent counts (hinges by door height, connectors by joint length) are "up to → count" tables on the config (`hingeRules`, `joinery.rules`); `ruleFormula` writes the same table as the price formula. Why: the 3D model and the price must agree at every cabinet size.
- 3D part edits go through `src/lib/planner/cabinet-edit.ts` (shelves/dividers change the config, own panels are `extraParts`, the rest are `partOverrides`); `CabinetPreview` only reports edits. Why: connections and hardware counts keep following edited parts.
- The library builder is `CabinetBuilder`; `CabinetConfigurator` shows one step via `only` (full list in the project editor). Layouts, zone edits, click targets, fixes and cut list are pure functions in `cabinet-layout.ts`. Why: one set of settings, testable without a browser.
- App text is written in English in the code and wrapped in `tr("…")` / tr`…` (or `tx(value)` for text that arrives through a variable) from `src/lib/i18n.tsx`; Dutch lives in `src/lib/i18n-nl.ts` keyed by that English text. Module-level labels use a getter so they follow the language. Why: one switch translates every screen without key files per page.
- Hardware and material CSV imports are keyed on SKU / code (unique per organization, case-insensitive) through `import_hardware_csv` / `import_materials_csv`: a known key only overwrites the price, an unknown key inserts. Why: price lists from suppliers must be re-uploadable without duplicates or overwritten article data.
