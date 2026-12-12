import { useEffect, useId, useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { site } from "../site";

/** Keyword or stock number search: an underlined field and an ink button. */
export function SearchBox({
  label, placeholder, initial = "", onSearch, className = "", visibleLabel = false,
}: {
  label: string;
  placeholder: string;
  initial?: string;
  onSearch: (q: string) => void;
  className?: string;
  visibleLabel?: boolean;
}) {
  const id = useId();
  const [q, setQ] = useState(initial);
  useEffect(() => setQ(initial), [initial]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSearch(q.trim());
  };
  return (
    <form role="search" onSubmit={submit} className={className}>
      <label htmlFor={id} className={visibleLabel ? "label mb-1 block" : "visually-hidden"}>
        {label}
      </label>
      <div className="flex items-end gap-3">
        <input
          id={id}
          name="q"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          maxLength={80}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={placeholder}
          className="h-[52px] min-w-0 flex-1 border-0 border-b border-muted bg-transparent px-0 text-lg placeholder:text-muted focus-visible:outline-offset-[-2px]"
        />
        <button type="submit" className="btn btn-ink shrink-0 px-5" aria-label={site.labels.search}>
          <Search className="size-5" strokeWidth={1.75} aria-hidden />
          <span className="hidden sm:inline">{site.labels.search}</span>
        </button>
      </div>
    </form>
  );
}
