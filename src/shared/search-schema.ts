// Worker-side validation of public search filters, built from the same limits
// the list pages use (search.ts), so both sides accept exactly the same values.
import { z } from "zod";
import { DRIVES, FUELS, TRANSMISSIONS } from "./constants";
import { FEATURES_RE, LIMITS, SLUG_RE, SORTS, type Filters, type Sort } from "./search";

const slug = z.string().regex(SLUG_RE);
const int = ([min, max]: readonly [number, number]) => z.string().regex(/^\d{1,10}$/).transform(Number).pipe(z.number().int().min(min).max(max));
const values = <T extends readonly { value: string }[]>(opts: T) => opts.map((o) => o.value) as [T[number]["value"], ...T[number]["value"][]];

export const filtersSchema = z
  .object({
    q: z.string().trim().min(1).max(80),
    brand: slug,
    model: slug,
    body: slug,
    dealer: slug,
    cat: slug,
    area: z.string().trim().min(1).max(80),
    pmin: int(LIMITS.price),
    pmax: int(LIMITS.price),
    ymin: int(LIMITS.year),
    ymax: int(LIMITS.year),
    kmmin: int(LIMITS.km),
    kmmax: int(LIMITS.km),
    gear: z.enum(values(TRANSMISSIONS)),
    fuel: z.enum(values(FUELS)),
    drive: z.enum(values(DRIVES)),
    f: z.string().regex(FEATURES_RE),
    h24: z.literal("1"),
    sort: z.enum(Object.keys(SORTS) as [Sort, ...Sort[]]),
    page: int(LIMITS.page),
  })
  .partial() satisfies z.ZodType<Filters, Record<string, string>>;
