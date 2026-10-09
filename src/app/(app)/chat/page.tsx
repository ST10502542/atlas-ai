import { ChatView } from "@/components/chat/chat-view";
import { requirePageCtx } from "@/server/context";

export const metadata = { title: "Chat" };

export default async function ChatPage() {
  await requirePageCtx();
  return <ChatView conversationId={null} initial={[]} />;
}
