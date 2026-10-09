"use client";

import { MoreHorizontalIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useRunAction } from "@/hooks/use-run-action";
import { deleteConversation, renameConversation } from "@/server/actions/chat";

export type ConversationItem = { id: string; title: string; agentName: string | null; updatedAt: Date };

function relative(d: Date) {
  const mins = Math.floor((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h ago`;
  if (mins < 10080) return `${Math.floor(mins / 1440)}d ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function RenameRow({ item, onDone }: { item: ConversationItem; onDone: (restoreFocus?: boolean) => void }) {
  const [value, setValue] = useState(item.title);
  const [error, setError] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  const { pending, run } = useRunAction();
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  function submit(e: FormEvent) {
    e.preventDefault();
    const title = value.trim();
    if (!title) return setError("Enter a title");
    if (title.length > 80) return setError("Titles can be at most 80 characters");
    if (title === item.title) return onDone(true);
    run(() => renameConversation({ id: item.id, title }), { onOk: () => onDone(true) });
  }

  return (
    <form onSubmit={submit} className="space-y-1 px-2 py-1.5">
      <Input
        ref={ref}
        value={value}
        maxLength={80}
        readOnly={pending}
        aria-label="Conversation title"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `rename-${item.id}-error` : undefined}
        onChange={(e) => {
          setValue(e.target.value);
          setError("");
        }}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.stopPropagation(); // keep the mobile Sheet open
          onDone(true);
        }}
        onBlur={() => !pending && onDone()}
        className="h-8 bg-background text-sm"
      />
      {error && (
        <p id={`rename-${item.id}-error`} role="alert" className="pl-1 text-xs text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

/** Sidebar section: New chat + the user's conversations (desktop sidebar, mobile sheet via the same Sidebar). */
export function ConversationList({ conversations }: { conversations: ConversationItem[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const { isMobile, setOpenMobile } = useSidebar();
  const activeId = /^\/chat\/([^/]+)/.exec(pathname)?.[1] ?? null;
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ConversationItem | null>(null);
  const { pending, run } = useRunAction();
  const focusAfter = useRef<string | null>(null);
  const closeMobile = () => isMobile && setOpenMobile(false);

  // After the row link remounts (rename done), return focus to it.
  useEffect(() => {
    if (editing || !focusAfter.current) return;
    document.querySelector<HTMLElement>(`[data-conv-link="${focusAfter.current}"]`)?.focus();
    focusAfter.current = null;
  }, [editing]);

  return (
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel className="label-meta">Conversations</SidebarGroupLabel>
      <SidebarGroupAction
        title="New chat"
        aria-label="New chat"
        render={
          <Link href="/chat" onClick={closeMobile} />
        }
      >
        <PlusIcon />
      </SidebarGroupAction>
      <SidebarGroupContent>
        {conversations.length === 0 ? (
          <p className="px-2 py-2 text-sm text-muted-foreground">
            No conversations yet. Ask a question to start one.
          </p>
        ) : (
          <SidebarMenu aria-label="Conversations">
            {conversations.map((c) => (
              <SidebarMenuItem key={c.id}>
                {editing === c.id ? (
                  <RenameRow
                    item={c}
                    onDone={(restoreFocus) => {
                      setEditing(null);
                      // Only Enter/Escape restore focus; a blur means the user clicked elsewhere on purpose.
                      if (restoreFocus) focusAfter.current = c.id;
                    }}
                  />
                ) : (
                  <>
                    <SidebarMenuButton
                      isActive={c.id === activeId}
                      onClick={closeMobile}
                      render={<Link href={`/chat/${c.id}`} data-conv-link={c.id} aria-current={c.id === activeId ? "page" : undefined} />}
                      className="h-auto flex-col items-start gap-0 py-2"
                    >
                      <span className="w-full truncate text-sm" title={c.title}>
                        {c.title}
                      </span>
                      <span className="w-full truncate font-mono text-xs text-muted-foreground" suppressHydrationWarning>
                        {relative(c.updatedAt)}
                        {c.agentName ? ` · ${c.agentName}` : ""}
                      </span>
                    </SidebarMenuButton>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={<SidebarMenuAction showOnHover aria-label={`Actions for ${c.title}`} />}
                      >
                        <MoreHorizontalIcon />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="w-40" finalFocus={false}>
                        <DropdownMenuItem onClick={() => setEditing(c.id)}>
                          <PencilIcon /> Rename
                        </DropdownMenuItem>
                        <DropdownMenuItem variant="destructive" onClick={() => setDeleting(c)}>
                          <Trash2Icon /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </>
                )}
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        )}
      </SidebarGroupContent>
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this conversation?"
        description={<>&ldquo;{deleting?.title}&rdquo; and its answers will be permanently deleted. This cannot be undone.</>}
        confirmLabel="Delete"
        pending={pending}
        onConfirm={() => {
          const target = deleting;
          if (!target) return;
          run(() => deleteConversation({ id: target.id }), {
            success: "Conversation deleted",
            onOk: () => {
              setDeleting(null);
              if (target.id === activeId) router.push("/chat");
            },
          });
        }}
      />
    </SidebarGroup>
  );
}
