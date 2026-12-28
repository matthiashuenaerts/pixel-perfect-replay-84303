# KitchenFlow roadmap

- [x] Phase 1: foundation.
- [ ] Phase 2: library — categories, collections, parametric cabinets/accessories, materials (PBR textures, prices), hardware, suppliers, storage uploads, CRUD, CSV import/export, global starter library (40+ cabinets) + duplicate to own library.
- [ ] Phase 3: cost engine — formula engine (no eval, tested), components per item, labor operations, margin rules, per-item cost & sales price with decimal rounding.
- [x] Phase 4: project creation wizard, clients/site details/VAT notes, DXF review (units/layers/wall pairs/gaps), multi-room 2D editor, doors/windows/technical points/photos, cabinet placement/runs/templates/worktops, elevations, auto-save and restore history.
- [ ] Signed-in project walkthrough — blocked because this external Supabase does not provide an agent sign-in session.
- [ ] Phase 5: 3D view, materials, lighting, design rules, variants.
- [ ] Phase 6: path-traced renders, cameras, gallery, showroom, share link.
- [x] Building in 3D: drag/drop from library, wall and neighbour snapping, resize dots, rotate/duplicate/delete bar, view buttons, countertop detection (L/U) and edge extending, 37 decor items with pictures, handle types, ceiling and spots.
- [x] Full-screen drawing workspace: title bar, tool tabs (Project, Room, Library, Models, Build, Styles, Decor, Render, Calculation), ribbon, tool panel, properties panel, status bar; opens in 3D.
- [x] Drawings: printable A4/A3 sheets (floor plan, one elevation per wall, cabinet list) with automatic dimension chains, position numbers, title block, own dimensions/text/pointer notes, print one or all, SVG export; project tree and keyboard shortcuts.
- [x] Photographed wall/floor materials, outdoor views through windows and HDR lighting in the 3D view and the render.
- [ ] Check in the signed-in app: drawing sheets and printing, decor showing in the render, workspace layout, path-traced render without white dots, 3D dragging and countertop buttons (not browser-tested, on user request).
- [ ] Contact/invitation emails — waits on email provider choice.
- [ ] Real plan prices — waits on user.

- [x] Cabinet configurator: Dutch names and settings, detailed construction, BLUM LEGRABOX, opening doors/drawers, window views only through windows.
- [ ] Follow-up: BLUM hardware and interior accessories in the price calculation; cabinet interiors on the production drawings; true pocket-door movement.
- [x] Paper space: own sheets (A4–A0, portrait/landscape), viewports with scale/lock/slices, lines, shapes, revision clouds, text, leaders, aligned/linear/chain dimensions, numbers, pictures and renders, layers, snap/ortho/grid, wheel zoom, print/PDF/SVG. 3D: kept measurements with X/Y/Z parts, zoom to pointer with gliding views, render presets up to Ultra.
- [ ] Check in the signed-in app: paper space tools, printing with pictures, 3D measuring and zoom, render presets (not browser-tested, on user request).

- [x] Current request: improve library display/input, material CSV preview/import/export, image URLs (compilation and 115 automated tests pass; signed-in UI and live CSV submission not exercised).
- [x] Library cabinet builder: 3D preview (solid, see-through, pulled apart), type picker for new cabinets, connections (dowels, cams, Lamello, Clamex, Domino, screws), hinges, handle sizing, legs/hangers, own fixed or variable hardware, hardware list to cost structure (code checks and tests pass; not opened in the signed-in app).
- [x] Hardware catalogue in categories with combined articles (sets), hardware list linked to articles with live price, hinge/connector tables by cabinet size, 3D workbench in the cabinet builder (move, resize, rotate, measure, cut, views, own panels, undo). Code checks and tests pass; not opened in the signed-in app.
- [x] Hardware and material CSV import keyed on SKU / code (known key = price update only), whole site in Dutch by default with a language switch. Code checks and tests pass; not opened in the signed-in app.
- [ ] Dutch still missing: formula error messages, French app text, names already stored in projects (sheet names, run names).
- [x] Guided cabinet builder: eight steps, click a part to edit it, drag-and-drop front and inside view, one-click layouts and styles, picture tiles, material swatches, draggable sizes, warnings with "Los op", cut list, size variants, copy settings from another cabinet, undo over all settings, clearer login message when the server is unreachable. Code checks and tests (incl. a render test of every step) pass; not opened in the signed-in app.
- [ ] Builder follow-up: saving own style presets (needs a place in the database).
- [x] DXF layout in a room: import, move, draw walls on it, automatic walls (outline or drawn thickness), attach tool with corner/middle snap and typed distance from the closest corner in plan and 3D. Code checks and tests pass; not opened in the signed-in app.
- [x] Layouts keep the DXF's own X, Y, Z; align a layout like a cabinet (grab point, snap, Space to turn, slanted lines), exact X/Y/Z/turn fields, replace a layout by a newer file at the same place; drawing tools in the plan (line, rectangle, circle, arc, fillet, offset, erase, typed lengths, ortho) as walls or layout lines; WCS in the plan and a clickable WCS in 3D. Code checks and tests pass; not opened in the signed-in app.

- [x] Room plate drawing: cabinet start/end points, depth and height, three-point curved paths, live 3D preview, plan visibility and removal; clearer point crosshair/coordinates, nearest-pointer priority and larger snap area. Code checks and 180 automated tests pass; signed-in drawing and saving not exercised.
