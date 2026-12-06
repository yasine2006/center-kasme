import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import {
  MapPin,
  Phone,
  Mail,
  MessageCircle,
  Clock,
  GraduationCap,
  BookOpen,
} from "lucide-react";
import { getInitials, sanitizePhoneForWhatsApp, telHref } from "@/lib/contact";

export const metadata: Metadata = {
  title: "Contact et accès",
  description:
    "Contactez The Elite Centre à Khénifra : téléphone, email, WhatsApp, adresse. Secrétariat ouvert pour informations, inscriptions et tests de niveau gratuits.",
  alternates: { canonical: "/contact" },
  openGraph: {
    type: "website",
    locale: "fr_FR",
    siteName: "The Elite Centre",
  },
};

export default async function ContactPage() {
  const school = await db.school
    .findFirst({
      select: { name: true, logo: true, address: true, phone: true, email: true },
    })
    .catch(() => null);

  const schoolName = school?.name?.trim() || "The Elite Centre of Languages and Communication";
  const schoolPhone = school?.phone?.trim() || "0642-539608";
  const schoolEmail = school?.email?.trim() || "elitekacemcenter@gmail.com";
  const schoolAddress = school?.address?.trim() || "Boulevard Mohammed V, Dar Attalib, Appt n° 4, Khénifra";
  const waNumber = sanitizePhoneForWhatsApp(schoolPhone);
  const whatsappHref = `https://wa.me/${waNumber}?text=Bonjour%2C%20je%20souhaite%20avoir%20des%20informations%20sur%20le%20centre%20et%20les%20inscriptions.`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "EducationalOrganization",
    name: schoolName,
    description: "Centre d'élite pour les langues et la communication à Khénifra.",
    address: {
      "@type": "PostalAddress",
      streetAddress: "Boulevard Mohammed V, Dar Attalib, appt n°4",
      addressLocality: "Khénifra",
      postalCode: "54000",
      addressCountry: "MA",
    },
    telephone: "+212642539608",
    email: "elitekacemcenter@gmail.com",
    url: "https://center-kasme.vercel.app",
    sameAs: [
      "https://www.facebook.com/TheEliteCentreofLanguagesandCommunication",
      "https://www.instagram.com/elitekacemcenter",
    ],
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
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
            <Link href="/formations" className="text-sm font-semibold text-slate-600 hover:text-brand-600">Formations</Link>
            <Link href="/certifications" className="text-sm font-semibold text-slate-600 hover:text-brand-600">Certifications</Link>
            <Link href="/contact" className="text-sm font-semibold text-brand-600">Contact</Link>
          </nav>
          <Link href="/login" className="inline-flex items-center gap-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white px-4 py-2.5 font-semibold text-sm shadow-md">
            <GraduationCap className="h-4 w-4" /> Mon espace
          </Link>
        </div>
      </header>

      <main>
        <section className="py-20 bg-navy-950 text-white">
          <div className="max-w-7xl mx-auto px-5 lg:px-8 text-center">
            <span className="text-brand-400 font-bold uppercase tracking-wider text-xs">Contact et accès</span>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight mt-2">Venez nous rencontrer</h1>
            <p className="mt-6 max-w-2xl mx-auto text-slate-300 leading-relaxed">
              Notre secrétariat est à votre disposition pour toute information, inscription ou test de niveau gratuit.
            </p>
          </div>
        </section>

        <section className="py-24 bg-white">
          <div className="max-w-7xl mx-auto px-5 lg:px-8">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
              <a href={telHref(schoolPhone)} className="bg-white border border-slate-200 rounded-2xl p-6 flex items-center gap-4 hover:border-brand-500 hover:shadow-md transition-all">
                <div className="h-12 w-12 rounded-xl bg-blue-50 text-brand-600 flex items-center justify-center shrink-0">
                  <Phone className="h-6 w-6" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Téléphone</div>
                  <div className="text-base font-bold text-navy-950 mt-0.5">{schoolPhone}</div>
                </div>
              </a>

              <a href={`mailto:${schoolEmail}`} className="bg-white border border-slate-200 rounded-2xl p-6 flex items-center gap-4 hover:border-brand-500 hover:shadow-md transition-all">
                <div className="h-12 w-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <Mail className="h-6 w-6" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Courriel</div>
                  <div className="text-base font-bold text-navy-950 mt-0.5 truncate">{schoolEmail}</div>
                </div>
              </a>

              <div className="bg-white border border-slate-200 rounded-2xl p-6 flex items-center gap-4">
                <div className="h-12 w-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <MapPin className="h-6 w-6" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Adresse</div>
                  <div className="text-sm font-bold text-navy-950 mt-0.5 leading-snug">{schoolAddress}</div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
              <div className="bg-white border border-slate-200 rounded-2xl p-8">
                <h2 className="text-2xl font-bold text-navy-950 mb-6">Envoyez-nous un message</h2>
                <p className="text-slate-600 mb-6 leading-relaxed">
                  Pour toute question sur nos formations, certifications, horaires ou tarifs, contactez-nous directement via WhatsApp.
                  Nous répondons généralement sous quelques heures.
                </p>
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-6 py-3 font-bold text-sm transition-colors shadow-md shadow-emerald-600/20"
                >
                  <MessageCircle className="h-5 w-5" />
                  Discuter sur WhatsApp
                </a>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-8">
                <h2 className="text-2xl font-bold text-navy-950 mb-6">Horaires du secrétariat</h2>
                <div className="space-y-4 text-slate-600">
                  <div className="flex items-center gap-3">
                    <Clock className="h-5 w-5 text-brand-600 shrink-0" />
                    <div>
                      <div className="font-semibold text-navy-950">Lundi - Vendredi</div>
                      <div className="text-sm">09:00 - 18:00 (non-stop)</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Clock className="h-5 w-5 text-brand-600 shrink-0" />
                    <div>
                      <div className="font-semibold text-navy-950">Samedi</div>
                      <div className="text-sm">09:00 - 13:00</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Clock className="h-5 w-5 text-brand-600 shrink-0" />
                    <div>
                      <div className="font-semibold text-navy-950">Dimanche</div>
                      <div className="text-sm">Fermé</div>
                    </div>
                  </div>
                </div>
                <p className="mt-6 text-xs text-slate-500">
                  Les horaires des cours varient selon les groupes. Consultez votre espace élève pour votre emploi du temps précis.
                </p>
              </div>
            </div>

            <div className="mt-12 rounded-2xl bg-navy-950 text-slate-200 p-8">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <BookOpen className="h-6 w-6 text-brand-400 shrink-0 mt-0.5" />
                  <p className="text-sm leading-relaxed">
                    Prêt à commencer ? <strong className="text-white">Faites un test de niveau gratuit</strong> et découvrez la formule qui vous correspond.
                  </p>
                </div>
                <a
                  href={`https://wa.me/${waNumber}?text=Bonjour%2C%20je%20souhaite%20faire%20un%20test%20de%20niveau%20gratuit.`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 shrink-0 rounded-xl bg-brand-600 hover:bg-brand-500 text-white px-5 py-2.5 text-sm font-bold transition-colors"
                >
                  <MessageCircle className="h-4 w-4" />
                  Test gratuit
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Embedded Map */}
        <section className="py-12 bg-slate-50">
          <div className="max-w-7xl mx-auto px-5 lg:px-8">
            <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-lg">
              <iframe
                title="Localisation The Elite Centre Khénifra"
                src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3317.8!2d-5.6667!3d32.9333!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x0%3A0x0!2zMzPCsDU1JzU5LjkiTiA1wrAzOScwMC4xIlc!5e0!3m2!1sfr!2sma!4v1700000000000!5m2!1sfr!2sma"
                width="100%"
                height="350"
                style={{ border: 0 }}
                allowFullScreen={true}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          </div>
        </section>

        <footer className="bg-navy-950 text-slate-300 py-12">
          <div className="max-w-7xl mx-auto px-5 lg:px-8 text-center text-xs">
            <div className="text-white font-bold">{schoolName}</div>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-4">
              <Link href="/" className="hover:text-white">Accueil</Link>
              <Link href="/a-propos" className="hover:text-white">À propos</Link>
              <Link href="/formations" className="hover:text-white">Formations</Link>
              <Link href="/certifications" className="hover:text-white">Certifications</Link>
              <a href={telHref(schoolPhone)} className="hover:text-white">{schoolPhone}</a>
              <a href={`mailto:${schoolEmail}`} className="hover:text-white">{schoolEmail}</a>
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