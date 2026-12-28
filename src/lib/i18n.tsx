import { createContext, Fragment, useContext, useEffect, useState, type ReactNode } from "react";
import { NL_APP } from "./i18n-nl";
import { FR_APP } from "./i18n-fr";

export type Locale = "en" | "nl" | "fr";
export const LOCALES: { code: Locale; label: string }[] = [
  { code: "en", label: "EN" },
  { code: "nl", label: "NL" },
  { code: "fr", label: "FR" },
];

const en = {
  "nav.features": "Features",
  "nav.pricing": "Pricing",
  "nav.about": "About & contact",
  "nav.login": "Log in",
  "nav.signup": "Start free",
  "nav.app": "Open app",
  "hero.eyebrow": "For kitchen & interior studios",
  "hero.title": "From the first measurement to the final invoice.",
  "hero.body":
    "KitchenFlow brings measuring, design, visualisation, pricing, sales, production and invoicing into one calm workspace for your whole team.",
  "hero.cta": "Create your workspace",
  "hero.secondary": "See the features",
  "chain.title": "One chain, no loose ends",
  "chain.measure": "Measure",
  "chain.design": "Design",
  "chain.visualize": "Visualise",
  "chain.price": "Price",
  "chain.sell": "Sell",
  "chain.produce": "Produce",
  "chain.invoice": "Invoice",
  "value.1.t": "Prices you can defend",
  "value.1.b": "Every quote is built from your own cost structure, margins and VAT rules — and locked once it is sent.",
  "value.2.t": "One source of truth",
  "value.2.b": "Designers, sales and the workshop work from the same project, so nothing is retyped and nothing gets lost.",
  "value.3.t": "Built for the Benelux",
  "value.3.b": "Euro, metric, 21% and 6% renovation VAT, and documents in Dutch, French or English — all adjustable.",
  "cta.title": "Set up your studio in minutes",
  "cta.body": "Create a workspace, invite your team and set your regional defaults.",
  "features.title": "Everything your studio does, in one flow",
  "features.intro": "KitchenFlow follows the way a kitchen is actually sold and built.",
  "f.measure": "Room plans from a DXF file, a hand sketch or an on-site survey, with walls, openings and technical points.",
  "f.design": "Place cabinets from your own parametric library, with runs, worktops and design checks.",
  "f.render": "Live 3D and photorealistic renders to present options to your client.",
  "f.quote": "Quotes calculated from your cost structure, with margins, discounts, VAT and digital signing.",
  "f.produce": "Cut lists, panel nesting, machine exports and purchase orders after a quote is accepted.",
  "f.invoice": "Deposit, progress and final invoices with compliant numbering and e-invoicing exports.",
  "features.roadmap": "KitchenFlow is being released step by step. Workspaces, teams and roles are available today; the modules above follow.",
  "pricing.title": "Plans that grow with your studio",
  "pricing.intro": "Three plans, monthly or yearly. Prices will be published here soon — contact us for an offer today.",
  "pricing.starter": "Starter",
  "pricing.starter.b": "For independent designers and small showrooms.",
  "pricing.pro": "Professional",
  "pricing.pro.b": "For studios with a team of designers and sales.",
  "pricing.ent": "Enterprise",
  "pricing.ent.b": "For multi-showroom groups with production.",
  "pricing.ask": "Ask for an offer",
  "about.title": "Made for the people who build kitchens",
  "about.body":
    "KitchenFlow is software for kitchen and interior companies that want their measuring, design, quoting and production to work as one. Tell us about your studio and we'll get back to you.",
  "contact.title": "Contact us",
  "contact.name": "Name",
  "contact.email": "Email",
  "contact.company": "Company (optional)",
  "contact.message": "Message",
  "contact.send": "Send message",
  "contact.sent": "Thank you — your message was received.",
  "footer.rights": "All rights reserved.",
};
type Dict = Record<keyof typeof en, string>;

