"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { UserPlus } from "lucide-react";
import { btnPrimary, Card, Field } from "@/components/ui";
import { Combobox, type ComboOption } from "@/components/combobox";
import { createEnrollment, type EnrollFormState } from "./actions";

type StudentOption = { id: number; name: string };

type GroupOption = {
  id: number;
  name: string;
  fee: number;
  levelId: number;
  level: string;
  specialtyId: number;
  specialty: string;
  teacher: string | null;
};

function uniqueOptions(options: ComboOption[]): ComboOption[] {
  const seen = new Map<string, ComboOption>();
  for (const option of options) {
    if (!seen.has(option.value)) seen.set(option.value, option);
  }
  return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label, "fr"));
}

export function EnrollForm({
  students,
  groups,
  initialStudentId,
  latestStudentId,
}: {
  students: StudentOption[];
  groups: GroupOption[];
  initialStudentId?: number | null;
  latestStudentId?: number | null;
}) {
  const [studentId, setStudentId] = useState(() =>
    initialStudentId ? String(initialStudentId) : latestStudentId ? String(latestStudentId) : "",
  );
  const [levelId, setLevelId] = useState("");
  const [specialtyId, setSpecialtyId] = useState("");
  const [groupId, setGroupId] = useState("");

  const [state, action, pending] = useActionState<EnrollFormState, FormData>(async (prev, formData) => {
    const result = await createEnrollment(prev, formData);
    // After a successful enrollment, keep the student (one student can take several
    // subjects) but clear the group so the next matière can be picked right away.
    if (result.ok) {
      setGroupId("");
      setSpecialtyId("");
    }
    return result;
  }, {});
  const e = (k: string) => state.errors?.[k]?.[0];

  const studentOptions = useMemo<ComboOption[]>(
    () => [...students].sort((a, b) => a.name.localeCompare(b.name, "fr")).map((s) => ({ value: String(s.id), label: s.name })),
    [students],
  );

  const levelOptions = useMemo(
    () => uniqueOptions(groups.map((g) => ({ value: String(g.levelId), label: g.level }))),
    [groups],
  );

  const specialtyOptions = useMemo(
    () =>
      uniqueOptions(
        groups
          .filter((g) => !levelId || String(g.levelId) === levelId)
          .map((g) => ({ value: String(g.specialtyId), label: g.specialty })),
      ),
    [groups, levelId],
  );

  const groupOptions = useMemo(
    () =>
      groups
        .filter((g) => (!levelId || String(g.levelId) === levelId) && (!specialtyId || String(g.specialtyId) === specialtyId))
        .sort((a, b) => a.name.localeCompare(b.name, "fr"))
        .map((g) => ({
          value: String(g.id),
          label: g.name,
          hint: `${g.specialty} · ${g.level} · ${g.fee} DH${g.teacher ? ` · ${g.teacher}` : ""}`,
          keywords: `${g.specialty} ${g.level} ${g.teacher ?? ""}`,
        })),
    [groups, levelId, specialtyId],
  );

  function onLevelChange(nextLevel: string) {
    setLevelId(nextLevel);
    const group = groupId ? groups.find((g) => String(g.id) === groupId) : null;
    if (group && nextLevel && String(group.levelId) !== nextLevel) setGroupId("");
    if (specialtyId && !groups.some((g) => (!nextLevel || String(g.levelId) === nextLevel) && String(g.specialtyId) === specialtyId)) {
      setSpecialtyId("");
    }
  }

  function onSpecialtyChange(nextSpecialty: string) {
    setSpecialtyId(nextSpecialty);
    const group = groupId ? groups.find((g) => String(g.id) === groupId) : null;
    if (group && nextSpecialty && String(group.specialtyId) !== nextSpecialty) setGroupId("");
  }

  function onGroupChange(nextGroup: string) {
    setGroupId(nextGroup);
    const group = groups.find((g) => String(g.id) === nextGroup);
    if (group) {
      setLevelId(String(group.levelId));
      setSpecialtyId(String(group.specialtyId));
    }
  }

  const selectedGroup = groups.find((g) => String(g.id) === groupId);
  const initialHint = initialStudentId
    ? "Élève présélectionné depuis sa fiche."
    : latestStudentId
      ? "Dernier élève enregistré — présélectionné par défaut."
      : undefined;

  return (
    <Card className="p-5">
      <h2 className="mb-4 font-semibold">Nouvelle inscription</h2>
      <form action={action} className="space-y-4">
        <Field label="Élève" error={e("studentId")} plain hint={initialHint}>
          <Combobox
            name="studentId"
            ariaLabel="Élève"
            value={studentId}
            onChange={setStudentId}
            options={studentOptions}
            placeholder="Rechercher un élève…"
            searchPlaceholder="Nom ou prénom…"
            emptyText="Aucun élève trouvé"
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Niveau" plain>
            <Combobox
              ariaLabel="Niveau"
              value={levelId}
              onChange={onLevelChange}
              options={levelOptions}
              placeholder="Tous"
              searchPlaceholder="Niveau…"
              emptyText="Aucun niveau"
            />
          </Field>
          <Field label="Matière" plain>
            <Combobox
              ariaLabel="Matière"
              value={specialtyId}
              onChange={onSpecialtyChange}
              options={specialtyOptions}
              placeholder="Toutes"
              searchPlaceholder="Matière…"
              emptyText="Aucune matière"
            />
          </Field>
        </div>

        <Field
          label="Groupe"
          error={e("groupId")}
          plain
          hint={selectedGroup ? `${selectedGroup.specialty} · ${selectedGroup.level} · ${selectedGroup.fee} DH` : undefined}
        >
          <Combobox
            name="groupId"
            ariaLabel="Groupe"
            value={groupId}
            onChange={onGroupChange}
            options={groupOptions}
            placeholder="Rechercher un groupe…"
            searchPlaceholder="Groupe, matière, niveau…"
            emptyText="Aucun groupe pour ce filtre"
          />
        </Field>

        {state.message && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{state.message}</p>}
        {state.ok && (
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
            Élève inscrit et période facturée.{" "}
            {state.invoiceId ? (
              <Link href={`/admin/invoices/${state.invoiceId}`} className="font-semibold underline">
                Encaisser maintenant →
              </Link>
            ) : null}
          </p>
        )}
        <button disabled={pending} className={`${btnPrimary} w-full`}>
          <UserPlus size={16} /> {pending ? "Inscription…" : "Inscrire l'élève"}
        </button>
      </form>
    </Card>
  );
}
