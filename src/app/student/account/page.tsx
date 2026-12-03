import type { Metadata } from "next";
import { CircleCheck, ShieldAlert, ShieldCheck } from "lucide-react";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { Avatar } from "@/components/ui";
import { requireStudent } from "../queries";
import { AccountForm } from "./account-form";

export const metadata: Metadata = { title: "Mon compte" };

export default async function StudentAccountPage({ searchParams }: { searchParams: Promise<{ saved?: string; force?: string }> }) {
  const session = await requireRole("STUDENT");
  const { saved } = await searchParams;
  const me = await requireStudent(session, { allowPasswordChangeRequired: true });

  const user = await db.user.findUniqueOrThrow({
    where: { id: session.userId },
    select: { email: true, mustChangePassword: true },
  });
  const name = `${me.firstName} ${me.lastName}`;

  return (
    <>
      <div className="flex items-center gap-3 border-b border-line px-5 py-4">
        <Avatar name={name} size={40} />
        <div className="leading-tight">
          <h1 className="text-base font-bold">Mon compte</h1>
          <p className="text-sm text-muted">Email et mot de passe</p>
        </div>
      </div>

      <div className="space-y-4 p-5">
        {user.mustChangePassword && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800" role="alert">
            <ShieldAlert size={16} className="mt-0.5 shrink-0" />
            <span>
              Pour votre sécurité, vous devez choisir un <b>nouveau mot de passe</b> avant d&apos;accéder au reste de
              votre espace.
            </span>
          </div>
        )}

        {saved && (
          <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-700" role="status">
            <CircleCheck size={16} /> Vos informations ont été enregistrées.
          </p>
        )}

        <div className="rounded-xl border border-line p-4">
          <div className="mb-3 flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-50 text-brand-600">
              <ShieldCheck size={16} />
            </span>
            <div className="leading-tight">
              <p className="text-sm font-semibold">Identifiants de connexion</p>
              <p className="text-xs text-muted">Modifiez votre email ou votre mot de passe.</p>
            </div>
          </div>
          <AccountForm email={user.email} required={user.mustChangePassword} />
        </div>
      </div>
    </>
  );
}
