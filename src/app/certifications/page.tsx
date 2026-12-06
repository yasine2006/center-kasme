import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import {
  Check,
  MessageCircle,
  GraduationCap,
  ArrowRight,
} from "lucide-react";
import { getInitials, sanitizePhoneForWhatsApp, telHref } from "@/lib/contact";

export const metadata: Metadata = {
  title: "Préparation aux certifications",
  description:
    "Préparez vos examens internationaux IELTS, TOEFL iBT, TCF Canada et DELF/DALF avec The Elite Centre à Khénifra. Coaching individuel, examens blancs, stratégies de score.",
  alternates: { canonical: "/certifications" },
};

const certifications = [
  {
    name: "IELTS",
    target: "Band 6.5 → 8.5",
    color: "from-rose-500 to-red-600",
    desc: "Test officiel pour les universités anglophones (UK, Canada, Europe) et l'immigration.",
    features: [
      "Épreuves types chronométrées",
      "Simulations d'expression orale individuelles",
      "Stratégies de rédaction Task 1 & 2",
    ],
  },
  {
    name: "TOEFL iBT",
    target: "Score 90 → 110+",
    color: "from-blue-600 to-indigo-700",
    desc: "Référence mondiale pour les admissions académiques internationales et les bourses.",
    features: [
      "Entraînement sur logiciel officiel",
      "Techniques d'écoute rapide",
      "Optimisation du score oral",
    ],
  },
  {
    name: "TCF Canada / IRN",
    target: "Niveaux B2 / C1",
    color: "from-sky-500 to-blue-600",
    desc: "Test certifiant pour les démarches d'immigration au Canada et l'accès à la nationalité.",
    features: [
      "Compréhension orale intensive",
      "Expression écrite assistée",
      "Analyse des grilles de notation",
    ],
  },
  {
    name: "DELF / DALF",
    target: "Diplôme à vie (A1-C1)",
    color: "from-emerald-500 to-teal-600",
    desc: "Diplôme d'État français délivré par le ministère de l'Éducation nationale.",
    features: [
      "Validité à vie",
      "Accès direct aux universités françaises",
      "Reconnaissance internationale",
    ],
  },
];

export default async function CertificationsPage() {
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
            <Link href="/certifications" className="text-sm font-semibold text-brand-600">Certifications</Link>
            <Link href="/contact" className="text-sm font-semibold text-slate-600 hover:text-brand-600">Contact</Link>
          </nav>
          <Link href="/login" className="inline-flex items-center gap-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white px-4 py-2.5 font-semibold text-sm shadow-md">
            <GraduationCap className="h-4 w-4" /> Mon espace
          </Link>
        </div>
      </header>

      <main>
        <section className="py-20 bg-navy-950 text-white">
          <div className="max-w-7xl mx-auto px-5 lg:px-8 text-center">
            <span className="text-brand-400 font-bold uppercase tracking-wider text-xs">Examens et certifications</span>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight mt-2">Passez vos examens internationaux avec sérénité</h1>
            <p className="mt-6 max-w-2xl mx-auto text-slate-300 leading-relaxed">
              Un accompagnement méthodologique calibré pour valider le score exact dont vous avez besoin pour vos projets d&apos;études, de carrière ou d&apos;immigration.
            </p>
          </div>
        </section>

        <section className="py-24 bg-white">
          <div className="max-w-7xl mx-auto px-5 lg:px-8">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {certifications.map((item) => (
                <div
                  key={item.name}
                  className="bg-white rounded-2xl p-7 border border-slate-200 shadow-xs hover:shadow-md transition-all duration-200 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-2xl font-black text-navy-950 tracking-tight">{item.name}</span>
                      <span className="text-xs font-extrabold px-3 py-1 rounded-full bg-brand-50 text-brand-700 border border-brand-200/60">
                        {item.target}
                      </span>
                    </div>
                    <p className="text-sm text-slate-600 leading-relaxed mb-5">{item.desc}</p>
                    <div className="space-y-2 border-t border-slate-100 pt-4">
                      {item.features.map((feat) => (
                        <div key={feat} className="flex items-center gap-2 text-xs text-slate-700">
                          <Check className="h-4 w-4 text-emerald-600 shrink-0" />
                          <span>{feat}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="mt-6 pt-5 border-t border-slate-100">
                    <a
                      href={`https://wa.me/${waNumber}?text=Bonjour%2C%20je%20souhaite%20préparer%20l'examen%20${encodeURIComponent(item.name)}.`}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-brand-600 text-white py-3 text-xs font-bold transition-colors"
                    >
                      <span>Rejoindre la session</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="py-20 bg-navy-950 text-white">
          <div className="max-w-3xl mx-auto px-5 lg:px-8 text-center">
            <h2 className="text-3xl sm:text-4xl font-extrabold">Vous visez un score précis ?</h2>
            <p className="mt-4 text-slate-300 leading-relaxed">
              Dites-nous votre objectif, nous construisons le plan de préparation adapté.
            </p>
            <a
              href={`https://wa.me/${waNumber}?text=Bonjour%2C%20je%20souhaite%20préparer%20un%20examen%20de%20certification.`}
              target="_blank"
              rel="noreferrer"
              className="mt-8 inline-flex items-center gap-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white px-8 py-4 font-bold text-lg transition-colors shadow-xl shadow-brand-500/20"
            >
              <MessageCircle className="h-5 w-5" />
              Discuter de mon objectif
            </a>
          </div>
        </section>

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