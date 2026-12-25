"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import Link from "next/link";

import MarkdownContent from "@/components/markdown-content";
import {
  askDocuments,
  ChatApiError,
  deleteConversation,
  getConversation,
  listConversations,
  renameConversation,
  type ChatSource,
  type ConversationSummary,
} from "@/lib/chat";

type Message = {
  id: string;
  role: "assistant" | "user";
  content: string;
  sources?: ChatSource[];
  isError?: boolean;
  retryQuestion?: string;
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
  const title = source.metadata.title;
  if (typeof title === "string" && title.length > 0) {
    return title;
  }
  return `Source ${index + 1}`;
}

function sourceUrl(source: ChatSource): string | null {
  const url = source.metadata.url;
  return typeof url === "string" && /^https?:\/\//i.test(url) ? url : null;
}

function closeOptionsMenu(event: MouseEvent<HTMLButtonElement>) {
  event.currentTarget.closest("details")?.removeAttribute("open");
}

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [question, setQuestion] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [deletingConversationId, setDeletingConversationId] = useState<string | null>(
    null,
  );
  const [renamingConversationId, setRenamingConversationId] = useState<string | null>(
    null,
  );
  const [historyError, setHistoryError] = useState("");
  const transcript = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const nextMessageId = useRef(0);

  useEffect(() => {
    let active = true;
    void listConversations()
      .then((items) => {
        if (!active) return;
        setConversations(items);
      })
      .catch((error: unknown) => {
        if (active) {
          setHistoryError(
            error instanceof Error ? error.message : "Saved chats could not be loaded.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const element = transcript.current;
    if (element) {
      element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
    }
  }, [messages, isSending]);

  const sendQuestion = async (rawQuestion: string, retryMessageId?: string) => {
    const text = rawQuestion.trim();
    if (!text || isSending) return;

    if (retryMessageId) {
      setMessages((current) => current.filter((message) => message.id !== retryMessageId));
    } else {
      nextMessageId.current += 1;
      const userMessage: Message = {
        id: `local-${nextMessageId.current}`,
        role: "user",
        content: text,
      };
      setMessages((current) => [...current, userMessage]);
    }
    setQuestion("");
    setIsSending(true);

    try {
      const result = await askDocuments(text, 5, conversationId ?? undefined);
      setConversationId(result.conversation_id);
      nextMessageId.current += 1;
      setMessages((current) => [
        ...current,
        {
          id: `local-${nextMessageId.current}`,
          role: "assistant",
          content: result.synthesized_answer || result.answer,
          sources: result.sources,
        },
      ]);
      setHistoryError("");
      try {
        setConversations(await listConversations());
      } catch (error) {
        setHistoryError(
          error instanceof Error ? error.message : "Saved chats could not be refreshed.",
        );
      }
    } catch (error) {
      nextMessageId.current += 1;
      setMessages((current) => [
        ...current,
        {
          id: `local-${nextMessageId.current}`,
          role: "assistant",
          content:
            error instanceof Error
              ? error.message
              : "The question could not be answered. Please try again.",
          isError: true,
          retryQuestion: error instanceof ChatApiError && error.status === 500
            ? text
            : undefined,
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
    setConversationId(null);
    composer.current?.focus();
  };

  const openConversation = async (id: string) => {
    if (
      isSending ||
      deletingConversationId ||
      renamingConversationId ||
      id === conversationId
    ) return;
    try {
      const conversation = await getConversation(id);
      setConversationId(conversation.id);
      setMessages(
        conversation.messages.map((message) => ({
          id: message.id,
          role: message.role,
          content: message.content,
          sources: message.sources,
        })),
      );
      setHistoryError("");
    } catch (error) {
      setHistoryError(
        error instanceof Error ? error.message : "This chat could not be opened.",
      );
    }
  };

  const removeConversation = async (conversation: ConversationSummary) => {
    if (
      isSending ||
      deletingConversationId ||
      renamingConversationId ||
      !window.confirm(`Delete "${conversation.title}" and its messages?`)
    ) {
      return;
    }

    setDeletingConversationId(conversation.id);
    setHistoryError("");
    try {
      await deleteConversation(conversation.id);
      setConversations((current) =>
        current.filter((item) => item.id !== conversation.id),
      );
      if (conversationId === conversation.id) {
        setConversationId(null);
        setMessages([]);
        setQuestion("");
      }
    } catch (error) {
      setHistoryError(
        error instanceof Error ? error.message : "The chat could not be deleted.",
      );
    } finally {
      setDeletingConversationId(null);
    }
  };

  const renameConversationEntry = async (conversation: ConversationSummary) => {
    if (isSending || deletingConversationId || renamingConversationId) return;
    const title = window.prompt("Rename chat", conversation.title);
    if (title === null) return;
    const cleanTitle = title.trim();
    if (!cleanTitle || cleanTitle.length > 100) {
      setHistoryError("Chat names must contain 1 to 100 characters.");
      return;
    }

    setRenamingConversationId(conversation.id);
    setHistoryError("");
    try {
      const renamed = await renameConversation(conversation.id, cleanTitle);
      setConversations((current) =>
        current
          .map((item) => (item.id === renamed.id ? renamed : item))
          .sort(
            (left, right) =>
              new Date(right.updated_at).getTime() -
              new Date(left.updated_at).getTime(),
          ),
      );
    } catch (error) {
      setHistoryError(
        error instanceof Error ? error.message : "The chat could not be renamed.",
      );
    } finally {
      setRenamingConversationId(null);
    }
  };

  return (
    <div className={`workspace chat-workspace${sidebarCollapsed ? " sidebar-collapsed" : ""}`}>
      <div className="workspace-body">
        <aside className="sidebar chat-sidebar" id="chat-sidebar">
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
            <button
              className="chat-sidebar-new"
              type="button"
              title="New chat"
              aria-label="New chat"
              onClick={startNewChat}
              disabled={isSending}
            >
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path
                  d="M10 4v12m-6-6h12"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
              <span>New chat</span>
            </button>
          </div>
          <section className="saved-chat-section" aria-label="Saved chats">
            <p className="sidebar-heading">RECENT CHATS</p>
            <div className="saved-chat-list">
              {conversations.map((conversation) => {
                const isDeleting = deletingConversationId === conversation.id;
                const isRenaming = renamingConversationId === conversation.id;
                const isBusy =
                  isSending ||
                  deletingConversationId !== null ||
                  renamingConversationId !== null;
                return (
                  <div className="saved-chat-row" key={conversation.id}>
                    <button
                      className={`saved-chat${conversation.id === conversationId ? " active" : ""}`}
                      type="button"
                      title={conversation.title}
                      onClick={() => void openConversation(conversation.id)}
                      disabled={isBusy}
                    >
                      {conversation.title}
                    </button>
                    <details className="row-options" name="chat-options">
                      <summary
                        aria-label={`More options for chat: ${conversation.title}`}
                        title="More options"
                      >
                        <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                          <circle cx="10" cy="4.5" r="1.2" />
                          <circle cx="10" cy="10" r="1.2" />
                          <circle cx="10" cy="15.5" r="1.2" />
                        </svg>
                      </summary>
                      <div
                        className="row-options-menu"
                        role="group"
                        aria-label={`Chat actions for ${conversation.title}`}
                      >
                        <button
                          type="button"
                          onClick={(event) => {
                            closeOptionsMenu(event);
                            void renameConversationEntry(conversation);
                          }}
                          disabled={isBusy}
                        >
                          {isRenaming ? "Saving…" : "Edit"}
                        </button>
                        <button
                          className="row-options-danger"
                          type="button"
                          onClick={(event) => {
                            closeOptionsMenu(event);
                            void removeConversation(conversation);
                          }}
                          disabled={isBusy}
                        >
                          {isDeleting ? "Deleting…" : "Delete"}
                        </button>
                      </div>
                    </details>
                  </div>
                );
              })}
            </div>
            {historyError && <p className="saved-chat-error" role="alert">{historyError}</p>}
          </section>
          <div className="sidebar-footer">
            <span className="chat-grounded-note">
              <span className="service-dot" />
              <span className="service-label">Library · web when configured</span>
            </span>
          </div>
        </aside>

        <main className="main-content chat-main">
          <header className="chat-header">
            <div className="chat-header-title-group">
              <button
                className="chat-sidebar-toggle"
                type="button"
                aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-controls="chat-sidebar"
                aria-expanded={!sidebarCollapsed}
                title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
              >
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <rect
                    x="2.75"
                    y="3.25"
                    width="14.5"
                    height="13.5"
                    rx="2"
                    stroke="currentColor"
                    strokeWidth="1.4"
                  />
                  <path
                    d={sidebarCollapsed ? "M7 3.75v12.5M10 7l3 3-3 3" : "M7 3.75v12.5M13 7l-3 3 3 3"}
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
              <h1 className="chat-conversation-title">
                {conversationId
                  ? conversations.find((conversation) => conversation.id === conversationId)?.title ??
                    "Research chat"
                  : "New chat"}
              </h1>
            </div>
          </header>

          <section className="chat-panel" aria-label="Document chat">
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
                  <p className="chat-welcome-kicker">DOCUMENT Q&amp;A</p>
                  <h2>What would you like to explore?</h2>
                  <p className="chat-welcome-copy">
                    Ask a question about your files. Folio brings together relevant
                    passages and points you to the sources.
                  </p>
                  <div className="chat-suggestions" aria-label="Suggested questions">
                    {SUGGESTIONS.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => void sendQuestion(suggestion)}
                        disabled={isSending}
                      >
                        <span className="suggestion-arrow" aria-hidden="true">↗</span>
                        <span className="suggestion-text">{suggestion}</span>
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
                          {message.role === "assistant" && !message.isError ? (
                            <MarkdownContent content={message.content} />
                          ) : (
                            message.content
                          )}
                        </div>
                        {message.retryQuestion && (
                          <button
                            className="chat-retry-button"
                            type="button"
                            disabled={isSending}
                            onClick={() => {
                              if (message.retryQuestion) {
                                void sendQuestion(message.retryQuestion, message.id);
                              }
                            }}
                          >
                            Retry
                          </button>
                        )}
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
                                    {sourceUrl(source) ? (
                                      <a
                                        href={sourceUrl(source) ?? undefined}
                                        target="_blank"
                                        rel="noreferrer"
                                      >
                                        {sourceLabel(source, index)}
                                      </a>
                                    ) : (
                                      <strong>{sourceLabel(source, index)}</strong>
                                    )}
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
                      <span>Researching your question…</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="chat-composer-wrap">
              <form className="chat-composer" onSubmit={handleSubmit}>
                <label className="visually-hidden" htmlFor="chat-question">
                  Ask a question about your documents or the web
                </label>
                <textarea
                  id="chat-question"
                  key={conversationId}
                  ref={composer}
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  placeholder="Ask a question about your library…"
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
