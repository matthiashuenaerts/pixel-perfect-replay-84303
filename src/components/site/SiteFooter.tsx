import { tr } from "@/lib/i18n";
import { Link } from "@tanstack/react-router";
import { Logo } from "./Logo";
import { useI18n } from "@/lib/i18n";

export function SiteFooter() {
  const { t } = useI18n();
  return (
    <footer className="border-t border-border bg-secondary/40">
      <div className="mx-auto grid max-w-7xl gap-8 px-5 py-12 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <Logo />
          <p className="mt-3 max-w-sm text-sm text-muted-foreground">{t("hero.body")}</p>
        </div>
        <nav className="flex flex-wrap gap-6 text-sm text-muted-foreground">
          <Link to="/features" className="hover:text-foreground">{t("nav.features")}</Link>
          <Link to="/pricing" className="hover:text-foreground">{t("nav.pricing")}</Link>
          <Link to="/about" className="hover:text-foreground">{t("nav.about")}</Link>
          <Link to="/auth" className="hover:text-foreground">{t("nav.login")}</Link>
        </nav>
      </div>
      <p className="mx-auto max-w-7xl px-5 pb-8 text-xs text-muted-foreground">© {new Date().getFullYear()} {tr("KitchenFlow.")} {t("footer.rights")}</p>
    </footer>
  );
}
