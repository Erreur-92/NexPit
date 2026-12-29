import { ActionForm } from "@/components/crm/client";
import { PageHead } from "@/components/crm/ui";
import { inviteMember, removeMember, revokeInvite } from "@/lib/crm/actions";
import { list } from "@/lib/crm/db";
import { fmtDate, type Invite } from "@/lib/crm/model";
import { isAdmin, requireUser, team } from "@/lib/crm/session";

export const metadata = { title: "Équipe" };

export default async function TeamPage() {
  const me = await requireUser();
  const [members, invites] = await Promise.all([team(), list<Invite>("invite")]);
  const now = new Date().toISOString();

  return (
    <>
      <PageHead title="Équipe" />
      <div className="grid gap-12 lg:grid-cols-2">
        <section>
          <h2 className="label text-ink">Comptes</h2>
          <ul className="mt-3 divide-y divide-rule border-y border-rule">
            {members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span>
                  <span className="font-semibold">{m.name}</span> <span className="text-ink-3">{m.email}</span>
                </span>
                {m.id === me.id ? (
                  <span className="label">Vous</span>
                ) : isAdmin(me) ? (
                  <ActionForm action={removeMember} confirm={`Retirer l'accès de ${m.name} ? Ses sessions ouvertes seront coupées.`}>
                    <input type="hidden" name="id" value={m.id} />
                    <button className="link text-[0.875rem] text-danger">Retirer l&apos;accès</button>
                  </ActionForm>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[0.875rem] text-ink-3">
            Téléphone perdu ou mot de passe oublié : retirez l&apos;accès de la personne, puis invitez-la de nouveau. Elle choisira un
            nouveau mot de passe et scannera un nouveau QR code.
          </p>

          {invites.length ? (
            <>
              <h2 className="label mt-10 text-ink">Invitations en attente</h2>
              <ul className="mt-3 divide-y divide-rule border-y border-rule">
                {invites.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <span>
                      {i.name} <span className="text-ink-3">{i.email}</span>{" "}
                      <span className="label">{i.expiresAt < now ? "expirée" : `jusqu'au ${fmtDate(i.expiresAt)}`}</span>
                    </span>
                    {isAdmin(me) ? (
                      <ActionForm action={revokeInvite}>
                        <input type="hidden" name="id" value={i.id} />
                        <button className="link text-[0.875rem]">Annuler</button>
                      </ActionForm>
                    ) : null}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>

        <section>
          <h2 className="label text-ink">Inviter un collègue</h2>
          <ActionForm action={inviteMember} className="mt-3 grid gap-5">
            <div>
              <label htmlFor="name" className="label">Nom</label>
              <input id="name" name="name" required maxLength={80} className="field mt-2" />
            </div>
            <div>
              <label htmlFor="email" className="label">Email</label>
              <input id="email" name="email" type="email" required className="field mt-2" />
            </div>
            <button className="btn justify-self-start">Envoyer l&apos;invitation</button>
          </ActionForm>
          <p className="mt-4 text-[0.875rem] text-ink-3">
            La personne reçoit un lien personnel valable 7 jours. Elle y choisit son mot de passe et active Google Authenticator.
          </p>
        </section>
      </div>
    </>
  );
}
