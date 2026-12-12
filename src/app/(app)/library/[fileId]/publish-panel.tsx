"use client";

import { useActionState, useState } from "react";
import { FormMessage, SubmitButton, inputClass, labelClass } from "@/components/ui";
import { initialActionState } from "@/lib/action-state";
import { publishFileAction, rejectPublishAction, requestPublishAction, unpublishFileAction } from "../publish-actions";

export function ShareButtons({ url, title }: { url: string; title: string }) {
  const [copied, setCopied] = useState(false);
  const text = `${title}\n${url}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  const button = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100";
  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="public-url" className={labelClass}>Public link</label>
        <input id="public-url" readOnly value={url} className={inputClass} onFocus={(e) => e.currentTarget.select()} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={copy} className={button} aria-live="polite">
          {copied ? "Copied" : "Copy link"}
        </button>
        <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className={button}>
          WhatsApp
        </a>
        <a href={`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(text)}`} className={button}>
          Email
        </a>
        <a href={url} target="_blank" rel="noopener noreferrer" className={button}>
          Open
        </a>
      </div>
    </div>
  );
}

function OneButtonForm({
  action,
  fileId,
  label,
  pendingLabel,
  variant = "primary",
}: {
  action: typeof publishFileAction;
  fileId: string;
  label: string;
  pendingLabel: string;
  variant?: "primary" | "secondary" | "danger";
}) {
  const [state, formAction] = useActionState(action, initialActionState);
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="fileId" value={fileId} />
      <SubmitButton variant={variant} pendingLabel={pendingLabel}>{label}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

function NoteForm({ action, fileId, label, placeholder, variant = "primary" }: {
  action: typeof requestPublishAction;
  fileId: string;
  label: string;
  placeholder: string;
  variant?: "primary" | "danger";
}) {
  const [state, formAction] = useActionState(action, initialActionState);
  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="fileId" value={fileId} />
      <label htmlFor={`note-${label}`} className="sr-only">Note</label>
      <input id={`note-${label}`} name="note" maxLength={500} placeholder={placeholder} className={inputClass} />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton variant={variant}>{label}</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}

export function PublishPanel({
  fileId,
  title,
  status,
  publicUrl,
  canPublish,
  canEdit,
}: {
  fileId: string;
  title: string;
  status: string;
  publicUrl: string | null;
  canPublish: boolean;
  canEdit: boolean;
}) {
  if (status === "published" && publicUrl) {
    return (
      <div className="space-y-4">
        <ShareButtons url={publicUrl} title={title} />
        {canPublish ? (
          <OneButtonForm action={unpublishFileAction} fileId={fileId} label="Unpublish" pendingLabel="Unpublishing…" variant="danger" />
        ) : null}
      </div>
    );
  }

  if (status === "pending_review") {
    return canPublish ? (
      <div className="space-y-4">
        <p className="text-sm text-slate-600">A team member asked for this file to be published.</p>
        <OneButtonForm action={publishFileAction} fileId={fileId} label="Approve and publish" pendingLabel="Publishing…" />
        <NoteForm action={rejectPublishAction} fileId={fileId} label="Reject" placeholder="Reason (optional)" variant="danger" />
      </div>
    ) : (
      <p className="text-sm text-slate-600">Waiting for review by someone who can publish.</p>
    );
  }

  if (canPublish) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-slate-600">Publishing copies this file to a public link anyone can open.</p>
        <OneButtonForm action={publishFileAction} fileId={fileId} label="Publish" pendingLabel="Publishing…" />
      </div>
    );
  }
  if (canEdit) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-slate-600">
          {status === "rejected" ? "The last request was rejected. You can ask again." : "Ask for this file to be published."}
        </p>
        <NoteForm action={requestPublishAction} fileId={fileId} label="Request publishing" placeholder="Note for the reviewer (optional)" />
      </div>
    );
  }
  return <p className="text-sm text-slate-600">This file isn&apos;t published.</p>;
}
