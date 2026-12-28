import { tr, tx } from "@/lib/i18n";
import { LOCALES, useI18n } from "@/lib/i18n";

export function LocaleSwitch() {
  const { locale, setLocale } = useI18n();
  return (
    <div role="group" aria-label={tr("Language")} className="flex rounded-md border border-border p-0.5 text-xs">
      {LOCALES.map((l) => (
        <button
          key={l.code}
          type="button"
          aria-pressed={locale === l.code}
          onClick={() => setLocale(l.code)}
          className={`rounded px-1.5 py-0.5 transition-colors ${locale === l.code ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
        >
          {tx(l.label)}
        </button>
      ))}
    </div>
  );
}
