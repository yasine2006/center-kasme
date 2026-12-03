"use client";

import { useActionState } from "react";
import { btnPrimary, Field, inputCls } from "@/components/ui";
import { updateStudentAccount, type AccountState } from "./actions";

export function AccountForm({ email, required = false }: { email: string; required?: boolean }) {
  const [state, action, pending] = useActionState<AccountState, FormData>(updateStudentAccount, {});
  const e = (k: string) => state.errors?.[k]?.[0];

  return (
    <form action={action} className="space-y-4">
      {state.message && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{state.message}</p>}

      <Field label="Email de connexion" error={e("email")}>
        <input name="email" type="email" defaultValue={email} autoComplete="email" className={inputCls} />
      </Field>

      <Field label="Mot de passe actuel" error={e("current")} hint="Requis pour enregistrer les modifications.">
        <input name="current" type="password" autoComplete="current-password" className={inputCls} />
      </Field>

      <Field
        label={required ? "Nouveau mot de passe" : "Nouveau mot de passe (optionnel)"}
        error={e("next")}
        hint={required ? "Obligatoire. 8 caractères minimum." : "Laisser vide pour conserver le mot de passe actuel. 8 caractères minimum."}
      >
        <input name="next" type="password" autoComplete="new-password" className={inputCls} />
      </Field>

      <Field label="Confirmer le nouveau mot de passe" error={e("confirm")}>
        <input name="confirm" type="password" autoComplete="new-password" className={inputCls} />
      </Field>

      <button disabled={pending} className={`${btnPrimary} w-full`}>
        {pending ? "Enregistrement…" : "Enregistrer"}
      </button>
    </form>
  );
}
