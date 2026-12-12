"use client";

import { useState, useTransition } from "react";
import { deletePost, retryPost } from "@/app/admin/(dashboard)/growth/actions";

export default function PostActions({ id, status }: { id: string; status: string }) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState("");
  const canRetry = status === "failed" || status === "partial";
  const canDelete = ["draft", "scheduled", "failed"].includes(status);
  if (!canRetry && !canDelete) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px]">
      {canRetry && (
        <button type="button" disabled={pending} onClick={() => start(async () => setMessage((await retryPost(id)).message))} className="text-brand-700 underline disabled:opacity-50">
          Try again
        </button>
      )}
      {canDelete && (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (window.confirm(status === "scheduled" ? "Cancel and delete this scheduled post?" : "Delete this post?")) start(() => deletePost(id));
          }}
          className="text-error underline disabled:opacity-50"
        >
          {status === "scheduled" ? "Cancel" : "Delete"}
        </button>
      )}
      {message && <span className="text-text-primary/70">{message}</span>}
    </div>
  );
}
