// Generates migrations/0002_seed_lists.sql (brands, models, body types,
// service categories, features, content pages).
// Usage: node scripts/gen-seed-lists.mjs migrations/0002_seed_lists.sql
// Only re-run this before the migration has been applied anywhere; after that,
// edit the lists from the dashboard instead.
import fs from "node:fs";

const slug = (s) =>
  s.toLowerCase().replace(/&/g, "and").replace(/\+/g, " plus").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";

const brands = {
  Toyota: ["Hilux", "Corolla", "Fortuner", "Land Cruiser", "Land Cruiser Prado", "RAV4", "Hiace", "Quantum", "Vitz", "Yaris", "Etios", "Avanza", "Camry", "Aqua", "Fielder", "Wish", "Rush", "Rumion", "Starlet", "Urban Cruiser", "Corolla Cross", "Auris", "Prius", "Noah", "Voxy", "Allion", "Premio", "Mark X", "Dyna"],
  Nissan: ["Navara", "NP200", "NP300", "Hardbody", "X-Trail", "Qashqai", "Patrol", "Almera", "Tiida", "Note", "March", "Micra", "Juke", "Caravan", "NV350", "Sentra", "Dualis", "Serena", "Murano"],
  Ford: ["Ranger", "Everest", "EcoSport", "Figo", "Fiesta", "Focus", "Kuga", "Territory", "Transit", "Mustang"],
  Volkswagen: ["Polo", "Polo Vivo", "Golf", "Amarok", "Tiguan", "T-Cross", "Touareg", "Jetta", "Passat", "Caddy", "Transporter", "Kombi"],
  Mazda: ["BT-50", "Mazda2", "Mazda3", "CX-3", "CX-5", "Demio", "Axela", "Atenza"],
  Isuzu: ["D-Max", "KB", "MU-X", "N-Series", "F-Series"],
  Mitsubishi: ["Triton", "Pajero", "Pajero Sport", "Outlander", "ASX", "Colt", "Lancer", "Delica"],
  Honda: ["Fit", "Jazz", "Civic", "CR-V", "HR-V", "Vezel", "Ballade", "Accord", "Brio", "Amaze"],
  Hyundai: ["i10", "i20", "Grand i10", "Accent", "Elantra", "Tucson", "Santa Fe", "Creta", "Venue", "H-1", "Staria"],
  Kia: ["Picanto", "Rio", "Sonet", "Seltos", "Sportage", "Sorento", "Pegas", "K2700"],
  "Mercedes-Benz": ["A-Class", "C-Class", "E-Class", "S-Class", "GLA", "GLC", "GLE", "ML", "Sprinter", "Vito", "Actros"],
  BMW: ["1 Series", "3 Series", "5 Series", "X1", "X3", "X5", "X6"],
  Audi: ["A3", "A4", "A5", "A6", "Q2", "Q3", "Q5", "Q7"],
  "Land Rover": ["Defender", "Discovery", "Discovery Sport", "Range Rover", "Range Rover Sport", "Range Rover Evoque", "Freelander"],
  Suzuki: ["Swift", "Dzire", "Baleno", "Ertiga", "Vitara Brezza", "Grand Vitara", "Jimny", "Celerio", "Alto", "S-Presso", "Super Carry"],
  Renault: ["Kwid", "Clio", "Sandero", "Duster", "Triber", "Kiger", "Koleos"],
  Chevrolet: ["Spark", "Aveo", "Cruze", "Captiva", "Utility", "Trailblazer"],
  Opel: ["Corsa", "Astra", "Mokka", "Grandland"],
  Peugeot: ["208", "2008", "3008", "Landtrek", "Partner"],
  Jeep: ["Wrangler", "Grand Cherokee", "Cherokee", "Compass", "Renegade"],
  Lexus: ["IS", "ES", "RX", "NX", "LX", "GX"],
  Subaru: ["Forester", "Outback", "Impreza", "XV", "Legacy"],
  Volvo: ["XC40", "XC60", "XC90", "S60", "FH"],
  Haval: ["H1", "H2", "H6", "Jolion"],
  GWM: ["Steed", "P-Series", "Cannon"],
  Chery: ["Tiggo 4 Pro", "Tiggo 7 Pro", "Tiggo 8 Pro"],
  Mahindra: ["Scorpio", "Pik Up", "XUV300", "XUV500", "Bolero"],
  Tata: ["Indica", "Bolt", "Super Ace", "Xenon"],
  Datsun: ["Go", "Go+"],
  Fiat: ["500", "Panda", "Uno", "Doblo", "Ducato"],
  Porsche: ["Cayenne", "Macan", "911", "Panamera"],
  Jaguar: ["XE", "XF", "F-Pace", "E-Pace"],
  Mini: ["Cooper", "Countryman"],
  Hino: ["300 Series", "500 Series", "700 Series"],
  "UD Trucks": ["Quester", "Croner", "Quon"],
  Scania: ["P-Series", "G-Series", "R-Series"],
  MAN: ["TGS", "TGX", "TGM"],
  Proton: ["Saga", "X50", "X70"],
  BAIC: ["X25", "B40", "Beijing X55"],
  JAC: ["T6", "T8", "S3"],
};

