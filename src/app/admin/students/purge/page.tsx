import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, Search } from "lucide-react";
import { requireRole } from "@/lib/session";
import { filterPurgeCandidates, getPurgeCandidates, PURGE_MIN_DAYS_LATE } from "@/lib/purge";
import { formatDate, formatDH } from "@/lib/format";
import { AutoForm } from "@/components/auto-form";
import { Pagination } from "@/components/pagination";
import { Avatar, Badge, Card, inputCls, PageHeader, selectCls, td, th, type Tone } from "@/components/ui";
import { PurgeAllButton } from "./purge-all-button";
import { PurgeStudentButton } from "./purge-button";

export const metadata: Metadata = { title: "Élèves à supprimer" };

const PAGE_SIZE = 12;

const status: Record<string, { label: string; tone: Tone }> = {
  ACTIVE: { label: "Actif", tone: "green" },
  PENDING: { label: "En attente", tone: "amber" },
  INACTIVE: { label: "Inactif", tone: "gray" },
};

export default async function PurgeStudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  const { schoolId } = await requireRole("ADMIN");
  const { q, status: statusFilter, page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);

  const allCandidates = await getPurgeCandidates(schoolId);
  const candidates = filterPurgeCandidates(allCandidates, { q, status: statusFilter });
  const total = candidates.length;
  const totalUnpaid = candidates.reduce((sum, student) => sum + student.unpaid, 0);
  const rows = candidates.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <>
      <Link href="/admin/students" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft size={15} /> Retour aux élèves
      </Link>

      <PageHeader
        title="Élèves à supprimer"
        subtitle={`Impayés de plus de ${PURGE_MIN_DAYS_LATE} jours · suppression manuelle uniquement`}
        action={
          total > 0 ? <PurgeAllButton count={total} totalUnpaid={totalUnpaid} filter={{ q, status: statusFilter }} /> : undefined
        }
      />

      <div className="mb-5 flex flex-wrap items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
        <AlertTriangle size={18} className="mt-0.5 shrink-0 text-rose-600" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-rose-900">
            {total} élève(s) éligible(s) · {formatDH(totalUnpaid)} d&apos;impayés (total)
            {(q || statusFilter) && <span className="font-normal"> · filtré(s)</span>}
          </p>
          <p className="mt-1">
            Cette liste est mise à jour automatiquement, mais <b>aucune suppression n&apos;est automatique</b>. Une
            suppression individuelle demande de taper le nom complet de l&apos;élève ; la suppression groupée demande de
            taper <b>SUPPRIMER TOUT</b>. Les deux effacent inscriptions, factures, paiements et présences ; le compte de
            connexion de l&apos;élève est désactivé et son email libéré. L&apos;écriture d&apos;audit est conservée.
          </p>
        </div>
      </div>

      <Card>
        <AutoForm className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <div className="relative min-w-56 flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              name="q"
              defaultValue={q}
              aria-label="Rechercher un élève à supprimer"
              placeholder="Nom, parent ou téléphone…"
              className={`${inputCls} pl-9`}
            />
          </div>
          <select name="status" defaultValue={statusFilter ?? ""} className={selectCls} aria-label="Filtrer par statut">
            <option value="">Tous les statuts</option>
            <option value="ACTIVE">Actif</option>
            <option value="PENDING">En attente</option>
            <option value="INACTIVE">Inactif</option>
          </select>
          {(q || statusFilter) && (
            <Link href="/admin/students/purge" className="text-sm font-medium text-brand-600 hover:text-brand-700">
              Réinitialiser
            </Link>
          )}
        </AutoForm>

        <div className="overflow-x-auto">
          <table className="w-full">
            <caption className="sr-only">Élèves avec un impayé de plus de 31 jours</caption>
            <thead className="border-b border-line bg-slate-50/70">
              <tr>
                <th scope="col" className={th}>Élève</th>
                <th scope="col" className={th}>Parent / téléphone</th>
                <th scope="col" className={th}>Statut</th>
                <th scope="col" className={th}>Matières actives</th>
                <th scope="col" className={th}>Retard max.</th>
                <th scope="col" className={th}>Impayé</th>
                <th scope="col" className={th}>Dernier paiement</th>
                <th scope="col" className={`${th} text-right`}>Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((student) => {
                const full = `${student.firstName} ${student.lastName}`;
                const st = status[student.status]!;
                return (
                  <tr key={student.id} className="transition hover:bg-slate-50/60">
                    <td className={td}>
                      <div className="flex items-center gap-2.5">
                        <Avatar name={full} size={34} />
                        <div className="min-w-0">
                          <Link href={`/admin/students/${student.id}`} className="font-medium hover:text-brand-600">
                            {full}
                          </Link>
                          <p className="text-xs text-muted">{student.unpaidInvoices} facture(s) en retard</p>
                        </div>
                      </div>
                    </td>
                    <td className={td}>
                      <p>{student.parentName ?? "—"}</p>
                      <p className="text-xs text-muted">{student.parentPhone ?? "—"}</p>
                    </td>
                    <td className={td}>
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </td>
                    <td className={td}>{student.activeEnrollments}</td>
                    <td className={td}>
                      <span className="font-semibold text-rose-600">{student.maxDaysLate} j</span>
                    </td>
                    <td className={`${td} whitespace-nowrap font-medium`}>{formatDH(student.unpaid)}</td>
                    <td className={`${td} whitespace-nowrap text-sm text-muted`}>
                      {student.lastPaymentAt ? formatDate(student.lastPaymentAt) : "Aucun paiement"}
                    </td>
                    <td className={`${td} text-right`}>
                      <PurgeStudentButton
                        studentId={student.id}
                        fullName={full}
                        maxDaysLate={student.maxDaysLate}
                        unpaid={student.unpaid}
                      />
                    </td>
                  </tr>
                );
              })}
              {!rows.length && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-muted">
                    {q || statusFilter
                      ? "Aucun élève ne correspond à ce filtre."
                      : `Aucun élève avec un impayé de plus de ${PURGE_MIN_DAYS_LATE} jours.`}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          basePath="/admin/students/purge"
          params={{ q, status: statusFilter }}
          noun="élève(s)"
        />
      </Card>
    </>
  );
}
