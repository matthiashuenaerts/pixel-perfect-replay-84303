import { tr, tx } from "@/lib/i18n";
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DxfReview } from "./DxfReview";
import { supabase } from "@/integrations/supabase/client";
import { clientsQuery, saveScene, uploadProjectFile } from "@/lib/projects";
import { rectangleRoom, newScene, STATUSES, type Room } from "@/lib/planner/model";
import { useActiveOrg } from "@/lib/org";
export function ProjectWizard({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { org } = useActiveOrg();
  const qc = useQueryClient(),
    navigate = useNavigate();
  const clients = useQuery({ ...clientsQuery(org?.id ?? ""), enabled: !!org && open });
  const [step, setStep] = useState(0),
    [busy, setBusy] = useState(false),
    [name, setName] = useState(""),
    [client, setClient] = useState("none"),
    [clientName, setClientName] = useState(""),
    [email, setEmail] = useState(""),
    [phone, setPhone] = useState(""),
    [address, setAddress] = useState(""),
    [notes, setNotes] = useState(""),
    [status, setStatus] = useState("measure"),
    [vat, setVat] = useState("standard"),
    [customVat, setCustomVat] = useState("21"),
    [declaration, setDeclaration] = useState("");
  const [mode, setMode] = useState("manual"),
    [width, setWidth] = useState(4500),
    [depth, setDepth] = useState(3500),
    [height, setHeight] = useState(2600),
    [surveyNotes, setSurveyNotes] = useState(""),
    [room, setRoom] = useState<Room | null>(null),
    [dxf, setDxf] = useState<File | null>(null);
  if (!org) return null;
  const orgId = org.id;
  const rate =
    vat === "custom"
      ? customVat
      : String(vat === "renovation" ? org.vat_reduced_rate : org.vat_standard_rate);
  async function create() {
    if (!org || busy) return;
    setBusy(true);
    let projectId: string | null = null;
    try {
      let clientId: string | null = client === "none" ? null : client;
      if (client === "new") {
        const { data, error } = await supabase
          .from("clients")
          .insert({
            organization_id: orgId,
            name: clientName.trim(),
            email: email || null,
            phone: phone || null,
            address: address || null,
          })
          .select("id")
          .single();
        if (error) throw error;
        clientId = data.id;
        await qc.invalidateQueries({ queryKey: ["clients", orgId] });
      }
      const { data, error } = await supabase
        .from("projects")
        .insert({
          organization_id: orgId,
          name: name.trim(),
          client_id: clientId,
          address,
          notes,
          status,
          vat_scenario: vat,
          vat_rate: Number(rate),
          vat_declaration: declaration,
        })
        .select("id")
        .single();
      if (error) throw error;
      projectId = data.id;
      const r = mode === "dxf" ? room : rectangleRoom("Kitchen", width, depth, height);
      if (!r) throw new Error(tr("Review the DXF before creating the project"));
      await saveScene(data.id, 0, newScene({ ...r, notes: surveyNotes }));
      if (dxf && mode === "dxf") {
        try {
          await uploadProjectFile(orgId, data.id, dxf);
        } catch (e) {
          toast.error(
            tr("Project created, but the original DXF could not be stored. The imported walls are saved."),
          );
        }
      }
      await qc.invalidateQueries({ queryKey: ["projects", orgId] });
      onOpenChange(false);
      toast.success(tr("Project created"));
      navigate({ to: "/projects/$projectId", params: { projectId: data.id } });
    } catch (e) {
      if (projectId)
        await supabase
          .from("projects")
          .update({ deleted_at: new Date().toISOString() })
          .eq("id", projectId);
      toast.error(e instanceof Error ? e.message : tr("Could not create project"));
    } finally {
      setBusy(false);
    }
  }
  const validInfo =
    name.trim().length > 0 &&
    (client !== "new" || clientName.trim().length > 0) &&
    Number(rate) >= 0 &&
    Number(rate) <= 100;
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!busy) onOpenChange(v);
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{tr("New project")}</DialogTitle>
        </DialogHeader>
        <ol className="flex gap-4 border-b border-border pb-4 text-sm">
          {["Project details", "Define the space", "Review"].map((s, i) => (
            <li
              key={s}
              className={step === i ? "font-medium text-foreground" : "text-muted-foreground"}
            >
              {i < step ? <Check className="mr-1 inline size-4" /> : `${i + 1}. `}
              {tx(s)}
            </li>
          ))}
        </ol>
        {step === 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tr("Project name")}>
              <Input value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label={tr("Status")}>
              <Select value={status} onValueChange={setStatus}>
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
            <Field label={tr("Client")}>
              <Select
                value={client}
                onValueChange={(v) => {
                  setClient(v);
                  const c = clients.data?.find((c) => c.id === v);
                  if (c?.address) setAddress(c.address);
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{tr("No client yet")}</SelectItem>
                  <SelectItem value="new">{tr("Create new client")}</SelectItem>
                  {clients.data?.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {tx(c.name)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label={tr("Site address")}>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} />
            </Field>
            {client === "new" && (
              <>
                <Field label={tr("Client name")}>
                  <Input value={clientName} onChange={(e) => setClientName(e.target.value)} />
                </Field>
                <Field label={tr("Email")}>
                  <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                </Field>
                <Field label={tr("Phone")}>
                  <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </Field>
              </>
            )}
            <Field label={tr("VAT scenario")}>
              <Select value={vat} onValueChange={setVat}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="standard">{tr("Standard (")}{tx(org.vat_standard_rate)}%)</SelectItem>
                  <SelectItem value="renovation">{tr("Renovation (")}{tx(org.vat_reduced_rate)}%)</SelectItem>
                  <SelectItem value="custom">{tr("Custom rate")}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            {vat === "custom" && (
              <Field label={tr("VAT (%)")}>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={customVat}
                  onChange={(e) => setCustomVat(e.target.value)}
                />
              </Field>
            )}
            {vat === "renovation" && (
              <div className="sm:col-span-2">
                <Field label={tr("Client declaration / eligibility notes")}>
                  <Textarea value={declaration} onChange={(e) => setDeclaration(e.target.value)} />
                </Field>
              </div>
            )}
            <div className="sm:col-span-2">
              <Field label={tr("Project notes")}>
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
              </Field>
            </div>
          </div>
        )}
        {step === 1 && (
          <div className="space-y-5">
            <Tabs value={mode} onValueChange={setMode}>
              <TabsList className="w-full">
                <TabsTrigger value="manual">{tr("Manual room")}</TabsTrigger>
                <TabsTrigger value="dxf">{tr("DXF drawing")}</TabsTrigger>
                <TabsTrigger value="survey">{tr("Site measurements")}</TabsTrigger>
              </TabsList>
            </Tabs>
            {mode === "dxf" ? (
              <DxfReview
                height={height}
                onInvalidate={() => setRoom(null)}
                onConfirm={(r, f) => {
                  setRoom(r);
                  setDxf(f);
                  toast.success(tr("Import reviewed"));
                }}
              />
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-3">
                  {[
                    ["Width (mm)", width, setWidth],
                    ["Depth (mm)", depth, setDepth],
                    ["Ceiling height (mm)", height, setHeight],
                  ].map(([label, v, set]) => (
                    <Field key={String(label)} label={String(label)}>
                      <Input
                        type="number"
                        min="500"
                        max="50000"
                        value={v as number}
                        onChange={(e) => (set as (v: number) => void)(Number(e.target.value))}
                      />
                    </Field>
                  ))}
                </div>
                <Field
                  label={
                    mode === "survey"
                      ? tr("Wall angles, out-of-square, wall flatness and ceiling variations")
                      : tr("Room notes")
                  }
                >
                  <Textarea value={surveyNotes} onChange={(e) => setSurveyNotes(e.target.value)} />
                </Field>
                <svg
                  viewBox="0 0 500 270"
                  className="h-48 w-full"
                  role="img"
                  aria-label={tr("New room outline")}
                >
                  <rect
                    x="80"
                    y="30"
                    width="340"
                    height="190"
                    className="fill-card stroke-foreground"
                    strokeWidth="5"
                  />
                  <text
                    x="250"
                    y="255"
                    textAnchor="middle"
                    className="fill-muted-foreground"
                    fontSize="15"
                  >
                    {tx(width)} {tr("mm")}</text>
                  <text
                    x="65"
                    y="130"
                    textAnchor="end"
                    className="fill-muted-foreground"
                    fontSize="15"
                  >
                    {tx(depth)}
                  </text>
                </svg>
              </>
            )}
            {mode === "dxf" && room && (
              <p className="text-sm text-chart-2">
                {tx(room.walls.length)} {tr("reviewed wall segments ·")} {tx(dxf?.name)}
              </p>
            )}
          </div>
        )}
        {step === 2 && (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-8 gap-y-4 py-4 text-sm">
            <dt className="text-muted-foreground">{tr("Project")}</dt>
            <dd className="break-words font-medium">{tx(name)}</dd>
            <dt className="text-muted-foreground">{tr("Client")}</dt>
            <dd>
              {client === "new"
                ? tx(clientName)
                : (tx(clients.data?.find((c) => c.id === client)?.name) ?? tr("Not assigned"))}
            </dd>
            <dt className="text-muted-foreground">{tr("Site")}</dt>
            <dd>{tx(address) || tr("Not supplied")}</dd>
            <dt className="text-muted-foreground">{tr("Status")}</dt>
            <dd className="capitalize">{tr(status)}</dd>
            <dt className="text-muted-foreground">{tr("VAT")}</dt>
            <dd>
              {tx(rate)}% · {tx(vat)}
            </dd>
            <dt className="text-muted-foreground">{tr("Space")}</dt>
            <dd>
              {mode === "dxf"
                ? tr`${room?.walls.length} DXF wall segments`
                : tr`${width} × ${depth} mm · ceiling ${height} mm`}
            </dd>
          </dl>
        )}
        <div className="flex justify-between border-t border-border pt-4">
          <Button
            variant="ghost"
            disabled={step === 0 || busy}
            onClick={() => setStep((s) => s - 1)}
          >
            <ArrowLeft />{tr("Back")}</Button>
          {step < 2 ? (
            <Button
              disabled={
                step === 0
                  ? !validInfo
                  : mode === "dxf"
                    ? !room
                    : width < 500 || depth < 500 || height < 500
              }
              onClick={() => setStep((s) => s + 1)}
            >{tr("Next")}<ArrowRight />
            </Button>
          ) : (
            <Button disabled={busy} onClick={() => void create()}>
              {busy ? <Loader2 className="animate-spin" /> : <Check />}{tr("Create project")}</Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{tx(label)}</Label>
      {children}
    </div>
  );
}
