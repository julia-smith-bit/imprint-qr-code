# Phone number formats on contact pages

Status: done for every country (except Russia, which the app doesn't serve). The code is in `src/lib/phone.ts`, built on **libphonenumber-js** (MIT), the JavaScript port of Google's libphonenumber data: lengths, real area codes and groupings for about 245 countries.

## The rules

- **Each contact page has a phone country** (`phoneCountry`, ISO 3166 code such as `US` or `IN`).
  - Numbers written without `+` are read in that country.
  - A number written with `+` is read by its own country code, whatever the page's country.
- **North American numbers** (+1: the US, Canada, the Caribbean) show the US way: `(567) 345-6789`.
  - With the country code: `+1 (567) 345-6789`.
  - A leading `1` counts as the country code (`1 567 345 6789`).
- **Every other number shows internationally:** `+44 20 7946 0018`, `+91 98765 43210`, `+39 06 1234 5678`.
  - A page is scanned anywhere, and the country code is what lets a visitor abroad call.
- **A number the data says can't exist is left exactly as written,** for example `067 345 6789`, `911` or words like "ext. 12".
- **Each number also keeps its E.164 form** (`tel`, e.g. `+919876543210`).
  - Call buttons (`tel:` links) and "Save contact" (the vCard `TEL`) use it, so they dial from any country.
  - It's always worked out from the number. A `tel` sent in by the studio or an agent is ignored, so nobody can point a call button at a different number than the one shown.

All of it happens in `sanitizeContact`, on every save (the studio or an agent) and every read (pages saved before keep working and show the new style). The studio's live preview uses the same rules, and the phone field formats when you leave it, never while you type.

## The India clash (fixed)

Before: `98765 43210` typed on any page looked like the North American number `(987) 654-3210`.

Now:
- **On a US page** it's left as written. 987 isn't a real North American area code, and the library knows the real ones.
- **On an Indian page,** or written as `+91 98765 43210`, it's an Indian mobile: `+91 98765 43210`, dialling `+919876543210`.
- **Changing a page's country in the studio:**
  - a number that was real in the old country keeps its meaning and gains its code (`(567) 345-6789` → `+1 (567) 345-6789`);
  - one that wasn't is read in the new country (`98765 43210`, US → India).

What's left: an Indian number that happens to be a real US number too (`91234 56789` reads as area code 912, Georgia) is still read as American on a page set to the US. Setting the page to India, or writing `+91`, settles it.

## The studio

"Phones & emails" has a **Country for local numbers** picker, listing every served country in English with its code ("India (+91)"):
- A new page starts with a guess from the browser's languages (`en-IN` → India, else the US).
- Saved pages keep their country.
- Russia isn't offered, and `RU` isn't accepted as a page's country (it falls back to the US).

## Size

The phone data (about 20 KB gzipped, plus the library's code) loads only with the studio. Public pages never download it.
- The public pages took four small helpers and a page-id check from `creations.ts`. Those now live in `src/lib/page-view.ts`, so `creations.ts` (and the phone library) stays out of the bundle visitors load.
- A public page's JavaScript went from about 226.1 KB to 223.7 KB gzipped.

## How countries write numbers (reference)

| Region | Code | National style | International style | Notes |
|---|---|---|---|---|
| US, Canada, Caribbean | +1 | (567) 345-6789 | +1 567 345 6789 | 3-3-4. Shown as (567) 345-6789 |
| United Kingdom | +44 | 020 7946 0018 · 07700 900123 | +44 20 7946 0018 | Trunk 0 |
| Germany | +49 | 030 12345678 | +49 30 12345678 | Trunk 0. Variable length |
| France | +33 | 01 23 45 67 89 | +33 1 23 45 67 89 | Pairs |
| Italy | +39 | 06 1234 5678 | +39 06 1234 5678 | The 0 stays after +39 |
| Spain | +34 | 912 34 56 78 | +34 912 34 56 78 | No trunk 0 |
| Netherlands | +31 | 020 123 4567 · 06 12345678 | +31 20 123 4567 | Trunk 0 |
| Australia | +61 | (02) 1234 5678 · 0412 345 678 | +61 412 345 678 | Trunk 0 |
| Japan | +81 | 03-1234-5678 | +81 3 1234 5678 | Hyphens at home |
| South Korea | +82 | 010-1234-5678 | +82 10-1234-5678 | Hyphens at home |
| China | +86 | 138 0013 8000 | +86 138 0013 8000 | Mobiles 3-4-4 |
| India | +91 | 98765 43210 | +91 98765 43210 | Mobiles 5-5 |
| Brazil | +55 | (11) 91234-5678 | +55 11 91234 5678 | Area code in parentheses |
| Mexico | +52 | 55 1234 5678 | +52 55 1234 5678 | 10 digits since 2019 |

## Possible next steps
- A country per number, instead of per page, for teams spread across countries. Today, numbers from another country are written with `+`.
- The libphonenumber-js "max" data, to tell mobiles from landlines and suggest the Mobile/Work label automatically. It's bigger (about 145 KB), studio only.
