"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import Link from "next/link";

import { askDocuments, type ChatSource } from "@/lib/chat";

type Message = {
  id: number;
  role: "assistant" | "user";
  content: string;
  sources?: ChatSource[];
  isError?: boolean;
};

const SUGGESTIONS = [
  "Summarize the key points in my documents",
  "What are the main findings?",
  "Compare the information across my files",
];

function sourceLabel(source: ChatSource, index: number): string {
  const path = source.metadata.source_path;
  if (typeof path === "string" && path.length > 0) {
    return path.split(/[\\/]/).pop() || path;
  }
  return `Source ${index + 1}`;
}

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [conversationId, setConversationId] = useState(0);
  const transcript = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const nextMessageId = useRef(0);

  useEffect(() => {
    const element = transcript.current;
    if (element) {
      element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
    }
  }, [messages, isSending]);

  const sendQuestion = async (rawQuestion: string) => {
    const text = rawQuestion.trim();
    if (!text || isSending) return;

    nextMessageId.current += 1;
    const userMessage: Message = {
      id: nextMessageId.current,
      role: "user",
      content: text,
    };
    setMessages((current) => [...current, userMessage]);
    setQuestion("");
    setIsSending(true);

    try {
      const result = await askDocuments(text);
      nextMessageId.current += 1;
      setMessages((current) => [
        ...current,
        {
          id: nextMessageId.current,
          role: "assistant",
          content: result.synthesized_answer || result.answer,
          sources: result.sources,
        },
      ]);
    } catch (error) {
      nextMessageId.current += 1;
      setMessages((current) => [
        ...current,
        {
          id: nextMessageId.current,
          role: "assistant",
          content:
            error instanceof Error
              ? error.message
              : "The question could not be answered. Please try again.",
          isError: true,
        },
      ]);
      setQuestion(text);
      composer.current?.focus();
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendQuestion(question);
  };

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendQuestion(question);
    }
  };

  const startNewChat = () => {
    if (isSending) return;
    setMessages([]);
    setQuestion("");
    setConversationId((current) => current + 1);
    composer.current?.focus();
  };

  return (
    <div className="workspace chat-workspace">
      <div className="workspace-body">
        <aside className="sidebar chat-sidebar">
          <div className="sidebar-header">
            <Link className="brand" href="/chat" aria-label="Folio chat home">
              <span className="brand-mark" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none">
                  <path
                    d="M7 3.75h7.1L19 8.7v11.55H7a2 2 0 0 1-2-2v-12.5a2 2 0 0 1 2-2Z"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M14 4v5h5M9 13h6M9 16.5h6"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <span className="brand-name">
                folio<span className="brand-period">.</span>
              </span>
            </Link>
          </div>
          <div className="sidebar-navigation">
            <p className="sidebar-heading">WORKSPACE</p>
            <nav className="sidebar-nav" aria-label="Workspace">
              <Link
                className="sidebar-link active"
                href="/chat"
                title="Ask Folio"
                aria-current="page"
              >
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path
                    d="M3.25 4.25h13.5v9H9l-4.25 3v-3h-1.5v-9Z"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M6.5 7.25h7M6.5 10.25h4"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
                <span className="sidebar-label">Ask Folio</span>
              </Link>
              <Link
                className="sidebar-link"
                href="/document"
                title="Documents"
              >
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path
                    d="M4.25 3.25h11.5v13.5H4.25a1.5 1.5 0 0 1-1.5-1.5v-10.5a1.5 1.5 0 0 1 1.5-1.5Z"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M2.75 14.75a1.5 1.5 0 0 1 1.5-1.5h11.5M7 6.5h6M7 9.5h6"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
                <span className="sidebar-label">Documents</span>
              </Link>
            </nav>
          </div>
          <div className="sidebar-footer">
            <span className="chat-grounded-note">
              <span className="service-dot" />
              <span className="service-label">Grounded in your library</span>
            </span>
          </div>
        </aside>

        <main className="main-content chat-main">
          <header className="chat-header">
            <div>
              <p className="chat-eyebrow">YOUR DOCUMENTS, READY TO ANSWER</p>
              <h1>Ask your library</h1>
              <p className="chat-subtitle">
                Ask a question and get an answer grounded in your indexed documents.
              </p>
            </div>
            <div className="chat-header-actions">
              <Link className="secondary-button chat-documents-link" href="/document">
                Manage documents
              </Link>
              <button
                className="new-chat-button"
                type="button"
                onClick={startNewChat}
                disabled={isSending || messages.length === 0}
              >
                <span aria-hidden="true">+</span>
                New chat
              </button>
            </div>
          </header>

          <section className="chat-panel" aria-label="Document chat">
            <div className="chat-panel-top">
              <div className="chat-panel-title">
                <span className="chat-spark" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none">
                    <path
                      d="m12 2.75 1.9 6.2 6.35 2.05-6.35 2.05-1.9 6.2-1.9-6.2-6.35-2.05L10.1 8.95 12 2.75Z"
                      stroke="currentColor"
                      strokeWidth="1.55"
                      strokeLinejoin="round"
                    />
                    <path
                      d="m19 15.5.8 2.45 2.45.8-2.45.8L19 22l-.8-2.45-2.45-.8 2.45-.8.8-2.45Z"
                      fill="currentColor"
                    />
                  </svg>
                </span>
                <span>
                  <strong>Folio assistant</strong>
                  <small>Answers with retrieved source passages</small>
                </span>
              </div>
              <span className="chat-model-pill">GROQ · RAG</span>
            </div>

            <div
              className="chat-transcript"
              key={conversationId}
              ref={transcript}
              role="log"
              aria-live="polite"
              aria-relevant="additions text"
              aria-label="Conversation"
            >
              {messages.length === 0 ? (
                <div className="chat-welcome">
                  <span className="chat-welcome-icon" aria-hidden="true">
                    <svg viewBox="0 0 48 48" fill="none">
                      <path
                        d="M11 9.5h18l8 8V38H11a3 3 0 0 1-3-3V12.5a3 3 0 0 1 3-3Z"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M29 10v8h8M15 25h17M15 30h13"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                  <p className="chat-welcome-kicker">START A CONVERSATION</p>
                  <h2>What would you like to know?</h2>
                  <p className="chat-welcome-copy">
                    I’ll search your indexed files and include the passages that
                    support each answer.
                  </p>
                  <div className="chat-suggestions" aria-label="Suggested questions">
                    {SUGGESTIONS.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => void sendQuestion(suggestion)}
                        disabled={isSending}
                      >
                        <span aria-hidden="true">↗</span>
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="chat-messages">
                  {messages.map((message) => (
                    <article
                      className={`chat-message ${message.role}${message.isError ? " error" : ""}`}
                      key={message.id}
                    >
                      {message.role === "assistant" && (
                        <span className="message-avatar" aria-hidden="true">
                          F
                        </span>
                      )}
                      <div className="message-body">
                        <p className="message-role">
                          {message.role === "user" ? "You" : "Folio assistant"}
                        </p>
                        <div
                          className="message-content"
                          role={message.isError ? "alert" : undefined}
                        >
                          {message.content}
                        </div>
                        {message.sources && message.sources.length > 0 && (
                          <details className="message-sources">
                            <summary>
                              Sources <span>{message.sources.length}</span>
                            </summary>
                            <div className="source-list">
                              {message.sources.map((source, index) => (
                                <article className="source-card" key={`${index}-${source.text.slice(0, 40)}`}>
                                  <div className="source-card-title">
                                    <span className="source-file-icon" aria-hidden="true">
                                      <svg viewBox="0 0 20 20" fill="none">
                                        <path
                                          d="M5.5 2.75h6l4 4v9.5H5.5a1.5 1.5 0 0 1-1.5-1.5v-10.5a1.5 1.5 0 0 1 1.5-1.5Z"
                                          stroke="currentColor"
                                          strokeWidth="1.4"
                                          strokeLinejoin="round"
                                        />
                                        <path d="M11.5 3v4h4M7 10h6M7 13h6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                                      </svg>
                                    </span>
                                    <strong>{sourceLabel(source, index)}</strong>
                                  </div>
                                  <p>{source.text}</p>
                                </article>
                              ))}
                            </div>
                          </details>
                        )}
                      </div>
                    </article>
                  ))}
                  {isSending && (
                    <div className="chat-typing" role="status">
                      <span className="message-avatar" aria-hidden="true">F</span>
                      <span className="typing-indicator" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </span>
                      <span>Searching your documents…</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="chat-composer-wrap">
              <form className="chat-composer" onSubmit={handleSubmit}>
                <label className="visually-hidden" htmlFor="chat-question">
                  Ask a question about your documents
                </label>
                <textarea
                  id="chat-question"
                  key={conversationId}
                  ref={composer}
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  placeholder="Ask a question about your documents…"
                  rows={1}
                  disabled={isSending}
                />
                <button
                  className="chat-send-button"
                  type="submit"
                  disabled={!question.trim() || isSending}
                  aria-label={isSending ? "Searching documents" : "Send question"}
                >
                  {isSending ? (
                    <span className="spinner" aria-hidden="true" />
                  ) : (
                    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                      <path
                        d="M3.25 10h13.5m-5.5-5.5 5.5 5.5-5.5 5.5"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </button>
              </form>
              <p className="chat-composer-hint">
                Press <kbd>Enter</kbd> to send · <kbd>Shift + Enter</kbd> for a new line
              </p>
            </div>
          </section>
          <p className="chat-disclaimer">
            Answers are generated from retrieved document excerpts. Check the
            sources for context.
          </p>
        </main>
      </div>
    </div>
  );
}