const bodies = ["Sedan", "Hatchback", "Station Wagon", "Coupe", "Convertible", "SUV", "Bakkie Single Cab", "Bakkie Extended Cab", "Bakkie Double Cab", "Panel Van", "Minibus", "MPV", "Truck", "Camper", "Limousine", "Classic / Collectible"];

const serviceCategories = [
  ["mechanic", "Mechanic (24/7 / on-call)"],
  ["towing", "Towing"],
  ["tyres", "Tyres"],
  ["panel-beating", "Panel beating"],
  ["auto-electrician", "Auto electrician"],
  ["other", "Other"],
];

const featureGroups = {
  Comfort: ["Air conditioning", "Climate control", "Cruise control", "Navigation (GPS)", "Central locking", "Electric windows", "Electric mirrors", "Power steering", "Keyless entry", "Remote start", "Adjustable steering", "Sunroof", "Leather seats", "Cloth seats"],
  Safety: ["Airbags", "ABS", "Traction control", "Alarm / immobiliser", "Fog lights", "Reverse camera", "Parking sensors"],
  Entertainment: ["Bluetooth", "USB / AUX", "Apple CarPlay / Android Auto", "Touchscreen", "AM/FM radio", "TV / DVD"],
  "Exterior & utility": ["Alloy wheels", "Tow bar / tow package", "Canopy", "Roof rack", "Running boards", "Spoiler", "Diff lock", "Bull bar"],
};

const pagesUpdatedAt = Date.UTC(2026, 11, 1);
const pages = [
  ["about", "About Cars Francistown", "Cars Francistown is the local marketplace for vehicles and motoring services in Francistown, Botswana.\n\nBrowse cars for sale, rentals, mechanics, towing, tyres and parts from local businesses, then contact them directly by phone or WhatsApp.", "About us", "Cars Francistown is the local marketplace for cars, rentals, motoring services and parts in Francistown, Botswana."],
  ["advertise", "Advertise with us", "Are you a car dealer, rental company, mechanic or parts seller in Francistown?\n\nList your vehicles and services on Cars Francistown and reach local buyers every day. Our team posts and manages your adverts for you.\n\nContact us to get started.", "Advertise with us", "Advertise your vehicles, rentals and motoring services to buyers in Francistown, Botswana."],
  ["terms", "Terms of use", "_Placeholder: the site owner will supply the final terms._\n\nCars Francistown publishes adverts on behalf of independent businesses. We do not sell vehicles ourselves. Always inspect a vehicle and its papers before paying.", "Terms of use", "Terms of use for carsfrancistown.com."],
  ["privacy", "Privacy policy", "_Placeholder: the site owner will supply the final privacy policy._\n\nVisitors do not need an account. We use privacy-friendly analytics and do not store chat conversations.", "Privacy policy", "Privacy policy for carsfrancistown.com."],
];

let sql = "-- Seed data for managed lists (the Owner can edit these from the dashboard).\n-- Generated by scripts/gen-seed-lists.mjs\n\n";

Object.entries(brands).forEach(([brand, models], i) => {
  sql += `INSERT INTO brands (slug, name, sort_order) VALUES (${q(slug(brand))}, ${q(brand)}, ${i + 1});\n`;
  sql +=
    "INSERT INTO models (brand_id, slug, name) VALUES\n  " +
    models.map((m) => `((SELECT id FROM brands WHERE slug = ${q(slug(brand))}), ${q(slug(m))}, ${q(m)})`).join(",\n  ") +
    ";\n";
});

sql += "\nINSERT INTO body_types (slug, name, sort_order) VALUES\n  " +
  bodies.map((b, i) => `(${q(slug(b))}, ${q(b)}, ${i + 1})`).join(",\n  ") + ";\n";

sql += "\nINSERT INTO service_categories (slug, name, sort_order) VALUES\n  " +
  serviceCategories.map(([s, n], i) => `(${q(s)}, ${q(n)}, ${i + 1})`).join(",\n  ") + ";\n";

Object.entries(featureGroups).forEach(([group, feats], i) => {
  sql += `\nINSERT INTO feature_groups (slug, name, sort_order) VALUES (${q(slug(group))}, ${q(group)}, ${i + 1});\n`;
  sql += "INSERT INTO features (key, group_id, name, sort_order) VALUES\n  " +
    feats.map((f, j) => `(${q(slug(f))}, (SELECT id FROM feature_groups WHERE slug = ${q(slug(group))}), ${q(f)}, ${j + 1})`).join(",\n  ") +
    ";\n";
});

sql += "\nINSERT INTO pages (slug, title, body, meta_title, meta_description, is_published, updated_at) VALUES\n  " +
  pages.map((p) => `(${p.map(q).join(", ")}, 1, ${pagesUpdatedAt})`).join(",\n  ") + ";\n";

fs.writeFileSync(process.argv[2] ?? "migrations/0002_seed_lists.sql", sql);
console.log("Wrote", process.argv[2] ?? "migrations/0002_seed_lists.sql");
