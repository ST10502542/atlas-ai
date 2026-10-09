import { ThemeToggle } from "@/components/app/theme-toggle";
import { UserMenu } from "@/components/app/user-menu";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";

export function AppHeader({ workspaceName, userName, role }: { workspaceName: string; userName: string; role: string }) {
  return (
    <header className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b bg-background px-4 md:px-8">
      <SidebarTrigger aria-label="Toggle sidebar" />
      <Separator orientation="vertical" className="mx-1 data-vertical:h-4 data-vertical:self-center" />
      <span className="min-w-0 truncate text-sm font-medium" title={workspaceName}>
        {workspaceName}
      </span>
      <div className="ml-auto flex items-center gap-1">
        <ThemeToggle />
        <UserMenu name={userName} role={role} />
      </div>
    </header>
  );
}