const nl: Dict = {
  "nav.features": "Functies",
  "nav.pricing": "Prijzen",
  "nav.about": "Over ons & contact",
  "nav.login": "Inloggen",
  "nav.signup": "Gratis starten",
  "nav.app": "Naar de app",
  "hero.eyebrow": "Voor keuken- & interieurzaken",
  "hero.title": "Van de eerste opmeting tot de laatste factuur.",
  "hero.body":
    "KitchenFlow brengt opmeten, ontwerpen, visualiseren, prijzen, verkopen, produceren en factureren samen in één rustige werkplek voor je hele team.",
  "hero.cta": "Maak je werkruimte aan",
  "hero.secondary": "Bekijk de functies",
  "chain.title": "Eén keten, geen losse eindjes",
  "chain.measure": "Opmeten",
  "chain.design": "Ontwerpen",
  "chain.visualize": "Visualiseren",
  "chain.price": "Prijzen",
  "chain.sell": "Verkopen",
  "chain.produce": "Produceren",
  "chain.invoice": "Factureren",
  "value.1.t": "Prijzen die je kunt verantwoorden",
  "value.1.b": "Elke offerte volgt uit je eigen kostenstructuur, marges en btw-regels — en ligt vast zodra ze verstuurd is.",
  "value.2.t": "Eén bron van waarheid",
  "value.2.b": "Ontwerpers, verkoop en atelier werken vanuit hetzelfde project: niets wordt overgetypt, niets raakt kwijt.",
  "value.3.t": "Gemaakt voor de Benelux",
  "value.3.b": "Euro, metrisch, 21% en 6% renovatie-btw, documenten in het Nederlands, Frans of Engels — alles aanpasbaar.",
  "cta.title": "Zet je zaak op in enkele minuten",
  "cta.body": "Maak een werkruimte, nodig je team uit en stel je regionale standaarden in.",
  "features.title": "Alles wat je zaak doet, in één flow",
  "features.intro": "KitchenFlow volgt de manier waarop een keuken echt verkocht en gebouwd wordt.",
  "f.measure": "Grondplannen uit een DXF-bestand, een schets of een opmeting ter plaatse, met muren, openingen en technische punten.",
  "f.design": "Plaats kasten uit je eigen parametrische bibliotheek, met kastrijen, werkbladen en ontwerpcontroles.",
  "f.render": "Live 3D en fotorealistische renders om opties aan je klant te tonen.",
  "f.quote": "Offertes berekend uit je kostenstructuur, met marges, kortingen, btw en digitale ondertekening.",
  "f.produce": "Zaaglijsten, plaatoptimalisatie, machine-exports en bestelbonnen na een aanvaarde offerte.",
  "f.invoice": "Voorschot-, tussentijdse en eindfacturen met correcte nummering en e-facturatie.",
  "features.roadmap": "KitchenFlow wordt stap voor stap uitgerold. Werkruimtes, teams en rollen zijn vandaag beschikbaar; de modules hierboven volgen.",
  "pricing.title": "Formules die meegroeien met je zaak",
  "pricing.intro": "Drie formules, maandelijks of jaarlijks. De prijzen verschijnen hier binnenkort — vraag vandaag een offerte aan.",
  "pricing.starter": "Starter",
  "pricing.starter.b": "Voor zelfstandige ontwerpers en kleine toonzalen.",
  "pricing.pro": "Professional",
  "pricing.pro.b": "Voor zaken met een team van ontwerpers en verkopers.",
  "pricing.ent": "Enterprise",
  "pricing.ent.b": "Voor groepen met meerdere toonzalen en productie.",
  "pricing.ask": "Vraag een offerte",
  "about.title": "Gemaakt voor wie keukens bouwt",
  "about.body":
    "KitchenFlow is software voor keuken- en interieurzaken die opmeting, ontwerp, offertes en productie als één geheel willen laten werken. Vertel ons over je zaak en we nemen contact op.",
  "contact.title": "Contacteer ons",
  "contact.name": "Naam",
  "contact.email": "E-mail",
  "contact.company": "Bedrijf (optioneel)",
  "contact.message": "Bericht",
  "contact.send": "Bericht versturen",
  "contact.sent": "Bedankt — je bericht is goed ontvangen.",
  "footer.rights": "Alle rechten voorbehouden.",
};

