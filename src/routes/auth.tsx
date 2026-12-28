import { tr, tx } from "@/lib/i18n";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import hero from "@/assets/hero.jpg.asset.json";
import { Logo } from "@/components/site/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { pageMeta } from "@/lib/seo";

type Mode = "signin" | "signup" | "magic" | "forgot";

export const Route = createFileRoute("/auth")({
  validateSearch: (s: Record<string, unknown>): { mode?: Mode; invite?: string } => {
    const m = s["mode"];
    const inv = s["invite"];
    return {
      ...(m === "signup" || m === "magic" || m === "forgot" || m === "signin" ? { mode: m } : {}),
      ...(typeof inv === "string" && /^[a-f0-9]{64}$/.test(inv) ? { invite: inv } : {}),
    };
  },
  head: () => ({ meta: [...pageMeta(tr("Log in"), tr("Log in or create your KitchenFlow workspace.")), { name: "robots", content: "noindex" }] }),
  component: AuthPage,
});

const TITLES: Record<Mode, string> = {
  signin: "Welcome back",
  signup: "Create your account",
  magic: "Log in with an email link",
  forgot: "Reset your password",
};

/** The request never reached the sign-in service (it was restarting, or the connection dropped). */
const unreachable = (err: unknown) => err instanceof Error && (err.name === "AuthRetryableFetchError" || /failed to fetch|networkerror|load failed/i.test(err.message));

function AuthPage() {
  const { mode = "signin", invite } = Route.useSearch();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const afterLoginPath = invite ? `/invite/${invite}` : "/dashboard";
  const redirectBase = typeof window !== "undefined" ? window.location.origin : "";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      if (mode === "signin") {
        let { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error && unreachable(error)) {
          toast.info(tr("The server isn't answering yet. Trying once more…"));
          await new Promise((done) => setTimeout(done, 4000));
          ({ error } = await supabase.auth.signInWithPassword({ email, password }));
        }
        if (error) throw error;
        if (invite) navigate({ to: "/invite/$token", params: { token: invite } });
        else navigate({ to: "/dashboard" });
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: name }, emailRedirectTo: redirectBase + afterLoginPath },
        });
        if (error) throw error;
        if (data.session) navigate({ to: "/dashboard" });
        else setNotice("Check your inbox and confirm your email address to finish signing up.");
      } else if (mode === "magic") {
        const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectBase + afterLoginPath, shouldCreateUser: false } });
        if (error) throw error;
        setNotice("If an account exists for this address, we've sent a login link.");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${redirectBase}/reset-password` });
        if (error) throw error;
        setNotice("If an account exists for this address, we've sent a reset link.");
      }
    } catch (err) {
      toast.error(unreachable(err) ? tr("The server can't be reached right now. Wait a minute and try again.") : err instanceof Error ? err.message : tr("Something went wrong"));
    } finally {
      setBusy(false);
    }
  }

  const switchTo = (m: Mode) => navigate({ to: "/auth", search: { mode: m, ...(invite ? { invite } : {}) }, replace: true });

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Link to="/" aria-label={tr("KitchenFlow home")}><Logo /></Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          <h1 className="text-4xl font-medium">{tx(TITLES[mode])}</h1>
          {invite && <p className="mt-2 text-sm text-muted-foreground">{tr("Log in or sign up with the invited email address to join the team.")}</p>}
          {notice ? (
            <p role="status" className="mt-8 rounded-md border border-border bg-card p-4 text-sm">{tx(notice)}</p>
          ) : (
            <form onSubmit={submit} className="mt-8 space-y-4">
              {mode === "signup" && (
                <div className="space-y-1.5">
                  <Label htmlFor="name">{tr("Full name")}</Label>
                  <Input id="name" required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="email">{tr("Email")}</Label>
                <Input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              {(mode === "signin" || mode === "signup") && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">{tr("Password")}</Label>
                    {mode === "signin" && (
                      <button type="button" onClick={() => switchTo("forgot")} className="text-xs text-muted-foreground underline-offset-4 hover:underline">{tr("Forgot password?")}</button>
                    )}
                  </div>
                  <Input id="password" type="password" required minLength={8} autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} />
                </div>
              )}
              <Button type="submit" className="w-full" disabled={busy}>
                {mode === "signin" ? tr("Log in") : mode === "signup" ? tr("Create account") : mode === "magic" ? tr("Send login link") : tr("Send reset link")}
              </Button>
            </form>
          )}
          <div className="mt-6 space-y-2 text-sm text-muted-foreground">
            {mode !== "signin" && <button type="button" className="block hover:text-foreground" onClick={() => switchTo("signin")}>{tr("Log in with password")}</button>}
            {mode !== "magic" && <button type="button" className="block hover:text-foreground" onClick={() => switchTo("magic")}>{tr("Log in with an email link")}</button>}
            {mode !== "signup" && <button type="button" className="block hover:text-foreground" onClick={() => switchTo("signup")}>{tr("New here? Create an account")}</button>}
          </div>
        </div>
      </div>
      <img src={hero.url} alt="" className="hidden size-full object-cover lg:block" />
    </div>
  );
}
