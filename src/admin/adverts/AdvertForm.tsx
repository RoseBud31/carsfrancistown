// Post or edit an advert (brief 8.2). Built for a phone: photos first so they
// upload while the rest is filled in, then dealer, brand, model and price.
// Everything else is optional and folded away. The shared Zod schema checks
// the form here before it's sent, and again on the server.
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { ArrowLeft, Copy, ExternalLink, Plus } from "lucide-react";
import {
  CONDITIONS, DEALER_TYPE_LABELS, DRIVES, DRIVING_SIDES, FUELS, LISTING_TYPES, LISTING_TYPE_LABELS, SERVICE_HISTORIES, TRANSMISSIONS,
  type ListingType,
} from "../../shared/constants";
import { formatDate, formatDateTime } from "../../shared/format";
import { shownStatus } from "../../shared/lifecycle";
import { BinCountdown } from "./lifecycle-ui";
import { FeaturePanel } from "./FeaturePanel";
import type { DealerOption } from "../../shared/schemas/dealer";
import { listingInputSchema, vehicleTitle, type AdminListing, type Lookups } from "../../shared/schemas/listing";
import { listingHref } from "../../public-site/lib/listing";
import { ListingDetailView } from "../../public-site/pages/ListingDetailPage";
import { StockTag } from "../../public-site/components/Wordmark";
import { api, ApiError } from "../api";
import { usePhotos } from "../photos/usePhotos";
import { PhotoUploader } from "../photos/PhotoUploader";
import { DealerForm } from "../dealers/DealerForm";
import { Chips, Combobox, Field, Modal, inputProps } from "../ui";
import {
  DEALER_FOR, blankValues, fromListing, groupDigits, isAutoTitle, isVehicle, toBody, toPreview, type Values,
} from "./values";

const SESSION_DEALER = "cf:last-dealer";
const SESSION_BODY = "cf:last-body";
const TYPE_SHORT: Record<ListingType, string> = { vehicle_sale: "For sale", rental: "Rental", service: "Service", parts_offer: "Engines & parts" };

/** Loads what the form needs, then renders it. Keyed so "Post another" starts fresh. */
export function AdvertFormScreen() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const from = params.get("from");
  const [lookups, setLookups] = useState<Lookups | null>(null);
  const [dealers, setDealers] = useState<DealerOption[] | null>(null);
  const [listing, setListing] = useState<AdminListing | null | undefined>(id || from ? undefined : null);
  const [error, setError] = useState("");
  const [round, setRound] = useState(0);
  const navigate = useNavigate();

  useEffect(() => {
    Promise.all([api<Lookups>("/listings/lookups"), api<{ items: DealerOption[] }>("/dealers/options")])
      .then(([l, d]) => {
        setLookups(l);
        setDealers(d.items);
      })
      .catch((e: ApiError) => setError(e.message));
  }, []);

  useEffect(() => {
    const load = id ?? from;
    if (!load) return setListing(null);
    setListing(undefined);
    api<{ item: AdminListing }>(`/listings/${encodeURIComponent(load)}`)
      .then((r) => setListing(r.item))
      .catch((e: ApiError) => setError(e.message));
  }, [id, from]);

  if (error) return <p role="alert" className="text-error">{error}</p>;
  if (!lookups || !dealers || listing === undefined) return <p className="text-muted" aria-busy="true">Loading…</p>;

  return (
    <AdvertForm
      key={`${id ?? "new"}-${from ?? ""}-${round}`}
      lookups={lookups}
      setLookups={setLookups}
      dealers={dealers}
      setDealers={setDealers}
      existing={id ? listing : null}
      copyFrom={from ? listing : null}
      presetDealer={Number(params.get("dealer")) || null}
      onAnother={() => {
        navigate("/admin/adverts/new");
        setRound((r) => r + 1);
      }}
    />
  );
}

