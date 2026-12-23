import { ChatInterface } from "@/features/chat/components/chat-interface";

// Blocking dynamic route: soft navigations keep the current screen mounted
// until this page is ready, instead of flashing a Suspense fallback.
export const instant = false;

interface ConversationPageProps {
  params: Promise<{
    conversationId: string;
  }>;
}

export default async function ConversationPage({ params }: ConversationPageProps) {
  const { conversationId } = await params;

  return <ChatInterface conversationId={conversationId} />;
}
