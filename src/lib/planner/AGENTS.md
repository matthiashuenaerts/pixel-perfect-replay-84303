# Planner rules
- Cabinet snapping, auto-placement and countertop detection are pure functions in `src/lib/planner`; the 2D plan and the 3D studio both call them and never reimplement placement. Why: one behaviour in both views, testable without a browser.
- Imported drawings are `room.references` (with `layer`/`source`); point snapping, typed distances along a line and automatic walls live in `src/lib/planner/layout.ts`, used by the plan and the 3D move tool. Why: same catch points in both views.
