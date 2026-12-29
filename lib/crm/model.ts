import { legalIdentity, site } from "@/content/site";
import { resolve } from "@/content/types";
import { addDaysIso, pad, toWallClock } from "@/lib/time";
import type { Row } from "./db";

/**
 * Modèle de l'espace interne : fiches, champs de formulaire, dates et montants.
 * Pur, sans base : les pages et les actions s'y réfèrent, les tests aussi.
 */

/* --- Fiches ---------------------------------------------------------------- */

export type User = Row & {
  email: string;
  name: string;
  passwordHash: string;
  totpSecret: string;
  lastTotpStep?: number;
  failedLogins?: number;
  lockedUntil?: string;
};
export type Invite = Row & { email: string; name: string; totpSecret: string; expiresAt: string; invitedBy: string };
export type Session = Row & { userId: string; expiresAt: string };
export type Member = { id: string; name: string; email: string };

export type Contact = Row & Record<"company" | "category" | "person" | "role" | "email" | "phone" | "website" | "siret" | "vat" | "address" | "notes", string> & {
  /** Absents des fiches créées avant le suivi. */
  followUp?: string;
  followUpDate?: string;
};
export type Task = { id: string; title: string; done: boolean; assignee: string };
export type Project = Row &
  Record<"name" | "contactId" | "status" | "start" | "deadline" | "description", string> & {
    members: string[];
    tasks?: Task[];
  };
export type CalEvent = Row &
  Record<"title" | "type" | "start" | "end" | "contactId" | "location" | "notes", string> & { attendees: string[] };
export type Message = Row & { userId: string; author: string; text: string };

export type Line = { label: string; qty: number; unitCents: number };
export type Party = { name: string; address: string[]; siret: string; vat: string; extra: string[] };
export type Invoice = Row & {
  status: "brouillon" | "emise" | "payee";
  number?: string;
  issueDate?: string;
  paidAt?: string;
  contactId: string;
  period: string;
  dueDate: string;
  vatRate: number;
  lines: Line[];
  notes: string;
  /** Figés à l'émission : une facture émise ne bouge plus si la fiche change. */
  client?: Party;
  seller?: Party;
};

/** Avancement d'un projet : part des tâches cochées. */
export function progressOf(p: Project): number {
  const tasks = p.tasks ?? [];
  return tasks.length ? Math.round((tasks.filter((t) => t.done).length / tasks.length) * 100) : 0;
}

/* --- Formulaires génériques ------------------------------------------------ */

export type Field = {
  name: string;
  label: string;
  type?: "text" | "email" | "tel" | "url" | "textarea" | "date" | "datetime-local" | "select" | "contact" | "users";
  required?: boolean;
  options?: readonly (readonly [string, string])[];
};

export const CONTACT_CATEGORIES = [
  ["client", "Client"],
  ["prospect", "Prospect"],
  ["partenaire", "Partenaire"],
  ["fournisseur", "Fournisseur"],
] as const;

export const FOLLOW_UPS = [
  ["a_contacter", "À contacter"],
  ["contacte", "Contacté"],
  ["sans_suite", "Sans suite"],
] as const;

export const PROJECT_STATUSES = [
  ["en_cours", "En cours"],
  ["a_venir", "À venir"],
  ["en_pause", "En pause"],
  ["termine", "Terminé"],
] as const;

export const EVENT_TYPES = [
  ["reunion", "Réunion interne"],
  ["client", "Rendez-vous client"],
  ["mission", "Mission / travail"],
  ["absence", "Absence / congé"],
  ["autre", "Autre"],
] as const;

export const MODULES = {
  contact: {
    path: "/contacts",
    fields: [
      { name: "company", label: "Entreprise / organisation", required: true },
      { name: "category", label: "Catégorie", type: "select", required: true, options: CONTACT_CATEGORIES },
      { name: "followUp", label: "Suivi", type: "select", options: FOLLOW_UPS },
      { name: "followUpDate", label: "Relancer le", type: "date" },
      { name: "person", label: "Interlocuteur" },
      { name: "role", label: "Fonction" },
      { name: "email", label: "Email", type: "email" },
      { name: "phone", label: "Téléphone", type: "tel" },
      { name: "website", label: "Site web (https://…)", type: "url" },
      { name: "siret", label: "SIREN / SIRET" },
      { name: "vat", label: "N° TVA intracommunautaire" },
      { name: "address", label: "Adresse de facturation", type: "textarea" },
      { name: "notes", label: "Notes", type: "textarea" },
    ],
  },
  project: {
    path: "/projets",
    fields: [
      { name: "name", label: "Nom du projet", required: true },
      { name: "contactId", label: "Client", type: "contact" },
      { name: "status", label: "Statut", type: "select", required: true, options: PROJECT_STATUSES },
      { name: "start", label: "Début", type: "date" },
      { name: "deadline", label: "Échéance", type: "date" },
      { name: "members", label: "Équipe", type: "users" },
      { name: "description", label: "Description", type: "textarea" },
    ],
  },
  event: {
    path: "/agenda",
    fields: [
      { name: "title", label: "Titre", required: true },
      { name: "type", label: "Type", type: "select", required: true, options: EVENT_TYPES },
      { name: "start", label: "Début", type: "datetime-local", required: true },
      { name: "end", label: "Fin", type: "datetime-local", required: true },
      { name: "attendees", label: "Participants (aucun = toute l'équipe)", type: "users" },
      { name: "contactId", label: "Contact lié", type: "contact" },
      { name: "location", label: "Lieu / lien de visio" },
      { name: "notes", label: "Notes", type: "textarea" },
    ],
  },
} satisfies Record<string, { path: string; fields: readonly Field[] }>;

