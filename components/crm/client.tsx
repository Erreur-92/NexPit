"use client";

import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { FormStatus } from "@/components/form-bits";
import { idle, type FormState } from "@/lib/actions/types";
import { importContacts } from "@/lib/crm/actions";

/**
 * Formulaire relié à une action serveur, avec retour d'erreur affiché.
 *
 * L'envoi passe par onSubmit plutôt que par l'attribut action : React 19 vide
 * un formulaire après chaque action, y compris en échec, ce qui ferait perdre
 * la saisie sur une simple faute de format.
 */
export function ActionForm({
  action,
  children,
  className,
  confirm,
  resetOnOk,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  children: ReactNode;
  className?: string;
  confirm?: string;
  resetOnOk?: boolean;
}) {
  const [state, dispatch, pending] = useActionState(action, idle);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (resetOnOk && state.status === "ok") ref.current?.reset();
  }, [state, resetOnOk]);

  return (
    <form
      ref={ref}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => dispatch(data));
      }}
    >
      <fieldset disabled={pending} className="contents">
        {children}
      </fieldset>
      {state.status !== "idle" && state.message ? (
        <div className="col-span-full">
          <FormStatus state={state} />
        </div>
      ) : null}
    </form>
  );
}

/** Rafraîchit la page à intervalle, onglet visible seulement. Sert le chat. */
export function LiveRefresh({ ms = 4000 }: { ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, ms);
    return () => clearInterval(t);
  }, [router, ms]);
  return null;
}

/** Le choix du fichier lance l'import : un seul clic, pas de second bouton. */
export function ImportButton() {
  const input = useRef<HTMLInputElement>(null);
  return (
    <ActionForm action={importContacts} className="max-w-xl">
      <input
        ref={input}
        type="file"
        name="file"
        accept=".csv,text/csv"
        hidden
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
      />
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => {
          input.current!.value = ""; // sinon, rechoisir le même fichier corrigé ne déclenche rien
          input.current!.click();
        }}
      >
        Importer un CSV
      </button>
    </ActionForm>
  );
}

export function PrintButton() {
  return (
    <button type="button" className="btn print:hidden" onClick={() => window.print()}>
      Imprimer / PDF
    </button>
  );
}

type LineInput = { label: string; qty: string; price: string };
const blank: LineInput = { label: "", qty: "1", price: "" };

/** Lignes de facture : ajout et retrait sans rechargement. */
export function InvoiceLines({ initial }: { initial: LineInput[] }) {
  const [lines, setLines] = useState(initial.length ? initial : [blank]);
  const set = (i: number, key: keyof LineInput, value: string) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [key]: value } : l)));

  return (
    <div className="col-span-full">
      <p className="label">Lignes (prix unitaires hors taxes, en euros)</p>
      {lines.map((l, i) => (
        <div key={i} className="mt-2 grid grid-cols-[1fr_1fr_auto] gap-2 sm:grid-cols-[1fr_6rem_9rem_auto]">
          <input
            name="line_label"
            aria-label={`Désignation, ligne ${i + 1}`}
            placeholder="Désignation"
            className="field col-span-3 sm:col-span-1"
            value={l.label}
            onChange={(e) => set(i, "label", e.target.value)}
          />
          <input
            name="line_qty"
            aria-label={`Quantité, ligne ${i + 1}`}
            inputMode="decimal"
            placeholder="Qté"
            className="field"
            value={l.qty}
            onChange={(e) => set(i, "qty", e.target.value)}
          />
          <input
            name="line_price"
            aria-label={`Prix unitaire HT, ligne ${i + 1}`}
            inputMode="decimal"
            placeholder="Prix HT"
            className="field"
            value={l.price}
            onChange={(e) => set(i, "price", e.target.value)}
          />
          <button
            type="button"
            className="btn btn-ghost px-4"
            aria-label={`Retirer la ligne ${i + 1}`}
            onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : [blank]))}
          >
            ×
          </button>
        </div>
      ))}
      <button type="button" className="btn btn-ghost mt-3" onClick={() => setLines((ls) => [...ls, blank])}>
        + Ajouter une ligne
      </button>
    </div>
  );
}
