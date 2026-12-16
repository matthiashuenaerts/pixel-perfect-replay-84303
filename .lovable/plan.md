# Login error and a far more intuitive cabinet builder

## 1. Login "Failed to fetch"

What the logs show:

- 19:16:19 UTC: the sign-in service of your Supabase project started up again (a restart or wake-up of the project).
- 19:18:58 and 19:19:11 UTC: the app's sign-in requests got no answer at all ("Failed to fetch").
- 19:20:12 UTC: the same request succeeded and you were signed in. A check just now also answers normally.

So the cause was the Supabase project being briefly unreachable while it restarted, not a fault in the login page. Nothing has to be repaired. Small improvement to build:

- Replace the raw "Failed to fetch" on the login page with a clear Dutch message ("De server is even niet bereikbaar, probeer het over een minuut opnieuw") and retry the sign-in once automatically after a few seconds.

If it happens often: a Supabase project on the free plan pauses after inactivity; that is a setting on the Supabase side.

## 2. Cabinet builder: from a long settings list to a visual workbench

Today the builder is one column of 13 numbered sections beside the 3D view. Everything is there, but you have to know where to look. The new builder is organised around the cabinet itself.

```text
+--------------------------------------------------------------------+
| Naam  Type  B x H x D      [Ongedaan] [Opnieuw]   Prijs € 000,00   |
+--------+-------------------------------------------+---------------+
| Stappen|                                           | Instellingen  |
| 1 Vorm |                3D kast                    | van wat je    |
| 2 Korpus|     (klik een onderdeel = bewerken)      | aanklikt of   |
| 3 Indeling|   sleep maatpijlen, + knoppen in       | van de stap   |
| 4 Fronten |   lege vakken, zones verslepen         |               |
| 5 Binnen  |                                        |               |
| 6 Beslag  +----------------------------------------+               |
| 7 Afwerking| Vooraanzicht: zones en vakken         |               |
| 8 Prijs   |                                        |               |
+--------+-------------------------------------------+---------------+
| Waarschuwingen (klik = spring naar het probleem)                   |
+--------------------------------------------------------------------+
```

### Guided steps instead of 13 sections
- Eight steps down the left: Vorm en maten, Korpus, Indeling, Fronten, Binnenkant, Beslag en verbindingen, Afwerking, Prijs.
- Each step shows only its own settings, with a tick when complete and a warning count when something is wrong. You can jump freely; nothing is forced.
- A "Eenvoudig / Expert" switch: Eenvoudig shows the few choices that matter (with sensible defaults), Expert shows every field that exists today.

### Click the cabinet to edit it
- Clicking a door, drawer, shelf, side, plinth or handle in 3D opens exactly that part's settings on the right (door type, drawer height, hinge side, handle, material).
- A small floating bar appears at the clicked part: open/close, split, duplicate, replace by door/drawer/open/appliance, delete.
- Draggable dimension arrows on the cabinet for width, height, depth and plinth height, with the number editable by typing.

### Visual front layout editor
- A front-view drawing of the cabinet where zones are blocks: drag the line between two zones to change heights, drag a zone up or down to reorder, "+" between zones to add one.
- One-click layouts: 1 deur, 2 deuren, 3 laden, 1 lade + deur, 2 laden + deur, 4 laden, open vak, oven + lade, and so on; heights are divided automatically (equal, or standard drawer heights).
- Lock a zone's height so the others absorb changes when the cabinet height changes.
- The same view for the inside: click an empty compartment to add a shelf, divider, inner drawer or accessory; "verdeel gelijk" spaces shelves evenly.

### Pictures instead of dropdowns
- Tile pickers with small drawings for handle type and position, hinge type, connection type, legs, door type and edge style.
- Material and colour picked from swatches with the texture image; "apply to all fronts / whole cabinet" buttons.

### Presets and reuse
- Style presets that set many options in one click (for example Greeploos, Klassiek met greep, Laden met LEGRABOX), plus saving your own preset from any cabinet.
- "Kopieer instellingen van…" another library cabinet (construction, hardware or finish separately).
- "Maak maatvarianten": generate the same cabinet in a range of widths (for example 300–1200 per 100) as separate library items in one action.

### Live feedback
- Price, hardware cost and number of parts always visible in the top bar and updated on every change; clicking the price opens the Prijs step with the hardware list and the cut list of panels (name, size, material, edge banding).
- Warnings bar at the bottom in plain Dutch; clicking one selects the part and opens the right setting, with a "Los op" button where an automatic fix exists (for example drawer too deep for the carcass).
- Unsaved-changes indicator, undo/redo across all settings (not only 3D edits) and Ctrl+S.

### Stays as it is
- Everything the builder can do now (connections, size tables for hinges and connectors, own fittings, linking articles, 3D tools) remains; it moves into the steps and the Expert view.
- The project editor keeps using the same configurator, so cabinets in a project get the same click-to-edit and layout editor.

## Technical details

- Login: `src/routes/auth.tsx` — map `AuthRetryableFetchError` / status 0 to a translated message, one delayed retry.
- New pure helpers in `src/lib/planner/cabinet-layout.ts`: zone presets, `resizeZone`, `moveZone`, `splitZone`, `distribute`, locked heights, `spaceShelves`, `sizeVariants`, `cutList(buildCabinet output)`, `fixFor(warning)`; warnings from `buildCabinet` get a `target` (part id / step) so the UI can jump. Tests beside `cabinet.test.ts`.
- `cabinetConfigSchema`: optional `lock` on zones; style presets as data in `cabinet.ts`; no change to how parts are built.
- New components under `src/components/library/builder/`: `BuilderShell` (steps, top bar, warnings), `FrontLayout` (SVG editor), `PartBar` (floating actions), `TilePicker`, `SwatchPicker`, `CutList`; `CabinetConfigurator` is split into per-step panels reused by both the shell and the project editor's properties panel.
- `CabinetPreview`: report clicked part with its zone/role, dimension-arrow handles through the existing `cabinet-edit.ts` path.
- Undo/redo: one history of the whole config in `CabinetStudio`.
- Variants: inserts into `library_items` with the same `config` at each width through the existing client calls (RLS unchanged); no database migration needed.
- All new text in English wrapped in `tr()` with Dutch in `i18n-nl.ts`.

## Optional ideas
- AI assistant: describe a cabinet in words ("onderkast 80 met 3 laden, greeploos") and get it configured.
- Side-by-side comparison of two variants with price difference.