export type ModuleKind = keyof typeof MODULES;
export const isModuleKind = (k: string): k is ModuleKind => Object.hasOwn(MODULES, k);

export const FORMATS: Partial<Record<NonNullable<Field["type"]>, RegExp>> = {
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  url: /^https?:\/\/\S+$/,
  date: /^\d{4}-\d{2}-\d{2}$/,
  "datetime-local": /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/,
};

/** Nettoie et contrôle une valeur saisie ou importée. */
export function readField(f: Field, raw: string): { value: string; error?: string } {
  const value = raw.trim().slice(0, f.type === "textarea" ? 10_000 : 300);
  const format = f.type ? FORMATS[f.type] : undefined;
  if (f.required && !value) return { value, error: `${f.label} : obligatoire` };
  if (value && f.options && !f.options.some(([k]) => k === value)) return { value, error: `${f.label} : valeur invalide` };
  if (value && format && !format.test(value)) return { value, error: `${f.label} : format invalide` };
  return { value };
}

/** Libellé d'une valeur de liste, ou la valeur brute si elle est inconnue. */
export function labelOf(options: readonly (readonly [string, string])[], value: string): string {
  return options.find(([k]) => k === value)?.[1] ?? value;
}

/* --- Dates ----------------------------------------------------------------- */

// L'équipe est en France : les heures saisies sont des heures murales de Paris,
// stockées telles quelles (AAAA-MM-JJTHH:MM), ce qui les rend triables en texte.
export const PARIS = "Europe/Paris";

export function parisNow(d = new Date()): string {
  const w = toWallClock(d, PARIS);
  return `${w.year}-${pad(w.month)}-${pad(w.day)}T${pad(w.hour)}:${pad(w.minute)}`;
}

export const today = () => parisNow().slice(0, 10);

/** Lundi de la semaine qui contient `iso`. */
export function mondayOf(iso: string): string {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return addDaysIso(iso, -((day + 6) % 7));
}

export function fmtDate(iso: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }): string {
  if (!FORMATS.date!.test(iso.slice(0, 10))) return "—";
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", ...opts }).format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));
}

/** « 27 nov. 14:30 » à partir d'une heure murale. */
export const fmtStamp = (wall: string) => `${fmtDate(wall, { day: "numeric", month: "short" })} ${wall.slice(11, 16)}`;

/* --- Suivi des contacts ---------------------------------------------------- */

export type Tone = "plain" | "ink" | "signal" | "ok" | "danger" | "muted";

/** Pastille de suivi : une date de relance prime sur le statut, sauf « Sans suite ». */
export function followUpOf(c: Pick<Contact, "followUp" | "followUpDate">, day = today()): { label: string; tone: Tone } | null {
  if (c.followUp === "sans_suite") return { label: "Sans suite", tone: "muted" };
  if (c.followUpDate) {
    if (c.followUpDate === day) return { label: "Relancer aujourd'hui", tone: "signal" };
    const date = fmtDate(c.followUpDate);
    return c.followUpDate < day ? { label: `En retard : ${date}`, tone: "danger" } : { label: `Relancer le ${date}`, tone: "plain" };
  }
  if (!c.followUp) return null;
  return { label: labelOf(FOLLOW_UPS, c.followUp), tone: c.followUp === "contacte" ? "ok" : "ink" };
}

/* --- Import CSV ------------------------------------------------------------ */

