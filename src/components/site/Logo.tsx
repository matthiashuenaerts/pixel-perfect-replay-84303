import { tr } from "@/lib/i18n";
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden="true">
        <rect width="32" height="32" rx="6" className="fill-primary" />
        <path d="M9 8v16M9 16l9-8M12.5 13l7 11" className="stroke-primary-foreground" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <circle cx="23" cy="9.5" r="2" className="fill-accent" />
      </svg>
      <span className="font-display text-lg font-semibold tracking-tight">{tr("KitchenFlow")}</span>
    </span>
  );
}
