import { tr, tx } from "@/lib/i18n";
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, Home, Image, Lamp, Loader2, MapPin, Paintbrush, Ruler, Sparkles, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DxfReview } from "./DxfReview";
import { supabase } from "@/integrations/supabase/client";
import { clientsQuery, saveScene, uploadProjectFile } from "@/lib/projects";
import { appearanceSchema, rectangleRoom, newScene, STATUSES, type Room } from "@/lib/planner/model";
import { useActiveOrg } from "@/lib/org";
import { cn } from "@/lib/utils";

type StartTab = "library" | "decor" | "render";
type Step = { id: string; title: string; hint: string; icon: typeof Home };

const STEPS: Step[] = [
  { id: "basics", title: "Project", hint: "Name and goal", icon: Home },
  { id: "client", title: "Client", hint: "Who and where", icon: UserRound },
  { id: "space", title: "Space", hint: "Room dimensions", icon: Ruler },
  { id: "style", title: "Style & render", hint: "Look and first view", icon: Paintbrush },
  { id: "review", title: "Review", hint: "Create project", icon: Check },
];

export function ProjectWizard({ onClose }: { onClose?: () => void }) {
  const { org } = useActiveOrg();
  const qc = useQueryClient(), navigate = useNavigate();
  const clients = useQuery({ ...clientsQuery(org?.id ?? ""), enabled: !!org });
  const [step, setStep] = useState(0), [busy, setBusy] = useState(false);
  const [name, setName] = useState(""), [status, setStatus] = useState("measure"), [notes, setNotes] = useState("");
  const [client, setClient] = useState("none"), [clientName, setClientName] = useState(""), [email, setEmail] = useState(""), [phone, setPhone] = useState(""), [address, setAddress] = useState("");
  const [vat, setVat] = useState("standard"), [customVat, setCustomVat] = useState("21"), [declaration, setDeclaration] = useState("");
  const [mode, setMode] = useState("manual"), [width, setWidth] = useState(4500), [depth, setDepth] = useState(3500), [height, setHeight] = useState(2600), [surveyNotes, setSurveyNotes] = useState("");
  const [room, setRoom] = useState<Room | null>(null), [dxf, setDxf] = useState<File | null>(null);
  const [wallColor, setWallColor] = useState("#ece7df"), [floorColor, setFloorColor] = useState("#d8c7ad"), [floor, setFloor] = useState<"wood" | "tile" | "marble" | "concrete">("wood"), [wall, setWall] = useState<"paint" | "plaster" | "brick" | "concrete">("paint"), [lighting, setLighting] = useState<"day" | "evening" | "studio">("day");
  const [startTab, setStartTab] = useState<StartTab>("library");

  if (!org) return null;
  const orgId = org.id;
  const rate = vat === "custom" ? customVat : String(vat === "renovation" ? org.vat_reduced_rate : org.vat_standard_rate);

  function close() { if (busy) return; if (onClose) onClose(); else navigate({ to: "/projects" }); }

  async function create() {
    if (busy) return; setBusy(true);
    let projectId: string | null = null;
    try {
      let clientId: string | null = client === "none" ? null : client;
      if (client === "new") {
        const { data, error } = await supabase.from("clients").insert({ organization_id: orgId, name: clientName.trim(), email: email || null, phone: phone || null, address: address || null }).select("id").single();
        if (error) throw error; clientId = data.id; await qc.invalidateQueries({ queryKey: ["clients", orgId] });
      }
      const { data, error } = await supabase.from("projects").insert({ organization_id: orgId, name: name.trim(), client_id: clientId, address, notes, status, vat_scenario: vat, vat_rate: Number(rate), vat_declaration: declaration }).select("id").single();
      if (error) throw error; projectId = data.id;
      const r = mode === "dxf" ? room : rectangleRoom("Kitchen", width, depth, height);
      if (!r) throw new Error(tr("Review the DXF before creating the project"));
      const appearance = appearanceSchema.parse({ wall, floor, wallColor, floorColor, lighting, intensity: lighting === "evening" ? 2.2 : 2.8, kelvin: lighting === "evening" ? 3200 : 5200 });
      await saveScene(data.id, 0, { ...newScene({ ...r, notes: surveyNotes }), appearance });
      if (dxf && mode === "dxf") { try { await uploadProjectFile(orgId, data.id, dxf); } catch { toast.error(tr("Project created, but the original DXF could not be stored. The imported walls are saved.")); } }
      await qc.invalidateQueries({ queryKey: ["projects", orgId] });
      toast.success(tr("Project created"));
      navigate({ to: "/projects/$projectId", params: { projectId: data.id }, search: { tab: startTab } });
    } catch (e) {
      if (projectId) await supabase.from("projects").update({ deleted_at: new Date().toISOString() }).eq("id", projectId);
      toast.error(e instanceof Error ? e.message : tr("Could not create project"));
    } finally { setBusy(false); }
  }

  const validInfo = name.trim().length > 0 && Number(rate) >= 0 && Number(rate) <= 100;
  const validClient = client !== "new" || clientName.trim().length > 0;
  const validSpace = mode === "dxf" ? !!room : width >= 500 && depth >= 500 && height >= 500;
  const canNext = step === 0 ? validInfo : step === 1 ? validClient : step === 2 ? validSpace : true;
  const current = STEPS[step] ?? STEPS[0]!;

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{tr("Project setup")}</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">{tr("Create a new project")}</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{tr("Follow the steps to set up the room, style and starting view. Everything stays editable afterwards.")}</p>
        </div>
        <Button variant="ghost" size="icon" aria-label={tr("Close")} onClick={close}><X className="size-5" /></Button>
      </div>

      <div className="grid min-h-[72dvh] overflow-hidden rounded-2xl border border-border bg-card shadow-sm lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="border-b border-border bg-muted/25 p-5 lg:border-b-0 lg:border-r">
          <ol className="space-y-2">
            {STEPS.map((s, i) => {
              const Icon = s.icon; const active = i === step; const done = i < step;
              return <li key={s.id}><button type="button" onClick={() => { if (i < step) setStep(i); }} className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition", active ? "bg-background shadow-sm ring-1 ring-border" : done ? "hover:bg-background/70" : "opacity-75")}>
                <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg border", active ? "border-primary bg-primary text-primary-foreground" : done ? "border-primary/30 bg-primary/10 text-primary" : "border-border bg-background text-muted-foreground")}>{done ? <Check className="size-4" /> : <Icon className="size-4" />}</span>
                <span className="min-w-0"><span className="block text-sm font-medium">{tr(s.title)}</span><span className="block text-xs text-muted-foreground">{tr(s.hint)}</span></span>
              </button></li>;
            })}
          </ol>

          <div className="mt-6 rounded-xl border border-border/70 bg-background p-4">
            <p className="text-xs font-medium text-muted-foreground">{tr("Project preview")}</p>
            <p className="mt-2 text-base font-semibold">{name.trim() || tr("Untitled project")}</p>
            <p className="mt-1 text-xs text-muted-foreground">{mode === "dxf" ? (room ? tr(`${room.walls.length} wall segments`) : tr("DXF room")) : `${width} × ${depth} × ${height} mm`}</p>
            <div className="mt-4 flex items-center gap-2">
              <span className="h-9 w-9 rounded-lg border" style={{ background: wallColor }} title={tr("Wall colour")} />
              <span className="h-9 w-9 rounded-lg border" style={{ background: floorColor }} title={tr("Floor colour")} />
              <span className="inline-flex h-9 items-center rounded-lg border px-3 text-xs text-muted-foreground capitalize">{tr(lighting)}</span>
            </div>
            <div className="mt-4 border-t border-border pt-4 text-xs text-muted-foreground">
              <p><span className="font-medium text-foreground">{tr("Start in")}:</span> {startTab === "decor" ? tr("Decoration") : startTab === "render" ? tr("Render") : tr("Cabinet design")}</p>
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-col bg-background">
          <div className="border-b border-border px-6 py-5">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">{tr("Step")} {step + 1} / {STEPS.length}</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight">{tr(current.title)}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {step === 0 && tr("Give the project a clear name and starting point.")}
              {step === 1 && tr("Add the client and site details. You can skip this for now.")}
              {step === 2 && tr("Set the room dimensions or import a DXF. This is the base for your 3D plan.")}
              {step === 3 && tr("Choose the starting look and decide whether to begin with design, decoration or a render.")}
              {step === 4 && tr("Review the setup and create the project.")}
            </p>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-6">
            {step === 0 && <div className="grid max-w-4xl gap-6 sm:grid-cols-2">
              <Field label={tr("Project name")} hint={tr("Example: Kitchen renovation Janssens")}><Input autoFocus value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder={tr("Kitchen project")} /></Field>
              <Field label={tr("Status")}><Select value={status} onValueChange={setStatus}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s} className="capitalize">{tx(s)}</SelectItem>)}</SelectContent></Select></Field>
              <div className="sm:col-span-2"><Field label={tr("Project notes")} hint={tr("Optional. Wishes, constraints, budget notes, timing...")}><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={5} placeholder={tr("What is important for this project?")} /></Field></div>
              <div className="sm:col-span-2 grid gap-3 sm:grid-cols-3">
                {[{v:"measure",t:"Measure",d:"Collect measurements first"},{v:"proposal",t:"Proposal",d:"Prepare a quote/proposal"},{v:"design",t:"Design",d:"Start designing right away"}].map((o) => <button key={o.v} type="button" onClick={() => setStatus(o.v)} className={cn("rounded-xl border p-4 text-left transition", status===o.v?"border-primary bg-primary/5 ring-1 ring-primary/20":"border-border hover:bg-muted/40")}><p className="text-sm font-medium">{tr(o.t)}</p><p className="mt-1 text-xs text-muted-foreground">{tr(o.d)}</p></button>)}
              </div>
            </div>}

            {step === 1 && <div className="grid max-w-4xl gap-6 sm:grid-cols-2">
              <Field label={tr("Client")}><Select value={client} onValueChange={(v) => { setClient(v); const c = clients.data?.find((c) => c.id === v); if (c?.address) setAddress(c.address); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">{tr("No client yet")}</SelectItem><SelectItem value="new">{tr("Create new client")}</SelectItem>{clients.data?.map((c) => <SelectItem key={c.id} value={c.id}>{tx(c.name)}</SelectItem>)}</SelectContent></Select></Field>
              <Field label={tr("Site address")}><Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder={tr("Street, city")} /></Field>
              {client === "new" && <>
                <Field label={tr("Client name")}><Input value={clientName} onChange={(e) => setClientName(e.target.value)} /></Field>
                <Field label={tr("Email")}><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
                <Field label={tr("Phone")}><Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
              </>}
              <div className="sm:col-span-2 rounded-xl border border-border/70 bg-muted/20 p-4 text-sm text-muted-foreground flex gap-3"><MapPin className="mt-0.5 size-4 shrink-0" /><p>{tr("You can continue without a client. Adding the address now makes planning, offers and documents easier later.")}</p></div>
              <div className="sm:col-span-2 grid gap-4 sm:grid-cols-2">
                <Field label={tr("VAT scenario")}><Select value={vat} onValueChange={setVat}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="standard">{tr("Standard")} ({tx(org.vat_standard_rate)}%)</SelectItem><SelectItem value="renovation">{tr("Renovation")} ({tx(org.vat_reduced_rate)}%)</SelectItem><SelectItem value="custom">{tr("Custom rate")}</SelectItem></SelectContent></Select></Field>
                {vat === "custom" ? <Field label={tr("VAT (%)")}><Input type="number" min="0" max="100" step="0.01" value={customVat} onChange={(e) => setCustomVat(e.target.value)} /></Field> : <div />}
                {vat === "renovation" && <div className="sm:col-span-2"><Field label={tr("Client declaration / eligibility notes")}><Textarea value={declaration} onChange={(e) => setDeclaration(e.target.value)} /></Field></div>}
              </div>
            </div>}

            {step === 2 && <div className="space-y-6">
              <Tabs value={mode} onValueChange={setMode}><TabsList className="w-full justify-start"><TabsTrigger value="manual">{tr("Manual room")}</TabsTrigger><TabsTrigger value="dxf">{tr("DXF drawing")}</TabsTrigger><TabsTrigger value="survey">{tr("Site measurements")}</TabsTrigger></TabsList></Tabs>
              {mode === "dxf" ? <DxfReview height={height} onInvalidate={() => setRoom(null)} onConfirm={(r, f) => { setRoom(r); setDxf(f); toast.success(tr("Import reviewed")); }} /> : <>
                <div className="grid max-w-4xl gap-4 sm:grid-cols-3">
                  {[["Width (mm)", width, setWidth], ["Depth (mm)", depth, setDepth], ["Ceiling height (mm)", height, setHeight]].map(([label, v, set]) => <Field key={String(label)} label={String(label)}><Input type="number" min="500" max="50000" value={v as number} onChange={(e) => (set as (v: number) => void)(Number(e.target.value))} /></Field>)}
                </div>
                <div className="grid max-w-4xl gap-2 sm:grid-cols-4">
                  {[{n:"Small",w:3200,d:2800,h:2600},{n:"Medium",w:4500,d:3500,h:2600},{n:"Large",w:6000,d:4200,h:2700},{n:"Open plan",w:7500,d:5000,h:2800}].map((p) => <button key={p.n} type="button" onClick={() => { setWidth(p.w); setDepth(p.d); setHeight(p.h); }} className={cn("rounded-xl border p-3 text-left transition", width===p.w&&depth===p.d&&height===p.h?"border-primary bg-primary/5 ring-1 ring-primary/20":"border-border hover:bg-muted/40")}><p className="text-sm font-medium">{tr(p.n)}</p><p className="mt-1 text-[11px] text-muted-foreground">{p.w} × {p.d} × {p.h}</p></button>)}
                </div>
                <div className="max-w-4xl"><Field label={mode === "survey" ? tr("Measurements / notes") : tr("Room notes")} hint={mode === "survey" ? tr("Wall angles, out-of-square, flatness, ceiling variations...") : undefined}><Textarea value={surveyNotes} onChange={(e) => setSurveyNotes(e.target.value)} rows={3} /></Field></div>
                <div className="max-w-4xl rounded-2xl border border-border/70 bg-muted/20 p-5">
                  <svg viewBox="0 0 620 320" className="mx-auto h-64 w-full" role="img" aria-label={tr("New room outline")}>
                    <defs><pattern id="gridw" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M 20 0 L 0 0 0 20" fill="none" stroke="currentColor" strokeOpacity="0.06"/></pattern></defs>
                    <rect x="0" y="0" width="620" height="320" fill="url(#gridw)" rx="12"/>
                    <rect x="130" y="45" width="360" height="210" className="fill-background/80 stroke-foreground" strokeWidth="4" />
                    <line x1="130" y1="278" x2="490" y2="278" className="stroke-muted-foreground" strokeDasharray="4 4" />
                    <line x1="105" y1="45" x2="105" y2="255" className="stroke-muted-foreground" strokeDasharray="4 4" />
                    <text x="310" y="302" textAnchor="middle" className="fill-muted-foreground" fontSize="14">{tx(width)} mm</text>
                    <text x="72" y="155" textAnchor="middle" className="fill-muted-foreground" fontSize="14" transform="rotate(-90 72 155)">{tx(depth)} mm</text>
                    <text x="310" y="150" textAnchor="middle" className="fill-foreground" fontSize="18" fontWeight="600">{tx(width)} × {tx(depth)}</text>
                    <text x="310" y="174" textAnchor="middle" className="fill-muted-foreground" fontSize="12">{tr("Ceiling height")} {tx(height)} mm</text>
                  </svg>
                </div>
              </>}
              {mode === "dxf" && room && <p className="text-sm text-chart-2">{tx(room.walls.length)} {tr("reviewed wall segments")} — {tx(dxf?.name)}</p>}
            </div>}

            {step === 3 && <div className="grid gap-6 xl:grid-cols-2">
              <div className="space-y-5 rounded-2xl border border-border/70 bg-card p-5">
                <div><h3 className="text-base font-semibold">{tr("Room look")}</h3><p className="mt-1 text-sm text-muted-foreground">{tr("Choose the starting finishes and lighting. You can adjust these anytime in the editor.")}</p></div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={tr("Wall finish")}><Select value={wall} onValueChange={(v) => setWall(v as typeof wall)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{["paint","plaster","brick","concrete"].map((v) => <SelectItem key={v} value={v}>{tr(v)}</SelectItem>)}</SelectContent></Select></Field>
                  <Field label={tr("Floor finish")}><Select value={floor} onValueChange={(v) => setFloor(v as typeof floor)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{["wood","tile","marble","concrete"].map((v) => <SelectItem key={v} value={v}>{tr(v)}</SelectItem>)}</SelectContent></Select></Field>
                  <ColorPick label={tr("Wall colour")} value={wallColor} onChange={setWallColor} />
                  <ColorPick label={tr("Floor colour")} value={floorColor} onChange={setFloorColor} />
                </div>
                <div>
                  <Label className="mb-2 block">{tr("Lighting mood")}</Label>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {[{v:"day",t:"Daylight",d:"Bright natural light"},{v:"evening",t:"Evening",d:"Warm cosy mood"},{v:"studio",t:"Studio",d:"Clean neutral look"}].map((o) => <button key={o.v} type="button" onClick={() => setLighting(o.v as typeof lighting)} className={cn("rounded-xl border p-4 text-left transition", lighting===o.v?"border-primary bg-primary/5 ring-1 ring-primary/20":"border-border hover:bg-muted/40")}><div className="flex items-center gap-2"><Lamp className="size-4 text-muted-foreground" /><span className="text-sm font-medium">{tr(o.t)}</span></div><p className="mt-1 text-xs text-muted-foreground">{tr(o.d)}</p></button>)}
                  </div>
                </div>
              </div>

              <div className="space-y-5 rounded-2xl border border-border/70 bg-card p-5">
                <div><h3 className="text-base font-semibold">{tr("Where do you want to start?")}</h3><p className="mt-1 text-sm text-muted-foreground">{tr("After creating the project, open the editor in the right place.")}</p></div>
                <div className="space-y-3">
                  {[{v:"library" as StartTab, icon:Sparkles, t:"Design cabinets", d:"Place cabinets and build the layout."},{v:"decor" as StartTab, icon:Home, t:"Add decoration", d:"Style the room with decor objects."},{v:"render" as StartTab, icon:Image, t:"Make a render", d:"Go straight to realistic render settings."}].map((o) => { const Icon=o.icon; return <button key={o.v} type="button" onClick={() => setStartTab(o.v)} className={cn("flex w-full items-start gap-3 rounded-xl border p-4 text-left transition", startTab===o.v?"border-primary bg-primary/5 ring-1 ring-primary/20":"border-border hover:bg-muted/40")}><span className={cn("mt-0.5 flex size-10 items-center justify-center rounded-lg", startTab===o.v?"bg-primary text-primary-foreground":"bg-muted text-muted-foreground")}><Icon className="size-4" /></span><span><span className="block text-sm font-medium">{tr(o.t)}</span><span className="mt-1 block text-xs text-muted-foreground">{tr(o.d)}</span></span></button>; })}
                </div>
                <div className="rounded-xl bg-muted/30 p-4 text-sm">
                  <p className="font-medium">{tr("This setup includes")}</p>
                  <ul className="mt-2 space-y-1.5 text-muted-foreground">
                    <li>• {tr("Room saved with your dimensions")}</li>
                    <li>• {tr("Realistic lighting/finishes for renders")}</li>
                    <li>• {tr("Decoration and render tools ready in the editor")}</li>
                  </ul>
                </div>
              </div>
            </div>}

            {step === 4 && <div className="grid max-w-5xl gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="rounded-2xl border border-border/70 bg-card p-6">
                <h3 className="text-base font-semibold">{tr("Project summary")}</h3>
                <dl className="mt-5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-8 gap-y-3 text-sm">
                  <dt className="text-muted-foreground">{tr("Project")}</dt><dd className="font-medium">{tx(name)}</dd>
                  <dt className="text-muted-foreground">{tr("Status")}</dt><dd className="capitalize">{tr(status)}</dd>
                  <dt className="text-muted-foreground">{tr("Client")}</dt><dd>{client === "new" ? tx(clientName) : (tx(clients.data?.find((c) => c.id === client)?.name) ?? tr("Not assigned"))}</dd>
                  <dt className="text-muted-foreground">{tr("Site")}</dt><dd>{tx(address) || tr("Not supplied")}</dd>
                  <dt className="text-muted-foreground">{tr("Space")}</dt><dd>{mode === "dxf" ? `${room?.walls.length ?? 0} ${tr("DXF wall segments")}` : `${width} × ${depth} mm — ${tr("ceiling")} ${height} mm`}</dd>
                  <dt className="text-muted-foreground">{tr("Look")}</dt><dd className="capitalize">{tr(wall)} / {tr(floor)} / {tr(lighting)}</dd>
                  <dt className="text-muted-foreground">{tr("Start in")}</dt><dd>{startTab === "decor" ? tr("Decoration") : startTab === "render" ? tr("Render") : tr("Cabinet design")}</dd>
                  <dt className="text-muted-foreground">{tr("VAT")}</dt><dd>{tx(rate)}%</dd>
                </dl>
                {(notes || surveyNotes) && <div className="mt-6 space-y-4 border-t border-border pt-5 text-sm">
                  {notes && <div><p className="text-xs font-medium text-muted-foreground">{tr("Notes")}</p><p className="mt-1 whitespace-pre-wrap">{tx(notes)}</p></div>}
                  {surveyNotes && <div><p className="text-xs font-medium text-muted-foreground">{tr("Room notes")}</p><p className="mt-1 whitespace-pre-wrap">{tx(surveyNotes)}</p></div>}
                </div>}
              </div>
              <div className="rounded-2xl border border-border/70 bg-muted/20 p-6">
                <p className="text-base font-semibold">{tr("Ready to create")}</p>
                <p className="mt-2 text-sm text-muted-foreground">{tr("The project will be created and the editor will open at the selected step.")}</p>
                <div className="mt-5 rounded-xl bg-background p-4 text-sm">
                  <p className="font-medium">{name.trim() || tr("Untitled project")}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{mode === "dxf" ? tr("DXF-based room") : `${width} × ${depth} mm`}</p>
                </div>
                <div className="mt-4 flex items-center gap-2"><span className="h-10 w-10 rounded-lg border" style={{ background: wallColor }} /><span className="h-10 w-10 rounded-lg border" style={{ background: floorColor }} /><span className="text-xs text-muted-foreground">{tr("Starting finishes")}</span></div>
              </div>
            </div>}
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-border px-6 py-4">
            <Button variant="ghost" disabled={step === 0 || busy} onClick={() => setStep((s) => s - 1)}><ArrowLeft />{tr("Back")}</Button>
            <div className="flex items-center gap-3">
              <span className="hidden text-xs text-muted-foreground md:inline">{tr("You can change everything later")}</span>
              {step < STEPS.length - 1 ? (
                <Button disabled={!canNext} onClick={() => setStep((s) => s + 1)}>{tr("Next")}<ArrowRight /></Button>
              ) : (
                <Button disabled={busy || !validInfo || !validClient || !validSpace} onClick={() => void create()}>{busy ? <Loader2 className="animate-spin" /> : <Check />}{tr("Create project")}</Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string | undefined; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{tx(label)}</Label>{children}{hint ? <p className="text-[11px] text-muted-foreground">{tx(hint)}</p> : null}</div>;
}

function ColorPick({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <div className="space-y-1.5"><Label>{tx(label)}</Label><div className="flex items-center gap-2"><input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-10 w-12 cursor-pointer rounded-md border border-input bg-background p-1" /><Input value={value} onChange={(e) => onChange(e.target.value)} className="font-mono text-xs" /></div></div>;
}