/** En-têtes du modèle de fichier → champs de la fiche contact. */
const CSV_COLUMNS: Record<string, (typeof MODULES)["contact"]["fields"][number]["name"]> = {
  Entreprise: "company",
  Catégorie: "category",
  Interlocuteur: "person",
  Fonction: "role",
  Email: "email",
  Téléphone: "phone",
  "Site web": "website",
  "SIREN / SIRET": "siret",
  "N° TVA": "vat",
  "Adresse de facturation": "address",
  Notes: "notes",
};

/** Lignes et cellules d'un CSV, ou null si un guillemet n'est jamais refermé. */
function parseCsv(text: string): string[][] | null {
  // Excel en français enregistre ses CSV avec des points-virgules.
  const sep = text.split("\n", 1)[0].includes(";") ? ";" : ",";
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep || c === "\n") {
      rows[rows.length - 1].push(cell);
      cell = "";
      if (c === "\n") rows.push([]);
    } else if (c !== "\r") cell += c;
  }
  rows[rows.length - 1].push(cell);
  return quoted ? null : rows;
}

/** Fiches lues dans un CSV au format du modèle. Les numéros de ligne comptent l'en-tête. */
export function contactsFromCsv(text: string): { contacts: Record<string, string>[]; errors: string[] } {
  const rows = parseCsv(text);
  if (!rows) return { contacts: [], errors: ["Un guillemet n'est pas refermé dans le fichier"] };
  const headers = rows[0].map((h) => h.trim());
  const unknown = headers.filter((h) => h && !Object.hasOwn(CSV_COLUMNS, h));
  if (unknown.length || !headers.includes("Entreprise")) {
    const found = unknown.length ? `Colonnes non reconnues : ${unknown.join(", ").slice(0, 200)}` : "Colonne Entreprise absente";
    return { contacts: [], errors: [found, `Colonnes attendues : ${Object.keys(CSV_COLUMNS).join(", ")}`] };
  }

  const contacts: Record<string, string>[] = [];
  const errors: string[] = [];
  rows.slice(1).forEach((cells, i) => {
    if (!cells.some((c) => c.trim())) return;
    const line = `Ligne ${i + 2}`;
    if (cells.slice(headers.length).some((c) => c.trim())) {
      errors.push(`${line} : trop de colonnes, un texte contenant le séparateur doit être entre guillemets`);
      return;
    }
    const contact: Record<string, string> = {};
    for (const f of MODULES.contact.fields as readonly Field[]) {
      let raw = cells[headers.findIndex((h) => CSV_COLUMNS[h] === f.name)] ?? "";
      if (f.name === "category") {
        raw = CONTACT_CATEGORIES.find(([, label]) => label.toLowerCase() === raw.trim().toLowerCase())?.[0] ?? raw;
      }
      const { value, error } = readField(f, raw);
      if (error) errors.push(`${line}, ${error}`);
      contact[f.name] = value;
    }
    if (contact.category === "prospect") contact.followUp = "a_contacter";
    contacts.push(contact);
  });
  return { contacts, errors };
}

/* --- Factures -------------------------------------------------------------- */

export const VAT_RATES = [
  ["0", "0 % (TVA non applicable)"],
  ["20", "20 %"],
  ["10", "10 %"],
  ["5.5", "5,5 %"],
] as const;

export const INVOICE_STATUSES = [
  ["brouillon", "Brouillon"],
  ["emise", "Émise"],
  ["payee", "Payée"],
] as const;

/** Montants en centimes entiers : aucun flottant ne traîne dans un total. */
export function totals(lines: readonly Line[], vatRate: number) {
  const ht = lines.reduce((sum, l) => sum + Math.round(l.qty * l.unitCents), 0);
  const vat = Math.round((ht * vatRate) / 100);
  return { ht, vat, ttc: ht + vat };
}

/** « 1 234,50 » ou « 1234.5 » → 1234.5 ; vide ou illisible → NaN. */
export function parseAmount(raw: string): number {
  const s = raw.replace(/[\s €]/g, "").replace(",", ".");
  return s === "" ? NaN : Number(s);
}

const EUR = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
export const euros = (cents: number) => EUR.format(cents / 100);

/* --- Parties d'une facture ------------------------------------------------- */


export function sellerParty(): Party {
  return {
    name: resolve(legalIdentity.legalName) ?? site.name,
    address: [...(resolve(legalIdentity.address) ?? [])],
    siret: resolve(legalIdentity.siret) ?? "",
    vat: resolve(legalIdentity.vat) ?? "",
    extra: [site.email.contact, resolve(site.phone) ?? ""].filter(Boolean),
  };
}

export function clientParty(c: Contact): Party {
  return {
    name: c.company,
    address: c.address.split("\n").map((l) => l.trim()).filter(Boolean),
    siret: c.siret,
    vat: c.vat,
    extra: [c.person].filter(Boolean),
  };
}
