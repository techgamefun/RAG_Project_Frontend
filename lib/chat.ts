export type ChatSource = {
  text: string;
  score: number | null;
  metadata: Record<string, unknown>;
};

export type ChatResponse = {
  answer: string;
  synthesized_answer: string;
  sources: ChatSource[];
};

const API_BASE = "/api/backend";

export async function askDocuments(
  question: string,
  similarityTopK = 5,
): Promise<ChatResponse> {
  const response = await fetch(`${API_BASE}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question,
      similarity_top_k: similarityTopK,
    }),
  });

  if (!response.ok) {
    let detail = `Request failed (${response.status}).`;
    try {
      const payload: { detail?: string } = await response.json();
      if (payload.detail) detail = payload.detail;
    } catch {
      // The proxy may return a non-JSON error response.
    }
    throw new Error(detail);
  }

  return response.json() as Promise<ChatResponse>;
}
