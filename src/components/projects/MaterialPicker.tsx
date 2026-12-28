import { tr, tx } from "@/lib/i18n";
import { useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { Material } from "@/lib/library";

export function MaterialPicker({
  materials,
  value,
  onChange,
  disabled,
  allowInherit,
  placeholder,
}: {
  materials: Material[];
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  allowInherit?: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const selected = materials.find((m) => m.id === value);
  const query = q.trim().toLowerCase();
  const matches = useMemo(() => {
    return query
      ? materials.filter((m) => `${m.name} ${m.code ?? ""} ${m.kind ?? ""}`.toLowerCase().includes(query))
      : materials;
  }, [materials, query]);
  const PAGE_SIZE = 100;
  const totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const filtered = matches.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const label = selected
    ? tx(selected.name)
    : allowInherit && value === "inherit"
      ? tr("Use cabinet default")
      : placeholder ?? tr("Select material");

  return (
    <Popover open={open} onOpenChange={(v) => { setOpen(v); if (!v) { setQ(""); setPage(1); } }}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox" aria-expanded={open} disabled={disabled} className="w-full justify-between gap-2 font-normal">
          <span className="min-w-0 truncate text-left">{label}</span>
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[340px] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder={tr("Search material name or code...")} value={q} onValueChange={(v) => { setQ(v); setPage(1); }} />
          <CommandList>
            <CommandEmpty>{tr("No materials found.")}</CommandEmpty>
            {allowInherit && (!query || tr("Use cabinet default").toLowerCase().includes(query)) && (
              <CommandGroup>
                <CommandItem value="__inherit__" onSelect={() => { onChange("inherit"); setOpen(false); setQ(""); setPage(1); }}>
                  <Check className={cn("mr-2 size-4", value === "inherit" ? "opacity-100" : "opacity-0")} />
                  <span className="truncate">{tr("Use cabinet default")}</span>
                </CommandItem>
              </CommandGroup>
            )}
            <CommandGroup>
              {filtered.map((m) => (
                <CommandItem key={m.id} value={m.id} onSelect={() => { onChange(m.id); setOpen(false); setQ(""); setPage(1); }}>
                  <Check className={cn("mr-2 size-4", value === m.id ? "opacity-100" : "opacity-0")} />
                  <span className="min-w-0 flex-1 truncate">{tx(m.name)}</span>
                  {m.code && <span className="ml-2 shrink-0 text-[11px] text-muted-foreground">{m.code}</span>}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
          <div className="flex items-center justify-between gap-2 border-t px-2 py-2 text-[11px] text-muted-foreground">
            <span>{matches.length} {tr("results")}</span>
            <div className="flex items-center gap-1">
              <Button type="button" variant="ghost" size="icon" className="size-7" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} aria-label={tr("Previous page")}><ChevronLeft className="size-4" /></Button>
              <span className="min-w-10 text-center">{safePage}/{totalPages}</span>
              <Button type="button" variant="ghost" size="icon" className="size-7" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} aria-label={tr("Next page")}><ChevronRight className="size-4" /></Button>
            </div>
          </div>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
