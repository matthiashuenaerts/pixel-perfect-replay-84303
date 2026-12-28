import { tr, tx } from "@/lib/i18n";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Hand,
  History,
  LayoutTemplate,
  Layers,
  Loader2,
  MousePointer2,
  Plus,
  Redo2,
  RotateCw,
  Save,
  Search,
  Trash2,
  Undo2,
  Upload,
  Ruler,
  Settings2,
  RefreshCw,
  Image as ImageIcon,
  Box,
  ChevronLeft,
  ChevronRight,
  PanelLeft,
  PanelTop,
  PanelRight,
  X,
  ScanLine,
  FileText,
  Keyboard,
  Magnet,
  Move,
  Wand2,
  PenLine,
} from "lucide-react";
import Decimal from "decimal.js";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { CabinetElevation } from "@/components/app/CabinetElevation";
import { CabinetPerspective } from "@/components/app/CabinetPerspective";
import { CabinetLibraryPreview } from "@/components/app/CabinetLibraryPreview";
import { WallElevation } from "./WallElevation";
import { FinishModels } from "./FinishModels";
import { MaterialPicker } from "./MaterialPicker";
import { PaperSpace } from "./PaperSpace";
import { AutoWallsDialog, LayoutImport } from "./LayoutTools";
import { layoutPlace, layoutSources, removeLayout, setLayoutPlace, turnLayout } from "@/lib/planner/layout";
import { CabinetConfigurator } from "./CabinetConfigurator";
import { PRESETS, PRESET_GROUPS, NL_MOUNT, presetConfig, cabinetName, dutchName, countComponents } from "@/lib/planner/cabinet";
import { isCabinet } from "@/lib/planner/cabinet-item";
import { numbered } from "@/lib/planner/drawing";
import { decorEntry } from "@/lib/planner/decor";
import { resolveSlots } from "@/lib/planner/finishes";
import { supabase } from "@/integrations/supabase/client";
import { versionsQuery, saveScene, uploadProjectFile, type Project } from "@/lib/projects";
import {
  buildPriceBook,
  itemsQuery,
  materialsQuery,
  componentsQuery,
  hardwareQuery,
  hardwarePartsQuery,
  laborQuery,
  marginsQuery,
  download,
  toCsv,
  type Item,
} from "@/lib/library";
import { useActiveOrg } from "@/lib/org";
import { calculateItemCost, clampDimension, pickMarkup, type Component } from "@/lib/engine/cost";
import {
  sceneSchema,
  rectangleRoom,
  newScene,
  placeItem,
  snapshotItem,
  FEATURE_KINDS,
  STATUSES,
  WINDOW_VIEWS,
  type Scene,
  type Room,
  type Point,
  type Placed,
  type Feature,
  type Tool,
  type PlanLayers,
} from "@/lib/planner/model";
import { autoPlace, bounds, canAttachItem, collides, distance, itemAttachment, resolveItemAttachments, snapPlacement, snapGrid, syncItemAttachments, moveJunction, projectOnWall, rotateAboutCenter, surfaceHeight } from "@/lib/planner/geometry";
import { countertopItems } from "@/lib/planner/countertop";
const PlanCanvas = lazy(() => import("./PlanCanvas"));
const RoomStudio = lazy(() => import("./RoomStudio").then((m) => ({ default: m.RoomStudio })));
export function ProjectEditor({ project, initialTab }: { project: Project; initialTab?: WorkTab | undefined }) {
  const { org, can } = useActiveOrg();
  const manage = can("projects.manage"),
    costs = can("costs.view");
  const qc = useQueryClient();
  const parsed = sceneSchema.safeParse(project.scene);
  const initial = parsed.success ? { ...parsed.data, items: resolveItemAttachments(parsed.data.items) } : newScene(rectangleRoom());
  const [scene, setScene] = useState<Scene>(initial),
    [roomId, setRoomId] = useState(initial.rooms[0]?.id ?? ""),
    [selected, setSelected] = useState<string[]>([]),
    /** Cabinet just added: the 3D workspace hangs it on the cursor until it is placed. */
    [hangItemId, setHangItemId] = useState<string | null>(null),
    [tool, setTool] = useState<Tool>("select"),
    [view, setView] = useState("3d"),
    [tab, setTab] = useState<WorkTab>(initialTab ?? "library"),

    [propsOpen, setPropsOpen] = useState(true),
    /** Side panels overlay the full-width view and slide in when the screen edge is hovered. */
    [leftHover, setLeftHover] = useState(false), [leftPinned, setLeftPinned] = useState(false), [rightHover, setRightHover] = useState(false),
    [grid, setGrid] = useState(true),
    [snap, setSnap] = useState(true),
    [dims, setDims] = useState(true),
    [search, setSearch] = useState(""),
    [libraryFilter, setLibraryFilter] = useState("all");
  const [version, setVersion] = useState(project.version),
    [saved, setSaved] = useState(parsed.success ? JSON.stringify(initial) : ""),
    [saving, setSaving] = useState(false),
    [saveError, setSaveError] = useState(""),
    [historyOpen, setHistoryOpen] = useState(false),
    [detailsOpen, setDetailsOpen] = useState(false),
    [keysOpen, setKeysOpen] = useState(false),
    [layoutOpen, setLayoutOpen] = useState(false),
    [autoWallsOpen, setAutoWallsOpen] = useState(false),
    [layout, setLayout] = useState("I");
  const [undo, setUndo] = useState<Scene[]>([]),
    [redo, setRedo] = useState<Scene[]>([]);
  const [layers, setLayers] = useState<PlanLayers>({
    references: true,
    walls: true,
    cabinets: true,
    features: true,
  });
  const clipboard = useRef<Placed[]>([]);
  // Hover-open side panels: opening is instant, closing waits briefly so diagonal mouse moves into the panel don't shut it.
  const leftCloseTimer = useRef<number | undefined>(undefined), rightCloseTimer = useRef<number | undefined>(undefined);
  const openLeftPanel = () => { window.clearTimeout(leftCloseTimer.current); setLeftHover(true); };
  const closeLeftPanelSoon = () => { window.clearTimeout(leftCloseTimer.current); leftCloseTimer.current = window.setTimeout(() => setLeftHover(false), 250); };
  const openRightPanel = () => { window.clearTimeout(rightCloseTimer.current); setRightHover(true); };
  const closeRightPanelSoon = () => { window.clearTimeout(rightCloseTimer.current); rightCloseTimer.current = window.setTimeout(() => setRightHover(false), 250); };
  const leftPanelOpen = leftHover || leftPinned, rightPanelOpen = rightHover || propsOpen;
  const sceneRef = useRef(scene),
    versionRef = useRef(version),
    savingRef = useRef(false);
  sceneRef.current = scene;
  versionRef.current = version;
  const library = useQuery({ ...itemsQuery(project.organization_id), enabled: !!org });
  const materials = useQuery({ ...materialsQuery(project.organization_id), enabled: !!org });
  const components = useQuery({
    ...componentsQuery("all", project.organization_id),
    enabled: costs,
  });
  const hardware = useQuery({ ...hardwareQuery(project.organization_id), enabled: costs }),
    hardwareSets = useQuery({ ...hardwarePartsQuery(project.organization_id), enabled: costs }),
    labor = useQuery({ ...laborQuery(project.organization_id), enabled: costs }),
    margins = useQuery({ ...marginsQuery(project.organization_id), enabled: costs });
  const versions = useQuery({ ...versionsQuery(project.id), enabled: historyOpen });
  const files = useQuery({
    queryKey: ["project-files", project.id],
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from("projects")
        .list(`${project.organization_id}/${project.id}`, { limit: 100 });
      if (error) throw error;
      return data;
    },
  });
  const room = scene.rooms.find((r) => r.id === roomId) ?? scene.rooms[0];
  const commit = useCallback(
    (next: Scene) => {
      if (!manage) return;
      const prepared = { ...next, items: syncItemAttachments(sceneRef.current.items, next.items) };
      const valid = sceneSchema.safeParse(prepared);
      if (!valid.success) {
        toast.error(tr("Invalid room values. Dimensions must be positive."));
        return;
      }
      setUndo((stack) => [...stack, sceneRef.current].slice(-100));
      setRedo([]);
      setScene(valid.data);
      setSaveError("");
    },
    [manage],
  );
  // Open doors and drawers are part of the saved scene; viewers without edit rights keep their own.
  const [viewOpen, setViewOpen] = useState<string[] | null>(null);
  const openParts = manage ? scene.open : (viewOpen ?? scene.open);
  const setOpenParts = (next: string[]) => {
    if (manage) setScene((s) => ({ ...s, open: next }));
    else setViewOpen(next);
  };
  const updateRoom = (patch: Partial<Room>) => {
    if (room)
      commit({
        ...scene,
        rooms: scene.rooms.map((r) => (r.id === room.id ? { ...r, ...patch } : r)),
      });
  };
  const updateItem = (id: string, patch: Partial<Placed>) =>
    commit({ ...scene, items: scene.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });
  const updateFeature = (id: string, patch: Partial<Feature>) => {
    if (room)
      updateRoom({ features: room.features.map((f) => (f.id === id ? { ...f, ...patch } : f)) });
  };
  const save = useCallback(async () => {
    if (!manage || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError("");
    const current = sceneRef.current;
    try {
      const v = await saveScene(project.id, versionRef.current, current);
      versionRef.current = v;
      setVersion(v);
      setSaved(JSON.stringify(current));
      void qc.invalidateQueries({ queryKey: ["projects"] });
      void qc.invalidateQueries({ queryKey: ["project-versions", project.id] });
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : tr("Could not save project"));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [manage, project.id, qc]);
  const dirty = JSON.stringify(scene) !== saved;
  useEffect(() => {
    if (!dirty || !manage || saving || saveError) return;
    const timer = setTimeout(() => void save(), 1200);
    return () => clearTimeout(timer);
  }, [scene, dirty, manage, saving, saveError, save]);
  useEffect(() => {
    const before = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [dirty]);
  function doUndo() {
    const prev = undo[undo.length - 1];
    if (!prev || !manage) return;
    setRedo((s) => [...s, scene]);
    setUndo((s) => s.slice(0, -1));
    setScene(prev);
    setSelected([]);
    setSaveError("");
  }
  function doRedo() {
    const next = redo[redo.length - 1];
    if (!next || !manage) return;
    setUndo((s) => [...s, scene]);
    setRedo((s) => s.slice(0, -1));
    setScene(next);
    setSelected([]);
    setSaveError("");
  }
  function remove() {
    if (!room) return;
    commit({
      ...scene,
      items: scene.items.filter((i) => !selected.includes(i.id)),
      decor: scene.decor.filter((i) => !selected.includes(i.id)),
      plates: scene.plates.filter((p) => !selected.includes(p.id)),
      rooms: scene.rooms.map((r) =>
        r.id === room.id
          ? {
              ...r,
              walls: r.walls.filter((w) => !selected.includes(w.id)),
              features: r.features.filter((f) => !selected.includes(f.id)),
            }
          : r,
      ),
    });
    setSelected([]);
  }
  function copy() {
    clipboard.current = scene.items.filter((i) => selected.includes(i.id));
  }
  function paste() {
    if (!room || !clipboard.current.length) return;
    const added = clipboard.current.map((i) => ({
      ...i,
      id: crypto.randomUUID(),
      roomId: room.id,
      x: i.x + 100,
      y: i.y + 100,
    }));
    commit({ ...scene, items: [...scene.items, ...added] });
    setSelected(added.map((i) => i.id));
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        (e.target as HTMLElement).closest(
          "input,textarea,[contenteditable=true],[role=combobox]",
        ) ||
        !manage
      )
        return;
      const mod = e.ctrlKey || e.metaKey;
      // While drawing, typed keys are lengths and tool letters for the drawing tools.
      if (tool === "draw" && view === "plan" && !mod && e.key !== "Escape") return;
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
      } else if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) doRedo();
        else doUndo();
      } else if (mod && e.key.toLowerCase() === "c") {
        e.preventDefault();
        copy();
      } else if (mod && e.key.toLowerCase() === "v") {
        e.preventDefault();
        paste();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        remove();
      } else if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicateSelection();
      } else if (e.key === "Escape") {
        setTool("select");
        setSelected([]);
      } else if (mod || e.altKey) {
        return;
      } else if (e.key.startsWith("Arrow") && selected.length) {
        e.preventDefault();
        const step = e.shiftKey ? 100 : 10;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0,
          dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        commit({
          ...scene,
          items: scene.items.map((i) => (selected.includes(i.id) ? { ...i, x: i.x + dx, y: i.y + dy } : i)),
          decor: scene.decor.map((d) => (selected.includes(d.id) ? { ...d, x: d.x + dx, y: d.y + dy } : d)),
        });
      } else if (e.key.toLowerCase() === "r" && selected.length) {
        rotateSelection(e.shiftKey ? -90 : 90);
      } else if (e.key === "1") setView("3d");
      else if (e.key === "2") setView("plan");
      else if (e.key === "3") setView("elevation");
      else if (e.key === "4") setView("drawing");
      else if (e.key.toLowerCase() === "g") setGrid((v) => !v);
      else if (e.key.toLowerCase() === "s") setSnap((v) => !v);
      else if (e.key.toLowerCase() === "v") setTool("select");
      else if (e.key.toLowerCase() === "w") {
        setView("plan");
        setTool("wall");
      } else if (e.key.toLowerCase() === "a") {
        setView("plan");
        setTool("attach");
      } else if (e.key.toLowerCase() === "d" && !mod) {
        setView("plan");
        setTool("draw");
      } else if (e.key === "?") setKeysOpen(true);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  if (!org || org.id !== project.organization_id)
    return (
      <div className="p-8 text-muted-foreground">{tr("Switch to this project’s organization to open it.")}</div>
    );
  if (!room) return null;
  const activeItems = scene.items.filter((i) => i.roomId === room.id);
  const collisions = new Set<string>();
  for (let i = 0; i < activeItems.length; i++)
    for (let j = i + 1; j < activeItems.length; j++) {
      const a = activeItems[i],
        b = activeItems[j];
      if (a && b && collides(a, b)) {
        collisions.add(a.id);
        collisions.add(b.id);
      }
    }
  const item = scene.items.find((i) => selected.includes(i.id)),
    wall = room.walls.find((w) => selected.includes(w.id)),
    feature = room.features.find((f) => selected.includes(f.id));
  const filtered = (library.data ?? []).filter(
    (i) =>
      (libraryFilter === "all" || i.mount === libraryFilter) &&
      `${i.name} ${dutchName(i.name)} ${i.sku ?? ""} ${i.tags.join(" ")}`.toLowerCase().includes(search.toLowerCase()),
  );
  const prices = buildPriceBook(materials.data ?? [], hardware.data ?? [], labor.data ?? [], hardwareSets.data ?? []);
  const estimates = costs
    ? activeItems.map((i) => ({
        item: i,
        result: calculateItemCost({
          dim: {
            w: i.w,
            h: i.h,
            d: i.d,
            doors: i.config ? countComponents(i.config).doors : i.snapshot.door_count,
            drawers: i.config ? countComponents(i.config).drawers : i.snapshot.drawer_count,
            shelves: i.config ? countComponents(i.config).shelves : i.snapshot.shelf_count,
            qty: i.quantity,
          },
          components: (components.data ?? []).filter(
            (c) => c.item_id === i.snapshot.id,
          ) as Component[],
          slots: resolveSlots(i, scene.models),
          prices,
          markupPct: pickMarkup(margins.data ?? [], i.snapshot.id, i.snapshot.category_id),
          rounding: org.rounding_mode === "per_line" ? "per_line" : "per_total",
        }),
      }))
    : [];
  const total = estimates.reduce((n, e) => n.plus(e.result.sales), new Decimal(0));
  function select(id: string, add = false) {
    setSelected((s) =>
      !id ? [] : add ? (s.includes(id) ? s.filter((v) => v !== id) : [...s, id]) : [id],
    );
  }
  /** A cabinet type ("preset:<key>") or a saved own cabinet ("custom:<id>"), hung on a library cabinet of the same kind for pricing. */
  function typed(id: string, keep?: { w: number; h: number; d: number; mount: string }) {
    const custom = id.startsWith("custom:") ? scene.presets.find((p) => p.id === id.slice(7)) : undefined;
    const preset = id.startsWith("preset:") ? PRESETS.find((p) => p.key === id.slice(7)) : undefined;
    const mount = custom?.mount ?? preset?.mount;
    if (!mount) return null;
    const width = custom?.w ?? preset?.w ?? 600;
    const base = (library.data ?? [])
      .filter((i) => i.mount === mount && i.height_mm >= 300 && i.width_mm >= 250)
      .sort((a, b) => Math.abs(a.width_mm - width) - Math.abs(b.width_mm - width))[0];
    if (!base) {
      toast.error(tr("Voeg eerst een kast van deze soort toe aan de bibliotheek."));
      return null;
    }
    const same = keep && keep.mount === mount ? keep : undefined;
    const dims = custom
      ? { w: custom.w, h: custom.h, d: custom.d }
      : { w: preset?.d ? preset.w : (same?.w ?? width), h: preset?.h ?? same?.h ?? base.height_mm, d: preset?.d ?? same?.d ?? base.depth_mm };
    const config = custom ? custom.config : preset ? presetConfig(preset, dims) : null;
    return config ? { base, dims, config, mount } : null;
  }
  function replaceType(id: string) {
    if (!item) return;
    const t = typed(id, { w: item.w, h: item.h, d: item.d, mount: item.snapshot.mount });
    if (!t) return;
    const moved = t.mount !== item.snapshot.mount;
    updateItem(item.id, { ...t.dims, config: t.config, ...(moved ? { snapshot: snapshotItem(t.base), z: t.mount === "wall" ? 1450 : 0 } : {}) });
  }
  function addLibrary(id: string, p?: Point) {
    const t = id.includes(":") ? typed(id) : null;
    const source = t?.base ?? library.data?.find((i) => i.id === id);
    if (!source || !room || (id.includes(":") && !t)) return;
    const base: Placed = { ...placeItem(source, room.id, 0, 0), modelId: scene.defaultModelId, ...(t ? { ...t.dims, config: t.config } : {}) };
    if (source.mount === "worktop") base.z = (p ? surfaceHeight(p, scene.items, room.id) : item ? item.z + item.h : 0) || 900;
    // Dropped: snap around the drop point. Clicked: beside the selected cabinet or the first free wall space.
    const placed = p
      ? snapPlacement({ ...base, x: p.x - base.w / 2, y: p.y - base.d / 2 }, room, scene.items, 200)
      : autoPlace(base, room, scene.items, item);
    commit({ ...scene, items: [...scene.items, placed] });
    setSelected([placed.id]);
    setHangItemId(placed.id);
    setTool("select");
  }
  function move(id: string, p: Point) {
    const placed = scene.items.find((i) => i.id === id);
    if (placed) {
      const next = snap
        ? snapPlacement({ ...placed, ...p }, room as Room, scene.items)
        : { ...placed, ...p };
      const dx = next.x - placed.x,
        dy = next.y - placed.y;
      commit({
        ...scene,
        items: scene.items.map((i) =>
          i.id === id
            ? next
            : selected.includes(id) && selected.includes(i.id)
              ? { ...i, x: i.x + dx, y: i.y + dy }
              : i,
        ),
      });
    } else updateFeature(id, { x: snap ? snapGrid(p.x) : p.x, y: snap ? snapGrid(p.y) : p.y });
  }
  function addFeature(kind: Feature["kind"], p: Point) {
    if (!room) return;
    const wide = ["door", "window", "opening"].includes(kind);
    const nearestWall = wide && snap ? [...room.walls].sort((a, b) => distance(p, projectOnWall(p, a)) - distance(p, projectOnWall(p, b)))[0] : undefined;
    const anchor = nearestWall ? projectOnWall(p, nearestWall) : p;
    const f: Feature = {
      id: crypto.randomUUID(),
      kind,
      x: snap ? snapGrid(anchor.x) : anchor.x,
      y: snap ? snapGrid(anchor.y) : anchor.y,
      width: wide ? 900 : kind === "column" ? 300 : 100,
      depth: wide ? 100 : kind === "column" ? 300 : 100,
      height: kind === "window" ? 1200 : kind === "door" ? 2100 : 0,
      sill: kind === "window" ? 900 : 0,
      rotation: nearestWall ? Math.atan2(nearestWall.b.y - nearestWall.a.y, nearestWall.b.x - nearestWall.a.x) * 180 / Math.PI : 0,
      notes: "",
      photo: null,
      view: "auto",
    };
    updateRoom({ features: [...room.features, f] });
    setSelected([f.id]);
    setTool("select");
  }
  function template() {
    if (!room) return;
    const base = library.data?.find(
      (i) => i.mount === "floor" && i.door_count === 1 && i.drawer_count === 0,
    );
    if (!base) {
      toast.error(tr("No base cabinet is available"));
      return;
    }
    const b = bounds(room),
      added: Placed[] = [];
    const run = (name: string, x: number, y: number, length: number, angle: number) => {
      const count = Math.min(30, Math.floor(length / base.width_mm));
      for (let j = 0; j < count; j++) {
        const a = (angle * Math.PI) / 180;
        added.push({
          ...placeItem(
            base,
            room.id,
            x + Math.cos(a) * j * base.width_mm,
            y + Math.sin(a) * j * base.width_mm,
          ),
          rotation: angle,
          run: name,
          modelId: scene.defaultModelId,
        });
      }
    };
    run("Base run A", b.x + 100, b.y + 100, b.width - 200, 0);
    if (layout === "L" || layout === "U")
      run(
        "Base run B",
        b.x + b.width - 100,
        b.y + base.depth_mm + 100,
        b.height - base.depth_mm - 200,
        90,
      );
    if (layout === "U" || layout === "galley")
      run(
        "Base run C",
        b.x + b.width - (layout === "U" ? base.depth_mm : 0) - 100,
        b.y + b.height - 100,
        b.width - (layout === "U" ? base.depth_mm : 0) - 200,
        180,
      );
    if (layout === "island")
      run(
        "Island",
        b.x + Math.max(900, b.width / 3),
        b.y + b.height / 2,
        Math.max(0, b.width / 2 - 200),
        0,
      );
    if (!added.length) {
      toast.error(tr("The room is too small for this cabinet"));
      return;
    }
    commit({ ...scene, items: [...scene.items, ...added] });
    setSelected(added.map((i) => i.id));
    toast.success(tr`${added.length} cabinets placed`);
  }
  function worktops(mode: "auto" | "piece" = "auto") {
    if (!room) return;
    const source = library.data?.find((i) => i.mount === "worktop");
    if (!source) {
      toast.error(tr("No worktop is available in the library"));
      return;
    }
    if (mode === "piece") {
      const b = bounds(room), base = item;
      const a = ((base?.rotation ?? 0) * Math.PI) / 180;
      const onTop = base && base.snapshot.mount !== "worktop";
      const piece: Placed = {
        ...placeItem(source, room.id, 0, 0),
        x: Math.round(base ? base.x + (onTop ? 0 : base.w * Math.cos(a)) : b.x + b.width / 2 - 600),
        y: Math.round(base ? base.y + (onTop ? 0 : base.w * Math.sin(a)) : b.y + b.height / 2 - 300),
        w: onTop ? base.w : 1200,
        d: base ? (onTop ? base.d + 20 : base.d) : 635,
        z: base ? (onTop ? base.z + base.h : base.z) : 900,
        rotation: base?.rotation ?? 0,
        modelId: base?.modelId ?? scene.defaultModelId,
      };
      commit({ ...scene, items: [...scene.items, piece] });
      setSelected([piece.id]);
      return;
    }
    const added = countertopItems(scene, room.id, source);
    if (!added.length) {
      toast.error(tr("No base cabinets without a countertop were found"));
      return;
    }
    commit({ ...scene, items: [...scene.items, ...added] });
    setSelected(added.map((i) => i.id));
    toast.success(tr`${added.length} countertop ${added.length === 1 ? "section" : "sections"} added`);
  }
  function rotateSelection(deg = 90) {
    commit({
      ...scene,
      items: scene.items.map((i) => (selected.includes(i.id) ? rotateAboutCenter(i, deg) : i)),
      decor: scene.decor.map((d) => (selected.includes(d.id) ? { ...d, rotation: (((d.rotation + deg) % 360) + 360) % 360 } : d)),
    });
  }
  function duplicateSelection() {
    if (!room) return;
    const items: Placed[] = [];
    for (const i of scene.items.filter((i) => selected.includes(i.id)))
      items.push(autoPlace({ ...i, id: crypto.randomUUID() }, room, [...scene.items, ...items], i));
    const decor = scene.decor.filter((d) => selected.includes(d.id)).map((d) => ({ ...d, id: crypto.randomUUID(), x: d.x + 150 }));
    const plates = scene.plates.filter((p) => selected.includes(p.id)).map((p) => ({ ...p, id: crypto.randomUUID(), path: p.path.map((pt) => ({ ...pt, x: pt.x + 150 })) }));
    if (!items.length && !decor.length && !plates.length) return;
    commit({ ...scene, items: [...scene.items, ...items], decor: [...scene.decor, ...decor], plates: [...scene.plates, ...plates] });
    setSelected([...items, ...decor, ...plates].map((i) => i.id));
  }
  async function restore(v: number) {
    if (!window.confirm(tr`Restore revision ${v}? This creates a new saved revision.`)) return;
    const { data, error } = await supabase
      .from("project_versions")
      .select("scene")
      .eq("project_id", project.id)
      .eq("version", v)
      .single();
    if (error) {
      toast.error(error.message);
      return;
    }
    const parsed = sceneSchema.safeParse(data.scene);
    if (parsed.success) {
      commit(parsed.data);
      setSelected([]);
      setRoomId(parsed.data.rooms[0]?.id ?? "");
      setHistoryOpen(false);
    } else toast.error(tr("This revision could not be opened"));
  }
  async function openFile(path: string) {
    const { data, error } = await supabase.storage.from("projects").createSignedUrl(path, 600);
    if (error) toast.error(error.message);
    else window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }
  async function upload(file: File, featureId?: string) {
    if (!room) return;
    try {
      const path = await uploadProjectFile(project.organization_id, project.id, file);
      if (featureId && room.walls.some((w) => w.id === featureId)) {
        updateRoom({
          walls: room.walls.map((w) => (w.id === featureId ? { ...w, photo: path } : w)),
        });
      } else if (featureId) updateFeature(featureId, { photo: path });
      await qc.invalidateQueries({ queryKey: ["project-files", project.id] });
      toast.success(tr("File uploaded"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr("Upload failed"));
    }
  }
  const runNames = [...new Set(activeItems.map((i) => i.run).filter(Boolean))];
  const libraryPanel = (<>
              <details className="mb-3 rounded-md border border-border" open>
                <summary className="cursor-pointer select-none px-2 py-1.5 text-xs font-medium">{tr("Cabinet types")} ({PRESETS.length + scene.presets.length})</summary>
                <div className="max-h-[340px] overflow-auto px-2 pb-2">
                  {PRESET_GROUPS.map((group) => {
                    const list = PRESETS.filter((p) => p.group === group && p.name.toLowerCase().includes(search.toLowerCase()));
                    return list.length ? (
                      <div key={group}>
                        <p className="mt-2 px-1 text-[10px] uppercase tracking-wide text-muted-foreground">{tx(group)}</p>
                        <div className="mt-1 grid grid-cols-2 gap-2">
                          {list.map((p) => {
                            const dims = { w: p.w, h: p.h ?? (p.mount === "tall" ? 2100 : p.mount === "wall" ? 720 : 720), d: p.d ?? (p.mount === "wall" ? 350 : 560) };
                            const cfg = presetConfig(p, dims);
                            const doors = cfg.zones.flatMap((z) => z.kind === "doors" ? z.doors : []).length;
                            const drawers = cfg.zones.filter((z) => z.kind === "drawer").length;
                            return (
                              <div key={p.key} role="button" tabIndex={manage ? 0 : -1} draggable={manage} title={tr(`Add ${p.name}`)}
                                onDragStart={(e) => e.dataTransfer.setData("application/kitchenflow-item", `preset:${p.key}`)}
                                onClick={() => { if (manage) addLibrary(`preset:${p.key}`); }}
                                onKeyDown={(e) => { if (manage && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); addLibrary(`preset:${p.key}`); } }}
                                className={`group flex flex-col items-center gap-2 rounded-lg border border-border bg-card p-2 text-center transition-colors hover:border-primary/40 hover:bg-muted/40 ${manage ? "cursor-pointer" : "opacity-50"}`}>
                                <CabinetLibraryPreview w={dims.w} h={dims.h} d={dims.d} doors={doors} drawers={drawers} mount={p.mount} className="h-28 w-full rounded-md bg-muted/30 p-1" />
                                <span className="line-clamp-2 text-[11px] font-medium leading-tight text-foreground">{tx(p.name)}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : null;
                  })}
                  {scene.presets.length > 0 && (
                    <div>
                      <p className="mt-2 px-1 text-[10px] uppercase tracking-wide text-muted-foreground">{tr("Own cabinets")}</p>
                      <div className="mt-1 grid grid-cols-2 gap-2">
                        {scene.presets.map((p) => {
                          const doors = p.config.zones.flatMap((z) => z.kind === "doors" ? z.doors : []).length;
                          const drawers = p.config.zones.filter((z) => z.kind === "drawer").length;
                          return (
                            <div key={p.id} className="group relative flex flex-col items-center gap-2 rounded-lg border border-border bg-card p-2 text-center transition-colors hover:border-primary/40 hover:bg-muted/40">
                              <div role="button" tabIndex={manage ? 0 : -1} draggable={manage} title={tr(`Add ${p.name}`)}
                                onDragStart={(e) => e.dataTransfer.setData("application/kitchenflow-item", `custom:${p.id}`)}
                                onClick={() => { if (manage) addLibrary(`custom:${p.id}`); }}
                                onKeyDown={(e) => { if (manage && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); addLibrary(`custom:${p.id}`); } }}
                                className={`flex w-full flex-col items-center gap-2 ${manage ? "cursor-pointer" : "opacity-50"}`}>
                                <CabinetLibraryPreview w={p.w} h={p.h} d={p.d} doors={doors} drawers={drawers} mount={p.mount} className="h-28 w-full rounded-md bg-muted/30 p-1" />
                                <span className="line-clamp-2 text-[11px] font-medium leading-tight text-foreground">{tx(p.name)}</span>
                              </div>
                              {manage && (
                                <Button variant="ghost" size="icon" className="absolute right-1 top-1 size-6 opacity-70 hover:opacity-100" aria-label={tr(`Delete ${p.name}`)} title={tr("Delete")}
                                  onClick={() => commit({ ...scene, presets: scene.presets.filter((o) => o.id !== p.id) })}>
                                  <Trash2 className="size-3" />
                                </Button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </details>
              <div className="relative mb-2">
                <Search className="absolute left-2 top-3 size-3.5 text-muted-foreground" />
                <Input
                  aria-label={tr("Search cabinet library")}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={tr("Find cabinets")}
                  className="pl-7"
                />
              </div>
              <Select value={libraryFilter} onValueChange={setLibraryFilter}>
                <SelectTrigger aria-label={tr("Cabinet type")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{tx(NL_MOUNT["all"])}</SelectItem>
                  {["floor", "wall", "tall", "worktop", "free"].map((m) => (
                    <SelectItem key={m} value={m}>
                      {tx(NL_MOUNT[m]) ?? tx(m)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="mt-3 grid max-h-72 grid-cols-2 gap-2 overflow-auto xl:max-h-[calc(100dvh-410px)]">
                {filtered.map((i) => (
                  <div
                    key={i.id}
                    draggable={manage}
                    onDragStart={(e) =>
                      e.dataTransfer.setData("application/kitchenflow-item", i.id)
                    }
                    className="group flex flex-col items-center gap-2 rounded-lg border border-border bg-card p-2 text-center transition-colors hover:border-primary/40 hover:bg-muted/40"
                  >
                    <CabinetLibraryPreview
                      w={i.width_mm}
                      h={i.height_mm}
                      d={i.depth_mm}
                      doors={i.door_count}
                      drawers={i.drawer_count}
                      mount={i.mount}
                      className="h-28 w-full rounded-md bg-muted/30 p-1"
                    />
                    <p className="line-clamp-2 min-h-[2.2em] text-[11px] font-medium leading-tight text-foreground">{dutchName(i.name)}</p>
                    {manage && (
                      <Button
                        variant="secondary"
                        size="sm"
                        className="h-7 w-full px-2 text-[10px]"
                        title={tr(`Add ${dutchName(i.name)}`)}
                        aria-label={tr(`Add ${dutchName(i.name)}`)}
                        onClick={() => addLibrary(i.id)}
                      >
                        <Plus className="mr-1 size-3" />{tr("Add")}
                      </Button>
                    )}
                  </div>
                ))}
                {library.error && (
                  <p className="text-xs text-destructive">{tx(library.error.message)}</p>
                )}
              </div>
  </>);
  const roomPanel = (<div className="space-y-4">
              <Field label={tr("Room name")}>
                <Input
                  disabled={!manage}
                  value={room.name}
                  onChange={(e) => updateRoom({ name: e.target.value })}
                />
              </Field>
              <NumberField
                label={tr("Ceiling height (mm)")}
                value={room.height}
                disabled={!manage}
                onChange={(height) =>
                  updateRoom({ height, walls: room.walls.map((w) => ({ ...w, height })) })
                }
              />
              <Field label={tr("Survey notes")}>
                <Textarea
                  disabled={!manage}
                  value={room.notes}
                  onChange={(e) => updateRoom({ notes: e.target.value })}
                />
              </Field>
              <h3 className="text-sm font-medium">{tr("Layout (DXF)")}</h3>
              <p className="text-xs text-muted-foreground">{tr("Lay a drawing under the room to draw walls on and to attach cabinets to.")}</p>
              {manage && <div className="grid grid-cols-2 gap-1">
                <Button size="sm" variant="outline" className="px-1 text-xs" onClick={() => setLayoutOpen(true)}><Upload />{tr("Import DXF")}</Button>
                <Button size="sm" variant="outline" className="px-1 text-xs" disabled={!room.references.length} onClick={() => setAutoWallsOpen(true)}><Wand2 />{tr("Automatic walls")}</Button>
                <Button size="sm" variant={tool === "wall" ? "secondary" : "outline"} className="px-1 text-xs" onClick={() => { setView("plan"); setTool("wall"); }}><Ruler />{tr("Draw walls on it")}</Button>
                <Button size="sm" variant={tool === "layout" ? "secondary" : "outline"} className="px-1 text-xs" disabled={!room.references.length} onClick={() => { setView("plan"); setTool("layout"); }}><Move />{tr("Align layout")}</Button>
                <Button size="sm" variant={tool === "draw" ? "secondary" : "outline"} className="px-1 text-xs" onClick={() => { setView("plan"); setTool("draw"); }}><PenLine />{tr("Draw (D)")}</Button>
                <Button size="sm" variant={tool === "attach" ? "secondary" : "outline"} className="px-1 text-xs" onClick={() => { setView("plan"); setTool("attach"); }}><Magnet />{tr("Attach cabinet")}</Button>
              </div>}
              {layoutSources(room.references).map((source) => {
                const at = layoutPlace(room, source), put = (next: Partial<{ x: number; y: number; z: number; rotation: number }>) => updateRoom(setLayoutPlace(room, source, { x: at.x, y: at.y, z: at.z, rotation: at.rotation, ...next }));
                return <details key={source} className="rounded-md border border-border text-xs">
                  <summary className="flex cursor-pointer items-center gap-2 p-1.5">
                    <FileText className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">{source ? tx(source) : tr("Imported drawing")}</span>
                    <span className="shrink-0 text-muted-foreground">{room.references.filter((r) => (r.source ?? "") === source).length}</span>
                    {manage && <Button size="icon" variant="ghost" className="size-6 shrink-0" title={tr("Remove layout")} aria-label={tr("Remove layout")} onClick={(e) => { e.preventDefault(); if (window.confirm(tr("Remove this layout from the room? Walls and cabinets stay."))) updateRoom(removeLayout(room, source)); }}><Trash2 className="size-3.5" /></Button>}
                  </summary>
                  <div className="space-y-2 border-t border-border p-2">
                    <p className="text-muted-foreground">{tr("Where the origin (0,0,0) of this layout sits in the WCS.")}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <NumberField label="X (mm)" value={at.x} disabled={!manage} onChange={(x) => put({ x })} />
                      <NumberField label="Y (mm)" value={-at.y || 0} disabled={!manage} onChange={(y) => put({ y: -y })} />
                      <NumberField label="Z (mm)" value={at.z} disabled={!manage} onChange={(z) => put({ z })} />
                      <NumberField label="Turn (°)" value={(360 - at.rotation) % 360} disabled={!manage} onChange={(turn) => put({ rotation: (((-turn) % 360) + 360) % 360 })} />
                    </div>
                    {manage && <div className="grid grid-cols-2 gap-1">
                      <Button size="sm" variant="outline" className="px-1 text-xs" onClick={() => put({ x: 0, y: 0, z: 0, rotation: 0 })}>{tr("To the WCS origin")}</Button>
                      <Button size="sm" variant="outline" className="px-1 text-xs" onClick={() => put({ rotation: (at.rotation + 270) % 360 })}><RotateCw />{tr("Turn 90°")}</Button>
                    </div>}
                  </div>
                </details>;
              })}
              <h3 className="text-sm font-medium">{tr("Openings & technical points")}</h3>
              <div className="grid grid-cols-2 gap-1">
                {FEATURE_KINDS.map((k) => (
                  <Button
                    key={k}
                    size="sm"
                    variant={tool === k ? "secondary" : "outline"}
                    disabled={!manage}
                    className="px-1 text-xs capitalize"
                    onClick={() => setTool(k)}
                  >
                    {tx(k)}
                  </Button>
                ))}
              </div>
              <div className="space-y-2 rounded-md border border-border p-2">
                <p className="text-[11px] font-medium">{tr("Doors, windows & heating (3D)")}</p>
                <p className="text-[10px] text-muted-foreground">{tr("Add realistic elements to the room. Customize size/color in 3D Studio.")}</p>
                {([
                  ["door","Door", [["modern","Modern","/thumbs/elements/door-modern.svg"],["glass","Glass","/thumbs/elements/door-glass.svg"],["sliding","Sliding","/thumbs/elements/door-sliding.svg"],["industrial","Industrial","/thumbs/elements/door-industrial.svg"]]],
                  ["window","Window", [["modern","Modern","/thumbs/elements/window-modern.svg"],["fixed","Fixed","/thumbs/elements/window-fixed.svg"],["arched","Arched","/thumbs/elements/window-arched.svg"],["industrial","Industrial grid","/thumbs/elements/window-industrial.svg"]]],
                  ["radiator","Heating", [["panel","Panel","/thumbs/elements/radiator-panel.svg"],["vertical","Vertical","/thumbs/elements/radiator-vertical.svg"],["towel","Towel warmer","/thumbs/elements/radiator-towel.svg"],["designer_black","Designer","/thumbs/elements/radiator-designer_black.svg"]]],
                ] as [string,string,[string,string,string][]][]).map(([kind,label,items]) => (
                  <div key={kind}><p className="mb-1 text-[10px] text-muted-foreground">{tr(label)}</p><div className="grid grid-cols-4 gap-1">{items.map(([v,l,img]) => <button key={v} type="button" title={tr(l)} disabled={!manage} onClick={() => {
                    const el = { id: crypto.randomUUID(), roomId: room.id, kind, variant: v, x: 1500, y: 1500, z: kind==='window'?900:0, width: kind==='door'?900:kind==='window'?1200:1000, height: kind==='door'?2100:kind==='window'?1200:600, depth: kind==='door'?120:kind==='window'?80:90, rotation: 0, color: kind==='radiator'&&v==='designer_black'?'#2f3135':'#ece7de', frameColor: '#d6cec3', open: 0 };
                    setScene((s) => ({ ...s, elements: [...(((s as any).elements ?? []) as any[]), el] }));
                  }} className="overflow-hidden rounded-md border border-border bg-background p-0.5 text-left hover:border-primary/40 disabled:opacity-50"><img src={img} alt={tr(l)} loading="lazy" className="aspect-square w-full object-contain bg-muted/20" /><span className="block truncate px-0.5 text-[9px]">{tr(l)}</span></button>)}</div></div>
                ))}
              </div>
              <h3 className="text-sm font-medium">{tr("Site files")}</h3>
              {manage && (
                <Label className="flex cursor-pointer items-center gap-2 text-sm">
                  <Upload className="size-4" />{tr("Upload photo / drawing")}<input
                    type="file"
                    className="sr-only"
                    accept="image/*,.dxf,.pdf"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void upload(f);
                      e.target.value = "";
                    }}
                  />
                </Label>
              )}
              {files.data
                ?.filter((f) => f.id)
                .map((f) => (
                  <Button
                    key={f.name}
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start overflow-hidden"
                    onClick={() =>
                      void openFile(`${project.organization_id}/${project.id}/${f.name}`)
                    }
                  >
                    <ImageIcon />
                    <span className="truncate">{tx(f.name)}</span>
                  </Button>
                ))}
              {files.error && <p className="text-xs text-destructive">{tx(files.error.message)}</p>}
              {manage && scene.rooms.length > 1 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (window.confirm(tr("Delete this room and its cabinets?"))) {
                      commit({
                        ...scene,
                        rooms: scene.rooms.filter((r) => r.id !== room.id),
                        items: scene.items.filter((i) => i.roomId !== room.id),
                        decor: scene.decor.filter((i) => i.roomId !== room.id),
                        cameras: scene.cameras.filter((i) => i.roomId !== room.id),
                      });
                      setRoomId(scene.rooms.find((r) => r.id !== room.id)?.id ?? "");
                    }
                  }}
                >
                  <Trash2 />{tr("Delete room")}</Button>
              )}
  </div>);
  const planTools = (<>
            <Icon
              label={tr("Select")}
              icon={MousePointer2}
              active={tool === "select"}
              onClick={() => setTool("select")}
            />
            <Icon label={tr("Pan")} icon={Hand} active={tool === "pan"} onClick={() => setTool("pan")} />
            <Icon
              label={tr("Draw walls")}
              icon={Ruler}
              active={tool === "wall"}
              disabled={!manage}
              onClick={() => setTool("wall")}
            />
            <Icon label={tr("Attach cabinet (A)")} icon={Magnet} active={tool === "attach"} disabled={!manage} onClick={() => { setView("plan"); setTool("attach"); }} />
            <Icon label={tr("Align layout")} icon={Move} active={tool === "layout"} disabled={!manage || !room?.references.length} onClick={() => { setView("plan"); setTool("layout"); }} />
            <Icon label={tr("Draw lines, arcs and walls (D)")} icon={PenLine} active={tool === "draw"} disabled={!manage} onClick={() => { setView("plan"); setTool("draw"); }} />
            <Label className="ml-2 flex items-center gap-1.5 text-xs">
              <Checkbox checked={grid} onCheckedChange={(v) => setGrid(v === true)} />{tr("Grid")}</Label>
            <Label className="ml-2 flex items-center gap-1.5 text-xs"><Checkbox checked={snap} onCheckedChange={(v) => setSnap(v === true)} />{tr("Smart snap")}</Label>
            <Label className="ml-2 flex items-center gap-1.5 text-xs">
              <Checkbox checked={dims} onCheckedChange={(v) => setDims(v === true)} />{tr("Dimensions")}</Label>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="ml-auto size-8"
                  title={tr("Visible layers")}
                  aria-label={tr("Visible layers")}
                >
                  <Layers className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                {(Object.keys(layers) as (keyof PlanLayers)[]).map((key) => (
                  <DropdownMenuCheckboxItem
                    key={key}
                    className="capitalize"
                    checked={layers[key]}
                    onCheckedChange={(checked) => setLayers((old) => ({ ...old, [key]: checked }))}
                  >
                    {tx(key)}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
  </>);
  const viewport = (<>
          {view === "plan" ? (
            <Suspense fallback={<Skeleton className="h-full w-full" />}>
              <PlanCanvas
                plates={scene.plates}
                room={room}
                items={scene.items}
                selected={selected}
                tool={tool}
                grid={grid}
                snap={snap}
                onJunction={(origin, target) => updateRoom({ walls: moveJunction(room.walls, origin, target) })}
                dimensions={dims}
                layers={layers}
                collisions={collisions}
                readonly={!manage}
                onSelect={select}
                onWall={(a, b) =>
                  updateRoom({
                    walls: [
                      ...room.walls,
                      {
                        id: crypto.randomUUID(),
                        a,
                        b,
                        thickness: 100,
                        height: room.height,
                        notes: "",
                      },
                    ],
                  })
                }
                onFeature={addFeature}
                onMove={move}
                onDrop={addLibrary}
                onPlace={(next) => { commit({ ...scene, items: syncItemAttachments(scene.items, scene.items.map((i) => (i.id === next.id ? next : i))) }); setSelected([next.id]); }}
                onLayoutMove={(source, pivot, degrees, dx, dy) => updateRoom(turnLayout(room, source, pivot, degrees, dx, dy))}
                onRoom={updateRoom}
              />
            </Suspense>
          ) : view === "drawing" ? (
            <PaperSpace scene={scene} room={room} readonly={!manage} orgId={project.organization_id} projectId={project.id} onChange={commit} meta={{ company: org.name, project: project.name, address: project.address ?? "", revision: version }} />
          ) : view === "3d" ? (
            <Suspense fallback={<Skeleton className="h-full w-full" />}><RoomStudio scene={scene} room={room} materials={materials.data ?? []} selected={selected} readonly={!manage} orgId={project.organization_id} projectId={project.id} onChange={commit} onSelect={select} onDropItem={addLibrary} onCountertop={worktops} onRotate={rotateSelection} onDuplicate={duplicateSelection} onRemove={remove} onMoveMode={() => setTab("build")} open={openParts} onOpen={setOpenParts} panel={STUDIO_PANEL[tab] ?? null} hangItemId={hangItemId} onHangPlaced={() => setHangItemId(null)} /></Suspense>
          ) : (
            <WallElevation
              room={room}
              items={scene.items}
              selected={selected}
              onSelect={(id) => select(id)}
            />
          )}
  </>);
  const properties = (<>
          <h2 className="text-lg">
            {selected.length > 1
              ? tr`${selected.length} selected`
              : item
                ? tr("Cabinet")
                : wall
                  ? tr("Wall")
                  : feature
                    ? tr("Site point")
                    : tr("Layout")}
          </h2>
          {item ? (
            <>
              <p className="text-sm font-medium">{cabinetName(item)}</p>
              <p className="text-xs text-muted-foreground">{tr("Library revision")} {tx(item.snapshot.version)}
              </p>
              <Field label={tr("Cabinet model")}><Select disabled={!manage} value={item.modelId ?? "individual"} onValueChange={(v) => commit({ ...scene, items: scene.items.map((i) => selected.includes(i.id) ? { ...i, slots: resolveSlots(i, scene.models), modelId: v === "individual" ? null : v } : i) })}><SelectTrigger aria-label={tr("Cabinet model")}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="individual">{tr("Cabinet defaults")}</SelectItem>{scene.models.map((m) => <SelectItem key={m.id} value={m.id}>{tx(m.name)}</SelectItem>)}</SelectContent></Select></Field>
              <div className="grid grid-cols-2 gap-3">
                {(["w", "h", "d"] as const).map((k, i) => (
                  <NumberField
                    key={k}
                    label={["Width", "Height", "Depth"][i] + tr(" (mm)")}
                    value={item[k]}
                    disabled={!manage}
                    onChange={(v) => {
                      const prefix = ({ w: "width", h: "height", d: "depth" } as const)[k];
                      updateItem(item.id, {
                        [k]: clampDimension(
                          v,
                          item.snapshot[`${prefix}_min`],
                          item.snapshot[`${prefix}_max`],
                          item.snapshot[`${prefix}_step`],
                        ),
                      });
                    }}
                  />
                ))}
                <NumberField
                  label={tr("Quantity")}
                  value={item.quantity}
                  disabled={!manage}
                  onChange={(quantity) =>
                    updateItem(item.id, { quantity: Math.max(1, Math.round(quantity)) })
                  }
                />
                {(["x", "y", "z", "rotation"] as const).map((k) => (
                  <NumberField
                    key={k}
                    label={k === "rotation" ? tr("Angle (°)") : tr`${k.toUpperCase()} (mm)`}
                    value={item[k]}
                    disabled={!manage}
                    onChange={(v) => updateItem(item.id, { [k]: v })}
                  />
                ))}
              </div>
              <Field label={tr("Run / group")}>
                <Input
                  list="run-names"
                  disabled={!manage}
                  value={item.run}
                  onChange={(e) => {
                    const run = e.target.value;
                    commit({
                      ...scene,
                      items: scene.items.map((i) => (selected.includes(i.id) ? { ...i, run } : i)),
                    });
                  }}
                />
                <datalist id="run-names">
                  {runNames.map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </Field>
              {isCabinet(item) && (
                <CabinetConfigurator item={item} scene={scene} materials={materials.data ?? []} selected={selected} readonly={!manage} onChange={commit} open={openParts} onOpen={setOpenParts} onType={replaceType} catalogue={hardware.data ?? []} sets={hardwareSets.data ?? []} />
              )}
              {!isCabinet(item) && !item.modelId && Object.entries(item.slots).map(([slot, material]) => (
                <Field key={slot} label={tx(slot)}>
                  <MaterialPicker
                    materials={materials.data ?? []}
                    value={material}
                    disabled={!manage}
                    placeholder={tr("Choose material")}
                    onChange={(v) => updateItem(item.id, { slots: { ...item.slots, [slot]: v } })}
                  />
                </Field>
              ))}
              <Field label={tr("Cabinet notes")}>
                <Textarea
                  disabled={!manage}
                  value={item.notes}
                  onChange={(e) => updateItem(item.id, { notes: e.target.value })}
                />
              </Field>
              {manage && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const source = library.data?.find((i) => i.id === item.snapshot.id);
                    if (source) {
                      updateItem(item.id, { snapshot: snapshotItem(source) });
                      toast.success(tr("Library snapshot updated"));
                    }
                  }}
                >
                  <RefreshCw />{tr("Update from library")}</Button>
              )}
            </>
          ) : wall ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                {(["a", "b"] as const).flatMap((endpoint) =>
                  (["x", "y"] as const).map((axis) => (
                    <NumberField
                      key={`${endpoint}${axis}`}
                      label={tr`${endpoint === "a" ? tr("Start") : tr("End")} ${axis} (mm)`}
                      value={wall[endpoint][axis]}
                      disabled={!manage}
                      onChange={(v) =>
                        updateRoom({
                          walls: moveJunction(room.walls, wall[endpoint], { ...wall[endpoint], [axis]: v }),
                        })
                      }
                    />
                  )),
                )}
                <NumberField
                  label={tr("Length (mm)")}
                  value={Math.round(distance(wall.a, wall.b))}
                  disabled={!manage}
                  onChange={(v) => {
                    const angle = Math.atan2(wall.b.y - wall.a.y, wall.b.x - wall.a.x);
                    updateRoom({
                      walls: moveJunction(room.walls, wall.b, { x: Math.round(wall.a.x + v * Math.cos(angle)), y: Math.round(wall.a.y + v * Math.sin(angle)) }),
                    });
                  }}
                />
                <NumberField
                  label={tr("Angle (°)")}
                  value={Math.round(
                    (Math.atan2(wall.b.y - wall.a.y, wall.b.x - wall.a.x) * 180) / Math.PI,
                  )}
                  disabled={!manage}
                  onChange={(v) => {
                    const length = distance(wall.a, wall.b),
                      angle = (v * Math.PI) / 180;
                    updateRoom({
                      walls: moveJunction(room.walls, wall.b, { x: Math.round(wall.a.x + length * Math.cos(angle)), y: Math.round(wall.a.y + length * Math.sin(angle)) }),
                    });
                  }}
                />
                <NumberField
                  label={tr("Thickness (mm)")}
                  value={wall.thickness}
                  disabled={!manage}
                  onChange={(thickness) =>
                    updateRoom({
                      walls: room.walls.map((w) => (w.id === wall.id ? { ...w, thickness } : w)),
                    })
                  }
                />
                <NumberField
                  label={tr("Height (mm)")}
                  value={wall.height}
                  disabled={!manage}
                  onChange={(height) =>
                    updateRoom({
                      walls: room.walls.map((w) => (w.id === wall.id ? { ...w, height } : w)),
                    })
                  }
                />
              </div>
              <Field label={tr("Wall notes")}>
                <Textarea
                  disabled={!manage}
                  value={wall.notes}
                  onChange={(e) =>
                    updateRoom({
                      walls: room.walls.map((w) =>
                        w.id === wall.id ? { ...w, notes: e.target.value } : w,
                      ),
                    })
                  }
                />
              </Field>
              {wall.photo && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (wall.photo) void openFile(wall.photo);
                  }}
                >
                  <ImageIcon />{tr("View wall photo")}</Button>
              )}
              {manage && (
                <Label className="flex cursor-pointer items-center gap-2 text-sm">
                  <Upload className="size-4" />{tr("Attach wall photo")}<input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void upload(f, wall.id);
                      e.target.value = "";
                    }}
                  />
                </Label>
              )}
            </>
          ) : feature ? (
            <>
              <p className="text-sm capitalize">{tr(feature.kind)}</p>
              <div className="grid grid-cols-2 gap-3">
                {(["x", "y", "width", "depth", "height", "sill", "rotation"] as const).map((k) => (
                  <NumberField
                    key={k}
                    label={`${k} ${k === "rotation" ? "(°)" : "(mm)"}`}
                    value={feature[k]}
                    disabled={!manage}
                    onChange={(v) => updateFeature(feature.id, { [k]: v })}
                  />
                ))}
              </div>
              {feature.kind === "window" && (
                <Field label={tr("View through the window")}>
                  <Select disabled={!manage} value={feature.view} onValueChange={(v) => updateFeature(feature.id, { view: v })}>
                    <SelectTrigger aria-label={tr("View through the window")}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(WINDOW_VIEWS).map(([key, label]) => (
                        <SelectItem key={key} value={key}>{tx(label)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
              <Field label={tr("Point notes")}>
                <Textarea
                  disabled={!manage}
                  value={feature.notes}
                  onChange={(e) => updateFeature(feature.id, { notes: e.target.value })}
                />
              </Field>
              {feature.photo && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void openFile(feature.photo ?? "")}
                >
                  <ImageIcon />{tr("View photo")}</Button>
              )}
              {manage && (
                <Label className="flex cursor-pointer items-center gap-2 text-sm">
                  <Upload className="size-4" />{tr("Attach photo")}<input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void upload(f, feature.id);
                    }}
                  />
                </Label>
              )}
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {tx(activeItems.length)} {tr("cabinets ·")} {tx(room.walls.length)} {tr("walls")}</p>
              {manage && (
                <>
                  <Field label={tr("Layout")}>
                    <Select value={layout} onValueChange={setLayout}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {["I", "L", "U", "galley", "island"].map((l) => (
                          <SelectItem key={l} value={l}>
                            {tx(l)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Button variant="outline" className="w-full" size="sm" onClick={template}>
                    <LayoutTemplate />{tr("Place layout")}</Button>
                  <Button variant="outline" className="w-full" size="sm" onClick={() => worktops()}>
                    <Plus />{tr("Detect countertops")}</Button>
                </>
              )}
            </>
          )}
          <div className="border-t border-border pt-4">
            <h3 className="text-sm font-medium">{tr("Plan checks")}</h3>
            {collisions.size ? (
              <ul className="mt-2 space-y-1">
                {activeItems
                  .filter((i) => collisions.has(i.id))
                  .map((i) => (
                    <li key={i.id}>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-auto max-w-full whitespace-normal px-0 text-left text-xs text-destructive"
                        onClick={() => select(i.id)}
                      >{tr("Overlap:")} {cabinetName(i)}
                      </Button>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                <Check className="size-3" />{tr("No cabinet overlaps")}</p>
            )}
            {runNames.map((name) => (
              <p key={name} className="mt-2 text-xs text-muted-foreground">
                {tx(name)}: {tx(activeItems.filter((i) => i.run === name).length)} {tr("items · check fillers, end panels and plinths")}</p>
            ))}
          </div>
          {costs && (
            <div className="border-t border-border pt-4">
              <h3 className="text-sm font-medium">{tr("Live estimate ·")} {tx(org.currency)}</h3>
              <p className="mt-1 text-2xl">{total.toFixed(2)}</p>
              <p className="text-xs text-muted-foreground">{tr("Excluding VAT · current library prices")}</p>
              {estimates.some(
                (e) =>
                  e.result.errors > 0 ||
                  !components.data?.some((c) => c.item_id === e.item.snapshot.id),
              ) && (
                <p className="mt-2 text-xs text-destructive">{tr("Some items have missing cost components or prices.")}</p>
              )}
              <Button
                variant="ghost"
                size="sm"
                className="mt-2 px-0"
                onClick={() =>
                  download(
                    `${project.name}-items.csv`,
                    toCsv(
                      estimates.map((e) => ({
                        name: cabinetName(e.item),
                        run: e.item.run,
                        width: e.item.w,
                        height: e.item.h,
                        depth: e.item.d,
                        quantity: e.item.quantity,
                        cost: e.result.cost.toFixed(2),
                        sales: e.result.sales.toFixed(2),
                      })),
                    ),
                  )
                }
              >
                <Download />{tr("Export items")}</Button>
            </div>
          )}
  </>);
  const openTab = (next: WorkTab) => {
    setTab(next);
    if (next === "room") setView("plan");
    else if (next === "drawings") setView("drawing");
    else if (STUDIO_PANEL[next]) setView("3d");
  };
  const box = bounds(room);
  const positions = numbered(scene.items, room.id), roomDecor = scene.decor.filter((d) => d.roomId === room.id);
  const editTools = (
    <RibbonGroup label={tr("Edit")}>
      <RibbonButton label={tr("Undo")} icon={Undo2} disabled={!manage || !undo.length} onClick={doUndo} />
      <RibbonButton label={tr("Redo")} icon={Redo2} disabled={!manage || !redo.length} onClick={doRedo} />
      <RibbonButton label={tr("Copy")} icon={Copy} disabled={!manage || !selected.length} onClick={duplicateSelection} />
      <RibbonButton label={tr("Turn")} icon={RotateCw} disabled={!manage || !selected.length} onClick={() => rotateSelection(90)} />
      <RibbonButton label={tr("Delete")} icon={Trash2} disabled={!manage || !selected.length} onClick={remove} />
    </RibbonGroup>
  );
  const leftPanel =
    tab === "project" ? (
      <div className="space-y-3 text-sm">
        <div>
          <p className="font-medium">{tx(project.name)}</p>
          <p className="text-xs text-muted-foreground">{tx(project.address) || tr("No site address")}</p>
          <p className="text-xs capitalize text-muted-foreground">{tr("Status:")} {tx(project.status)} {tr("· revision")} {tx(version)}</p>
        </div>
        <div className="border-t border-border pt-3">
          <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{tr("Rooms")}</h3>
          {scene.rooms.map((r) => (
            <button
              key={r.id}
              type="button"
              className={`flex w-full items-center justify-between px-2 py-1.5 text-left text-sm hover:bg-muted ${r.id === room.id ? "bg-muted font-medium" : ""}`}
              onClick={() => { setRoomId(r.id); setSelected([]); }}
            >
              <span className="truncate">{tx(r.name)}</span>
              <span className="text-xs text-muted-foreground">{tx(scene.items.filter((i) => i.roomId === r.id).length)}</span>
            </button>
          ))}
        </div>
        <div className="border-t border-border pt-3">
          <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{tr("In")} {tx(room.name)}</h3>
          {activeItems.length === 0 && roomDecor.length === 0 && <p className="text-xs text-muted-foreground">{tr("Nothing placed yet. Open Library to add cabinets.")}</p>}
          {[...new Set(activeItems.map((i) => i.run))].sort().map((run) => (
            <div key={run} className="mb-1">
              <p className="px-2 py-1 text-xs text-muted-foreground">{tx(run) || tr("Loose items")}</p>
              {activeItems.filter((i) => i.run === run).sort((p, q) => (positions.get(p.id) ?? 0) - (positions.get(q.id) ?? 0)).map((i) => (
                <button key={i.id} type="button" onClick={(e) => select(i.id, e.shiftKey || e.ctrlKey || e.metaKey)} className={`grid w-full grid-cols-[1.5rem_minmax(0,1fr)_auto] items-baseline gap-1 py-1 pl-4 pr-2 text-left text-xs hover:bg-muted ${selected.includes(i.id) ? "bg-muted font-medium" : ""} ${collisions.has(i.id) ? "text-destructive" : ""}`}>
                  <span className="tabular-nums text-muted-foreground">{positions.get(i.id)}</span>
                  <span className="truncate">{cabinetName(i)}</span>
                  <span className="tabular-nums text-muted-foreground">{tx(i.w)}</span>
                </button>
              ))}
            </div>
          ))}
          {roomDecor.length > 0 && <p className="px-2 py-1 text-xs text-muted-foreground">{tr("Decor")}</p>}
          {roomDecor.map((d) => (
            <button key={d.id} type="button" onClick={(e) => select(d.id, e.shiftKey || e.ctrlKey || e.metaKey)} className={`block w-full truncate py-1 pl-4 pr-2 text-left text-xs hover:bg-muted ${selected.includes(d.id) ? "bg-muted font-medium" : ""}`}>
              {tx(decorEntry(d.kind)?.label) ?? tx(d.kind)}
            </button>
          ))}
        </div>
      </div>
    ) : tab === "room" ? roomPanel
    : tab === "library" ? libraryPanel
    : tab === "models" ? <FinishModels scene={scene} materials={materials.data ?? []} selected={selected} readonly={!manage} onChange={commit} />
    : tab === "drawings" ? null
    : tab === "calc" ? (
      <div className="space-y-2 text-sm">
        <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{tr("Items in")} {tx(room.name)}</h3>
        {activeItems.length === 0 && <p className="text-xs text-muted-foreground">{tr("No cabinets placed yet.")}</p>}
        {activeItems.map((i) => {
          const e = estimates.find((x) => x.item.id === i.id);
          return (
            <button key={i.id} type="button" onClick={() => select(i.id)} className={`grid w-full grid-cols-[minmax(0,1fr)_auto] gap-2 px-2 py-1 text-left text-xs hover:bg-muted ${selected.includes(i.id) ? "bg-muted" : ""}`}>
              <span className="truncate">{i.quantity > 1 ? `${i.quantity}× ` : ""}{cabinetName(i)} <span className="text-muted-foreground">{tx(i.w)}×{tx(i.h)}×{tx(i.d)}</span></span>
              {e && <span className="tabular-nums">{e.result.sales.toFixed(2)}</span>}
            </button>
          );
        })}
        {costs && <p className="border-t border-border pt-2 text-right text-sm font-medium tabular-nums">{tx(org.currency)} {total.toFixed(2)}</p>}
      </div>
    ) : view !== "3d" ? (
      <p className="text-xs text-muted-foreground">{tr("These tools work in the 3D view. Choose 3D in the View group on the right of the toolbar.")}</p>
    ) : null;
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-background text-sm">
      <header className="flex h-10 shrink-0 items-center gap-2 border-b border-border bg-primary px-2 text-primary-foreground">
        <Button asChild variant="ghost" size="icon" className="size-7 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground" aria-label={tr("Back to projects")}>
          <Link
            to="/projects"
            onClick={(e) => {
              if (dirty && !window.confirm(tr("Leave without waiting for your latest changes to save?"))) e.preventDefault();
            }}
          >
            <ArrowLeft />
          </Link>
        </Button>
        <h1 className="min-w-0 truncate text-sm font-medium">{tx(project.name)}</h1>
        <span className="hidden truncate text-xs opacity-70 md:inline">{tx(project.address) || tr("No site address")} {tr("· revision")} {tx(version)}</span>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <Select value={room.id} onValueChange={(v) => { setRoomId(v); setSelected([]); }}>
            <SelectTrigger className="h-7 w-36 border-primary-foreground/30 bg-transparent text-xs" aria-label={tr("Room")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {scene.rooms.map((r) => (
                <SelectItem key={r.id} value={r.id}>{tx(r.name)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-xs opacity-80">
            {saveError ? tr("Not saved") : saving ? tr("Saving…") : dirty ? tr("Unsaved changes") : tr("Saved")}
          </span>
          {manage && (
            <Button size="sm" variant="secondary" className="h-7" disabled={saving || !dirty} onClick={() => void save()}>
              {saving ? <Loader2 className="animate-spin" /> : <Save />}{tr("Save")}</Button>
          )}
        </div>
      </header>
      <nav className="flex shrink-0 items-end gap-0 overflow-x-auto border-b border-border bg-muted px-2 pt-1" aria-label={tr("Workspace tools")}>
        {WORK_TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => openTab(id)}
            className={`shrink-0 border border-b-0 px-4 py-1.5 text-xs font-medium ${tab === id ? "border-border bg-background text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {tx(label)}
          </button>
        ))}
      </nav>
      <div className="flex shrink-0 items-stretch gap-0 overflow-x-auto border-b border-border bg-background px-2">
        {tab === "project" && (
          <RibbonGroup label={tr("File")}>
            <RibbonButton label={tr("Save")} icon={Save} disabled={!manage || saving || !dirty} onClick={() => void save()} />
            <RibbonButton label={tr("History")} icon={History} onClick={() => setHistoryOpen(true)} />
            <RibbonButton label={tr("Details")} icon={Settings2} onClick={() => setDetailsOpen(true)} />
            <RibbonButton label={tr("Export")} icon={Download} onClick={() => download(`${project.name}-plan.json`, JSON.stringify(scene, null, 2), "application/json")} />
            <RibbonButton
              label={tr("Add room")}
              icon={Plus}
              disabled={!manage}
              onClick={() => {
                const r = rectangleRoom(`Room ${scene.rooms.length + 1}`);
                commit({ ...scene, rooms: [...scene.rooms, r] });
                setRoomId(r.id);
                setSelected([]);
              }}
            />
          </RibbonGroup>
        )}
        {tab === "room" && <RibbonGroup label={tr("Draw")}>{tx(planTools)}</RibbonGroup>}
        {tab !== "room" && view === "plan" && manage && <RibbonGroup label={tr("Place")}><Icon label={tr("Attach cabinet (A)")} icon={Magnet} active={tool === "attach"} onClick={() => setTool(tool === "attach" ? "select" : "attach")} /></RibbonGroup>}
        {tab === "library" && manage && (
          <RibbonGroup label={tr("Layout")}>
            <Select value={layout} onValueChange={setLayout}>
              <SelectTrigger className="h-8 w-24 text-xs" aria-label={tr("Layout shape")}><SelectValue /></SelectTrigger>
              <SelectContent>
                {["I", "L", "U", "galley", "island"].map((l) => (
                  <SelectItem key={l} value={l}>{tx(l)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <RibbonButton label={tr("Place layout")} icon={LayoutTemplate} onClick={template} />
          </RibbonGroup>
        )}
        {(tab === "build" || tab === "library") && (
          <RibbonGroup label={tr("Countertop")}>
            <RibbonButton label={tr("Detect")} icon={ScanLine} disabled={!manage} onClick={() => worktops("auto")} />
            <RibbonButton label={tr("Add piece")} icon={Plus} disabled={!manage} onClick={() => worktops("piece")} />
          </RibbonGroup>
        )}
        {tab === "calc" && costs && (
          <RibbonGroup label={tr("Estimate")}>
            <div className="px-2 text-right">
              <p className="text-base font-medium tabular-nums">{tx(org.currency)} {total.toFixed(2)}</p>
              <p className="text-[10px] text-muted-foreground">{tr("Excluding VAT")}</p>
            </div>
          </RibbonGroup>
        )}
        {tx(editTools)}
        <div className="ml-auto flex">
          <RibbonGroup label={tr("View")}>
            {([["3d", "3D", Box], ["plan", "Plan", Ruler], ["elevation", "Elevation", PanelTop], ["drawing", "Sheets", FileText]] as const).map(([id, label, icon]) => (
              <RibbonButton key={id} label={tx(label)} icon={icon} active={view === id} onClick={() => setView(id)} />
            ))}
            <RibbonButton label={tr("Properties")} icon={PanelRight} active={propsOpen} onClick={() => setPropsOpen((v) => !v)} />
            <RibbonButton label={tr("Keys")} icon={Keyboard} onClick={() => setKeysOpen(true)} />
          </RibbonGroup>
        </div>
      </div>
      {saveError && (
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-destructive/30 bg-destructive/10 px-3 py-2 text-sm">
          <p className="flex-1 text-destructive">{tx(saveError)}</p>
          <Button variant="outline" size="sm" onClick={() => void save()}>{tr("Retry")}</Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (window.confirm(tr("Reload the saved plan? Your unsaved changes will be lost."))) window.location.reload();
            }}
          >{tr("Reload saved plan")}</Button>
        </div>
      )}
      <div className="relative flex min-h-0 flex-1">
        {view !== "drawing" && (<>
          <div className="absolute inset-y-0 left-0 z-40 w-4" onMouseEnter={openLeftPanel} aria-hidden="true" />
          <button type="button" aria-label={tr("Tool panel")} aria-expanded={leftPanelOpen} title={tr("Tool panel")} onMouseEnter={openLeftPanel} onClick={() => setLeftPinned((v) => !v)} className={`absolute left-0 top-1/2 z-40 flex -translate-y-1/2 flex-col items-center gap-1 rounded-r-xl border border-l-0 border-border bg-background/90 px-1.5 py-3 text-foreground shadow-lg backdrop-blur transition-all hover:bg-primary hover:text-primary-foreground ${leftPanelOpen ? "pointer-events-none -translate-x-3 opacity-0" : "opacity-100"}`}>
            <PanelLeft className="size-5" /><ChevronRight className="size-4" />
          </button>
          <aside className={`absolute inset-y-0 left-0 z-30 w-64 max-w-[85vw] overflow-y-auto border-r border-border bg-background p-3 shadow-2xl transition-transform duration-200 ease-out ${leftPanelOpen ? "translate-x-0" : "-translate-x-[105%]"}`} aria-label={tr("Tool panel")} onMouseEnter={openLeftPanel} onMouseLeave={closeLeftPanelSoon}>
            <Button type="button" size="icon" variant="ghost" className="absolute right-2 top-2 z-10 size-7" aria-label={tr("Close panel")} onClick={() => { setLeftPinned(false); setLeftHover(false); }}><X className="size-4" /></Button>
            {tx(leftPanel ?? libraryPanel)}
          </aside>
        </>)}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-auto bg-card">{tx(viewport)}</main>
        {view !== "drawing" && view !== "3d" && (<>
          <div className="absolute inset-y-0 right-0 z-40 hidden w-3 lg:block" onMouseEnter={openRightPanel} aria-hidden="true" />
          <button type="button" aria-label={tr("Properties")} aria-expanded={rightPanelOpen} title={tr("Properties")} onMouseEnter={openRightPanel} onClick={() => setPropsOpen((v) => !v)} className={`absolute right-0 top-1/2 z-40 hidden -translate-y-1/2 flex-col items-center gap-1 rounded-l-lg border border-r-0 border-border bg-background/85 px-1 py-2.5 text-muted-foreground shadow-md backdrop-blur transition-all hover:bg-background hover:text-foreground lg:flex ${rightPanelOpen ? "pointer-events-none translate-x-2 opacity-0" : "opacity-90"}`}>
            <PanelRight className="size-4" /><ChevronLeft className="size-3.5" />
          </button>
          <aside className={`absolute inset-y-0 right-0 z-30 hidden ${item ? "w-80" : "w-64"} max-w-[85vw] space-y-4 overflow-y-auto border-l border-border bg-background p-3 shadow-2xl transition-transform duration-200 ease-out lg:block ${rightPanelOpen ? "translate-x-0" : "translate-x-[105%]"}`} aria-label={tr("Properties")} onMouseEnter={openRightPanel} onMouseLeave={closeRightPanelSoon}>
            <Button type="button" size="icon" variant="ghost" className="absolute right-2 top-2 z-10 size-7" aria-label={tr("Close panel")} onClick={() => { setPropsOpen(false); setRightHover(false); }}><X className="size-4" /></Button>
            {tx(properties)}
          </aside>
        </>)}
      </div>
      <footer className="flex h-6 shrink-0 items-center gap-4 overflow-hidden whitespace-nowrap border-t border-border bg-muted px-3 text-[11px] text-muted-foreground">
        <span>{tx(room.name)}</span>
        <span>{Math.round(box.width)} × {Math.round(box.height)} × {tx(room.height)} {tr("mm")}</span>
        <span>{tx(activeItems.length)} {tr("cabinets")}</span>
        <span>{selected.length ? tr`${selected.length} selected` : tr("Nothing selected")}</span>
        {collisions.size > 0 && <span className="text-destructive">{tx(collisions.size)} {tr("overlapping")}</span>}
        <span className="ml-auto">{tr("Snap")} {snap ? tr("on") : tr("off")} {tr("· mm")}</span>
        {costs && <span className="tabular-nums">{tx(org.currency)} {total.toFixed(2)} {tr("excl. VAT")}</span>}
      </footer>
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr("Saved revisions")}</DialogTitle>
          </DialogHeader>
          <div className="max-h-96 space-y-2 overflow-auto">
            {versions.data?.map((v) => (
              <div
                key={v.id}
                className="flex items-center justify-between border-b border-border py-2"
              >
                <div className="text-sm">{tr("Revision")} {tx(v.version)}
                  <p className="text-xs text-muted-foreground">
                    {new Date(v.created_at).toLocaleString()}
                  </p>
                </div>
                {manage && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={() => void restore(v.version)}
                  >{tr("Restore")}</Button>
                )}
              </div>
            ))}
            {versions.isLoading && <Skeleton className="h-20" />}
            {versions.error && <p className="text-destructive">{tx(versions.error.message)}</p>}
          </div>
        </DialogContent>
      </Dialog>
      {room && <LayoutImport room={room} open={layoutOpen} onOpenChange={setLayoutOpen} onAdd={({ references, place, file, walls, replace }) => {
        const drop = new Set([file.name, ...(replace !== undefined ? [replace] : [])]);
        updateRoom({ references: [...room.references.filter((r) => !drop.has(r.source ?? "")), ...references], layouts: [...room.layouts.filter((l) => !drop.has(l.source)), place] });
        setLayers((old) => ({ ...old, references: true })); setView("plan"); void upload(file);
        if (walls) setAutoWallsOpen(true);
      }} />}
      {room && <AutoWallsDialog room={room} open={autoWallsOpen} onOpenChange={setAutoWallsOpen} onApply={(walls, replace) => {
        updateRoom({ walls: replace ? walls : [...room.walls, ...walls], ...(replace ? { features: room.features } : {}) });
        setView("plan"); toast.success(tr`${walls.length} walls placed`);
      }} />}
      <Dialog open={keysOpen} onOpenChange={setKeysOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr("Keyboard shortcuts")}</DialogTitle>
          </DialogHeader>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
            {SHORTCUTS.map(([keys, what]) => (
              <div key={keys} className="contents">
                <dt className="font-mono text-xs text-muted-foreground">{tx(keys)}</dt>
                <dd>{tx(what)}</dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
      {detailsOpen && (
        <ProjectDetails project={project} manage={manage} onClose={() => setDetailsOpen(false)} />
      )}
    </div>
  );
}
type WorkTab = "project" | "room" | "library" | "models" | "build" | "styles" | "decor" | "render" | "drawings" | "calc";
const SHORTCUTS: [string, string][] = [
  ["1 · 2 · 3 · 4", "3D view, plan, elevation, drawing sheets"],
  ["Arrow keys", "Nudge the selection 10 mm (hold Shift for 100 mm)"],
  ["R / Shift+R", "Turn the selection 90° right or left"],
  ["Ctrl+D", "Duplicate the selection next to itself"],
  ["Ctrl+C / Ctrl+V", "Copy and paste cabinets"],
  ["Delete", "Remove the selection"],
  ["Ctrl+Z / Ctrl+Shift+Z", "Undo and redo"],
  ["Ctrl+S", "Save now"],
  ["W", "Draw walls in the plan"],
  ["A", "Attach a cabinet to the layout, a wall or a cabinet"],
  ["D", "Draw lines, rectangles, circles, arcs, fillets and offsets in the plan"],
  ["V or Esc", "Back to the select tool"],
  ["G / S", "Grid and snapping on or off"],
  ["?", "Show this list"],
];
const WORK_TABS: [WorkTab, string][] = [
  ["project", "Project"], ["room", "Room"], ["library", "Library"], ["models", "Models"], ["build", "Build"],
  ["styles", "Styles"], ["decor", "Decor"], ["render", "Render"], ["drawings", "Drawings"], ["calc", "Calculation"],
];
const STUDIO_PANEL: Partial<Record<WorkTab, "build" | "room" | "decor" | "render">> = { build: "build", styles: "room", decor: "decor", render: "render" };
function RibbonGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex shrink-0 flex-col border-r border-border px-2 pb-0.5 pt-1.5">
      <div className="flex flex-1 items-center gap-1">{children}</div>
      <span className="text-center text-[10px] uppercase tracking-wide text-muted-foreground">{tx(label)}</span>
    </div>
  );
}
function RibbonButton({ label, icon: Glyph, onClick, disabled = false, active = false }: { label: string; icon: typeof Plus; onClick: () => void; disabled?: boolean; active?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`flex min-w-12 flex-col items-center gap-0.5 rounded-sm px-1.5 py-1 text-[11px] leading-tight hover:bg-muted disabled:pointer-events-none disabled:opacity-40 ${active ? "bg-secondary text-secondary-foreground" : ""}`}
    >
      <Glyph className="size-4" />
      {tx(label)}
    </button>
  );
}
function Icon({
  label,
  icon: Icon,
  onClick,
  disabled = false,
  active = false,
}: {
  label: string;
  icon: typeof Plus;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <Button
      variant={active ? "secondary" : "ghost"}
      size="icon"
      className="size-8"
      aria-label={tx(label)}
      title={tx(label)}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon className="size-4" />
    </Button>
  );
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs capitalize">{tr(label)}</Label>
      {children}
    </div>
  );
}
function NumberField({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  return (
    <Field label={tx(label)}>
      <Input
        aria-label={tx(label)}
        type="number"
        disabled={disabled}
        key={value}
        defaultValue={Number(value.toFixed(2))}
        onBlur={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n) && n !== value) onChange(n);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </Field>
  );
}
function ProjectDetails({
  project,
  manage,
  onClose,
}: {
  project: Project;
  manage: boolean;
  onClose: () => void;
}) {
  const [name, setName] = useState(project.name),
    [address, setAddress] = useState(project.address),
    [status, setStatus] = useState(project.status),
    [notes, setNotes] = useState(project.notes),
    [vat, setVat] = useState(String(project.vat_rate)),
    [declaration, setDeclaration] = useState(project.vat_declaration),
    [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  async function save() {
    setBusy(true);
    const { error } = await supabase
      .from("projects")
      .update({ name, address, status, notes, vat_rate: Number(vat), vat_declaration: declaration })
      .eq("id", project.id);
    if (error) toast.error(error.message);
    else {
      await qc.invalidateQueries({ queryKey: ["project", project.id] });
      await qc.invalidateQueries({ queryKey: ["projects"] });
      onClose();
      toast.success(tr("Project details saved"));
    }
    setBusy(false);
  }
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tr("Project details")}</DialogTitle>
        </DialogHeader>
        <Field label={tr("Name")}>
          <Input disabled={!manage} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={tr("Site address")}>
          <Input disabled={!manage} value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
        <Field label={tr("Status")}>
          <Select value={status} disabled={!manage} onValueChange={setStatus}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUSES.map((s) => (
                <SelectItem key={s} value={s} className="capitalize">
                  {tx(s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label={tr("VAT rate (%)")}>
          <Input
            type="number"
            min="0"
            max="100"
            step="0.01"
            disabled={!manage}
            value={vat}
            onChange={(e) => setVat(e.target.value)}
          />
        </Field>
        <Field label={tr("VAT declaration / eligibility notes")}>
          <Textarea
            disabled={!manage}
            value={declaration}
            onChange={(e) => setDeclaration(e.target.value)}
          />
        </Field>
        <Field label={tr("Notes")}>
          <Textarea disabled={!manage} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {manage && (
          <Button disabled={busy || !name.trim()} onClick={() => void save()}>
            <Save />{tr("Save details")}</Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
