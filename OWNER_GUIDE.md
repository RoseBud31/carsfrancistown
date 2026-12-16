# Owner guide: running carsfrancistown.com

You can do everything staff do (see the [Staff guide](STAFF_GUIDE.md)), plus run the website itself: who has access, how it looks, what it says and how the AI chat behaves. Nothing here needs a developer.

## Signing in

Go to the website address with `/admin` at the end (for example `carsfrancistown.com/admin`), type your email and then the 6-digit code that arrives. The first time your email signs in, you become the owner automatically.

## People: who can use the dashboard

![Users](docs/guide-images/owner-users.jpg)

Open **Users**.

- **Add person**: their email, name and role. They can sign in straight away with that email. No password is needed.
- **Staff** post and look after adverts and dealers. **Owners** can also change everything in this guide.
- **Deactivate** someone who leaves. They can't sign in any more, and their past changes stay in the history.
- You can see when each person last signed in.

There is always at least one owner, and you can't remove your own access by mistake.

## Site settings

![Site settings](docs/guide-images/owner-settings.jpg)

**Site settings** holds everything about the website. Changes show on the site from the next page load. Each screen has **Save** and **Reset to default**, and every change is recorded in the audit log.

### Look and words

- **Theme and branding**: colours, font, corners, your logo and the small site icon. The preview shows the change before you save. When a colour would make text hard to read, the screen warns you.
- **Site text**: every heading, button and message on the site, including the home page, the footer and the message pre-filled when a visitor taps WhatsApp. Leave a field empty to use the default.
- **Pages**: About, Advertise with us, Terms and Privacy. Edit them or add new ones.
- **Announcement bar**: a short notice across the top of every page, for example a holiday closure. Switch it off when it's done.

![Theme and branding](docs/guide-images/owner-theme.jpg)

### Details

- **Contact details**: your phone numbers, WhatsApp, email, address and opening hours. They appear on the Contact page and in the footer.
- **Social links**: Facebook, Instagram, TikTok and others. Only filled-in ones show.
- **SEO**: the site's description for Google, the picture shown when someone shares a link, the Google Search Console code and the Cloudflare Web Analytics token.

### How it works

- **Lists**: the brands, models, body types, service categories, parts categories and features staff choose from. Put the most-used first. **Parts categories** start with Engines and Spare parts; add more (for example Gearboxes or Tyres and rims) and each gets its own page on the site, such as carsfrancistown.com/parts?cat=gearboxes, and a tab on the Engines & parts page.
- **AI chat**: see below.
- **System**: how long adverts last (35 days), how long they stay in the expired bin (14 days), when an advert counts as "ending soon" (5 days), the most photos per advert (10), and whether staff can add brands and models.

## The AI chat

![AI chat settings](docs/guide-images/owner-chat.jpg)

A chat button on the website lets visitors ask questions like "Any Toyota bakkies under P150,000?". The assistant answers only from adverts that are live on the site and links to them. It never makes up adverts or prices, and it can't negotiate for a dealer. Conversations aren't saved.

In **Site settings, AI chat**:

- **AI service key**: the chat needs a key from an AI company, which bills you for its use. Choose **Groq** (cheapest) or **OpenAI**, create a key on their website (the screen links to the right page), paste it and tap **Check and save key**. The site checks the key with the company before saving it, stores it encrypted, and never shows it again: you'll see only its last 4 characters. Use **Replace key** if you create a new one, **Change model** to try a different AI model, and **Remove key** to stop the chat at once.
- **Show the chat on the site** switches the chat on or off. Off means the button disappears completely.
- **Assistant name** and **Welcome message**: what visitors see when they open the chat.
- **Most chat messages a day**: a daily limit that keeps the cost under control. When it's reached, the chat asks visitors to call or WhatsApp you instead, until midnight. Set it to 0 to stop the chat.
- **Extra instructions**: anything the assistant should always say or do, for example "We're open on Saturdays until 1pm".
- **Questions and answers**: common questions (how to advertise, prices for dealers, opening hours) and the answers you want given. The assistant answers them the way you wrote them.

The screen shows how many messages were sent today.

**Cost:** the chat uses an AI service (Groq) that charges per message, paid by you. With the default settings a message costs a small fraction of a US cent, so 300 messages a day is roughly a few US dollars a month. Watch **Reports, AI chat** for the first weeks and adjust the daily limit. The chat stays hidden until an AI service key has been added. Set a spending limit in your Groq or OpenAI account too, as a second safety net.

## Reports

![Reports](docs/guide-images/owner-reports.jpg)

**Reports** shows, for the last 3 months to 2 years:

- **Adverts by month**: posted, renewed, expired, and moved to the bin early.
- **By dealer**: each dealer's numbers and how many adverts they have live today. Handy before you invoice.
- **Most viewed adverts**: which adverts visitors open most. Each visit counts once.
- **Visitors by month**: how many people opened the site. Each browser counts once a day, so someone who comes back on three days counts three times. Nothing about who they are is stored.
- **AI chat**: messages per month, to keep an eye on the cost.

Every table has **Download CSV** for Excel or Google Sheets.

## Audit log

**Audit log** lists every change made in the dashboard: who did it and when. Entries are kept for 180 days.

## Backups and safety

- A deleted advert sits in the expired bin for 14 days before it's gone, so most mistakes can be undone there.
- Cloudflare keeps the database's history for 7 days and can put it back to any moment in that time.
- Your developer can also save a full copy of the database with one command (`npm run backup`). Ask for one each week and keep it in Google Drive.
- The website runs on Cloudflare's free plan. Costs only start if the site grows very large, and the photos have room for thousands of adverts.

## Before launch

The site is on a temporary preview address until the carsfrancistown.com domain is bought. The preview has demo dealers and adverts, and is hidden from Google. Before launch:

1. Your developer connects the domain and turns on Google indexing.
2. Delete the demo dealers in **Dealers**, choosing to delete their adverts too.
3. Upload your logo in **Theme and branding**, and fill in **Contact details**, **Social links** and the **Pages**.
4. Add your staff in **Users**.
5. Add your AI service key and questions and answers for the AI chat, then switch it on.
