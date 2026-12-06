import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import {
  ArrowRight,
  MessageCircle,
  Languages,
  GraduationCap,
} from "lucide-react";
import { getInitials, sanitizePhoneForWhatsApp, telHref } from "@/lib/contact";

export const metadata: Metadata = {
  title: "Formations linguistiques",
  description:
    "Cours d'Anglais, Allemand, Français, Espagnol et Italien à Khénifra. Niveaux A1 à C2 selon le CECRL. Groupes réduits, test de niveau gratuit, formateurs qualifiés.",
  alternates: { canonical: "/formations" },
};

const languages = [
  {
    flag: "🇬🇧",
    name: "Anglais",
    tagline: "Communication globale & Business",
    detail: "Parlez avec fluidité et préparez vos entretiens ou séjours à l'étranger.",
    levels: "A1 → C2",
    popular: true,
  },
  {
    flag: "🇩🇪",
    name: "Allemand",
    tagline: "Carrière, Études & Ausbildung",
    detail: "Acquérez les compétences indispensables pour vos démarches en Allemagne.",
    levels: "A1 → B2",
    popular: true,
  },
  {
    flag: "🇫🇷",
    name: "Français",
    tagline: "Communication & Perfectionnement",
    detail: "Maîtrisez la grammaire, la rédaction et l'expression orale sans hésitation.",
    levels: "A1 → C1",
    popular: false,
  },
  {
    flag: "🇪🇸",
    name: "Espagnol",
    tagline: "Pratique orale & Échanges",
    detail: "Apprenez l'une des langues les plus parlées au monde à travers des ateliers vivants.",
    levels: "A1 → B2",
    popular: false,
  },
  {
    flag: "🇮🇹",
    name: "Italien",
    tagline: "Culture & Expression",
    detail: "Découvrez la langue italienne à travers une méthode progressive et dynamique.",
    levels: "A1 → B2",
    popular: false,
  },
];

export default async function FormationsPage() {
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
            <Link href="/formations" className="text-sm font-semibold text-brand-600">Formations</Link>
            <Link href="/certifications" className="text-sm font-semibold text-slate-600 hover:text-brand-600">Certifications</Link>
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
            <span className="text-brand-400 font-bold uppercase tracking-wider text-xs">Catalogue pédagogique</span>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight mt-2">Formations linguistiques certifiées</h1>
            <p className="mt-6 max-w-2xl mx-auto text-slate-300 leading-relaxed">
              Du niveau débutant aux niveaux avancés, nos cursus sont structurés selon le cadre CECRL. Test de positionnement gratuit pour chaque nouvel élève.
            </p>
          </div>
        </section>

        <section className="py-24 bg-white">
          <div className="max-w-7xl mx-auto px-5 lg:px-8">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {languages.map((item) => (
                <div
                  key={item.name}
                  className="group relative bg-slate-50 hover:bg-white rounded-2xl p-7 border border-slate-200 hover:border-brand-500 hover:shadow-xl transition-all duration-200 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <span className="text-4xl select-none">{item.flag}</span>
                      <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-700">
                        {item.levels}
                      </span>
                    </div>
                    <h3 className="text-xl font-bold text-navy-950 group-hover:text-brand-600 transition-colors">{item.name}</h3>
                    <div className="text-xs font-semibold text-brand-600 mt-1">{item.tagline}</div>
                    <p className="text-sm text-slate-600 mt-3 leading-relaxed">{item.detail}</p>
                  </div>
                  <div className="mt-6 pt-5 border-t border-slate-200/80 flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500">Cours enfants et adultes</span>
                    <a
                      href={`https://wa.me/${waNumber}?text=Bonjour%2C%20je%20souhaite%20m'inscrire%20au%20cours%20${/^[aeiou]/i.test(item.name) ? "d'" : "de%20"}${encodeURIComponent(item.name)}.`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-navy-950 group-hover:text-brand-600 transition-colors"
                    >
                      <span>S&apos;inscrire</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              ))}
              <div className="bg-gradient-to-br from-navy-950 to-navy-900 text-white rounded-2xl p-7 border border-navy-800 flex flex-col justify-between shadow-lg">
                <div>
                  <div className="h-10 w-10 rounded-xl bg-brand-500/20 text-brand-400 flex items-center justify-center font-bold mb-4">
                    <Languages className="h-5 w-5" />
                  </div>
                  <h3 className="text-xl font-bold text-white">Cours particuliers individuels</h3>
                  <div className="text-xs font-medium text-brand-300 mt-1">Coaching VIP sur mesure</div>
                  <p className="text-sm text-slate-300 mt-3 leading-relaxed">
                    Un formateur dédié pour cibler précisément vos besoins : préparation aux entretiens, rédaction de thèses ou communication professionnelle urgente.
                  </p>
                </div>
                <div className="mt-6 pt-5 border-t border-white/10">
                  <a
                    href={`https://wa.me/${waNumber}?text=Bonjour%2C%20je%20souhaite%20des%20informations%20sur%20les%20cours%20particuliers.`}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white py-2.5 text-xs font-bold transition-colors"
                  >
                    <span>Demander un devis VIP</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="py-20 bg-navy-950 text-white">
          <div className="max-w-3xl mx-auto px-5 lg:px-8 text-center">
            <h2 className="text-3xl sm:text-4xl font-extrabold">Vous ne connaissez pas votre niveau ?</h2>
            <p className="mt-4 text-slate-300 leading-relaxed">
              Faites un test de positionnement gratuit (écrit + oral) et intégrez le groupe parfait pour vous.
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