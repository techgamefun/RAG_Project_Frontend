export type ChatSource = {
  text: string;
  score: number | null;
  metadata: Record<string, unknown>;
};

export type ChatResponse = {
  conversation_id: string;
  answer: string;
  synthesized_answer: string;
  sources: ChatSource[];
};

export type ConversationMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: ChatSource[];
  created_at: string;
};

export type ConversationSummary = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
};

export type ConversationDetail = ConversationSummary & {
  messages: ConversationMessage[];
};

const API_BASE = "/api/backend";

export class ChatApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ChatApiError";
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init);
  if (!response.ok) {
    let detail = `Request failed (${response.status}).`;
    try {
      const payload: { detail?: string } = await response.json();
      if (payload.detail) detail = payload.detail;
    } catch {
      // The proxy may return a non-JSON error response.
    }
    throw new ChatApiError(detail, response.status);
  }
  return response.json() as Promise<T>;
}

export async function askDocuments(
  question: string,
  similarityTopK = 5,
  conversationId?: string,
): Promise<ChatResponse> {
  return requestJson<ChatResponse>("/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question,
      similarity_top_k: similarityTopK,
      conversation_id: conversationId,
    }),
  });
}

export async function listConversations(): Promise<ConversationSummary[]> {
  const result = await requestJson<{ items: ConversationSummary[] }>(
    "/conversations?limit=50",
  );
  return result.items;
}

export async function getConversation(
  conversationId: string,
): Promise<ConversationDetail> {
  return requestJson<ConversationDetail>(
    `/conversations/${encodeURIComponent(conversationId)}`,
  );
}

export async function renameConversation(
  conversationId: string,
  title: string,
): Promise<ConversationSummary> {
  return requestJson<ConversationSummary>(
    `/conversations/${encodeURIComponent(conversationId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    },
  );
}

export async function deleteConversation(conversationId: string): Promise<void> {
  await requestJson<{ id: string; deleted: boolean }>(
    `/conversations/${encodeURIComponent(conversationId)}`,
    { method: "DELETE" },
  );
}
