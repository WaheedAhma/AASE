"use client";

import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";

export function SourceUpload({
  projectId,
  onUploaded,
}: {
  projectId: string;
  onUploaded?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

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
    setBusy(true);
    setMessage(null);
    try {
      const result = await api.uploadSource(projectId, file, classInput.value);
      setMessage(`Stored ${result.filename ?? "source"} (${result.staged_chunks} chunks, pre-trust).`);
      form.reset();
      onUploaded?.();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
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
