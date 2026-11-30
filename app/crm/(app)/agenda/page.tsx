import Link from "next/link";
import { NewButton, PageHead } from "@/components/crm/ui";
import { list } from "@/lib/crm/db";
import { EVENT_TYPES, FORMATS, fmtDate, labelOf, mondayOf, parisNow, type CalEvent } from "@/lib/crm/model";
import { crmPath, requireUser, team } from "@/lib/crm/session";
import { query } from "@/lib/store";
import { addDaysIso } from "@/lib/time";

export const metadata = { title: "Agenda" };

const STRIPE: Record<string, string> = {
  reunion: "border-ink",
  client: "border-signal-deep",
  mission: "border-ok",
  absence: "border-danger",
  autre: "border-rule-strong",
};

type Item = { key: string; href?: string; start: string; end: string; title: string; sub: string; type: string };

export default async function AgendaPage({ searchParams }: { searchParams: Promise<{ semaine?: string; qui?: string }> }) {
  await requireUser();
  const { semaine, qui = "" } = await searchParams;
  const now = parisNow();
  const monday = mondayOf(typeof semaine === "string" && FORMATS.date!.test(semaine) ? semaine : now.slice(0, 10));
  const days = Array.from({ length: 7 }, (_, i) => addDaysIso(monday, i));

  const [events, members, bookings] = await Promise.all([
    list<CalEvent>("event"),
    team(),
    query((d) => d.bookings.filter((b) => b.status === "confirmed")),
  ]);
  const name = new Map(members.map((m) => [m.id, m.name]));

  // Sans participant, un événement concerne toute l'équipe : il apparaît dans chaque emploi du temps.
  const items: Item[] = [
    ...events
      .filter((e) => !qui || !e.attendees?.length || e.attendees.includes(qui))
      .map((e) => ({
        key: e.id,
        href: crmPath(`/agenda/${e.id}`),
        start: e.start,
        end: e.end,
        title: e.title,
        type: e.type,
        sub: e.attendees?.length ? e.attendees.map((a) => name.get(a)).filter(Boolean).join(", ") : "Toute l'équipe",
      })),
    ...bookings.map((b) => {
      const start = parisNow(new Date(b.startUtc));
      const end = parisNow(new Date(Date.parse(b.startUtc) + b.durationMin * 60_000));
      return { key: b.id, start, end, title: `RDV site : ${b.name}`, type: "client", sub: [b.company, b.subject, b.email].filter(Boolean).join(" · ") };
    }),
  ].sort((a, b) => a.start.localeCompare(b.start));

  const link = (week: string, who = qui) => crmPath(`/agenda?semaine=${week}${who ? `&qui=${who}` : ""}`);

  return (
    <>
      <PageHead title="Agenda">
        <NewButton href="/agenda/nouveau">Nouvel événement</NewButton>
      </PageHead>

      <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-center gap-3">
          <Link href={link(addDaysIso(monday, -7))} className="btn btn-ghost px-3" aria-label="Semaine précédente">←</Link>
          <Link href={link(now.slice(0, 10))} className="link label">Aujourd&apos;hui</Link>
          <Link href={link(addDaysIso(monday, 7))} className="btn btn-ghost px-3" aria-label="Semaine suivante">→</Link>
          <span className="font-semibold">
            {fmtDate(monday, { day: "numeric", month: "long" })} – {fmtDate(days[6], { day: "numeric", month: "long", year: "numeric" })}
          </span>
        </div>
        <nav className="flex flex-wrap gap-2" aria-label="Emploi du temps de">
          {[{ id: "", name: "Toute l'équipe" }, ...members].map((m) => (
            <Link key={m.id} href={link(monday, m.id)} className={`label border px-2 py-1 ${qui === m.id ? "border-ink bg-ink text-paper" : "border-rule-strong"}`}>
              {m.name}
            </Link>
          ))}
        </nav>
      </div>

      <div className="grid gap-px border border-rule bg-rule md:grid-cols-7">
        {days.map((d) => {
          const today = d === now.slice(0, 10);
          const dayItems = items.filter((e) => e.start.slice(0, 10) <= d && (e.end || e.start).slice(0, 10) >= d);
          return (
            <section key={d} className={`min-h-28 p-2 bg-paper ${today ? "shadow-[inset_0_3px_0_var(--signal)]" : ""}`}>
              <h2 className={`label mb-2 ${today ? "text-ink" : ""}`}>{fmtDate(d, { weekday: "short", day: "numeric", month: "short" })}</h2>
              <ul className="grid gap-2">
                {dayItems.map((e) => {
                  const body = (
                    <>
                      <span className="mono block text-[0.6875rem]">
                        {e.start.slice(0, 10) === d ? e.start.slice(11, 16) : "…"}–{(e.end || e.start).slice(0, 10) === d ? (e.end || e.start).slice(11, 16) : "…"}
                      </span>
                      <span className="block font-semibold leading-tight">{e.title}</span>
                      <span className="block text-[0.75rem] text-ink-3">{labelOf(EVENT_TYPES, e.type)} · {e.sub}</span>
                    </>
                  );
                  return (
                    <li key={e.key} className={`border-l-4 bg-paper-sunk p-2 text-[0.8125rem] ${STRIPE[e.type] ?? STRIPE.autre}`}>
                      {e.href ? <Link href={e.href} className="block hover:underline">{body}</Link> : body}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
