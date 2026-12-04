"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Trash2, X } from "lucide-react";
import { formatDH } from "@/lib/format";
import { forceDeleteAllStudents } from "../actions";

const CONFIRMATION = "SUPPRIMER TOUT";

export function PurgeAllButton({
  count,
  totalUnpaid,
  filter,
}: {
  count: number;
  totalUnpaid: number;
  filter: { q?: string; status?: string };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setMsg(null);
    const res = await forceDeleteAllStudents(confirm, filter);
    if (!res.ok) {
      setMsg(res.message);
      setPending(false);
      return;
    }
    setPending(false);
    setOpen(false);
    setConfirm("");
    setDone(
      `${res.deleted} élève(s) supprimé(s).${res.skipped ? ` ${res.skipped} ignoré(s) (retard repassé sous 31 jours).` : ""}`,
    );
    router.refresh();
  }

  function close() {
    if (pending) return;
    setOpen(false);
    setConfirm("");
    setMsg(null);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setDone(null);
          setOpen(true);
        }}
        className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-rose-700"
      >
        <Trash2 size={16} /> Tout supprimer ({count})
      </button>

      {done && !open && (
        <p className="mt-2 w-full text-sm font-medium text-emerald-700" role="status">
          {done}
        </p>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="purge-all-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-50 text-rose-600">
                  <AlertTriangle size={18} />
                </span>
                <div>
                  <h2 id="purge-all-title" className="font-semibold text-ink">
                    Tout supprimer ({count})
                  </h2>
                  <p className="mt-1 text-sm text-muted">
                    {formatDH(totalUnpaid)} d&apos;impayés au total · action <b>irréversible</b>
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
              Cette action supprime <b>{count} élève(s)</b> correspondant au filtre actuel, avec leurs inscriptions,
              factures, paiements, présences et comptes. Les comptes de connexion sont désactivés et libérés, les
              écritures de journal restent conservées.
            </p>

            <form onSubmit={onSubmit} className="mt-4 space-y-3">
              <div>
                <label htmlFor="purge-all-confirm" className="text-xs font-medium text-slate-700">
                  Tapez <b>{CONFIRMATION}</b> pour confirmer
                </label>
                <input
                  id="purge-all-confirm"
                  autoFocus
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder={CONFIRMATION}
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
                  disabled={pending || confirm.trim().toUpperCase() !== CONFIRMATION}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
                >
                  {pending ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                  {pending ? "Suppression…" : `Supprimer ${count} élève(s)`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
