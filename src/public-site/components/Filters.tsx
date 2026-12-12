// The filter form for a list page. The same form sits in the desktop sidebar
// and in the mobile bottom sheet; every change applies at once (to the URL).
import { useId, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { DRIVES, FUELS, TRANSMISSIONS, optionLabel, type ListingType } from "../../shared/constants";
import { formatMileage, formatPrice } from "../../shared/format";
import { featureList, type Facets, type FacetOption, type Filters } from "../../shared/search";
import { site } from "../site";

const L = site.labels;

const PRICE_STEPS: Record<ListingType, number[]> = {
  vehicle_sale: [10e3, 20e3, 30e3, 50e3, 75e3, 100e3, 150e3, 200e3, 250e3, 300e3, 400e3, 500e3, 750e3, 1e6, 1.5e6, 2e6],
  rental: [200, 300, 400, 500, 600, 800, 1000, 1500, 2000, 3000],
  service: [],
  parts_offer: [100, 250, 500, 1000, 2500, 5000, 10e3, 25e3],
};
const KM_STEPS = [10e3, 25e3, 50e3, 75e3, 100e3, 150e3, 200e3, 250e3, 300e3];

/** Steps that fall inside the data's range, plus one on each side so the extremes are reachable. */
function stepsIn(steps: number[], range: { min: number; max: number } | null): number[] {
  if (!range) return [];
  const lo = steps.findLastIndex((s) => s <= range.min);
  const hi = steps.findIndex((s) => s >= range.max);
  return steps.slice(Math.max(0, lo), hi === -1 ? steps.length : hi + 1);
}

/** Filters that narrow the results (not the search words, sort or page). */
export const NARROWING: (keyof Filters)[] = [
  "brand", "model", "body", "dealer", "cat", "area", "pmin", "pmax", "ymin", "ymax", "kmmin", "kmmax", "gear", "fuel", "drive", "f", "h24",
];
const MORE: (keyof Filters)[] = ["ymin", "ymax", "kmmin", "kmmax", "gear", "fuel", "drive", "f"];

export function countActive(f: Filters) {
  return NARROWING.reduce((n, k) => n + (k === "f" ? featureList(f).length : f[k] != null ? 1 : 0), 0);
}

const label = (opts: FacetOption[], v: string | undefined) => opts.find((o) => o.value === v)?.label ?? v ?? "";

/** Short labels for the active filters, each with the change that removes it. */
export function activeChips(type: ListingType, f: Filters, facets: Facets | null): { key: string; text: string; remove: Filters }[] {
  const price = (n: number) => (type === "rental" ? `${formatPrice(n)} / day` : formatPrice(n));
  const chips: { key: string; text: string; remove: Filters }[] = [];
  const fx = facets;
  if (f.brand) chips.push({ key: "brand", text: label(fx?.brands ?? [], f.brand), remove: { brand: undefined, model: undefined } });
  if (f.model && f.brand) chips.push({ key: "model", text: label(fx?.models[f.brand] ?? [], f.model), remove: { model: undefined } });
  if (f.body) chips.push({ key: "body", text: label(fx?.bodies ?? [], f.body), remove: { body: undefined } });
  if (f.cat) chips.push({ key: "cat", text: label(fx?.categories ?? [], f.cat), remove: { cat: undefined } });
  if (f.h24) chips.push({ key: "h24", text: L.available247, remove: { h24: undefined } });
  if (f.area) chips.push({ key: "area", text: f.area, remove: { area: undefined } });
  if (f.dealer) chips.push({ key: "dealer", text: label(fx?.dealers ?? [], f.dealer), remove: { dealer: undefined } });
  if (f.pmin != null) chips.push({ key: "pmin", text: `From ${price(f.pmin)}`, remove: { pmin: undefined } });
  if (f.pmax != null) chips.push({ key: "pmax", text: `Up to ${price(f.pmax)}`, remove: { pmax: undefined } });
  if (f.ymin != null) chips.push({ key: "ymin", text: `${f.ymin} or newer`, remove: { ymin: undefined } });
  if (f.ymax != null) chips.push({ key: "ymax", text: `${f.ymax} or older`, remove: { ymax: undefined } });
  if (f.kmmin != null) chips.push({ key: "kmmin", text: `From ${formatMileage(f.kmmin)}`, remove: { kmmin: undefined } });
  if (f.kmmax != null) chips.push({ key: "kmmax", text: `Up to ${formatMileage(f.kmmax)}`, remove: { kmmax: undefined } });
  if (f.gear) chips.push({ key: "gear", text: optionLabel(TRANSMISSIONS, f.gear), remove: { gear: undefined } });
  if (f.fuel) chips.push({ key: "fuel", text: optionLabel(FUELS, f.fuel), remove: { fuel: undefined } });
  if (f.drive) chips.push({ key: "drive", text: optionLabel(DRIVES, f.drive), remove: { drive: undefined } });
  const feats = featureList(f);
  for (const k of feats) {
    const rest = feats.filter((x) => x !== k).join(",");
    chips.push({ key: `f-${k}`, text: label(fx?.features ?? [], k), remove: { f: rest || undefined } });
  }
  return chips;
}

const DEALER_LABEL: Record<ListingType, string> = {
  vehicle_sale: "Dealer",
  rental: "Rental company",
  service: "Business",
  parts_offer: "Shop",
};

export function FilterForm({
  type, filters, facets, onChange, idPrefix,
}: {
  type: ListingType;
  filters: Filters;
  facets: Facets;
  onChange: (patch: Filters) => void;
  idPrefix: string;
}) {
  const f = filters;
  const fx = facets;
  const uid = useId();
  const id = (k: string) => `${idPrefix}${uid}${k}`;
  const prices = stepsIn(PRICE_STEPS[type], fx.price);
  const priceText = (n: number) => (type === "rental" ? `${formatPrice(n)} / day` : formatPrice(n));
  const years = fx.year ? Array.from({ length: fx.year.max - fx.year.min + 1 }, (_, i) => fx.year!.max - i) : [];
  const kms = stepsIn(KM_STEPS, fx.km);
  const models = f.brand ? (fx.models[f.brand] ?? []) : [];
  const feats = featureList(f);
  const moreOpen = MORE.some((k) => f[k] != null);
  const hasMore = years.length > 1 || kms.length > 1 || fx.gears.length > 0 || fx.fuels.length > 0 || fx.drives.length > 0 || fx.features.length > 0;
  const gearInMain = type === "rental";

  const main: ReactNode[] = [];
  if (fx.categories.length) {
    main.push(<Select key="cat" id={id("cat")} label="Category" value={f.cat} options={fx.categories} onChange={(v) => onChange({ cat: v })} />);
  }
  if (type === "service" && fx.h24 > 0) {
    main.push(
      <div key="h24">
        <button type="button" className="chip" aria-pressed={!!f.h24} onClick={() => onChange({ h24: f.h24 ? undefined : "1" })}>
          {L.available247}
        </button>
      </div>,
    );
  }
  if (fx.areas.length) {
    main.push(<Select key="area" id={id("area")} label="Area" value={f.area} options={fx.areas} onChange={(v) => onChange({ area: v })} />);
  }
  if (fx.brands.length) {
    main.push(
      <Select key="brand" id={id("brand")} label="Brand" value={f.brand} options={fx.brands} onChange={(v) => onChange({ brand: v, model: undefined })} />,
    );
  }
  if (models.length) {
    main.push(<Select key="model" id={id("model")} label="Model" value={f.model} options={models} onChange={(v) => onChange({ model: v })} />);
  }
  if (prices.length > 1) {
    main.push(
      <Range
        key="price"
        legend={type === "rental" ? "Price per day" : "Price"}
        idMin={id("pmin")}
        idMax={id("pmax")}
        steps={prices}
        min={f.pmin}
        max={f.pmax}
        format={priceText}
        onChange={(pmin, pmax) => onChange({ pmin, pmax })}
      />,
    );
  }
  if (fx.bodies.length) {
    main.push(<Select key="body" id={id("body")} label="Body type" value={f.body} options={fx.bodies} onChange={(v) => onChange({ body: v })} />);
  }
  if (gearInMain && fx.gears.length > 1) {
    main.push(<Segments key="gear" name={id("gear")} legend="Gearbox" value={f.gear} options={fx.gears} labels={TRANSMISSIONS} onChange={(v) => onChange({ gear: v as Filters["gear"] })} />);
  }
  if (fx.dealers.length > 1) {
    main.push(
      <Select key="dealer" id={id("dealer")} label={DEALER_LABEL[type]} value={f.dealer} options={fx.dealers} onChange={(v) => onChange({ dealer: v })} />,
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {main}
      {type === "vehicle_sale" && hasMore && (
        <details className="fold" open={moreOpen}>
          <summary>
            {L.moreFilters}
            <Plus className="fold-icon size-5" strokeWidth={1.75} aria-hidden />
          </summary>
          <div className="flex flex-col gap-6 pt-2 pb-2">
            {years.length > 1 && (
              <Range
                legend="Year"
                idMin={id("ymin")}
                idMax={id("ymax")}
                steps={[...years].reverse()}
                min={f.ymin}
                max={f.ymax}
                format={String}
                minLabel="From"
                maxLabel="To"
                onChange={(ymin, ymax) => onChange({ ymin, ymax })}
              />
            )}
            {kms.length > 1 && (
              <Range
                legend="Mileage"
                idMin={id("kmmin")}
                idMax={id("kmmax")}
                steps={kms}
                min={f.kmmin}
                max={f.kmmax}
                format={formatMileage}
                onChange={(kmmin, kmmax) => onChange({ kmmin, kmmax })}
              />
            )}
            {fx.gears.length > 0 && (
              <Segments name={id("gear")} legend="Gearbox" value={f.gear} options={fx.gears} labels={TRANSMISSIONS} onChange={(v) => onChange({ gear: v as Filters["gear"] })} />
            )}
            {fx.drives.length > 0 && (
              <Segments name={id("drive")} legend="Drive" value={f.drive} options={fx.drives} labels={DRIVES} onChange={(v) => onChange({ drive: v as Filters["drive"] })} />
            )}
            {fx.fuels.length > 0 && (
              <Select
                id={id("fuel")}
                label="Fuel"
                value={f.fuel}
                options={fx.fuels.map((o) => ({ ...o, label: optionLabel(FUELS, o.value) }))}
                onChange={(v) => onChange({ fuel: v as Filters["fuel"] })}
              />
            )}
            {fx.features.length > 0 && (
              <fieldset>
                <legend className="label mb-2">Features</legend>
                <div className="flex flex-wrap gap-2">
                  {fx.features.map((o) => {
                    const on = feats.includes(o.value);
                    return (
                      <button
                        key={o.value}
                        type="button"
                        className="chip"
                        aria-pressed={on}
                        onClick={() => {
                          const next = on ? feats.filter((x) => x !== o.value) : [...feats, o.value];
                          onChange({ f: next.length ? next.join(",") : undefined });
                        }}
                      >
                        {o.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}
          </div>
        </details>
      )}
    </div>
  );
}

function Select({
  id, label: text, value, options, onChange,
}: {
  id: string;
  label: string;
  value: string | undefined;
  options: FacetOption[];
  onChange: (v: string | undefined) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="label mb-1 block">
        {text}
      </label>
      <select id={id} className="input w-full" value={value ?? ""} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">{L.any}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label} ({o.count})
          </option>
        ))}
      </select>
    </div>
  );
}

function Range({
  legend, idMin, idMax, steps, min, max, format, onChange, minLabel = "Min", maxLabel = "Max",
}: {
  legend: string;
  idMin: string;
  idMax: string;
  steps: number[];
  min: number | undefined;
  max: number | undefined;
  format: (n: number) => string;
  onChange: (min: number | undefined, max: number | undefined) => void;
  minLabel?: string;
  maxLabel?: string;
}) {
  const num = (v: string) => (v === "" ? undefined : Number(v));
  // Keep a value that came from the URL even if it isn't one of the steps.
  const withValue = (v: number | undefined) => (v != null && !steps.includes(v) ? [...steps, v].sort((a, b) => a - b) : steps);
  return (
    <fieldset>
      <legend className="label mb-1">{legend}</legend>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={idMin} className="mb-1 block text-sm text-muted">
            {minLabel}
          </label>
          <select
            id={idMin}
            className="input w-full"
            value={min ?? ""}
            onChange={(e) => {
              const v = num(e.target.value);
              onChange(v, max != null && v != null && v > max ? undefined : max);
            }}
          >
            <option value="">{L.any}</option>
            {withValue(min).map((s) => (
              <option key={s} value={s}>
                {format(s)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={idMax} className="mb-1 block text-sm text-muted">
            {maxLabel}
          </label>
          <select
            id={idMax}
            className="input w-full"
            value={max ?? ""}
            onChange={(e) => {
              const v = num(e.target.value);
              onChange(min != null && v != null && v < min ? undefined : min, v);
            }}
          >
            <option value="">{L.any}</option>
            {withValue(max).map((s) => (
              <option key={s} value={s}>
                {format(s)}
              </option>
            ))}
          </select>
        </div>
      </div>
    </fieldset>
  );
}

function Segments({
  name, legend, value, options, labels, onChange,
}: {
  name: string;
  legend: string;
  value: string | undefined;
  options: FacetOption[];
  labels: readonly { value: string; label: string }[];
  onChange: (v: string | undefined) => void;
}) {
  const present = labels.filter((l) => options.some((o) => o.value === l.value));
  return (
    <fieldset>
      <legend className="label mb-2">{legend}</legend>
      <div className="segments flex-wrap">
        {[{ value: "", label: L.any }, ...present].map((o) => (
          <label key={o.value}>
            <input type="radio" name={name} value={o.value} checked={(value ?? "") === o.value} onChange={() => onChange(o.value || undefined)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