interface FormProps {
  lookups: Lookups;
  setLookups: (fn: (l: Lookups | null) => Lookups | null) => void;
  dealers: DealerOption[];
  setDealers: (fn: (d: DealerOption[] | null) => DealerOption[] | null) => void;
  existing: AdminListing | null;
  copyFrom: AdminListing | null;
  presetDealer: number | null;
  onAnother: () => void;
}

function AdvertForm({ lookups, setLookups, dealers, setDealers, existing, copyFrom, presetDealer, onAnother }: FormProps) {
  const uid = useId();
  const f = (k: string) => `${uid}-${k}`;
  const formRef = useRef<HTMLFormElement>(null);

  const [v, setV] = useState<Values>(() => {
    const src = existing ?? copyFrom;
    if (src) {
      const vals = fromListing(src);
      if (isAutoTitle(src)) vals.title = "";
      return vals;
    }
    const vals = blankValues();
    const lastDealer = Number(sessionStorage.getItem(SESSION_DEALER));
    const lastBody = Number(sessionStorage.getItem(SESSION_BODY));
    vals.dealer_id = presetDealer ?? (dealers.some((d) => d.id === lastDealer) ? lastDealer : null);
    if (lookups.body_types.some((b) => b.id === lastBody)) vals.body_type_id = lastBody;
    const dealer = dealers.find((d) => d.id === vals.dealer_id);
    if (presetDealer && dealer) vals.type = (Object.keys(DEALER_FOR) as ListingType[]).find((t) => DEALER_FOR[t] === dealer.type) ?? "vehicle_sale";
    return vals;
  });
  const photos = usePhotos(existing?.photos ?? []);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [queued, setQueued] = useState(false); // Publish pressed while photos were still uploading
  const [preview, setPreview] = useState(false);
  const [dealerModal, setDealerModal] = useState(false);
  const [saved, setSaved] = useState<AdminListing | null>(null);
  const [dirty, setDirty] = useState(false);
  const [note, setNote] = useState("");

  const set = <K extends keyof Values>(k: K, val: Values[K]) => {
    setV((x) => ({ ...x, [k]: val }));
    setDirty(true);
    if (errors[k]) setErrors(({ [k]: _, ...rest }) => rest);
  };

  const vehicle = isVehicle(v.type);
  const brand = lookups.brands.find((b) => b.id === v.brand_id);
  const model = brand?.models.find((m) => m.id === v.model_id);
  const autoTitle = vehicle ? vehicleTitle(brand?.name ?? (existing?.brand_name ?? null), model?.name ?? (existing?.model_name ?? null), Number(v.year) || null) : "";
  const dealer = dealers.find((d) => d.id === v.dealer_id);
  const max = lookups.max_photos;

  // Warn before closing the tab with unsaved work.
  useEffect(() => {
    if (!dirty || saved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, saved]);

  const dealerOptions = useMemo(() => {
    const want = DEALER_FOR[v.type];
    return [...dealers]
      .sort((a, b) => b.is_active - a.is_active || Number(b.type === want) - Number(a.type === want) || a.name.localeCompare(b.name))
      .map((d) => ({
        id: d.id,
        label: d.name,
        hint: d.is_active ? (d.location ?? DEALER_TYPE_LABELS[d.type]) : "Inactive",
        dim: !d.is_active,
      }));
  }, [dealers, v.type]);

  // ---- Submit --------------------------------------------------------------

  const focusError = (errs: Record<string, string>) => {
    const order = ["type", "photos", "dealer_id", "title", "brand_id", "model_id", "price", "price_per_day", "service_category_id"];
    const first = Object.keys(errs).sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))[0];
    const el = document.getElementById(f(first.split(".")[0])) ?? document.getElementById(f(first));
    if (el) {
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      if (el.matches("input, select, textarea, button")) el.focus({ preventScroll: true });
    }
  };

  const validate = () => {
    const body = toBody(v, photos.photos);
    const parsed = listingInputSchema.safeParse(body);
    if (parsed.success) return body;
    const errs: Record<string, string> = {};
    for (const i of parsed.error.issues) errs[i.path.join(".") || "_"] ??= i.message;
    // A vehicle title is optional (it's built from brand, model and year).
    setErrors(errs);
    focusError(errs);
    return null;
  };

  const save = async () => {
    setQueued(false);
    if (photos.failed) {
      setErrors({ photos: "Some photos didn't upload. Try them again or remove them." });
      focusError({ photos: "x" });
      return;
    }
    const body = validate();
    if (!body) return;
    setBusy(true);
    try {
      const { item } = existing
        ? await api<{ item: AdminListing }>(`/listings/${existing.id}`, { method: "PUT", body })
        : await api<{ item: AdminListing }>("/listings", { method: "POST", body });
      if (item.dealer_id) sessionStorage.setItem(SESSION_DEALER, String(item.dealer_id));
      if (item.body_type_id) sessionStorage.setItem(SESSION_BODY, String(item.body_type_id));
      setDirty(false);
      setPreview(false);
      if (existing) {
        photos.reset(item.photos);
        setNote(`Saved ${formatDateTime(item.updated_at)}`);
        setV(() => {
          const vals = fromListing(item);
          if (isAutoTitle(item)) vals.title = "";
          return vals;
        });
      } else {
        setSaved(item);
        window.scrollTo({ top: 0 });
      }
    } catch (err) {
      const ae = err as ApiError;
      const errs = ae.fields ?? { _: ae.message };
      setErrors(errs);
      if (ae.fields) focusError(errs);
    } finally {
      setBusy(false);
    }
  };

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (busy) return;
    if (photos.waiting > 0) {
      // Check the rest now; publish by itself once the photos are up.
      if (validateIgnoringPhotos()) setQueued(true);
      return;
    }
    void save();
  };

  const validateIgnoringPhotos = () => {
    const parsed = listingInputSchema.safeParse({ ...toBody(v, photos.photos), photos: [{ upload: crypto.randomUUID() }] });
    if (parsed.success) return true;
    const errs: Record<string, string> = {};
    for (const i of parsed.error.issues) errs[i.path.join(".") || "_"] ??= i.message;
    setErrors(errs);
    focusError(errs);
    return false;
  };

  useEffect(() => {
    if (queued && photos.waiting === 0) void save();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queued, photos.waiting]);

  // ---- Lists ---------------------------------------------------------------

  const addBrand = async (name: string) => {
    const { item } = await api<{ item: Lookups["brands"][number] }>("/listings/brands", { method: "POST", body: { name } });
    setLookups((l) => (l && !l.brands.some((b) => b.id === item.id) ? { ...l, brands: [...l.brands, item].sort((a, b) => a.name.localeCompare(b.name)) } : l));
    set("model_id", null);
    return item.id;
  };
  const addModel = async (name: string) => {
    if (!v.brand_id) return null;
    const brandId = v.brand_id;
    const { item } = await api<{ item: { id: number; name: string } }>(`/listings/brands/${brandId}/models`, { method: "POST", body: { name } });
    setLookups((l) =>
      l
        ? { ...l, brands: l.brands.map((b) => (b.id === brandId && !b.models.some((m) => m.id === item.id) ? { ...b, models: [...b.models, item].sort((a, c) => a.name.localeCompare(c.name)) } : b)) }
        : l,
    );
    return item.id;
  };

  // ---- Saved -----------------------------------------------------------------

  if (saved) return <Published item={saved} onAnother={onAnother} />;

  const featureCount = v.feature_ids.length;
  const moreCount = [v.engine_cc, v.colour, v.previous_owners, v.extra_notes].filter((x) => x.trim()).length +
    [v.drive, v.condition, v.service_history].filter(Boolean).length;
  const photoField = (
    <section aria-labelledby={f("photos-h")} id={f("photos")} tabIndex={-1} className="scroll-mt-20">
      <h2 id={f("photos-h")} className="label mb-2">
        Photos {vehicle ? "" : "(optional)"}
      </h2>
      <PhotoUploader
        photos={photos.photos}
        max={max}
        error={errors.photos}
        onAdd={(list) => {
          const skipped = photos.add(list, max);
          setDirty(true);
          setErrors(({ photos: _, ...rest }) => (skipped ? { ...rest, photos: `Only ${max} photos fit. ${skipped} ${skipped === 1 ? "was" : "were"} left out.` } : rest));
        }}
        onRemove={(k) => (photos.remove(k), setDirty(true))}
        onRetry={photos.retry}
        onMove={(k, to) => (photos.move(k, to), setDirty(true))}
      />
    </section>
  );

  return (
    <div>
      <Header existing={existing} copyFrom={copyFrom} />

      <form ref={formRef} onSubmit={submit} noValidate className="mt-8 flex max-w-[44rem] flex-col gap-8">
        <fieldset>
          <legend className="label mb-2">Kind of advert</legend>
          <div className="flex flex-wrap gap-1.5" id={f("type")}>
            {LISTING_TYPES.map((t) => (
              <label key={t} className="chip">
                <input type="radio" name={f("type-r")} checked={v.type === t} onChange={() => {
                    set("type", t);
                    // Service and parts categories are separate lists.
                    if (v.service_category_id) set("service_category_id", null);
                  }} />
                {TYPE_SHORT[t]}
              </label>
            ))}
          </div>
        </fieldset>

        {vehicle && photoField}

        <div>
          <Combobox
            id={f("dealer_id")}
            label="Dealer"
            options={dealerOptions}
            value={v.dealer_id}
            onChange={(id) => set("dealer_id", id)}
            error={errors.dealer_id}
            placeholder="Type a dealer's name"
          />
          <button type="button" className="link -mt-1 flex h-10 items-center gap-1.5 text-sm font-medium" onClick={() => setDealerModal(true)}>
            <Plus className="size-4" strokeWidth={1.75} aria-hidden />
            New dealer
          </button>
        </div>

        {vehicle ? (
          <>
            <div className="grid gap-x-6 sm:grid-cols-2">
              <Combobox
                id={f("brand_id")}
                label="Brand"
                options={lookups.brands.map((b) => ({ id: b.id, label: b.name }))}
                value={v.brand_id}
                onChange={(id) => {
                  setV((x) => ({ ...x, brand_id: id, model_id: id === x.brand_id ? x.model_id : null }));
                  setDirty(true);
                  setErrors(({ brand_id: _a, model_id: _b, ...rest }) => rest);
                }}
                onCreate={lookups.can_add_brands ? addBrand : undefined}
                createLabel="Add brand"
                error={errors.brand_id}
                placeholder="Toyota"
              />
              <Combobox
                id={f("model_id")}
                label="Model"
                options={(brand?.models ?? []).map((m) => ({ id: m.id, label: m.name }))}
                value={v.model_id}
                onChange={(id) => set("model_id", id)}
                onCreate={lookups.can_add_brands && v.brand_id ? addModel : undefined}
                createLabel="Add model"
                error={errors.model_id}
                placeholder={brand ? "Hilux" : "Choose the brand first"}
                disabled={!v.brand_id}
              />
            </div>
            {v.type === "vehicle_sale" ? (
              <MoneyField id={f("price")} label="Price" value={v.price} onChange={(x) => set("price", x)} error={errors.price} />
            ) : (
              <MoneyField id={f("price_per_day")} label="Price per day" value={v.price_per_day} onChange={(x) => set("price_per_day", x)} error={errors.price_per_day} />
            )}

            <section aria-label="Key details" className="flex flex-col gap-6">
              <div className="grid grid-cols-2 gap-x-6">
                <Field id={f("year")} label="Year" error={errors.year}>
                  <input {...inputProps(f("year"), errors.year)} type="text" inputMode="numeric" maxLength={4} placeholder="2019" value={v.year} onChange={(e) => set("year", e.target.value.replace(/\D/g, ""))} />
                </Field>
                <Field id={f("mileage_km")} label="Mileage (km)" error={errors.mileage_km}>
                  <input {...inputProps(f("mileage_km"), errors.mileage_km)} type="text" inputMode="numeric" placeholder="85,000" value={v.mileage_km} onChange={(e) => set("mileage_km", groupDigits(e.target.value))} />
                </Field>
              </div>
              <Chips legend="Transmission" options={TRANSMISSIONS} value={v.transmission} onChange={(x) => set("transmission", x)} />
              <Chips legend="Fuel" options={FUELS} value={v.fuel} onChange={(x) => set("fuel", x)} />
              <Chips
                legend="Body type"
                options={lookups.body_types.map((b) => ({ value: b.id, label: b.name }))}
                value={v.body_type_id}
                onChange={(x) => set("body_type_id", x)}
              />
              <Field id={f("variant")} label="Variant" hint="For example 2.8 GD-6 Raider double cab" error={errors.variant}>
                <input {...inputProps(f("variant"), errors.variant)} type="text" value={v.variant} onChange={(e) => set("variant", e.target.value)} />
              </Field>
            </section>

            <Fold title="More details" count={moreCount}>
              <div className="grid grid-cols-2 gap-x-6">
                <Field id={f("engine_cc")} label="Engine (cc)" error={errors.engine_cc}>
                  <input {...inputProps(f("engine_cc"), errors.engine_cc)} type="text" inputMode="numeric" placeholder="2755" value={v.engine_cc} onChange={(e) => set("engine_cc", e.target.value.replace(/\D/g, ""))} />
                </Field>
                <Field id={f("colour")} label="Colour" error={errors.colour}>
                  <input {...inputProps(f("colour"), errors.colour)} type="text" value={v.colour} onChange={(e) => set("colour", e.target.value)} />
                </Field>
              </div>
              <Chips legend="Drive" options={DRIVES} value={v.drive} onChange={(x) => set("drive", x)} />
              <Chips legend="Steering" options={DRIVING_SIDES} value={v.driving_side} onChange={(x) => set("driving_side", x)} />
              <Chips legend="Condition" options={CONDITIONS} value={v.condition} onChange={(x) => set("condition", x)} />
              <div className="grid grid-cols-2 gap-x-6">
                <Field id={f("previous_owners")} label="Previous owners" error={errors.previous_owners}>
                  <input {...inputProps(f("previous_owners"), errors.previous_owners)} type="text" inputMode="numeric" maxLength={2} value={v.previous_owners} onChange={(e) => set("previous_owners", e.target.value.replace(/\D/g, ""))} />
                </Field>
              </div>
              <Chips legend="Service history" options={SERVICE_HISTORIES} value={v.service_history} onChange={(x) => set("service_history", x)} />
              <Field id={f("extra_notes")} label="Extra notes" error={errors.extra_notes}>
                <textarea {...inputProps(f("extra_notes"), errors.extra_notes)} rows={3} value={v.extra_notes} onChange={(e) => set("extra_notes", e.target.value)} />
              </Field>
            </Fold>

            <Fold title="Features" count={featureCount} countLabel="selected">
              {lookups.feature_groups.map((g) => (
                <fieldset key={g.id}>
                  <legend className="label mb-2 text-muted">{g.name}</legend>
                  <div className="flex flex-wrap gap-1.5">
                    {g.features.map((ft) => (
                      <label key={ft.id} className="chip">
                        <input
                          type="checkbox"
                          checked={v.feature_ids.includes(ft.id)}
                          onChange={(e) => set("feature_ids", e.target.checked ? [...v.feature_ids, ft.id] : v.feature_ids.filter((x) => x !== ft.id))}
                        />
                        {ft.name}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
            </Fold>
          </>
        ) : (
          <>
            <Field id={f("title")} label="Title" error={errors.title} hint={v.type === "service" ? "For example 24-hour breakdown mechanic" : "For example Hilux and Land Cruiser spares"}>
              <input {...inputProps(f("title"), errors.title)} type="text" value={v.title} onChange={(e) => set("title", e.target.value)} />
            </Field>
            {v.type === "service" && (
              <>
                <div id={f("service_category_id")} tabIndex={-1}>
                  <Chips
                    legend="Kind of service"
                    options={lookups.service_categories.map((c) => ({ value: c.id, label: c.name }))}
                    value={v.service_category_id}
                    onChange={(x) => set("service_category_id", x)}
                    error={errors.service_category_id ?? ""}
                  />
                </div>
                <label className="chip w-fit">
                  <input type="checkbox" checked={v.available_24_7} onChange={(e) => set("available_24_7", e.target.checked)} />
                  Open 24/7
                </label>
                <Field id={f("area_served")} label="Area served" hint="For example Francistown and Tati Siding" error={errors.area_served}>
                  <input {...inputProps(f("area_served"), errors.area_served)} type="text" value={v.area_served} onChange={(e) => set("area_served", e.target.value)} />
                </Field>
              </>
            )}
            {v.type === "parts_offer" && (
              <div id={f("service_category_id")} tabIndex={-1}>
                <Chips
                  legend="Category"
                  options={lookups.part_categories.map((c) => ({ value: c.id, label: c.name }))}
                  value={v.service_category_id}
                  onChange={(x) => set("service_category_id", x)}
                  error={errors.service_category_id ?? ""}
                />
              </div>
            )}
            <MoneyField id={f("price")} label="Price (optional)" value={v.price} onChange={(x) => set("price", x)} error={errors.price} />
            {photoField}
          </>
        )}

        <Field id={f("description")} label="Description" error={errors.description}>
          <textarea {...inputProps(f("description"), errors.description)} rows={5} value={v.description} onChange={(e) => set("description", e.target.value)} />
        </Field>

        {vehicle && (
          <Field id={f("title")} label="Title" error={errors.title} hint={autoTitle ? `Leave blank to use “${autoTitle}”` : "Built from the brand, model and year"}>
            <input {...inputProps(f("title"), errors.title)} type="text" placeholder={autoTitle} value={v.title} onChange={(e) => set("title", e.target.value)} />
          </Field>
        )}

        <Fold title="Different numbers for this advert" count={v.use_contact ? 1 : 0} countLabel="" status={v.use_contact ? "On" : "Using the dealer’s"}>
          <label className="chip w-fit">
            <input type="checkbox" checked={v.use_contact} onChange={(e) => set("use_contact", e.target.checked)} />
            Use different numbers
          </label>
          {v.use_contact &&
            v.contacts.map((c, i) => (
              <div key={i}>
                <Field id={f(`contact_override.${i}.phone`)} label={i === 0 ? "Phone" : "Second phone"} error={errors[`contact_override.${i}.phone`]}>
                  <input
                    {...inputProps(f(`contact_override.${i}.phone`), errors[`contact_override.${i}.phone`])}
                    type="tel"
                    inputMode="tel"
                    placeholder="71 234 567"
                    value={c.phone}
                    onChange={(e) => set("contacts", v.contacts.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)))}
                  />
                </Field>
                <div className="-mt-1 flex gap-1.5">
                  {(["call", "whatsapp"] as const).map((k) => (
                    <label key={k} className="chip">
                      <input type="checkbox" checked={c[k]} onChange={(e) => set("contacts", v.contacts.map((x, j) => (j === i ? { ...x, [k]: e.target.checked } : x)))} />
                      {k === "call" ? "Call" : "WhatsApp"}
                    </label>
                  ))}
                </div>
                <p className="field-error">{errors[`contact_override.${i}.call`] ?? errors[`contact_override.${i}`]}</p>
              </div>
            ))}
          {v.use_contact && v.contacts.length < 2 && (
            <button type="button" className="link flex h-10 w-fit items-center gap-1.5 text-sm font-medium" onClick={() => set("contacts", [...v.contacts, { phone: "", call: true, whatsapp: false }])}>
              <Plus className="size-4" strokeWidth={1.75} aria-hidden />
              Add a second number
            </button>
          )}
        </Fold>

        {errors._ && (
          <p role="alert" className="text-error">
            {errors._}
          </p>
        )}

        <div className="sticky bottom-0 z-(--z-sticky) -mx-4 flex items-center gap-2 border-t border-rule bg-paper px-4 py-3 sm:mx-0 sm:px-0">
          <p className="mr-auto text-sm text-muted" aria-live="polite">
            {queued && photos.waiting
              ? `Publishing when ${photos.waiting} more photo${photos.waiting === 1 ? " is" : "s are"} up…`
              : photos.waiting
                ? `${photos.waiting} photo${photos.waiting === 1 ? "" : "s"} uploading`
                : note}
          </p>
          <button type="button" className="btn bg-paper-2 hover:bg-paper-3" onClick={() => setPreview(true)}>
            Preview
          </button>
          <button type="submit" className="btn btn-ink" disabled={busy || queued} aria-busy={busy || queued}>
            {busy ? "Saving…" : queued ? "Waiting…" : existing ? "Save changes" : "Publish"}
          </button>
        </div>
      </form>

      <Modal open={dealerModal} onClose={() => setDealerModal(false)} title="New dealer">
        <DealerForm
          compact
          defaultType={DEALER_FOR[v.type]}
          onCancel={() => setDealerModal(false)}
          onSaved={(d) => {
            setDealers((list) => [...(list ?? []), d]);
            set("dealer_id", d.id);
            setDealerModal(false);
          }}
        />
      </Modal>

      {preview && (
        <PreviewOverlay
          onClose={() => setPreview(false)}
          onPublish={() => submit()}
          busy={busy || queued}
          label={existing ? "Save changes" : "Publish"}
        >
          <ListingDetailView it={toPreview(v, photos.photos, lookups, dealer, existing, autoTitle)} preview />
        </PreviewOverlay>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function Header({ existing, copyFrom }: { existing: AdminListing | null; copyFrom: AdminListing | null }) {
  return (
    <div>
      <Link to="/admin/adverts" className="link inline-flex h-10 items-center gap-1.5 text-sm">
        <ArrowLeft className="size-4" strokeWidth={1.75} aria-hidden />
        Adverts
      </Link>
      {existing ? (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <StockTag stock={existing.stock_number} large />
            <StatusText status={existing.status} expiresAt={existing.expires_at} purgeAt={existing.purge_at} />
          </div>
          <h1 className="mt-3 text-display-s leading-none">Edit advert</h1>
          <p className="mt-3 text-sm text-muted">
            Posted by {existing.created_by_name ?? "someone no longer here"} {formatDateTime(existing.created_at)}
            {existing.updated_by_name && existing.updated_at !== existing.created_at && `. Last edited by ${existing.updated_by_name} ${formatDateTime(existing.updated_at)}`}
          </p>
          <div className="mt-3 flex flex-wrap gap-x-6">
            {existing.status === "active" && (
              <a href={listingHref(existing.type, existing.stock_number)} target="_blank" rel="noopener" className="link flex h-10 items-center gap-1.5 text-sm">
                <ExternalLink className="size-4" strokeWidth={1.75} aria-hidden />
                View on site
              </a>
            )}
            <Link to={`/admin/adverts/new?from=${existing.id}`} className="link flex h-10 items-center gap-1.5 text-sm">
              <Copy className="size-4" strokeWidth={1.75} aria-hidden />
              Duplicate
            </Link>
          </div>
          <FeaturePanel
            id={existing.id}
            live={shownStatus(existing.status, existing.expires_at, Date.now()) === "active"}
            featuredUntil={existing.featured_until}
          />
        </>
      ) : (
        <>
          <h1 className="mt-2 text-display-s leading-none">Post an advert</h1>
          {copyFrom && (
            <p className="mt-4 max-w-[52ch] bg-paper-2 px-4 py-3">
              Copied from {copyFrom.stock_number}. Everything is filled in except the photos.
            </p>
          )}
        </>
      )}
    </div>
  );
}

export function StatusText({ status, expiresAt, purgeAt = null }: { status: string; expiresAt: number; purgeAt?: number | null }) {
  if (shownStatus(status, expiresAt, Date.now()) === "active") {
    return <span className="text-sm font-medium">Live until {formatDate(expiresAt)}</span>;
  }
  return <BinCountdown row={{ id: 0, stock_number: "", title: "", status, expires_at: expiresAt, purge_at: purgeAt }} className="text-error" />;
}

function MoneyField({ id, label, value, onChange, error }: { id: string; label: string; value: string; onChange: (v: string) => void; error?: string }) {
  return (
    <Field id={id} label={label} error={error}>
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-0 -translate-y-1/2 font-medium" aria-hidden>
          P
        </span>
        <input
          {...inputProps(id, error)}
          className="input pl-5 text-lg font-medium tabular-nums"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="185,000"
          value={value}
          onChange={(e) => onChange(groupDigits(e.target.value))}
        />
      </div>
    </Field>
  );
}

function Fold({ title, count, countLabel = "", status, children }: { title: string; count: number; countLabel?: string; status?: string; children: ReactNode }) {
  return (
    <details className="fold">
      <summary>
        <span>
          {title}
          {status ? <span className="ml-2 text-sm font-normal text-muted">{status}</span> : count > 0 && <span className="ml-2 text-sm font-normal text-muted">({count}{countLabel ? ` ${countLabel}` : ""})</span>}
        </span>
        <Plus className="fold-icon size-5 shrink-0" strokeWidth={1.75} aria-hidden />
      </summary>
      <div className="flex flex-col gap-6 pt-2 pb-4">{children}</div>
    </details>
  );
}

function PreviewOverlay({ children, onClose, onPublish, busy, label }: { children: ReactNode; onClose: () => void; onPublish: () => void; busy: boolean; label: string }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", esc);
    };
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label="Preview" className="fixed inset-0 z-(--z-modal) overflow-y-auto bg-paper">
      <div className="sticky top-0 z-(--z-sticky-nav) flex items-center gap-2 bg-ink px-4 py-2 text-paper">
        <button type="button" onClick={onClose} className="link mr-auto flex h-11 items-center gap-1.5" autoFocus>
          <ArrowLeft className="size-4" strokeWidth={1.75} aria-hidden />
          Back to editing
        </button>
        <button type="button" onClick={onPublish} disabled={busy} className="btn btn-yellow btn-sm">
          {busy ? "Saving…" : label}
        </button>
      </div>
      <p className="wrap pt-3 text-sm text-muted">Preview. This is how the advert will look on the site.</p>
      {children}
    </div>
  );
}

function Published({ item, onAnother }: { item: AdminListing; onAnother: () => void }) {
  const href = listingHref(item.type, item.stock_number);
  return (
    <section className="max-w-[44rem]">
      <StockTag stock={item.stock_number} large />
      <h1 className="mt-4 text-display-s leading-none">Published</h1>
      <p className="lead mt-3">
        {item.title}, {LISTING_TYPE_LABELS[item.type].toLowerCase()}, is live on the site until {formatDateTime(item.expires_at).split(",")[0]}.
      </p>
      <div className="mt-8 flex flex-wrap gap-2">
        <button type="button" className="btn btn-ink" onClick={onAnother} autoFocus>
          <Plus className="size-[18px]" strokeWidth={1.75} aria-hidden />
          Post another
        </button>
        <a href={href} target="_blank" rel="noopener" className="btn bg-paper-2 hover:bg-paper-3">
          View on site
        </a>
      </div>
      <div className="mt-4 flex flex-wrap gap-x-6">
        <Link to={`/admin/adverts/new?from=${item.id}`} className="link flex h-11 items-center">
          Duplicate this advert
        </Link>
        <Link to={`/admin/adverts/${item.id}`} className="link flex h-11 items-center">
          Edit
        </Link>
        <Link to="/admin/adverts" className="link flex h-11 items-center">
          All adverts
        </Link>
      </div>
    </section>
  );
}
