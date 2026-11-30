import { notFound } from "next/navigation";
import { DeleteButton, PageHead, RecordForm } from "@/components/crm/ui";
import { get, list } from "@/lib/crm/db";
import type { CalEvent, Contact } from "@/lib/crm/model";
import { requireUser, team } from "@/lib/crm/session";

export const metadata = { title: "Événement" };

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const event = id === "nouveau" ? undefined : await get<CalEvent>("event", id);
  if (id !== "nouveau" && !event) notFound();
  const [contacts, members] = await Promise.all([list<Contact>("contact"), team()]);

  return (
    <>
      <PageHead title={event?.title ?? "Nouvel événement"} back="/agenda">
        {event ? <DeleteButton kind="event" id={event.id} what={`l'événement ${event.title}`} /> : null}
      </PageHead>
      <div className="max-w-3xl">
        <RecordForm kind="event" record={event} contacts={contacts} members={members} />
      </div>
    </>
  );
}
