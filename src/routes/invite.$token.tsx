import { tr, tx } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Logo } from "@/components/site/Logo";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useSessionUser } from "@/lib/auth";
import { setActiveOrgId } from "@/lib/org";

export const Route = createFileRoute("/invite/$token")({
  head: () => ({ meta: [...pageMeta(tr("Team invitation"), tr("Accept an invitation to join a KitchenFlow organization.")), { name: "robots", content: "noindex" }] }),
  component: Invite,
});

function Invite() {
  const { token } = Route.useParams();
  const user = useSessionUser();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function accept() {
    setBusy(true);
    const { data, error } = await supabase.rpc("accept_invitation", { _token: token });
    setBusy(false);
    if (error) return setError(error.message);
    if (data) setActiveOrgId(data);
    navigate({ to: "/dashboard" });
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
      <Logo />
      <h1 className="mt-10 text-4xl font-medium">{tr("You're invited to a team")}</h1>
      {user ? (
        <>
          <p className="mt-4 text-muted-foreground">{tr("Signed in as")} {tx(user.email)}{tr(". Accept to join the workspace.")}</p>
          {error && <p role="alert" className="mt-4 text-sm text-destructive">{tx(error)}</p>}
          <Button className="mt-6" onClick={accept} disabled={busy}>{tr("Accept invitation")}</Button>
        </>
      ) : (
        <>
          <p className="mt-4 text-muted-foreground">{tr("Log in or create an account with the email address the invitation was sent to.")}</p>
          <div className="mt-6 flex gap-3">
            <Button asChild><Link to="/auth" search={{ mode: "signup", invite: token }}>{tr("Create account")}</Link></Button>
            <Button asChild variant="outline"><Link to="/auth" search={{ invite: token }}>{tr("Log in")}</Link></Button>
          </div>
        </>
      )}
    </div>
  );
}
