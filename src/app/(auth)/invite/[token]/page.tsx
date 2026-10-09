import { headers } from "next/headers";
import Link from "next/link";
import { AcceptInviteForm } from "@/components/forms/accept-invite-form";
import { buttonVariants } from "@/components/ui/button";
import { InviteSignOut } from "@/components/forms/invite-sign-out";
import { auth } from "@/server/auth";
import { getInviteState, viewerWorkspaceName } from "@/server/services/invites";

export const metadata = { title: "Join workspace" };

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const invite = getInviteState(token);
  if (invite.state === "invalid") {
    return (
      <div className="space-y-4">
        <h1 className="text-3xl leading-tight font-medium">This invite link does not work</h1>
        <p className="text-sm text-muted-foreground">It may have expired, been used already, or been revoked. Ask the person who invited you for a new link.</p>
        <Link href="/login" className={buttonVariants({ variant: "outline" })}>
          Go to sign in
        </Link>
      </div>
    );
  }
  const session = await auth.api.getSession({ headers: await headers() });
  // Viewing never claims the invite; only the form's action does.
  const current = session ? viewerWorkspaceName(session.user.id) : null;
  if (current) {
    return (
      <div className="space-y-4">
        <h1 className="text-3xl leading-tight font-medium">You already belong to {current}</h1>
        <p className="text-sm text-muted-foreground">
          Atlas accounts belong to one workspace. To join {invite.workspaceName}, sign out and use a different email, or ask {invite.workspaceName} to invite that email.
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href="/chat" className={buttonVariants()}>
            Back to {current}
          </Link>
          <InviteSignOut token={token} />
        </div>
      </div>
    );
  }
  return <AcceptInviteForm token={token} workspaceName={invite.workspaceName} role={invite.role} userName={session?.user.name} />;
}
