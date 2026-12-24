"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import Link from "next/link";
import {
  ApiError,
  deleteDocument,
  listDocuments,
  retryDocument,
  uploadDocument,
  type ManagedDocument,
} from "@/lib/documents";

const PAGE_SIZE = 50;

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Date unavailable";
  }
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function formatFileType(document: ManagedDocument): string {
  if (document.content_type) {
    return document.content_type.split(";")[0];
  }
  const extension = document.filename.split(".").pop();
  return extension && extension !== document.filename ? extension.toUpperCase() : "File";
}

function statusLabel(status: string): string {
  switch (status) {
    case "ready":
      return "Ready";
    case "processing":
      return "Processing";
    case "failed":
      return "Failed";
    case "deleting":
      return "Deleting";
    default:
      return status;
  }
}

export default function WorkspacePage() {
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadDialog = useRef<HTMLDialogElement>(null);
  const uploadTrigger = useRef<HTMLButtonElement>(null);
  const [documents, setDocuments] = useState<ManagedDocument[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [pageError, setPageError] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [notice, setNotice] = useState("");
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  useEffect(() => {
    const dialog = uploadDialog.current;
    if (!dialog) return;

    if (isUploadDialogOpen && !dialog.open) {
      dialog.showModal();
      dialog.querySelector<HTMLButtonElement>("[data-dialog-close]")?.focus();
    } else if (!isUploadDialogOpen && dialog.open) {
      dialog.close();
      uploadTrigger.current?.focus();
    }
  }, [isUploadDialogOpen]);

  const refreshDocuments = useCallback(async () => {
    setIsRefreshing(true);
    setPageError("");
    try {
      const result = await listDocuments(PAGE_SIZE, 0);
      setDocuments(result.items);
      setHasMore(result.items.length === PAGE_SIZE);
      setApiOnline(true);
    } catch (error) {
      setApiOnline(false);
      setPageError(
        error instanceof Error
          ? error.message
          : "Could not connect to the document service.",
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    listDocuments(PAGE_SIZE, 0, controller.signal)
      .then((result) => {
        setDocuments(result.items);
        setHasMore(result.items.length === PAGE_SIZE);
        setApiOnline(true);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setApiOnline(false);
        setPageError(
          error instanceof Error
            ? error.message
            : "Could not connect to the document service.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, []);

  const loadMore = async () => {
    if (isLoadingMore) return;
    setIsLoadingMore(true);
    setPageError("");
    try {
      const result = await listDocuments(PAGE_SIZE, documents.length);
      setDocuments((current) => [...current, ...result.items]);
      setHasMore(result.items.length === PAGE_SIZE);
    } catch (error) {
      setPageError(
        error instanceof Error ? error.message : "Could not load more documents.",
      );
    } finally {
      setIsLoadingMore(false);
    }
  };

  const visibleDocuments = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return documents;
    return documents.filter(
      (document) =>
        document.filename.toLowerCase().includes(query) ||
        (document.content_type ?? "").toLowerCase().includes(query),
    );
  }, [documents, search]);

  const readyCount = documents.filter((document) => document.status === "ready").length;

  const chooseFile = (file?: File) => {
    if (!file) return;
    setSelectedFile(file);
    setUploadError("");
    setNotice("");
  };

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setIsDragging(false);
    chooseFile(event.dataTransfer.files[0]);
  };

  const handleUpload = async () => {
    if (!selectedFile || isUploading) return;
    setIsUploading(true);
    setUploadError("");
    setNotice("");
    try {
      const document = await uploadDocument(selectedFile);
      setDocuments((current) => [
        document,
        ...current.filter((item) => item.id !== document.id),
      ]);
      setSelectedFile(null);
      setApiOnline(true);
      setNotice(`${document.filename} was added to your library.`);
      setIsUploadDialogOpen(false);
      if (fileInput.current) fileInput.current.value = "";
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "The upload could not be completed.";
      if (error instanceof ApiError && error.documentId) {
        setUploadError(`${message} Document ID: ${error.documentId}`);
        await refreshDocuments();
      } else {
        setUploadError(message);
      }
    } finally {
      setIsUploading(false);
    }
  };

  const handleDelete = async (document: ManagedDocument) => {
    if (
      deletingId ||
      retryingId ||
      !window.confirm(`Delete "${document.filename}" and its indexed content?`)
    ) {
      return;
    }
    setDeletingId(document.id);
    setPageError("");
    setNotice("");
    try {
      await deleteDocument(document.id);
      setDocuments((current) => current.filter((item) => item.id !== document.id));
      setNotice(`${document.filename} was deleted.`);
    } catch (error) {
      setPageError(
        error instanceof Error ? error.message : "Could not delete the document.",
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleRetry = async (document: ManagedDocument) => {
    if (deletingId || retryingId) return;
    setRetryingId(document.id);
    setPageError("");
    setNotice("");
    try {
      const retried = await retryDocument(document.id);
      setDocuments((current) =>
        current.map((item) => (item.id === retried.id ? retried : item)),
      );
      setNotice(`${document.filename} was retried and is ready to use.`);
    } catch (error) {
      setPageError(
        error instanceof Error ? error.message : "Could not retry the document.",
      );
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className={`workspace${isSidebarCollapsed ? " sidebar-collapsed" : ""}`}>
      <div className="workspace-body">
        <aside className="sidebar" id="workspace-sidebar">
          <div className="sidebar-header">
            <Link className="brand" href="/document" aria-label="Folio home">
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
              <span className="brand-name">folio<span className="brand-period">.</span></span>
            </Link>
          <button
            className="sidebar-toggle"
            type="button"
            aria-label={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-controls="workspace-sidebar"
            aria-expanded={!isSidebarCollapsed}
            onClick={() => setIsSidebarCollapsed((collapsed) => !collapsed)}
          >
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="3.75" y="4.75" width="16.5" height="14.5" rx="2" stroke="currentColor" strokeWidth="1.6" />
              <path d="M9 5v14" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </button>
          </div>
          <div className="sidebar-navigation">
            <p className="sidebar-heading">WORKSPACE</p>
            <nav className="sidebar-nav" aria-label="Workspace">
              <Link
                className="sidebar-link active"
                href="/document"
                title="Documents"
                aria-current="page"
              >
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path d="M4.25 3.25h11.5v13.5H4.25a1.5 1.5 0 0 1-1.5-1.5v-10.5a1.5 1.5 0 0 1 1.5-1.5Z" stroke="currentColor" strokeWidth="1.5" />
                  <path d="M2.75 14.75a1.5 1.5 0 0 1 1.5-1.5h11.5M7 6.5h6M7 9.5h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
                <span className="sidebar-label">Documents</span>
              </Link>
              <Link className="sidebar-link" href="/chat" title="Ask Folio">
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
            </nav>
          </div>
          <div className="sidebar-footer">
            <span className={`service-state ${apiOnline === false ? "offline" : ""}`}>
              <span className="service-dot" />
              <span className="service-label">
                {apiOnline === null ? "Connecting" : apiOnline ? "Service online" : "Service offline"}
              </span>
            </span>
          </div>
        </aside>

        <main className="main-content">
          {notice && (
            <p className="inline-message success-message page-notice" role="status">{notice}</p>
          )}

          <section className="panel library-panel" aria-labelledby="library-heading">
            <div className="library-header">
              <div>
                <div>
                  <h1 id="library-heading">Your documents</h1>
                </div>
              </div>
              <div className="library-actions">
                <button
                  ref={uploadTrigger}
                  className="primary-button header-upload-button"
                  type="button"
                  aria-label="Upload document"
                  title="Upload document"
                  onClick={() => {
                    setUploadError("");
                    setIsUploadDialogOpen(true);
                  }}
                >
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="M10 13V3m0 0L6.5 6.5M10 3l3.5 3.5M4 12.5v3A1.5 1.5 0 0 0 5.5 17h9a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span className="upload-button-label">Upload document</span>
                </button>
                <button
                  className="icon-button refresh-button"
                  type="button"
                  aria-label="Refresh document list"
                  onClick={refreshDocuments}
                  disabled={isRefreshing}
                >
                  <svg className={isRefreshing ? "rotating" : ""} viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="M16.25 6.75A6.5 6.5 0 0 0 5.1 4.9L3.75 6.25m0 0V2.75m0 3.5h3.5m-3.5 4.5a6.5 6.5 0 0 0 11.15 1.85l1.35-1.35m0 0v3.5m0-3.5h-3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>
            </div>

            <section className="overview-stats" aria-label="Library overview">
              <div className="overview-stat">
                <span><strong>{documents.length}</strong><span>Files loaded</span></span>
              </div>
              <div className="overview-stat">
                <span><strong>{readyCount}</strong><span>Ready to search</span></span>
              </div>
              <div className="overview-stat">
                <span><strong>{documents.filter((document) => document.status === "processing").length}</strong><span>Processing</span></span>
              </div>
            </section>

            <div className="library-toolbar">
              <label className="search-box">
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <circle cx="8.75" cy="8.75" r="5.75" stroke="currentColor" strokeWidth="1.5" />
                  <path d="m13 13 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
                <input
                  type="search"
                  placeholder="Search documents"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  aria-label="Search documents"
                />
              </label>
              <span className="result-count">
                {search ? `${visibleDocuments.length} results` : `${documents.length} files`}
              </span>
            </div>

            {pageError && (
              <div className="library-error" role="alert">
                <span>{pageError}</span>
                <button type="button" onClick={refreshDocuments}>Try again</button>
              </div>
            )}

            <div className="document-list" aria-live="polite">
              {isLoading ? (
                <div className="loading-state">
                  <span className="spinner dark-spinner" />
                  <span>Loading your documents…</span>
                </div>
              ) : visibleDocuments.length === 0 ? (
                <div className="empty-state">
                  <span className="empty-icon" aria-hidden="true">
                    <svg viewBox="0 0 40 40" fill="none">
                      <path d="M12 6.5h11.5L31 14v18.5H12a3 3 0 0 1-3-3v-20a3 3 0 0 1 3-3Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                      <path d="M23 7v7h7M15 21h10M15 25.5h10" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                    </svg>
                  </span>
                  <strong>
                    {pageError && documents.length === 0
                      ? "Your documents aren't available"
                      : search
                        ? "No matching documents"
                        : "Your library is waiting"}
                  </strong>
                  <span>
                    {pageError && documents.length === 0
                      ? "Check your connection and try again."
                      : search
                        ? "Try a different filename or file type."
                        : "Upload your first document to get started."}
                  </span>
                  {!search && !pageError && (
                    <button
                      className="text-action"
                      type="button"
                      onClick={() => setIsUploadDialogOpen(true)}
                    >
                      Upload a document
                    </button>
                  )}
                </div>
              ) : (
                visibleDocuments.map((document) => (
                  <article className="document-row" key={document.id}>
                    <span className="document-icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none">
                        <path d="M7 3.75h7.1L19 8.7v11.55H7a2 2 0 0 1-2-2v-12.5a2 2 0 0 1 2-2Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" />
                        <path d="M14 4v5h5M9 13h6M9 16h6" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" />
                      </svg>
                    </span>
                    <div className="document-info">
                      <strong title={document.filename}>{document.filename}</strong>
                      <span>{formatFileType(document)} <i /> Added {formatDate(document.created_at)}</span>
                    </div>
                    <div className="document-meta">
                      <span
                        className={`status-badge status-${retryingId === document.id ? "processing" : document.status}`}
                      >
                        <span />
                        {statusLabel(
                          retryingId === document.id ? "processing" : document.status,
                        )}
                      </span>
                      <span className="chunk-count">
                        {document.documents_indexed} {document.documents_indexed === 1 ? "element" : "elements"}
                      </span>
                    </div>
                    <div className="document-actions">
                      {document.status === "failed" && (
                        <button
                          className="retry-button"
                          type="button"
                          aria-label={`Retry processing ${document.filename}`}
                          disabled={deletingId !== null || retryingId !== null}
                          onClick={() => void handleRetry(document)}
                        >
                          {retryingId === document.id ? "Retrying" : "Retry"}
                        </button>
                      )}
                      <button
                        className="icon-button delete-button"
                        type="button"
                        aria-label={`Delete ${document.filename}`}
                        title="Delete document"
                        disabled={deletingId !== null || retryingId !== null}
                        onClick={() => void handleDelete(document)}
                      >
                        {deletingId === document.id ? (
                          <span className="spinner dark-spinner" />
                        ) : (
                          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                            <path d="M4.5 6h11m-9.5 0 .6 9.1a1 1 0 0 0 1 .9h4.8a1 1 0 0 0 1-.9L14 6m-6.5 0V4.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V6m-4 3v4m3-4v4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>

            {!isLoading && !search && hasMore && (
              <button
                className="load-more"
                type="button"
                onClick={loadMore}
                disabled={isLoadingMore}
              >
                {isLoadingMore ? "Loading…" : "Load more documents"}
              </button>
            )}
          </section>

          <dialog
            ref={uploadDialog}
            className="upload-dialog"
            aria-labelledby="upload-heading"
            aria-describedby="upload-description"
            onCancel={(event) => {
              event.preventDefault();
              if (!isUploading) setIsUploadDialogOpen(false);
            }}
            onClose={() => setIsUploadDialogOpen(false)}
            onClick={(event) => {
              if (event.target === event.currentTarget && !isUploading) {
                setIsUploadDialogOpen(false);
              }
            }}
          >
            <div className="dialog-header">
              <div>
                <span className="section-kicker">ADD TO YOUR LIBRARY</span>
                <h2 id="upload-heading">Upload a document</h2>
              </div>
              <button
                className="icon-button dialog-close"
                type="button"
                data-dialog-close
                aria-label="Close upload dialog"
                disabled={isUploading}
                onClick={() => setIsUploadDialogOpen(false)}
              >
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <p className="panel-description" id="upload-description">
              Add a file to extract its content and make it ready for retrieval.
            </p>
            <input
              ref={fileInput}
              className="visually-hidden"
              type="file"
              onChange={(event) => chooseFile(event.target.files?.[0])}
              aria-label="Choose a document to upload"
            />
            <button
              className={`drop-zone ${isDragging ? "dragging" : ""} ${selectedFile ? "has-file" : ""}`}
              type="button"
              onClick={() => fileInput.current?.click()}
              onDragEnter={(event) => {
                event.preventDefault();
                setIsDragging(true);
              }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  setIsDragging(false);
                }
              }}
              onDrop={handleDrop}
              disabled={isUploading}
            >
              <span className="upload-icon" aria-hidden="true">
                {selectedFile ? (
                  <svg viewBox="0 0 24 24" fill="none">
                    <path d="M7 3.75h7.1L19 8.7v11.55H7a2 2 0 0 1-2-2v-12.5a2 2 0 0 1 2-2Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                    <path d="M14 4v5h5M9 13h6M9 16.5h4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none">
                    <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 14.5v4A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </span>
              {selectedFile ? (
                <>
                  <strong className="selected-name">{selectedFile.name}</strong>
                  <span>{(selectedFile.size / (1024 * 1024)).toFixed(2)} MB · Click to change</span>
                </>
              ) : (
                <>
                  <strong>Drop your file here</strong>
                  <span>or <span className="browse-link">browse files</span></span>
                  <small>PDF, office documents, images, text, and more</small>
                </>
              )}
            </button>
            {uploadError && (
              <p className="inline-message error-message" role="alert">{uploadError}</p>
            )}
            <div className="dialog-footer">
              <span className="size-note">
                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.5" />
                  <path d="M8 7v3.5M8 5.25v.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
                Maximum file size: 50 MB
              </span>
              <div className="dialog-actions">
                <button
                  className="secondary-button"
                  type="button"
                  disabled={isUploading}
                  onClick={() => setIsUploadDialogOpen(false)}
                >
                  Cancel
                </button>
                <button
                  className="primary-button"
                  type="button"
                  onClick={handleUpload}
                  disabled={!selectedFile || isUploading}
                >
                  {isUploading ? (
                    <>
                      <span className="spinner" />
                      Uploading
                    </>
                  ) : (
                    <>
                      Upload file
                      <svg viewBox="0 0 18 18" fill="none" aria-hidden="true">
                        <path d="M3.75 9h10.5m0 0-4.5-4.5M14.25 9l-4.5 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </>
                  )}
                </button>
              </div>
            </div>
          </dialog>

        </main>
      </div>
    </div>
  );
}
