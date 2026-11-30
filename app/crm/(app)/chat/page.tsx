import { ActionForm, LiveRefresh } from "@/components/crm/client";
import { PageHead } from "@/components/crm/ui";
import { postMessage } from "@/lib/crm/actions";
import { list } from "@/lib/crm/db";
import { fmtStamp, parisNow, type Message } from "@/lib/crm/model";
import { requireUser } from "@/lib/crm/session";

export const metadata = { title: "Chat" };

export default async function ChatPage() {
  const me = await requireUser();
  // Les plus récents d'abord : avec flex-col-reverse, ils s'affichent en bas
  // et la zone s'ouvre déjà défilée sur le dernier message, sans script.
  const messages = await list<Message>("message", 200);

  return (
    <>
      <PageHead title="Chat d'équipe" />
      <LiveRefresh />
      <div className="flex h-[calc(100vh-16rem)] min-h-80 flex-col-reverse gap-3 overflow-y-auto border border-rule p-4" aria-live="polite">
        {messages.map((m) => (
          <div key={m.id} className={`max-w-[80%] ${m.userId === me.id ? "self-end text-right" : "self-start"}`}>
            <p className="label">
              {m.author} · {fmtStamp(parisNow(new Date(m.createdAt)))}
            </p>
            <p className={`mt-1 whitespace-pre-wrap break-words px-3 py-2 text-left ${m.userId === me.id ? "bg-ink text-paper" : "bg-paper-sunk"}`}>{m.text}</p>
          </div>
        ))}
        {messages.length ? null : <p className="m-auto text-ink-3">Aucun message. Lancez la conversation.</p>}
      </div>
      <ActionForm action={postMessage} resetOnOk className="mt-3 flex gap-2">
        <input name="text" required maxLength={4000} autoComplete="off" placeholder="Écrire un message…" aria-label="Message" className="field" />
        <button className="btn">Envoyer</button>
      </ActionForm>
    </>
  );
}
