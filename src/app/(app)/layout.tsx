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
      <AppSidebar isAdmin={can(ctx.role, "document.manage")} conversations={listConversations(ctx)} />
      <SidebarInset>
        <AppHeader workspaceName={ctx.workspaceName} userName={ctx.userName} role={ctx.role} />
        <main className="w-full flex-1 space-y-8 p-4 md:p-8">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
