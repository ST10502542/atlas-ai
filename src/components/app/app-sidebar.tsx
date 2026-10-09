"use client";

import {
  BotIcon,
  ChartColumnIcon,
  FileTextIcon,
  LibraryIcon,
  MessageSquareTextIcon,
  SearchIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ConversationList, type ConversationItem } from "@/components/chat/conversation-list";
import { Logo } from "@/components/app/logo";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";

type Item = { label: string; href: string; icon: LucideIcon; ready: boolean; admin?: boolean };

// `ready: false` items are placeholders until their slice ships; flip the flag then.
const NAV: Item[] = [
  { label: "Chat", href: "/chat", icon: MessageSquareTextIcon, ready: true },
  { label: "Search", href: "/search", icon: SearchIcon, ready: false },
  { label: "Documents", href: "/documents", icon: FileTextIcon, ready: true },
  { label: "Collections", href: "/collections", icon: LibraryIcon, ready: true, admin: true },
  { label: "Agents", href: "/agents", icon: BotIcon, ready: false, admin: true },
  { label: "Usage", href: "/admin/usage", icon: ChartColumnIcon, ready: false, admin: true },
  { label: "Members", href: "/members", icon: UsersIcon, ready: true, admin: true },
];

/** `isAdmin` is the server-computed RBAC result (owner/admin); it only decides what to show. */
export function AppSidebar({ isAdmin, conversations }: { isAdmin: boolean; conversations: ConversationItem[] }) {
  const pathname = usePathname();
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-14 justify-center border-b border-sidebar-border px-4">
        <Link href="/chat" aria-label="Atlas AI home">
          <Logo />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV.filter((i) => isAdmin || !i.admin).map(({ label, href, icon: Icon, ready }) => (
                <SidebarMenuItem key={href}>
                  {ready ? (
                    <SidebarMenuButton
                      tooltip={label}
                      isActive={href === "/chat" ? pathname === "/chat" : pathname === href || pathname.startsWith(`${href}/`)}
                      render={<Link href={href} />}
                    >
                      <Icon />
                      <span>{label}</span>
                    </SidebarMenuButton>
                  ) : (
                    <>
                      <SidebarMenuButton tooltip={`${label} (coming soon)`} disabled aria-disabled>
                        <Icon />
                        <span>{label}</span>
                      </SidebarMenuButton>
                      <SidebarMenuBadge className="label-meta text-muted-foreground">Soon</SidebarMenuBadge>
                    </>
                  )}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <ConversationList conversations={conversations} />
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
