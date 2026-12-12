// Dealer form (brief 3.1). The advert form opens a short version of it in a
// modal ("+ New dealer": name, type and phones); the dealer screen shows all of it.
import { useId, useState, type FormEvent } from "react";
import { DEALER_TYPES, DEALER_TYPE_LABELS, type DealerType } from "../../shared/constants";
import { formatPhone } from "../../shared/phone";
import type { AdminDealer, DealerInput } from "../../shared/schemas/dealer";
import { api, ApiError } from "../api";
import { Field, inputProps } from "../ui";

type Values = {
  name: string;
  type: DealerType | "";
  phone_1: string;
  phone_1_call: boolean;
  phone_1_whatsapp: boolean;
  phone_2: string;
  phone_2_call: boolean;
  phone_2_whatsapp: boolean;
  location: string;
  address: string;
  about: string;
  internal_notes: string;
};

const fromDealer = (d?: AdminDealer | null): Values => ({
  name: d?.name ?? "",
  type: d?.type ?? "",
  phone_1: d ? formatPhone(d.phone_1) : "",
  phone_1_call: d ? d.phone_1_call === 1 : true,
  phone_1_whatsapp: d ? d.phone_1_whatsapp === 1 : true,
  phone_2: d?.phone_2 ? formatPhone(d.phone_2) : "",
  phone_2_call: d ? d.phone_2_call === 1 : true,
  phone_2_whatsapp: d ? d.phone_2_whatsapp === 1 : false,
  location: d?.location ?? "",
  address: d?.address ?? "",
  about: d?.about ?? "",
  internal_notes: d?.internal_notes ?? "",
});

export function DealerForm({
  dealer, compact = false, defaultType, onSaved, onCancel, submitLabel,
}: {
  dealer?: AdminDealer | null;
  compact?: boolean;
  defaultType?: DealerType;
  onSaved: (d: AdminDealer) => void;
  onCancel?: () => void;
  submitLabel?: string;
}) {
  const id = useId();
  const [v, setV] = useState<Values>(() => ({ ...fromDealer(dealer), type: dealer?.type ?? defaultType ?? "" }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Values>(k: K, val: Values[K]) => setV((x) => ({ ...x, [k]: val }));
  const f = (k: string) => `${id}-${k}`;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    e.stopPropagation(); // the modal sits inside the advert form
    setBusy(true);
    setErrors({});
    const body: DealerInput = { ...v, type: v.type as DealerType };
    try {
      const { item } = dealer
        ? await api<{ item: AdminDealer }>(`/dealers/${dealer.id}`, { method: "PUT", body })
        : await api<{ item: AdminDealer }>("/dealers", { method: "POST", body });
      onSaved(item);
    } catch (err) {
      const ae = err as ApiError;
      setErrors(ae.fields ?? { _: ae.message });
      const first = ae.fields && Object.keys(ae.fields)[0];
      if (first) document.getElementById(f(first))?.focus();
    } finally {
      setBusy(false);
    }
  };

  const phone = (n: 1 | 2) => {
    const k = `phone_${n}` as const;
    const call = `phone_${n}_call` as const;
    const wa = `phone_${n}_whatsapp` as const;
    return (
      <div>
        <Field id={f(k)} label={n === 1 ? "Phone" : "Second phone (optional)"} error={errors[k]}>
          <input {...inputProps(f(k), errors[k])} type="tel" inputMode="tel" autoComplete="off" placeholder="71 234 567" value={v[k]} onChange={(e) => set(k, e.target.value)} />
        </Field>
        <div className="-mt-1 flex gap-1.5">
          <label className="chip">
            <input id={f(call)} type="checkbox" checked={v[call]} onChange={(e) => set(call, e.target.checked)} />
            Call
          </label>
          <label className="chip">
            <input type="checkbox" checked={v[wa]} onChange={(e) => set(wa, e.target.checked)} />
            WhatsApp
          </label>
        </div>
        <p className="field-error">{errors[call]}</p>
      </div>
    );
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
      <Field id={f("name")} label="Business name" error={errors.name} className="sm:col-span-2">
        <input {...inputProps(f("name"), errors.name)} type="text" autoComplete="off" autoCapitalize="words" value={v.name} onChange={(e) => set("name", e.target.value)} autoFocus={compact} />
      </Field>
      <fieldset className="sm:col-span-2">
        <legend className="label mb-2">What they do</legend>
        <div className="flex flex-wrap gap-1.5">
          {DEALER_TYPES.map((t) => (
            <label key={t} className="chip">
              <input type="radio" name={f("type")} id={t === DEALER_TYPES[0] ? f("type") : undefined} checked={v.type === t} onChange={() => set("type", t)} />
              {DEALER_TYPE_LABELS[t]}
            </label>
          ))}
        </div>
        <p className="field-error">{errors.type}</p>
      </fieldset>
      {phone(1)}
      {phone(2)}
      {!compact && (
        <>
          <Field id={f("location")} label="Area" hint="For example Blue Jacket Street, or Gerald Estates" error={errors.location}>
            <input {...inputProps(f("location"), errors.location)} type="text" value={v.location} onChange={(e) => set("location", e.target.value)} />
          </Field>
          <Field id={f("address")} label="Address (optional)" error={errors.address}>
            <input {...inputProps(f("address"), errors.address)} type="text" value={v.address} onChange={(e) => set("address", e.target.value)} />
          </Field>
          <Field id={f("about")} label="About (shown on their page)" error={errors.about} className="sm:col-span-2">
            <textarea {...inputProps(f("about"), errors.about)} rows={3} value={v.about} onChange={(e) => set("about", e.target.value)} />
          </Field>
          <Field id={f("internal_notes")} label="Notes for staff (never shown on the site)" error={errors.internal_notes} className="sm:col-span-2">
            <textarea {...inputProps(f("internal_notes"), errors.internal_notes)} rows={3} value={v.internal_notes} onChange={(e) => set("internal_notes", e.target.value)} />
          </Field>
        </>
      )}
      {errors._ && (
        <p role="alert" className="text-error sm:col-span-2">
          {errors._}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-3 sm:col-span-2">
        <button type="submit" className="btn btn-ink" disabled={busy} aria-busy={busy}>
          {busy ? "Saving…" : (submitLabel ?? (dealer ? "Save changes" : "Add dealer"))}
        </button>
        {onCancel && (
          <button type="button" className="link flex h-11 items-center" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
