import Link from "next/link";
import { Badge, Empty, NewButton, PageHead } from "@/components/crm/ui";
import { list } from "@/lib/crm/db";
import { euros, fmtDate, INVOICE_STATUSES, labelOf, today, totals, type Contact, type Invoice } from "@/lib/crm/model";
import { crmPath, requireUser } from "@/lib/crm/session";

export const metadata = { title: "Factures" };

export default async function InvoicesPage() {
  await requireUser();
  const [invoices, contacts] = await Promise.all([list<Invoice>("invoice"), list<Contact>("contact")]);
  const company = new Map(contacts.map((c) => [c.id, c.company]));
  const now = today();
  // Brouillons d'abord, puis par numéro décroissant (comparaison binaire, pas de collation).
  const key = (i: Invoice) => i.number ?? "\uffff";
  const sorted = invoices.sort((a, b) => (key(a) > key(b) ? -1 : key(a) < key(b) ? 1 : 0));

  return (
    <>
      <PageHead title="Factures">
        <NewButton href="/factures/nouveau">Nouvelle facture</NewButton>
      </PageHead>
      {sorted.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] border-collapse text-left">
            <thead>
              <tr className="border-b border-ink">
                {["N°", "Client", "Émise le", "Échéance", "Total TTC", "Statut"].map((h) => (
                  <th key={h} className="label py-2 pr-4">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((i) => (
                <tr key={i.id} className="border-b border-rule">
                  <td className="py-2 pr-4">
                    <Link href={crmPath(`/factures/${i.id}`)} className="link mono">{i.number ?? "Brouillon"}</Link>
                  </td>
                  <td className="py-2 pr-4">{i.client?.name ?? company.get(i.contactId) ?? "—"}</td>
                  <td className="py-2 pr-4">{i.issueDate ? fmtDate(i.issueDate) : "—"}</td>
                  <td className="py-2 pr-4">{fmtDate(i.dueDate)}</td>
                  <td className="py-2 pr-4">{euros(totals(i.lines, i.vatRate).ttc)}</td>
                  <td className="py-2 pr-4">
                    {i.status === "emise" && i.dueDate < now ? (
                      <Badge tone="danger">En retard</Badge>
                    ) : (
                      <Badge tone={i.status === "payee" ? "ok" : i.status === "emise" ? "signal" : "plain"}>{labelOf(INVOICE_STATUSES, i.status)}</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>Aucune facture. Créez d&apos;abord la fiche du client dans Contacts.</Empty>
      )}
    </>
  );
}
