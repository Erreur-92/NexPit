import Link from "next/link";
import { Badge, Empty, PageHead, Progress } from "@/components/crm/ui";
import { list } from "@/lib/crm/db";
import {
  euros,
  fmtStamp,
  parisNow,
  progressOf,
  totals,
  type CalEvent,
  type Invoice,
  type Message,
  type Project,
} from "@/lib/crm/model";
import { crmPath, requireUser } from "@/lib/crm/session";
import { addDaysIso } from "@/lib/time";
import { query } from "@/lib/store";

export const metadata = { title: "Tableau de bord" };

function Panel({ title, href, children }: { title: string; href: string; children: React.ReactNode }) {
  return (
    <section className="border border-rule p-5">
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="label text-ink">{title}</h2>
        <Link href={crmPath(href)} className="label link">Tout voir</Link>
      </div>
      {children}
    </section>
  );
}

export default async function Dashboard() {
  const me = await requireUser();
  const [events, projects, invoices, messages, bookings] = await Promise.all([
    list<CalEvent>("event"),
    list<Project>("project"),
    list<Invoice>("invoice"),
    list<Message>("message", 5),
    query((d) => d.bookings.filter((b) => b.status === "confirmed")),
  ]);

  const now = parisNow();
  const horizon = addDaysIso(now.slice(0, 10), 8);
  const upcoming = [
    ...events.map((e) => ({ id: e.id, start: e.start, end: e.end, title: e.title, mine: !e.attendees?.length || e.attendees.includes(me.id) })),
    ...bookings.map((b) => ({ id: "", start: parisNow(new Date(b.startUtc)), end: "", title: `RDV site : ${b.name}${b.company ? ` (${b.company})` : ""}`, mine: true })),
  ]
    .filter((e) => (e.end || e.start) >= now && e.start < horizon)
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, 8);

  const active = projects.filter((p) => p.status === "en_cours");
  const unpaid = invoices.filter((i) => i.status === "emise");
  const due = unpaid.reduce((s, i) => s + totals(i.lines, i.vatRate).ttc, 0);
  const late = unpaid.filter((i) => i.dueDate < now.slice(0, 10)).length;
  // En micro-entreprise, le chiffre d'affaires déclaré est celui encaissé.
  const cashed = (prefix: string) =>
    invoices
      .filter((i) => i.status === "payee" && i.paidAt?.startsWith(prefix))
      .reduce((s, i) => s + totals(i.lines, i.vatRate).ttc, 0);

  return (
    <>
      <PageHead title={`Bonjour ${me.name.split(" ")[0]}`} />
      <dl className="mb-8 grid grid-cols-2 gap-px border border-rule bg-rule lg:grid-cols-4">
        {[
          ["À encaisser", euros(due), late ? `${late} en retard` : `${unpaid.length} facture(s)`],
          ["Encaissé ce mois", euros(cashed(now.slice(0, 7))), ""],
          ["Encaissé cette année", euros(cashed(now.slice(0, 4))), ""],
          ["Projets en cours", String(active.length), ""],
        ].map(([k, v, sub]) => (
          <div key={k} className="bg-paper p-4">
            <dt className="label">{k}</dt>
            <dd className="mt-1 text-xl font-semibold">{v}</dd>
            {sub ? <dd className={`text-[0.875rem] ${late && k === "À encaisser" ? "text-danger" : "text-ink-3"}`}>{sub}</dd> : null}
          </div>
        ))}
      </dl>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Cette semaine" href="/agenda">
          {upcoming.length ? (
            <ul className="divide-y divide-rule">
              {upcoming.map((e, i) => (
                <li key={i} className="flex gap-4 py-2">
                  <span className="mono shrink-0 whitespace-nowrap">{fmtStamp(e.start)}</span>
                  {e.id ? <Link href={crmPath(`/agenda/${e.id}`)} className="link">{e.title}</Link> : <span>{e.title}</span>}
                  {e.mine ? null : <span className="text-ink-3">(équipe)</span>}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Rien de prévu dans les huit prochains jours.</Empty>
          )}
        </Panel>

        <Panel title="Projets en cours" href="/projets">
          {active.length ? (
            <ul className="grid gap-4">
              {active.slice(0, 6).map((p) => (
                <li key={p.id}>
                  <Link href={crmPath(`/projets/${p.id}`)} className="link">{p.name}</Link>
                  <Progress value={progressOf(p)} />
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Aucun projet en cours.</Empty>
          )}
        </Panel>

        <Panel title="Factures en attente" href="/factures">
          {unpaid.length ? (
            <ul className="divide-y divide-rule">
              {unpaid.slice(0, 6).map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-4 py-2">
                  <Link href={crmPath(`/factures/${i.id}`)} className="link">{i.number} · {i.client?.name}</Link>
                  <span className="flex items-center gap-2">
                    {i.dueDate < now.slice(0, 10) ? <Badge tone="danger">En retard</Badge> : null}
                    {euros(totals(i.lines, i.vatRate).ttc)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Tout est encaissé.</Empty>
          )}
        </Panel>

        <Panel title="Derniers messages" href="/chat">
          {messages.length ? (
            <ul className="divide-y divide-rule">
              {messages.map((m) => (
                <li key={m.id} className="py-2">
                  <span className="font-semibold">{m.author}</span>{" "}
                  <span className="text-ink-2">{m.text.length > 120 ? `${m.text.slice(0, 120)}…` : m.text}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Le chat est encore vide.</Empty>
          )}
        </Panel>
      </div>
    </>
  );
}