const fr: Dict = {
  "nav.features": "Fonctionnalités",
  "nav.pricing": "Tarifs",
  "nav.about": "À propos & contact",
  "nav.login": "Se connecter",
  "nav.signup": "Commencer",
  "nav.app": "Ouvrir l'app",
  "hero.eyebrow": "Pour les cuisinistes & architectes d'intérieur",
  "hero.title": "Du premier relevé à la dernière facture.",
  "hero.body":
    "KitchenFlow réunit relevé, conception, visualisation, chiffrage, vente, production et facturation dans un seul espace de travail pour toute votre équipe.",
  "hero.cta": "Créer votre espace",
  "hero.secondary": "Voir les fonctionnalités",
  "chain.title": "Une seule chaîne, sans rupture",
  "chain.measure": "Mesurer",
  "chain.design": "Concevoir",
  "chain.visualize": "Visualiser",
  "chain.price": "Chiffrer",
  "chain.sell": "Vendre",
  "chain.produce": "Produire",
  "chain.invoice": "Facturer",
  "value.1.t": "Des prix justifiables",
  "value.1.b": "Chaque devis découle de votre structure de coûts, de vos marges et de vos règles TVA — et il est figé dès son envoi.",
  "value.2.t": "Une seule source de vérité",
  "value.2.b": "Concepteurs, vendeurs et atelier travaillent sur le même projet : rien n'est ressaisi, rien ne se perd.",
  "value.3.t": "Pensé pour le Benelux",
  "value.3.b": "Euro, système métrique, TVA 21 % et 6 % rénovation, documents en français, néerlandais ou anglais — tout est réglable.",
  "cta.title": "Configurez votre entreprise en quelques minutes",
  "cta.body": "Créez un espace, invitez votre équipe et définissez vos paramètres régionaux.",
  "features.title": "Tout votre métier, dans un seul flux",
  "features.intro": "KitchenFlow suit la façon dont une cuisine est réellement vendue et fabriquée.",
  "f.measure": "Plans à partir d'un fichier DXF, d'un croquis ou d'un relevé sur place, avec murs, ouvertures et points techniques.",
  "f.design": "Placez des meubles issus de votre bibliothèque paramétrique, avec linéaires, plans de travail et contrôles.",
  "f.render": "3D en direct et rendus photoréalistes pour présenter les options au client.",
  "f.quote": "Devis calculés depuis votre structure de coûts, avec marges, remises, TVA et signature numérique.",
  "f.produce": "Listes de débit, optimisation des panneaux, exports machine et bons de commande après acceptation.",
  "f.invoice": "Factures d'acompte, intermédiaires et finales avec numérotation conforme et facturation électronique.",
  "features.roadmap": "KitchenFlow est déployé étape par étape. Les espaces, équipes et rôles sont disponibles aujourd'hui ; les modules ci-dessus suivront.",
  "pricing.title": "Des formules qui grandissent avec vous",
  "pricing.intro": "Trois formules, mensuelles ou annuelles. Les tarifs seront publiés ici prochainement — demandez une offre dès aujourd'hui.",
  "pricing.starter": "Starter",
  "pricing.starter.b": "Pour les concepteurs indépendants et petits showrooms.",
  "pricing.pro": "Professional",
  "pricing.pro.b": "Pour les entreprises avec une équipe de concepteurs et vendeurs.",
  "pricing.ent": "Enterprise",
  "pricing.ent.b": "Pour les groupes multi-showrooms avec production.",
  "pricing.ask": "Demander une offre",
  "about.title": "Conçu pour ceux qui fabriquent des cuisines",
  "about.body":
    "KitchenFlow est un logiciel pour les cuisinistes et entreprises d'intérieur qui veulent que relevé, conception, devis et production fonctionnent ensemble. Parlez-nous de votre entreprise, nous vous recontacterons.",
  "contact.title": "Nous contacter",
  "contact.name": "Nom",
  "contact.email": "E-mail",
  "contact.company": "Entreprise (facultatif)",
  "contact.message": "Message",
  "contact.send": "Envoyer",
  "contact.sent": "Merci — votre message a bien été reçu.",
  "footer.rights": "Tous droits réservés.",
};

const DICTS: Record<Locale, Dict> = { en, nl, fr };
export type TKey = keyof typeof en;
export const DEFAULT_LOCALE: Locale = "nl";

/** App text: the English source text is the key; Dutch comes from NL_APP, other languages show the source. */
let current: Locale = DEFAULT_LOCALE;
export const currentLocale = () => current;
export const setCurrentLocale = (l: Locale) => { current = l; };
export function tr(text: string | TemplateStringsArray, ...values: unknown[]): string {
  const key = typeof text === "string" ? text : text.reduce((out, part, i) => out + part + (i < values.length ? `{${i}}` : ""), "");
  const dict = current === "nl" ? NL_APP : current === "fr" ? FR_APP : null;
  const found = dict ? (dict[key] ?? key) : key;
  return values.length ? found.replace(/\{(\d+)\}/g, (_, i: string) => String(values[Number(i)] ?? "")) : found;
}

/** Translates a value only when it is text that the app itself wrote; anything else passes through. */
export function tx<T>(value: T): T {
  if (typeof value !== "string") return value;
  const dict = current === "nl" ? NL_APP : current === "fr" ? FR_APP : null;
  return (dict ? (dict[value] ?? value) : value) as T;
}

const Ctx = createContext<{ locale: Locale; setLocale: (l: Locale) => void; t: (k: TKey) => string }>({
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  t: (k) => DICTS[DEFAULT_LOCALE][k],
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE);
  current = locale;
  useEffect(() => {
    const saved = window.localStorage.getItem("kf.locale");
    if (saved === "en" || saved === "nl" || saved === "fr") setLocaleState(saved);
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const setLocale = (l: Locale) => {
    window.localStorage.setItem("kf.locale", l);
    setLocaleState(l);
  };
  return <Ctx.Provider value={{ locale, setLocale, t: (k) => DICTS[locale][k] }}><Fragment key={locale}>{children}</Fragment></Ctx.Provider>;
}

export const useI18n = () => useContext(Ctx);
