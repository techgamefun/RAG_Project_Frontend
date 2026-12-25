# Folio frontend

The Next.js UI provides a document-grounded chat experience and a workspace for uploading and managing documents. Requests use the same-origin `/api/backend` path; the Next.js rewrite proxies them to the backend and avoids browser CORS configuration.

## Run locally

Start the backend from `Backend`:

```powershell
python -m uvicorn app.api.main:app --host 127.0.0.1 --port 8000 --env-file .env
```

Then start the frontend from `frontend`:

```powershell
npm run dev
```

By default, the proxy targets `http://127.0.0.1:8000`. Set `BACKEND_API_URL` in the frontend environment to use a different backend origin. This value is consumed by Next.js server configuration and is not exposed as a client-side secret.

The chat is available at `/chat` (also the home page) and sends questions to `POST /chat`. Conversations are saved by the backend, recent chats appear in the sidebar, and continuing a saved chat sends its prior turns with each question. Saved chats can be renamed or deleted from the sidebar. Answers include the retrieved source passages. The document workspace at `/document` supports uploading, searching, loading additional results, previewing PDFs, common images, and bounded plain-text previews, downloading other file types, viewing processing status, retrying failed processing, and renaming or deleting documents. Renaming a document preserves the stored content and its file extension. Backend upload-size limits and accepted file formats remain authoritative.
