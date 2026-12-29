import Link from "next/link";
import { ImportButton } from "@/components/crm/client";
import { Empty, FollowUpBadge, NewButton, PageHead } from "@/components/crm/ui";
import { list } from "@/lib/crm/db";
import { CONTACT_CATEGORIES, labelOf, type Contact } from "@/lib/crm/model";
import { crmPath, requireUser } from "@/lib/crm/session";

export const metadata = { title: "Contacts" };

export default async function ContactsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireUser();
  const { q = "" } = await searchParams;
  const needle = String(q).toLowerCase().trim();
  const contacts = (await list<Contact>("contact"))
    .filter((c) => !needle || [c.company, c.person, c.email, c.notes].join(" ").toLowerCase().includes(needle))
    .sort((a, b) => a.company.localeCompare(b.company, "fr"));

  return (
    <>
      <PageHead title="Contacts">
        <ImportButton />
        <NewButton href="/contacts/nouveau">Nouvelle fiche</NewButton>
      </PageHead>
      <form className="mb-6 max-w-md">
        <label htmlFor="q" className="label">Rechercher</label>
        <input id="q" name="q" type="search" defaultValue={needle} className="field mt-2" placeholder="Entreprise, nom, email…" />
      </form>
      {contacts.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[52rem] border-collapse text-left">
            <thead>
              <tr className="border-b border-ink">
                {["Entreprise", "Catégorie", "Suivi", "Interlocuteur", "Email", "Téléphone"].map((h) => (
                  <th key={h} className="label py-2 pr-4">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {contacts.map((c) => (
                <tr key={c.id} className="border-b border-rule">
                  <td className="py-2 pr-4">
                    <Link href={crmPath(`/contacts/${c.id}`)} className="link font-semibold">{c.company}</Link>
                  </td>
                  <td className="py-2 pr-4">{labelOf(CONTACT_CATEGORIES, c.category)}</td>
                  <td className="whitespace-nowrap py-2 pr-4"><FollowUpBadge contact={c} /></td>
                  <td className="py-2 pr-4">{c.person}{c.role ? <span className="text-ink-3"> · {c.role}</span> : null}</td>
                  <td className="py-2 pr-4">{c.email ? <a href={`mailto:${c.email}`} className="link">{c.email}</a> : null}</td>
                  <td className="whitespace-nowrap py-2 pr-4">{c.phone ? <a href={`tel:${c.phone}`} className="link">{c.phone}</a> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>{needle ? "Aucune fiche ne correspond." : "Aucune fiche pour l'instant."}</Empty>
      )}
    </>
  );
}
