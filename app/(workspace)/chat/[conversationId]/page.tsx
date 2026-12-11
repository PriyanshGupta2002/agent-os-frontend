import { Suspense } from "react";
import { ChatInterface } from "@/features/chat/components/chat-interface";

interface ConversationPageProps {
  params: Promise<{
    conversationId: string;
  }>;
}

export default function ConversationPage({ params }: ConversationPageProps) {
  return (
    <Suspense fallback={<div>Loading conversation...</div>}>
      <ConversationContent params={params} />
    </Suspense>
  );
}

async function ConversationContent({ params }: ConversationPageProps) {
  const { conversationId } = await params;

  return <ChatInterface conversationId={conversationId} />;
}
