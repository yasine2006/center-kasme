"use client";

import { useState } from "react";
import { AlertTriangle, Trash2, X } from "lucide-react";
import { formatDH } from "@/lib/format";
import { forceDeleteStudent } from "../actions";

export function PurgeStudentButton({
  studentId,
  fullName,
  maxDaysLate,
  unpaid,
  compact = false,
  redirectTo = "/admin/students/purge",
}: {
  studentId: number;
  fullName: string;
  maxDaysLate: number;
  unpaid: number;
  compact?: boolean;
  redirectTo?: "/admin/students" | "/admin/students/purge";
}) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setMsg(null);
    const res = await forceDeleteStudent(studentId, confirm, redirectTo);
    if (res?.ok === false) {
      setMsg(res.message);
      setPending(false);
    }
  }

  function close() {
    if (pending) return;
    setOpen(false);
    setConfirm("");
    setMsg(null);
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Supprimer (impayé +31j)"
        aria-label={`Supprimer ${fullName}`}
        className={
          compact
            ? "rounded-md bg-rose-50 p-1.5 text-rose-500 hover:bg-rose-100"
            : "inline-flex items-center gap-1.5 rounded-lg bg-rose-50 px-3 py-1.5 text-sm font-medium text-rose-600 hover:bg-rose-100"
        }
      >
        <Trash2 size={compact ? 15 : 14} /> {!compact && "Supprimer"}
      </button>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="purge-title"
    >
      <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-50 text-rose-600">
              <AlertTriangle size={18} />
            </span>
            <div>
              <h2 id="purge-title" className="font-semibold text-ink">
                Suppression définitive
              </h2>
              <p className="mt-1 text-sm text-muted">
                {fullName} · impayé depuis <b>{maxDaysLate} jour(s)</b> · {formatDH(unpaid)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            disabled={pending}
            aria-label="Fermer"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
          >
            <X size={17} />
          </button>
        </div>

        <p className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
          Cette action supprime l&apos;élève, ses inscriptions, factures, paiements et présences. Son compte de connexion
          est désactivé et son email libéré ; les écritures de journal restent conservées. <b>Action irréversible.</b>
        </p>

        <form onSubmit={onSubmit} className="mt-4 space-y-3">
          <div>
            <label htmlFor="purge-confirm" className="text-xs font-medium text-slate-700">
              Tapez <b>{fullName.toUpperCase()}</b> pour confirmer
            </label>
            <input
              id="purge-confirm"
              autoFocus
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder={fullName.toUpperCase()}
              className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm outline-none focus:border-rose-500 focus:ring-4 focus:ring-rose-100"
            />
          </div>

          {msg && <p className="text-xs text-rose-700">{msg}</p>}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={close}
              disabled={pending}
              className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={pending || !confirm.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
            >
              <Trash2 size={15} /> {pending ? "Suppression…" : "Supprimer définitivement"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
