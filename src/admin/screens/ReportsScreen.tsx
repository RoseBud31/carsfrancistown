// Reports (brief 8.6). Staff see adverts posted, renewed and expired each
// month; the Owner also sees each dealer's numbers, the most viewed adverts
// and chat use. Each table downloads as CSV for a spreadsheet.
import { useEffect, useState, type ReactNode } from "react";
import { Download } from "lucide-react";
import { api, ApiError } from "../api";
import { Chips } from "../ui";
import { useMe } from "../AdminApp";
import { can } from "../../shared/permissions";

type MonthRow = { month: string; posted: number; renewed: number; expired: number; binned: number; visitors: number };
type Report = {
  months: MonthRow[];
  full: null | {
    dealers: { dealer: string; posted: number; renewed: number; expired: number; binned: number; live_now: number }[];
    top_viewed: { stock_number: string; title: string; dealer: string; status: string; views: number; all_time: number }[];
    chat: { month: string; messages: number }[];
  };
};

const PERIODS = [
  { value: 3, label: "3 months" },
  { value: 6, label: "6 months" },
  { value: 12, label: "12 months" },
  { value: 24, label: "2 years" },
] as const;

const monthFmt = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const monthName = (m: string) => monthFmt.format(new Date(`${m}-01T00:00:00Z`));
const n = (v: number) => v.toLocaleString("en-US");

function Section({ title, intro, csv, children }: { title: string; intro: string; csv: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl leading-none">{title}</h2>
          <p className="mt-2 max-w-[60ch] text-sm text-muted">{intro}</p>
        </div>
        <a href={csv} download className="btn btn-line btn-sm">
          <Download className="size-4" strokeWidth={1.75} aria-hidden />
          Download CSV
        </a>
      </div>
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}

function Table({ head, rows, foot }: { head: string[]; rows: ReactNode[][]; foot?: ReactNode[] }) {
  return (
    <table className="w-full min-w-[32rem] border-collapse text-left tabular-nums">
      <thead>
        <tr className="border-b border-rule text-sm text-muted">
          {head.map((h, i) => (
            <th key={h} scope="col" className={`py-2 pr-4 font-medium whitespace-nowrap ${i > 0 ? "text-right" : ""}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-b border-rule">
            {r.map((cell, j) => (
              <td key={j} className={`py-2.5 pr-4 ${j > 0 ? "text-right" : ""}`}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
      {foot && (
        <tfoot>
          <tr className="font-medium">
            {foot.map((cell, j) => (
              <td key={j} className={`py-2.5 pr-4 ${j > 0 ? "text-right" : ""}`}>
                {cell}
              </td>
            ))}
          </tr>
        </tfoot>
      )}
    </table>
  );
}

export function ReportsScreen() {
  const me = useMe();
  const [months, setMonths] = useState<number>(12);
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const isFull = can(me.role, "reports.full");

  useEffect(() => {
    setError("");
    api<Report>(`/reports?months=${months}`)
      .then(setData)
      .catch((e: ApiError) => setError(e.message));
  }, [months]);

  const csv = (kind: string) => `/api/admin/reports/csv?kind=${kind}&months=${months}`;
  const rows = data ? [...data.months].reverse() : [];
  const total = (k: keyof Omit<MonthRow, "month">) => n(rows.reduce((s, r) => s + r[k], 0));

  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-col gap-6">
        <div>
          <h1 className="text-display-s leading-none">Reports</h1>
          <p className="mt-4 max-w-[60ch] text-muted">
            What happened to adverts each month{isFull ? ", each dealer's numbers, the most viewed adverts and chat use" : ""}. Months are Botswana time.
          </p>
        </div>
        <Chips legend="Period" options={PERIODS} value={months as (typeof PERIODS)[number]["value"]} onChange={(v) => v && setMonths(v)} clearable={false} />
      </header>

      {error && (
        <p role="alert" className="text-error">
          {error}
        </p>
      )}
      {!data && !error && <p className="text-muted">Loading reports</p>}

      {data && (
        <>
          <Section title="Adverts by month" intro="Expired means it reached its end date. Moved to bin means staff took it down early." csv={csv("monthly")}>
            <Table
              head={["Month", "Posted", "Renewed", "Expired", "Moved to bin"]}
              rows={rows.map((r) => [monthName(r.month), n(r.posted), n(r.renewed), n(r.expired), n(r.binned)])}
              foot={["Total", total("posted"), total("renewed"), total("expired"), total("binned")]}
            />
          </Section>

          <Section
            title="Visitors by month"
            intro="Each browser that opens the site is counted once a day, so someone who comes back on three days counts three times. Nothing about the visitor is stored."
            csv={csv("visitors")}
          >
            <Table head={["Month", "Visitors"]} rows={rows.map((r) => [monthName(r.month), n(r.visitors)])} foot={["Total", total("visitors")]} />
          </Section>

          {data.full && (
            <>
              <Section title="By dealer" intro="Totals for the period, with how many of each dealer's adverts are live today." csv={csv("dealers")}>
                {data.full.dealers.length ? (
                  <Table
                    head={["Dealer", "Posted", "Renewed", "Expired", "Moved to bin", "Live now"]}
                    rows={data.full.dealers.map((d) => [d.dealer, n(d.posted), n(d.renewed), n(d.expired), n(d.binned), n(d.live_now)])}
                  />
                ) : (
                  <p>No advert activity in this period.</p>
                )}
              </Section>

              <Section title="Most viewed adverts" intro="Views of each advert's page, counted once per visit." csv={csv("views")}>
                {data.full.top_viewed.length ? (
                  <Table
                    head={["Advert", "Dealer", "Status", "Views", "All time"]}
                    rows={data.full.top_viewed.map((v) => [
                      <span key="a">
                        <span className="stock">{v.stock_number}</span> {v.title}
                      </span>,
                      v.dealer,
                      v.status,
                      n(v.views),
                      n(v.all_time),
                    ])}
                  />
                ) : (
                  <p>No views counted yet. They start adding up once the site is live.</p>
                )}
              </Section>

              <Section title="AI chat" intro="Messages visitors sent to the chat assistant. No conversations are stored." csv={csv("chat")}>
                <Table head={["Month", "Messages"]} rows={[...data.full.chat].reverse().map((c) => [monthName(c.month), n(c.messages)])} />
              </Section>
            </>
          )}
        </>
      )}
    </div>
  );
}
