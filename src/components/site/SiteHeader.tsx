import { tr } from "@/lib/i18n";
import { Link } from "@tanstack/react-router";
import { Logo } from "./Logo";
import { LocaleSwitch } from "./LocaleSwitch";
import { useI18n } from "@/lib/i18n";
import { useSessionUser } from "@/lib/auth";
import { Button } from "@/components/ui/button";

export function SiteHeader() {
  const { t } = useI18n();
  const user = useSessionUser();
  const link = "text-sm text-muted-foreground transition-colors hover:text-foreground";
  return (
    <header className="sticky top-0 z-30 border-b border-border/60 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-5">
        <Link to="/" aria-label={tr("KitchenFlow home")}><Logo /></Link>
        <nav className="hidden items-center gap-7 md:flex">
          <Link to="/features" className={link} activeProps={{ className: "text-foreground" }}>{t("nav.features")}</Link>
          <Link to="/pricing" className={link} activeProps={{ className: "text-foreground" }}>{t("nav.pricing")}</Link>
          <Link to="/about" className={link} activeProps={{ className: "text-foreground" }}>{t("nav.about")}</Link>
        </nav>
        <div className="flex items-center gap-2">
          <LocaleSwitch />
          {user ? (
            <Button asChild size="sm"><Link to="/dashboard">{t("nav.app")}</Link></Button>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex"><Link to="/auth">{t("nav.login")}</Link></Button>
              <Button asChild size="sm"><Link to="/auth" search={{ mode: "signup" }}>{t("nav.signup")}</Link></Button>
            </>
          )}
        </div>
      </div>
      <nav className="flex gap-5 overflow-x-auto border-t border-border/60 px-5 py-2 md:hidden">
        <Link to="/features" className={link}>{t("nav.features")}</Link>
        <Link to="/pricing" className={link}>{t("nav.pricing")}</Link>
        <Link to="/about" className={link}>{t("nav.about")}</Link>
      </nav>
    </header>
  );
}
