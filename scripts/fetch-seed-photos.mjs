// Downloads real, openly licensed photos for the sample adverts from
// Wikimedia Commons (CC0, public domain, CC BY, CC BY-SA only) into
// scripts/.seed-images/<key>/, with author and licence for every file in
// scripts/.seed-images/credits.json. The seed script uses them when present.
//
// Usage: node scripts/fetch-seed-photos.mjs
//
// These are development sample photos. Real adverts use the dealers' own
// photos. If sample data is ever shown publicly, credit each photo
// (see credits.json).
import fs from "node:fs";
import path from "node:path";

const OUT = "scripts/.seed-images";
const UA = "carsfrancistown-seed/1.0 (development sample data script)";
const ALLOWED = /^(cc0|public domain|pd|cc by(-sa)? [1-4]\.0|cc by(-sa)? 2\.5|cc by(-sa)? 2\.0)/i;
const SKIP = /\b(interior|engine|dashboard|cockpit|logo|badge|emblem|seats?|steering|boot|trunk|scale|toy|crash|wreck|accident|police|rally|racing|race|tuning|drift|lego|diecast|minicar|museum|sketch|drawing|map|nameplate|taillight|headlight|grille)\b/i;

// key -> Commons search. One folder per key; the seed maps adverts to keys.
const SUBJECTS = {
  "toyota-hilux": 'intitle:Toyota intitle:Hilux',
  "toyota-fortuner": 'intitle:Toyota intitle:Fortuner',
  "toyota-corolla": 'intitle:Toyota intitle:Corolla',
  "toyota-vitz": 'intitle:Toyota intitle:Vitz',
  "toyota-land-cruiser-79": 'intitle:"Land Cruiser" intitle:79',
  "toyota-aqua": 'intitle:Toyota intitle:Aqua',
  "toyota-quantum": 'intitle:Toyota intitle:Hiace',
  "nissan-navara": 'intitle:Nissan intitle:Navara',
  "nissan-np200": 'intitle:Nissan intitle:NP200',
  "nissan-x-trail": 'intitle:Nissan intitle:X-Trail',
  "ford-ranger": 'intitle:Ford intitle:Ranger intitle:Wildtrak',
  "ford-everest": 'intitle:Ford intitle:Everest',
  "volkswagen-polo": 'intitle:Volkswagen intitle:Polo',
  "volkswagen-polo-vivo": 'intitle:Volkswagen intitle:Polo intitle:Vivo',
  "volkswagen-amarok": 'intitle:Volkswagen intitle:Amarok',
  "isuzu-d-max": 'intitle:Isuzu intitle:D-Max',
  "mazda-cx-5": 'intitle:Mazda intitle:CX-5',
  "honda-fit": 'intitle:Honda intitle:Fit',
  "mercedes-benz-c-class": 'intitle:Mercedes-Benz intitle:C200',
  "service-mechanic": 'intitle:mechanic intitle:car intitle:repair',
  "service-towing": 'intitle:"tow truck"',
  "service-auto-electrician": 'intitle:car intitle:battery intitle:jump',
  "service-panel-beating": 'intitle:car intitle:paint intitle:booth',
  "parts-tyres": 'intitle:tyres intitle:shop',
  "parts-spares": 'intitle:"auto parts"',
  "parts-battery": 'intitle:"car battery"',
  "parts-engine": 'intitle:Toyota intitle:1KD-FTV intitle:engine',
};

// Subjects that are meant to show an engine, so the "engine" skip word does not apply.
const ENGINE_SUBJECTS = new Set(["parts-engine"]);

const PER_SUBJECT = 3;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(params, attempt = 0) {
  await sleep(1500);
  const url = "https://commons.wikimedia.org/w/api.php?" + new URLSearchParams({ format: "json", origin: "*", ...params });
  const r = await fetch(url, { headers: { "user-agent": UA } });
  if (r.status === 429 && attempt < 4) {
    await sleep(10000 * (attempt + 1));
    return api(params, attempt + 1);
  }
  if (!r.ok) throw new Error(`Commons API ${r.status}`);
  return r.json();
}

function stripHtml(s = "") {
  return s.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

async function candidates(query, key) {
  const data = await api({
    action: "query",
    generator: "search",
    gsrsearch: `${query} filetype:bitmap`,
    gsrnamespace: "6",
    gsrlimit: "40",
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata",
    iiurlwidth: "1600",
  });
  const pages = Object.values(data.query?.pages ?? {}).sort((a, b) => a.index - b.index);
  const out = [];
  for (const p of pages) {
    const ii = p.imageinfo?.[0];
    if (!ii) continue;
    const meta = ii.extmetadata ?? {};
    const license = stripHtml(meta.LicenseShortName?.value);
    if (ii.mime !== "image/jpeg") continue;
    if (ii.width < 1600 || ii.width < ii.height * 1.2) continue; // landscape, big enough
    if (!ALLOWED.test(license)) continue;
    const skipped = p.title.match(SKIP);
    if (skipped && !(ENGINE_SUBJECTS.has(key) && /^engine$/i.test(skipped[1]))) continue;
    out.push({
      title: p.title,
      url: ii.thumburl ?? ii.url,
      page: ii.descriptionurl,
      license,
      author: stripHtml(meta.Artist?.value) || "Unknown",
    });
  }
  return out;
}

async function download(url, file) {
  const r = await fetch(url, { headers: { "user-agent": UA } });
  if (!r.ok) throw new Error(`download ${r.status}`);
  const type = r.headers.get("content-type") ?? "";
  if (!type.startsWith("image/jpeg")) throw new Error(`unexpected type ${type}`);
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
}

const credits = fs.existsSync(path.join(OUT, "credits.json")) ? JSON.parse(fs.readFileSync(path.join(OUT, "credits.json"), "utf8")) : {};
fs.mkdirSync(OUT, { recursive: true });

for (const [key, query] of Object.entries(SUBJECTS)) {
  const dir = path.join(OUT, key);
  if (fs.existsSync(dir) && fs.readdirSync(dir).filter((f) => f.endsWith(".jpg")).length >= 1) {
    console.log(`${key}: already have photos, skipping`);
    continue;
  }
  try {
    const found = (await candidates(query, key)).slice(0, PER_SUBJECT);
    if (!found.length) {
      console.log(`${key}: nothing suitable found`);
      continue;
    }
    fs.mkdirSync(dir, { recursive: true });
    credits[key] = [];
    for (const [i, c] of found.entries()) {
      const file = path.join(dir, `${i + 1}.jpg`);
      await download(c.url, file);
      credits[key].push({ file: `${key}/${i + 1}.jpg`, title: c.title, author: c.author, license: c.license, source: c.page });
      await sleep(1500); // be polite to Wikimedia
    }
    console.log(`${key}: ${found.length} photo(s)`);
  } catch (err) {
    console.log(`${key}: failed (${err.message})`);
  }
}

fs.writeFileSync(path.join(OUT, "credits.json"), JSON.stringify(credits, null, 2));
console.log(`Credits written to ${OUT}/credits.json`);
