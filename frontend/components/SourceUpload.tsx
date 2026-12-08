"use client";

import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";

export function SourceUpload({
  projectId,
  onUploaded,
  variant = "default",
}: {
  projectId: string;
  onUploaded?: () => void;
  variant?: "default" | "seed";
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [paste, setPaste] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const [showLink, setShowLink] = useState(false);

  async function sendFile(file: File, sourceClass: string) {
    setBusy(true);
    setMessage(null);
    try {
      const result = await api.uploadSource(projectId, file, sourceClass);
      setMessage(`Stored ${result.filename ?? "source"} (${result.staged_chunks} chunks, pre-trust).`);
      onUploaded?.();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fileInput = form.elements.namedItem("file") as HTMLInputElement;
    const classInput = form.elements.namedItem("source_class") as HTMLSelectElement;
    const file = fileInput.files?.[0];
    if (!file) {
      setMessage("Choose a file first.");
      return;
    }
    await sendFile(file, classInput.value);
    form.reset();
  }

  async function onPick(file: File | undefined, sourceClass: string) {
    if (!file) return;
    await sendFile(file, sourceClass);
  }

  async function onAddLink() {
    const trimmed = url.trim();
    if (!trimmed) {
      setMessage("Add a web link first.");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const result = await api.uploadSourceUrl(projectId, trimmed, "unknown_web");
      setMessage(`Stored ${result.filename ?? trimmed} (${result.staged_chunks} chunks, pre-trust).`);
      setUrl("");
      setShowLink(false);
      onUploaded?.();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Link failed");
    } finally {
      setBusy(false);
    }
  }

  async function onPasteText() {
    const text = paste.trim();
    if (!text) {
      setMessage("Paste text first.");
      return;
    }
    const file = new File([text], "pasted-notes.txt", { type: "text/plain" });
    await sendFile(file, "user_structured_facts");
    setPaste("");
    setShowPaste(false);
  }

  if (variant === "seed") {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
          <p className="text-[10px] uppercase tracking-[0.22em] text-paper/40">Reality seed</p>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/12 bg-black/30 px-3.5 py-1.5 text-xs text-paper/80 hover:border-neon-cyan/50">
            <span className="h-1.5 w-1.5 rounded-full bg-neon-cyan" />
            Upload PDF
            <input
              type="file"
              accept=".pdf,application/pdf"
              className="sr-only"
              disabled={busy}
              onChange={(event) => void onPick(event.target.files?.[0], "uploaded_document")}
            />
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/12 bg-black/30 px-3.5 py-1.5 text-xs text-paper/80 hover:border-neon-cyan/50">
            <span className="h-1.5 w-1.5 rounded-full bg-neon-violet" />
            Upload DOCX
            <input
              type="file"
              accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="sr-only"
              disabled={busy}
              onChange={(event) => void onPick(event.target.files?.[0], "uploaded_document")}
            />
          </label>
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-black/30 px-3.5 py-1.5 text-xs text-paper/80 hover:border-neon-cyan/50"
            onClick={() => setShowLink((value) => !value)}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-sage" />
            Add Web Link
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-black/30 px-3.5 py-1.5 text-xs text-paper/80 hover:border-neon-cyan/50"
            onClick={() => setShowPaste((value) => !value)}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-neon-amber" />
            Paste Text
          </button>
        </div>
        {showLink ? (
          <div className="flex gap-2">
            <input
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://"
              className="flex-1 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm outline-none"
            />
            <button
              type="button"
              disabled={busy}
              className="rounded-full bg-neon-cyan px-3 py-2 text-xs text-ink-950 disabled:opacity-50"
              onClick={() => void onAddLink()}
            >
              Add
            </button>
          </div>
        ) : null}
        {showPaste ? (
          <div className="space-y-2">
            <textarea
              value={paste}
              onChange={(event) => setPaste(event.target.value)}
              rows={4}
              placeholder="Paste notes. They are staged until the trust gate."
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm outline-none"
            />
            <button
              type="button"
              disabled={busy}
              className="rounded-full bg-neon-cyan px-3 py-2 text-xs text-ink-950 disabled:opacity-50"
              onClick={() => void onPasteText()}
            >
              Store pasted text
            </button>
          </div>
        ) : null}
        {message ? <p className="text-sm text-paper/60">{message}</p> : null}
      </div>
    );
  }

  return (
    <form
      onSubmit={(event) => void onSubmit(event)}
      className="mt-10 rounded-2xl border border-white/10 bg-ink-800/50 p-5"
    >
      <h2 className="font-serif text-xl text-paper">Project sources</h2>
      <p className="mt-2 text-sm text-paper/55">
        Uploads are scanned and staged. They do not reach the strategy team until a run&apos;s trust
        gate marks them trusted.
      </p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="text-sm text-paper/70">
          File
          <input
            name="file"
            type="file"
            className="mt-1 block text-sm text-paper"
            accept=".pdf,.docx,.pptx,.xlsx,.csv,.txt,.md,.html,.png,.jpg,.jpeg,.webp"
          />
        </label>
        <label className="text-sm text-paper/70">
          Source class
          <select
            name="source_class"
            defaultValue="uploaded_document"
            className="mt-1 block rounded-md border border-white/15 bg-ink-900 px-2 py-1 text-sm text-paper"
          >
            <option value="user_structured_facts">User-provided facts</option>
            <option value="uploaded_document">Uploaded document</option>
            <option value="primary_official">Primary / official</option>
            <option value="secondary">Secondary</option>
            <option value="community_social">Community / social</option>
          </select>
        </label>
        <button
          type="submit"
          disabled={busy}
          className="rounded-full bg-brass-500 px-4 py-2 text-sm font-medium text-ink-950 disabled:opacity-50"
        >
          {busy ? "Uploading…" : "Add source"}
        </button>
      </div>
      {message ? <p className="mt-3 text-sm text-paper/60">{message}</p> : null}
    </form>
  );
}
