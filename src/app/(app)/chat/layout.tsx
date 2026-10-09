import { SourcePanelProvider } from "@/components/documents/source-panel";

// Layout state survives the /chat -> /chat/<id> navigation after the first answer, so an open source panel stays open.
export default function ChatLayout({ children }: LayoutProps<"/chat">) {
  return <SourcePanelProvider>{children}</SourcePanelProvider>;
}
