# Cars Francistown design system

Hallmark **Grid** theme (Swiss style), adapted to the brand yellow. The source of truth is
`src/tokens.css` (tokens), `src/base.css` (base rules) and `src/styles.css` (component
classes, plus the Hallmark stamp and waivers at the top). Read those before changing the UI.

## Colour: three roles and the paper

| Role | Token | Use |
| --- | --- | --- |
| Paper | `--color-paper`, `-paper-2`, `-paper-3` | Page, wells (the contact panel, rentals band), skeletons |
| Ink | `--color-ink`, `-ink-2`, `--color-muted` | Type on paper, the primary button |
| Field (yellow #FFCC00) | `--color-field` = `--color-accent` | Hero field, Advertise band, stock tags, WhatsApp buttons, feature markers |
| Night | `--color-night`, `-night-ink`, `-night-muted` | The Services band; paper type, yellow marks |

- Yellow is never text on paper (1.5 : 1). Ink sits on yellow.
- Two fields never touch: paper sits between the night and yellow bands.
- No shadows, radius 0, no boxes. Sections part by space, a change of paper or a field. The only
  lines are hairlines between table rows (key details, service rows) and under inputs.
- Advert photos stay in full colour (buyers judge paint and condition), never duotone.

## Type

- **Radio Canada Big 700** for display: headlines, section heads, advert titles, prices, counts.
  Sentence case, tight tracking, never centred.
- **Radio Canada 400/500** for body, labels and nav, 17px base.
- Self-hosted Latin subsets in `public/fonts/` (18 KB + 25 KB). No Google Fonts at runtime.

## Components

- **Wordmark**: "Cars" (700) over "Francistown" (400) beside a yellow square two lines tall.
  Placeholder until the new logo arrives; it lives in `components/Wordmark.tsx`.
- **Stock tag** (`.stock`): a flat yellow tag, the only treatment a stock number gets.
- **Buttons**: `.btn` square blocks, 52px tall (44px `.btn-sm`). `.btn-ink` for Call and page
  actions, `.btn-yellow` for WhatsApp. Secondary actions are `.link` (underlined text).
- **Cards**: unboxed. Photo 4:3, stock tag, title, price at display size, specs, then dealer and
  date beside a yellow WhatsApp square.

## Pages

- **Home**: the headline crosses from paper onto the yellow field, and the field holds the live
  section index (counts at display size). Then latest cars, rentals (paper-2 band), services
  (night band, rows without photos), dealers as an index of names, Advertise (yellow band) and the footer.
- **Advert detail**: stock tag and Share, gallery, title, price, listed date, the dealer and
  numbers in a paper-2 well, key details as a hairline table, features as plain lists, description.
  A sticky Call/WhatsApp bar on mobile.

## Checks

`node ~/.claude/skills/hallmark/scripts/sloplint.mjs src/styles.css src/public-site --genre editorial --render --kept --url <preview url>`
must stay at 0 FAIL / 0 REFLEX. Waivers and dismissals are recorded in the stamp in `src/styles.css`.
