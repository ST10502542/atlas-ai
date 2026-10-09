import { AppHeader } from "@/components/app/app-header";
import { AppSidebar } from "@/components/app/app-sidebar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { requirePageCtx } from "@/server/context";
import { can } from "@/server/rbac";
import { listConversations } from "@/server/services/chat";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const ctx = await requirePageCtx();
  return (
    <SidebarProvider>
      <a href="#main" className="sr-only rounded-lg bg-background px-3 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        Skip to content
      </a>
      <AppSidebar isAdmin={can(ctx.role, "document.manage")} conversations={listConversations(ctx)} />
      <SidebarInset>
        <AppHeader workspaceName={ctx.workspaceName} userName={ctx.userName} role={ctx.role} />
        <main id="main" tabIndex={-1} className="w-full flex-1 space-y-8 p-4 md:p-8">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
