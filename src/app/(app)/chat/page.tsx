import { ChatView } from "@/components/chat/chat-view";
import { requirePageCtx } from "@/server/context";
import { listVisible } from "@/server/services/agents";

export const metadata = { title: "Chat" };

export default async function ChatPage() {
  const ctx = await requirePageCtx();
  return <ChatView conversationId={null} initial={[]} agents={listVisible(ctx)} />;
}
