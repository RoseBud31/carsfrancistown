// Managed lists (brief 3.4): brands, models, body types, service and parts categories,
// feature groups and features. Add, rename, reorder and hide. Nothing is
// deleted: a hidden item stays on old adverts but leaves the advert form.
import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { Check, Pencil, X } from "lucide-react";
import { api, ApiError } from "../api";
import { Field, inputProps } from "../ui";
import { MoveButtons, ScreenHead, move } from "./shared";

type Item = { id: number; name: string; slug: string; parent_id: number | null; sort_order: number; is_hidden: boolean; used: number };
type ListName = "brands" | "models" | "body_types" | "service_categories" | "part_categories" | "feature_groups" | "features";
type Lists = Record<ListName, Item[]>;

const TABS: { id: ListName; label: string; noun: string; usedLabel: (n: number) => string; ordered: boolean }[] = [
  { id: "brands", label: "Brands", noun: "brand", usedLabel: (n) => `${n} advert${n === 1 ? "" : "s"}`, ordered: true },
  { id: "models", label: "Models", noun: "model", usedLabel: (n) => `${n} advert${n === 1 ? "" : "s"}`, ordered: false },
  { id: "body_types", label: "Body types", noun: "body type", usedLabel: (n) => `${n} advert${n === 1 ? "" : "s"}`, ordered: true },
  { id: "service_categories", label: "Service categories", noun: "category", usedLabel: (n) => `${n} advert${n === 1 ? "" : "s"}`, ordered: true },
  { id: "part_categories", label: "Parts categories", noun: "category", usedLabel: (n) => `${n} advert${n === 1 ? "" : "s"}`, ordered: true },
  { id: "feature_groups", label: "Feature groups", noun: "group", usedLabel: (n) => `${n} feature${n === 1 ? "" : "s"}`, ordered: true },
  { id: "features", label: "Features", noun: "feature", usedLabel: (n) => `${n} advert${n === 1 ? "" : "s"}`, ordered: true },
];

export function ListsScreen() {
  const id = useId();
  const [lists, setLists] = useState<Lists | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<ListName>("brands");
  const [parent, setParent] = useState<number | null>(null);

  const load = () =>
    api<Lists>("/lists")
      .then((l) => {
        setLists(l);
        setError("");
      })
      .catch((e: ApiError) => setError(e.message));
  useEffect(() => {
    void load();
  }, []);

  const meta = TABS.find((t) => t.id === tab)!;
  const parentList = tab === "models" ? lists?.brands : tab === "features" ? lists?.feature_groups : undefined;
  const parentId = parentList ? (parent && parentList.some((p) => p.id === parent) ? parent : parentList[0]?.id ?? null) : null;
  const items = (lists?.[tab] ?? []).filter((i) => !parentList || i.parent_id === parentId);

  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await load();
      return true;
    } catch (e) {
      setError((e as ApiError).message);
      return false;
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <ScreenHead
        title="Lists"
        intro="The choices in the advert form and the site's filters. Renaming keeps every web address the same. Hide an item to take it out of the form; adverts that already use it keep it."
      />

      <div className="segments flex-wrap" role="group" aria-label="List">
        {TABS.map((t) => (
          <label key={t.id}>
            <input type="radio" name={`${id}-tab`} checked={tab === t.id} onChange={() => setTab(t.id)} />
            <span>{t.label}</span>
          </label>
        ))}
      </div>

      {parentList && (
        <Field id={`${id}-parent`} label={tab === "models" ? "Brand" : "Group"} className="max-w-[24rem]">
          <select {...inputProps(`${id}-parent`)} value={parentId ?? ""} onChange={(e) => setParent(Number(e.target.value))}>
            {parentList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.is_hidden ? " (hidden)" : ""}
              </option>
            ))}
          </select>
        </Field>
      )}

      {error && (
        <p role="alert" className="text-error">
          {error}
        </p>
      )}

      {lists && (
        <>
          <ol className="border-t border-rule">
            {items.map((item, i) => (
              <Row
                // Ids repeat across lists (a brand and a model can both be 5), so the tab is part of the key.
                key={`${tab}-${item.id}`}
                item={item}
                usedLabel={meta.usedLabel(item.used)}
                move={
                  meta.ordered ? (
                    <MoveButtons
                      i={i}
                      n={items.length}
                      label={item.name}
                      onMove={(a, b) => void act(() => api(`/lists/${tab}/order`, { method: "PUT", body: { ids: move(items, a, b).map((x) => x.id) } }))}
                    />
                  ) : null
                }
                onRename={(name) => act(() => api(`/lists/${tab}/${item.id}`, { method: "PATCH", body: { name } }))}
                onHide={(hidden) => void act(() => api(`/lists/${tab}/${item.id}`, { method: "PATCH", body: { hidden } }))}
              />
            ))}
            {!items.length && <li className="border-b border-rule py-4 text-muted">Nothing here yet.</li>}
          </ol>
          <AddItem
            key={`${tab}-${parentId}`}
            noun={meta.noun}
            onAdd={(name) => act(() => api(`/lists/${tab}`, { method: "POST", body: parentList ? { name, parent_id: parentId } : { name } }))}
          />
        </>
      )}
    </div>
  );
}

