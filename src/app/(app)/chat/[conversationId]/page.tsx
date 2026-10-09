import { notFound } from "next/navigation";
import { ChatView, type ChatMessage } from "@/components/chat/chat-view";
import { requirePageCtx } from "@/server/context";
import { AppError } from "@/server/errors";
import { getConversation } from "@/server/services/chat";

export const metadata = { title: "Chat" };

export default async function ConversationPage({ params }: PageProps<"/chat/[conversationId]">) {
  const ctx = await requirePageCtx();
  const { conversationId } = await params;
  let c: ReturnType<typeof getConversation>;
  try {
    c = getConversation(ctx, conversationId);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  return <ChatView key={c.id} conversationId={c.id} initial={c.messages as ChatMessage[]} agents={[]} agentName={c.agentName} agentKey={c.agentKey ?? undefined} agentAvailable={c.agentAvailable} />;
}
