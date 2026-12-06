import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import {
  Check,
  MessageCircle,
  GraduationCap,
} from "lucide-react";
import { getInitials, sanitizePhoneForWhatsApp, telHref } from "@/lib/contact";

export const metadata: Metadata = {
  title: "Formules et tarifs",
  description:
    "Découvrez nos formules de cours adaptées à chaque rythme : Standard, Intensive et Préparation Examens. Contactez-nous pour connaître les tarifs exacts.",
  alternates: { canonical: "/formules" },
};

const plans = [
  {
    title: "Formule Standard",
    badge: "Populaire",
    desc: "Idéal pour progresser régulièrement tout au long de l'année scolaire.",
    hours: "4h / semaine",
    points: [
      "Groupes réduits (8 à 12 élèves max)",
      "Supports pédagogiques inclus",
      "Évaluations continues & bulletin",
      "Accès à l'espace élève numérique",
    ],
    popular: false,
  },
  {
    title: "Formule Intensive",
    badge: "Progression rapide",
    desc: "Pour les personnes voulant maîtriser une langue en un temps record.",
    hours: "8h à 12h / semaine",
    points: [
      "Immersion orale quotidienne",
      "Ateliers d'expression & débat",
      "Correction personnalisée de la prononciation",
      "Bilan de niveau hebdomadaire",
    ],
    popular: true,
  },
  {
    title: "Préparation Examens",
    badge: "Objectif Réussite",
    desc: "Préparation sur mesure aux tests IELTS, TOEFL, TCF et DELF.",
    hours: "Programme ciblé",
    points: [
      "Examens blancs en conditions réelles",
      "Coaching individuel sur les points faibles",
      "Banque de sujets officiels récents",
      "Attestation de suivi de formation",
    ],
    popular: false,
  },
];