function Row({
  item, usedLabel, move, onRename, onHide,
}: {
  item: Item;
  usedLabel: string;
  move: ReactNode;
  onRename: (name: string) => Promise<boolean>;
  onHide: (hidden: boolean) => void;
}) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(item.name);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim() && name.trim() !== item.name && !(await onRename(name.trim()))) return;
    setEditing(false);
  };
  return (
    <li className="flex min-h-14 items-center gap-x-2 border-b border-rule py-1 sm:gap-x-3">
      {move}
      {editing ? (
        <form onSubmit={submit} className="flex min-w-0 flex-1 items-center gap-1">
          <label htmlFor={id} className="sr-only">
            New name for {item.name}
          </label>
          <input id={id} className="input min-w-0 flex-1" value={name} maxLength={60} autoFocus onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="grid size-11 place-items-center" aria-label="Save name">
            <Check className="size-4" strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            className="grid size-11 place-items-center"
            aria-label="Cancel"
            onClick={() => {
              setName(item.name);
              setEditing(false);
            }}
          >
            <X className="size-4" strokeWidth={1.75} aria-hidden />
          </button>
        </form>
      ) : (
        <>
          {/* Name over its count on a phone, side by side from sm up. */}
          <span className="min-w-0 flex-1 py-2 sm:flex sm:items-baseline sm:gap-3">
            <span className={`block break-words sm:flex-1 ${item.is_hidden ? "text-muted" : ""}`}>
              {item.name}
              {item.is_hidden && <span className="ml-2 text-sm">(hidden)</span>}
            </span>
            <span className="block text-sm text-muted tabular-nums">{usedLabel}</span>
          </span>
          <button type="button" className="grid size-11 shrink-0 place-items-center" aria-label={`Rename ${item.name}`} onClick={() => setEditing(true)}>
            <Pencil className="size-4" strokeWidth={1.75} aria-hidden />
          </button>
          <button type="button" className="btn btn-line btn-sm w-[4.5rem] shrink-0" onClick={() => onHide(!item.is_hidden)} aria-label={`${item.is_hidden ? "Show" : "Hide"} ${item.name}`}>
            {item.is_hidden ? "Show" : "Hide"}
          </button>
        </>
      )}
    </li>
  );
}

function AddItem({ noun, onAdd }: { noun: string; onAdd: (name: string) => Promise<boolean> }) {
  const id = useId();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    if (await onAdd(name.trim())) setName("");
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="flex max-w-[32rem] flex-wrap items-end gap-3">
      <Field id={id} label={`Add a ${noun}`} className="min-w-[12rem] flex-1">
        <input {...inputProps(id)} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      </Field>
      <button type="submit" className="btn btn-ink btn-sm mb-[calc(1lh+var(--space-2xs))]" disabled={busy || !name.trim()}>
        Add
      </button>
    </form>
  );
}
