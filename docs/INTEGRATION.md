# Putting Lost & Found on the college website

There are three pieces, and most colleges use all three:

1. **Its own address**, such as `lostfound.yourcollege.edu`, linked from the college website's menu.
2. **A widget** on the college website's student page, showing the latest items handed in, with a search box.
3. **The college's look**: its name, colour and website link inside Lost & Found.

## 1. Give it its own address (recommended)

Ask the college IT team for a sub-domain, for example `lostfound.yourcollege.edu`, pointing at the
website (on Render: *campus-lf-web* > *Settings* > *Custom domains* > add the name, then give IT the
DNS record Render shows). Render issues the HTTPS certificate automatically.

Then add a menu link on the college website, for example under *Student services*:

```html
<a href="https://lostfound.yourcollege.edu">Lost &amp; Found</a>
```

After moving to the new address, update `WEB_ORIGIN` on the API service to it.

Why its own address rather than a page inside the college website: sign-in cookies, the camera
(for photos and the QR scanner) and security headers all work cleanly, and the college website's
software doesn't need any changes.

## 2. Show the widget on the college website

The widget lives at `/embed`. Paste this where it should appear (for example the student services
page or the campus security page):

```html
<iframe
  src="https://lostfound.yourcollege.edu/embed"
  title="Lost and found on campus"
  loading="lazy"
  style="width: 100%; max-width: 420px; height: 520px; border: 0; border-radius: 12px;"
></iframe>
```

It shows the latest items handed in, how many are waiting, a search box and two buttons
("I found something", "See all found items"). Everything opens the full site in a new tab, so the
college page stays where it is. The widget never shows hidden details, and ID card and wallet
photos stay hidden there too.

**Allow the college website to show it.** For security, no other website may show any page of
Lost & Found in a frame. Set `EMBED_ORIGINS` on the website service to the college website's address
(several are separated by spaces):

```
EMBED_ORIGINS=https://www.yourcollege.edu https://yourcollege.edu
```

Only `/embed` can be framed, and only by those addresses. Redeploy the website after changing it.

## 3. Match the college's look

Set these on the website service (on Render: *campus-lf-web* > *Environment*), then redeploy:

| Setting | Example | Where it shows |
|---|---|---|
| `NEXT_PUBLIC_COLLEGE_NAME` | the college's full name | Header line under "Lost & Found", footer, browser tab title |
| `NEXT_PUBLIC_COLLEGE_URL` | `https://www.yourcollege.edu` | "Back to the college website" link in the top strip and footer |
| `NEXT_PUBLIC_BRAND_COLOR` | `#1f4e8c` (in a .env file write it in quotes) | Buttons, links, selected tabs, the logo tile. Use the college's main colour; pick a darker shade if white text on it is hard to read |
| `NEXT_PUBLIC_HELP_EMAIL` | `lostfound@yourcollege.edu` | Footer contact |

Leave any of them empty to use the neutral defaults.

Use of the college's name, logo and colours on a live site should be approved by the college; the
site does not include a college logo for that reason. To add one, put it in `web/public/` and show
it in `web/src/components/AppShell.tsx` next to the Lost & Found mark.

## Checklist for the college IT team

- [ ] Sub-domain pointing at the website, with HTTPS
- [ ] Menu link from the college website
- [ ] `EMBED_ORIGINS` set to the college website's address, widget pasted on the chosen page
- [ ] `NEXT_PUBLIC_COLLEGE_NAME`, `NEXT_PUBLIC_COLLEGE_URL` and `NEXT_PUBLIC_BRAND_COLOR` set
- [ ] `ALLOWED_EMAIL_DOMAINS` on the API set to the college's email domains (see LAUNCH.md)