export default async function FormulesPage() {
  const school = await db.school
    .findFirst({
      select: { name: true, logo: true, address: true, phone: true, email: true },
    })
    .catch(() => null);

  const schoolName = school?.name?.trim() || "The Elite Centre of Languages and Communication";
  const schoolPhone = school?.phone?.trim() || "0642-539608";
  const waNumber = sanitizePhoneForWhatsApp(schoolPhone);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-slate-200/90 shadow-xs">
        <div className="max-w-7xl mx-auto px-5 lg:px-8 h-20 flex items-center justify-between gap-6">
          <Link href="/" className="flex items-center gap-3.5 shrink-0 group">
            {school?.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={school.logo} alt={schoolName} className="h-12 w-12 rounded-xl object-contain border border-slate-200 bg-white p-1 shadow-sm" />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-tr from-navy-950 via-navy-900 to-brand-700 text-white font-bold shadow-md border border-navy-800">
                <span className="text-lg tracking-wider font-extrabold">{getInitials(schoolName)}</span>
              </div>
            )}
            <div className="leading-tight">
              <div className="font-bold text-navy-950 text-base sm:text-lg tracking-tight">{schoolName}</div>
              <div className="text-slate-500 text-[11px] sm:text-xs font-medium">Centre de langues et de communication</div>
            </div>
          </Link>
          <nav className="hidden lg:flex items-center gap-7">
            <Link href="/" className="text-sm font-semibold text-slate-600 hover:text-brand-600">Accueil</Link>
            <Link href="/a-propos" className="text-sm font-semibold text-slate-600 hover:text-brand-600">À propos</Link>
            <Link href="/#formations" className="text-sm font-semibold text-slate-600 hover:text-brand-600">Formations</Link>
            <Link href="/formules" className="text-sm font-semibold text-brand-600">Formules</Link>
            <Link href="/contact" className="text-sm font-semibold text-slate-600 hover:text-brand-600">Contact</Link>
          </nav>
          <Link href="/login" className="inline-flex items-center gap-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white px-4 py-2.5 font-semibold text-sm shadow-md">
            <GraduationCap className="h-4 w-4" /> Mon espace
          </Link>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="py-20 bg-navy-950 text-white">
          <div className="max-w-7xl mx-auto px-5 lg:px-8 text-center">
            <span className="text-brand-400 font-bold uppercase tracking-wider text-xs">Formules de cours</span>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight mt-2">Des formules conçues pour chaque rythme</h1>
            <p className="mt-6 max-w-2xl mx-auto text-slate-300 leading-relaxed">
              Des formules adaptées à vos objectifs et à votre emploi du temps. Contactez-nous pour connaître le tarif exact de votre session.
            </p>
          </div>
        </section>

        {/* Plans Grid */}
        <section className="py-24 bg-slate-50">
          <div className="max-w-7xl mx-auto px-5 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-stretch">
              {plans.map((p) => (
                <div
                  key={p.title}
                  className={`rounded-2xl p-8 border flex flex-col justify-between transition-all duration-200 ${
                    p.popular
                      ? "bg-white border-brand-500 shadow-xl ring-2 ring-brand-500/20 lg:-translate-y-2"
                      : "bg-white border-slate-200 shadow-xs hover:shadow-md"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <span className={`text-xs font-bold px-3 py-1 rounded-full ${p.popular ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-700"}`}>
                        {p.badge}
                      </span>
                      <span className="text-xs font-semibold text-slate-500">{p.hours}</span>
                    </div>
                    <h3 className="text-2xl font-bold text-navy-950">{p.title}</h3>
                    <p className="text-sm text-slate-600 mt-2 leading-relaxed">{p.desc}</p>
                    <div className="mt-6 pt-6 border-t border-slate-100 space-y-3">
                      {p.points.map((pt) => (
                        <div key={pt} className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700">
                          <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{pt}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="mt-8 pt-6 border-t border-slate-100">
                    <a
                      href={`https://wa.me/${waNumber}?text=Bonjour%2C%20je%20souhaite%20connaître%20le%20tarif%20pour%20la%20${encodeURIComponent(p.title)}.`}
                      target="_blank"
                      rel="noreferrer"
                      className={`w-full inline-flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold transition-all ${
                        p.popular
                          ? "bg-brand-600 hover:bg-brand-500 text-white shadow-md shadow-brand-500/20"
                          : "bg-navy-950 hover:bg-slate-800 text-white"
                      }`}
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span>Demander le tarif</span>
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA Section */}
        <section className="py-20 bg-navy-950 text-white">
          <div className="max-w-3xl mx-auto px-5 lg:px-8 text-center">
            <h2 className="text-3xl sm:text-4xl font-extrabold">Prêt à commencer ?</h2>
            <p className="mt-4 text-slate-300 leading-relaxed">
              Faites un test de niveau gratuit et trouvez la formule qui vous correspond.
            </p>
            <a
              href={`https://wa.me/${waNumber}?text=Bonjour%2C%20je%20souhaite%20faire%20un%20test%20de%20niveau%20gratuit.`}
              target="_blank"
              rel="noreferrer"
              className="mt-8 inline-flex items-center gap-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white px-8 py-4 font-bold text-lg transition-colors shadow-xl shadow-brand-500/20"
            >
              <MessageCircle className="h-5 w-5" />
              Test de niveau gratuit
            </a>
          </div>
        </section>

        {/* Footer */}
        <footer className="bg-navy-950 text-slate-300 py-12">
          <div className="max-w-7xl mx-auto px-5 lg:px-8 text-center text-xs">
            <div className="text-white font-bold">{schoolName}</div>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-4">
              <Link href="/" className="hover:text-white">Accueil</Link>
              <Link href="/a-propos" className="hover:text-white">À propos</Link>
              <a href={telHref(schoolPhone)} className="hover:text-white">{schoolPhone}</a>
            </div>
            <div className="mt-6 border-t border-navy-900 pt-6 text-slate-500">
              © {new Date().getUTCFullYear()} {schoolName}. Tous droits réservés.
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}