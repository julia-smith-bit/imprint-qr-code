# Phone number formats on contact pages

Status: done for every country the app serves (244; Russia is excluded). The code is in `src/lib/phone.ts` and `src/components/studio/phone-field.tsx`, built on **libphonenumber-js** (MIT), the JavaScript port of Google's libphonenumber data: lengths, real area codes and groupings for every country.

## In the studio

- **Each phone number has its own country,** shown as a flag and dial code just before the field, for example 🇮🇳 `+91`.
  - Clicking it opens a searchable list: a popover with a mouse, a bottom sheet on phones and touch screens.
  - Search by name ("ind", "guinea"), country code ("IN") or dial code ("91", "+91"). Names starting with the search come first; letters scattered through a name ("indi" in "Iceland") don't match.
  - Flags are small SVGs from **country-flag-icons** (MIT, the same author as libphonenumber-js), copied into `public/flags/` with the emoji data by `scripts/static-assets.mjs`, which Vite runs whenever it starts (`vite dev`, `vite build`), so any build has them. Nothing loads from a third party, and only the flags in view load. Emoji flags weren't used: Windows doesn't draw them.
- **The number formats while it's typed,** the way its country writes numbers at home: `(567) 345-6789`, `020 7946 0018`, `98765 43210`, `090-1234-5678`.
  - The cursor stays beside the same digit as brackets, spaces and dashes appear.
  - Backspace on a bracket, space or dash removes the digit beyond it rather than getting stuck.
  - Letters are dropped; a `+` counts only at the start. A label pasted before the number ("Tel: +44 …") is ignored, keeping its `+`.
  - An extension ("x12", "ext. 12", "#12") stays in sight as ` x12`, never folded into the number's digits. Extensions can't be saved yet, and the field says what to remove.
- **Typing `+` and a code switches the flag** (`+44…` → the United Kingdom, `+91…` → India). North American numbers keep the US form after their code: `+1 (567) 345-6789`.
- **The placeholder** is that country's own example, the way people type it there: `(201) 555-0123`, `81234 56789`, `07400 123456`.
- **Picking another flag** reads the field's digits again in that country. A number written with `+` keeps its digits and drops the old code.
- **Once you leave the field,** a number that can't be saved says exactly why (`phoneProblem` in `src/lib/phone.ts`):
  - "Too short for a number in the United States." / "Too long for a number in India."
  - "Area code 955 isn't in use. Check the number, or pick another country." (the right length, but no such area code)
  - "That isn't a number in use in the United Kingdom. Check the number, or pick another country."
  - "There's no country with that code. Check the digits after the +."
  - "Numbers from Russia can't be added." (Russia isn't served; its numbers are never filed under Kazakhstan, which shares +7)
  - "Extensions can't be saved yet. Remove “x12” to save this number."
- **Saving refuses such a number with the same words,** in the studio and for agents writing pages: a number nobody can call never reaches a page. This settles the old India clash: `98765 43210` typed while the US was picked formats like `(987) 654-3210` while typing, but 987 isn't an area code in use, so the page can't be saved until the right flag is picked.
- **New area codes** reach the app through Dependabot's weekly `phone-data` update of libphonenumber-js (`.github/dependabot.yml`), so a real new number is rarely refused for long.
- **New numbers start** in the country of the numbers above them, or the creator's own country, guessed from the browser's languages (`en-IN` → India, else the US).
- **On phones,** a number's row puts its type and Remove on the first line and the flag and number on a full-width second line.

## On the page

- **North American numbers** (+1: the US, Canada, the Caribbean) show the US way: `(567) 345-6789`, or `+1 (567) 345-6789` when the `+1` was written.
- **Every other number shows internationally,** for example `+91 98765 43210` or `+44 7400 123456`. A page is scanned anywhere, and the country code is what lets a visitor abroad call.
- **Each number shows its country's flag** as a small badge on the corner of its phone icon, in list rows and bento tiles alike. Numbers from different countries are told apart at a glance.
  - Hovering the flag shows the country's name, and screen readers hear it after the number ("+91 98765 43210, India").
  - The badge is `FlagBadge` in `src/components/country-flag.tsx`, shared with the studio's picker. It uses only the browser's own `Intl` for names, so public pages still load none of the phone library (about 0.4 KB more on a public page).
- **Older pages' numbers that can't be read** (saved before these checks) are shown as written, without a flag or a dialable form.
- **Each number keeps its E.164 form** (`tel`, `+919876543210`), which call buttons and "Save contact" use, so they dial from any country.
  - The server always works out `tel` and the number's country from the number. A `tel` sent in is ignored, and a `+44` number filed under India is stored as the UK's.

All of it runs in `sanitizeContact` on every save (the studio or an agent). On read, a number saved with its dialable form and country is shown exactly as saved, without parsing it again; only older pages' numbers (no dialable form yet) are worked out on read, as US numbers unless they carry a code. The single page-wide country pages briefly stored is still read.

Country names (the flag's hover title and what screen readers hear) come from the platform's `Intl` data, which a server and a browser may word differently ("Türkiye" / "Turkey"). Either is right, so those few spots allow the difference instead of warning about it on hydration.

## Size

The phone data, the search list and the country picker load only with the studio. A public page's JavaScript is unchanged (about 223.8 KB gzipped) and loads no flags.

## Every country

How a mobile number is typed in its field (with its flag picked) and how the page shows it, generated from the data the app uses. Regenerate after updating libphonenumber-js:

```bash
node --experimental-strip-types scripts/phone-formats-table.mjs
```

Patterns worth knowing:
- **Trunk prefix:** many countries start numbers with `0` at home (UK `07400…`, France `06…`, Japan `090…`) and drop it after the code. Italy keeps it (`+39 06…`). The field accepts either way where the country allows it.
- **Separators:** spaces in most of Europe, Africa and Asia; hyphens in Japan and Korea; parentheses around the area code in the Americas.
- **Grouping varies inside a country** (city vs mobile, long vs short area codes). That's why the formats come from the data rather than hand-written rules.

| Country | Code | Dial | Typed in the field | Shown on the page |
|---|---|---|---|---|
| Afghanistan | AF | +93 | 070 123 4567 | +93 70 123 4567 |
| Åland Islands | AX | +358 | 041 2345678 | +358 41 2345678 |
| Albania | AL | +355 | 067 212 3456 | +355 67 212 3456 |
| Algeria | DZ | +213 | 0551 23 45 67 | +213 551 23 45 67 |
| American Samoa | AS | +1 | (684) 733-1234 | (684) 733-1234 |
| Andorra | AD | +376 | 312 345 | +376 312 345 |
| Angola | AO | +244 | 923 123 456 | +244 923 123 456 |
| Anguilla | AI | +1 | (264) 235-1234 | (264) 235-1234 |
| Antigua & Barbuda | AG | +1 | (268) 464-1234 | (268) 464-1234 |
| Argentina | AR | +54 | 011 15-2345-6789 | +54 9 11 2345 6789 |
| Armenia | AM | +374 | 077 123456 | +374 77 123456 |
| Aruba | AW | +297 | 560 1234 | +297 560 1234 |
| Ascension Island | AC | +247 | 40123 | +247 40123 |
| Australia | AU | +61 | 0412 345 678 | +61 412 345 678 |
| Austria | AT | +43 | 0664 123456 | +43 664 123456 |
| Azerbaijan | AZ | +994 | 040 123 45 67 | +994 40 123 45 67 |
| Bahamas | BS | +1 | (242) 359-1234 | (242) 359-1234 |
| Bahrain | BH | +973 | 3600 1234 | +973 3600 1234 |
| Bangladesh | BD | +880 | 01812-345678 | +880 1812 345678 |
| Barbados | BB | +1 | (246) 250-1234 | (246) 250-1234 |
| Belarus | BY | +375 | 8 029 491-19-11 | +375 29 491 19 11 |
| Belgium | BE | +32 | 0450 00 12 34 | +32 450 00 12 34 |
| Belize | BZ | +501 | 622-1234 | +501 622 1234 |
| Benin | BJ | +229 | 01 95 12 34 56 | +229 01 95 12 34 56 |
| Bermuda | BM | +1 | (441) 370-1234 | (441) 370-1234 |
| Bhutan | BT | +975 | 17 12 34 56 | +975 17 12 34 56 |
| Bolivia | BO | +591 | 71234567 | +591 71234567 |
| Bosnia & Herzegovina | BA | +387 | 061 123 456 | +387 61 123 456 |
| Botswana | BW | +267 | 71 123 456 | +267 71 123 456 |
| Brazil | BR | +55 | (11) 96123-4567 | +55 11 96123 4567 |
| British Indian Ocean Territory | IO | +246 | 380 1234 | +246 380 1234 |
| British Virgin Islands | VG | +1 | (284) 300-1234 | (284) 300-1234 |
| Brunei | BN | +673 | 712 3456 | +673 712 3456 |
| Bulgaria | BG | +359 | 043 012 345 | +359 43 012 345 |
| Burkina Faso | BF | +226 | 70 12 34 56 | +226 70 12 34 56 |
| Burundi | BI | +257 | 79 56 12 34 | +257 79 56 12 34 |
| Cambodia | KH | +855 | 091 234 567 | +855 91 234 567 |
| Cameroon | CM | +237 | 6 71 23 45 67 | +237 6 71 23 45 67 |
| Canada | CA | +1 | (506) 234-5678 | (506) 234-5678 |
| Cape Verde | CV | +238 | 991 12 34 | +238 991 12 34 |
| Caribbean Netherlands | BQ | +599 | 318 1234 | +599 318 1234 |
| Cayman Islands | KY | +1 | (345) 323-1234 | (345) 323-1234 |
| Central African Republic | CF | +236 | 70 01 23 45 | +236 70 01 23 45 |
| Chad | TD | +235 | 63 01 23 45 | +235 63 01 23 45 |
| Chile | CL | +56 | (2) 2123 4567 | +56 2 2123 4567 |
| China | CN | +86 | 131 2345 6789 | +86 131 2345 6789 |
| Christmas Island | CX | +61 | 0412 345 678 | +61 412 345 678 |
| Cocos (Keeling) Islands | CC | +61 | 0412 345 678 | +61 412 345 678 |
| Colombia | CO | +57 | 321 1234567 | +57 321 1234567 |
| Comoros | KM | +269 | 321 23 45 | +269 321 23 45 |
| Congo - Brazzaville | CG | +242 | 06 123 4567 | +242 06 123 4567 |
| Congo - Kinshasa | CD | +243 | 0991 234 567 | +243 991 234 567 |
| Cook Islands | CK | +682 | 71 234 | +682 71 234 |
| Costa Rica | CR | +506 | 8312 3456 | +506 8312 3456 |
| Côte d’Ivoire | CI | +225 | 01 23 45 6789 | +225 01 23 45 6789 |
| Croatia | HR | +385 | 092 123 4567 | +385 92 123 4567 |
| Cuba | CU | +53 | 05 1234567 | +53 5 1234567 |
| Curaçao | CW | +599 | 9 518 1234 | +599 9 518 1234 |
| Cyprus | CY | +357 | 96 123456 | +357 96 123456 |
| Czechia | CZ | +420 | 601 123 456 | +420 601 123 456 |
| Denmark | DK | +45 | 34 41 23 45 | +45 34 41 23 45 |
| Djibouti | DJ | +253 | 77 83 10 01 | +253 77 83 10 01 |
| Dominica | DM | +1 | (767) 225-1234 | (767) 225-1234 |
| Dominican Republic | DO | +1 | (809) 234-5678 | (809) 234-5678 |
| Ecuador | EC | +593 | 099 123 4567 | +593 99 123 4567 |
| Egypt | EG | +20 | 010 01234567 | +20 10 01234567 |
| El Salvador | SV | +503 | 7012 3456 | +503 7012 3456 |
| Equatorial Guinea | GQ | +240 | 222 123 456 | +240 222 123 456 |
| Eritrea | ER | +291 | 07 123 456 | +291 7 123 456 |
| Estonia | EE | +372 | 5123 4567 | +372 5123 4567 |
| Eswatini | SZ | +268 | 7612 3456 | +268 7612 3456 |
| Ethiopia | ET | +251 | 091 123 4567 | +251 91 123 4567 |
| Falkland Islands | FK | +500 | 51234 | +500 51234 |
| Faroe Islands | FO | +298 | 21 12 34 | +298 21 12 34 |
| Fiji | FJ | +679 | 701 2345 | +679 701 2345 |
| Finland | FI | +358 | 041 2345678 | +358 41 2345678 |
| France | FR | +33 | 06 12 34 56 78 | +33 6 12 34 56 78 |
| French Guiana | GF | +594 | 0694 20 12 34 | +594 694 20 12 34 |
| French Polynesia | PF | +689 | 87 12 34 56 | +689 87 12 34 56 |
| Gabon | GA | +241 | 06 03 12 34 | +241 06 03 12 34 |
| Gambia | GM | +220 | 301 2345 | +220 301 2345 |
| Georgia | GE | +995 | 555 12 34 56 | +995 555 12 34 56 |
| Germany | DE | +49 | 01512 3456789 | +49 1512 3456789 |
| Ghana | GH | +233 | 023 123 4567 | +233 23 123 4567 |
| Gibraltar | GI | +350 | 57123456 | +350 57123456 |
| Greece | GR | +30 | 691 234 5678 | +30 691 234 5678 |
| Greenland | GL | +299 | 22 12 34 | +299 22 12 34 |
| Grenada | GD | +1 | (473) 403-1234 | (473) 403-1234 |
| Guadeloupe | GP | +590 | 0690 00 12 34 | +590 690 00 12 34 |
| Guam | GU | +1 | (671) 300-1234 | (671) 300-1234 |
| Guatemala | GT | +502 | 5123 4567 | +502 5123 4567 |
| Guernsey | GG | +44 | 07781 123456 | +44 7781 123456 |
| Guinea | GN | +224 | 601 12 34 56 | +224 601 12 34 56 |
| Guinea-Bissau | GW | +245 | 955 012 345 | +245 955 012 345 |
| Guyana | GY | +592 | 609 1234 | +592 609 1234 |
| Haiti | HT | +509 | 34 10 1234 | +509 34 10 1234 |
| Honduras | HN | +504 | 9123-4567 | +504 9123 4567 |
| Hong Kong SAR China | HK | +852 | 5123 4567 | +852 5123 4567 |
| Hungary | HU | +36 | 06 20 123 4567 | +36 20 123 4567 |
| Iceland | IS | +354 | 611 1234 | +354 611 1234 |
| India | IN | +91 | 81234 56789 | +91 81234 56789 |
| Indonesia | ID | +62 | 0812-345-678 | +62 812 345 678 |
| Iran | IR | +98 | 0912 345 6789 | +98 912 345 6789 |
| Iraq | IQ | +964 | 0791 234 5678 | +964 791 234 5678 |
| Ireland | IE | +353 | 085 012 3456 | +353 85 012 3456 |
| Isle of Man | IM | +44 | 07924 123456 | +44 7924 123456 |
| Israel | IL | +972 | 050-234-5678 | +972 50 234 5678 |
| Italy | IT | +39 | 312 345 6789 | +39 312 345 6789 |
| Jamaica | JM | +1 | (876) 210-1234 | (876) 210-1234 |
| Japan | JP | +81 | 090-1234-5678 | +81 90 1234 5678 |
| Jersey | JE | +44 | 07797 712345 | +44 7797 712345 |
| Jordan | JO | +962 | 07 9012 3456 | +962 7 9012 3456 |
| Kazakhstan | KZ | +7 | 771 000 9998 | +7 771 000 9998 |
| Kenya | KE | +254 | 0712 123456 | +254 712 123456 |
| Kiribati | KI | +686 | 72001234 | +686 72001234 |
| Kosovo | XK | +383 | 043 201 234 | +383 43 201 234 |
| Kuwait | KW | +965 | 500 12345 | +965 500 12345 |
| Kyrgyzstan | KG | +996 | 0700 123 456 | +996 700 123 456 |
| Laos | LA | +856 | 020 23 123 456 | +856 20 23 123 456 |
| Latvia | LV | +371 | 21 234 567 | +371 21 234 567 |
| Lebanon | LB | +961 | 71 123 456 | +961 71 123 456 |
| Lesotho | LS | +266 | 5012 3456 | +266 5012 3456 |
| Liberia | LR | +231 | 077 012 3456 | +231 77 012 3456 |
| Libya | LY | +218 | 091-2345678 | +218 91 2345678 |
| Liechtenstein | LI | +423 | 660 234 567 | +423 660 234 567 |
| Lithuania | LT | +370 | 612 34567 | +370 612 34567 |
| Luxembourg | LU | +352 | 628 123 456 | +352 628 123 456 |
| Macao SAR China | MO | +853 | 6612 3456 | +853 6612 3456 |
| Madagascar | MG | +261 | 032 12 345 67 | +261 32 12 345 67 |
| Malawi | MW | +265 | 0991 23 45 67 | +265 991 23 45 67 |
| Malaysia | MY | +60 | 012-345 6789 | +60 12 345 6789 |
| Maldives | MV | +960 | 771-2345 | +960 771 2345 |
| Mali | ML | +223 | 65 01 23 45 | +223 65 01 23 45 |
| Malta | MT | +356 | 9696 1234 | +356 9696 1234 |
| Marshall Islands | MH | +692 | 235-1234 | +692 235 1234 |
| Martinique | MQ | +596 | 0696 20 12 34 | +596 696 20 12 34 |
| Mauritania | MR | +222 | 22 12 34 56 | +222 22 12 34 56 |
| Mauritius | MU | +230 | 5251 2345 | +230 5251 2345 |
| Mayotte | YT | +262 | 0639 01 23 45 | +262 639 01 23 45 |
| Mexico | MX | +52 | 222 123 4567 | +52 222 123 4567 |
| Micronesia | FM | +691 | 350 1234 | +691 350 1234 |
| Moldova | MD | +373 | 0621 12 345 | +373 621 12 345 |
| Monaco | MC | +377 | 06 12 34 56 78 | +377 6 12 34 56 78 |
| Mongolia | MN | +976 | 8812 3456 | +976 8812 3456 |
| Montenegro | ME | +382 | 060 123 456 | +382 60 123 456 |
| Montserrat | MS | +1 | (664) 492-3456 | (664) 492-3456 |
| Morocco | MA | +212 | 06 50 12 34 56 | +212 6 50 12 34 56 |
| Mozambique | MZ | +258 | 82 123 4567 | +258 82 123 4567 |
| Myanmar (Burma) | MM | +95 | 09 212 3456 | +95 9 212 3456 |
| Namibia | NA | +264 | 081 123 4567 | +264 81 123 4567 |
| Nauru | NR | +674 | 555 1234 | +674 555 1234 |
| Nepal | NP | +977 | 984-1234567 | +977 984 1234567 |
| Netherlands | NL | +31 | 06 12345678 | +31 6 12345678 |
| New Caledonia | NC | +687 | 75.12.34 | +687 75 12 34 |
| New Zealand | NZ | +64 | 021 123 4567 | +64 21 123 4567 |
| Nicaragua | NI | +505 | 8123 4567 | +505 8123 4567 |
| Niger | NE | +227 | 93 12 34 56 | +227 93 12 34 56 |
| Nigeria | NG | +234 | 0802 123 4567 | +234 802 123 4567 |
| Niue | NU | +683 | 888 4012 | +683 888 4012 |
| Norfolk Island | NF | +672 | 3 81234 | +672 3 81234 |
| North Korea | KP | +850 | 0192 123 4567 | +850 192 123 4567 |
| North Macedonia | MK | +389 | 072 345 678 | +389 72 345 678 |
| Northern Mariana Islands | MP | +1 | (670) 234-5678 | (670) 234-5678 |
| Norway | NO | +47 | 40 61 23 45 | +47 40 61 23 45 |
| Oman | OM | +968 | 9212 3456 | +968 9212 3456 |
| Pakistan | PK | +92 | 0301 2345678 | +92 301 2345678 |
| Palau | PW | +680 | 620 1234 | +680 620 1234 |
| Palestinian Territories | PS | +970 | 0599 123 456 | +970 599 123 456 |
| Panama | PA | +507 | 6123-4567 | +507 6123 4567 |
| Papua New Guinea | PG | +675 | 7012 3456 | +675 7012 3456 |
| Paraguay | PY | +595 | 9614 567 89 | +595 961 456789 |
| Peru | PE | +51 | 912 345 678 | +51 912 345 678 |
| Philippines | PH | +63 | 0905 123 4567 | +63 905 123 4567 |
| Poland | PL | +48 | 512 345 678 | +48 512 345 678 |
| Portugal | PT | +351 | 912 345 678 | +351 912 345 678 |
| Puerto Rico | PR | +1 | (787) 234-5678 | (787) 234-5678 |
| Qatar | QA | +974 | 3312 3456 | +974 3312 3456 |
| Réunion | RE | +262 | 0692 12 34 56 | +262 692 12 34 56 |
| Romania | RO | +40 | 0712 034 567 | +40 712 034 567 |
| Rwanda | RW | +250 | 0720 123 456 | +250 720 123 456 |
| Samoa | WS | +685 | 72 12345 | +685 72 12345 |
| San Marino | SM | +378 | 66 66 12 12 | +378 66 66 12 12 |
| São Tomé & Príncipe | ST | +239 | 981 2345 | +239 981 2345 |
| Saudi Arabia | SA | +966 | 051 234 5678 | +966 51 234 5678 |
| Senegal | SN | +221 | 70 123 45 67 | +221 70 123 45 67 |
| Serbia | RS | +381 | 060 1234567 | +381 60 1234567 |
| Seychelles | SC | +248 | 2 510 123 | +248 2 510 123 |
| Sierra Leone | SL | +232 | (025) 123456 | +232 25 123456 |
| Singapore | SG | +65 | 8123 4567 | +65 8123 4567 |
| Sint Maarten | SX | +1 | (721) 520-5678 | (721) 520-5678 |
| Slovakia | SK | +421 | 0912 123 456 | +421 912 123 456 |
| Slovenia | SI | +386 | 031 234 567 | +386 31 234 567 |
| Solomon Islands | SB | +677 | 74 21234 | +677 74 21234 |
| Somalia | SO | +252 | 7 1123456 | +252 7 1123456 |
| South Africa | ZA | +27 | 071 123 4567 | +27 71 123 4567 |
| South Korea | KR | +82 | 010-2000-0000 | +82 10 2000 0000 |
| South Sudan | SS | +211 | 0977 123 456 | +211 977 123 456 |
| Spain | ES | +34 | 612 34 56 78 | +34 612 34 56 78 |
| Sri Lanka | LK | +94 | 071 234 5678 | +94 71 234 5678 |
| St. Barthélemy | BL | +590 | 0690 00 12 34 | +590 690 00 12 34 |
| St. Helena | SH | +290 | 51234 | +290 51234 |
| St. Kitts & Nevis | KN | +1 | (869) 765-2917 | (869) 765-2917 |
| St. Lucia | LC | +1 | (758) 284-5678 | (758) 284-5678 |
| St. Martin | MF | +590 | 0690 00 12 34 | +590 690 00 12 34 |
| St. Pierre & Miquelon | PM | +508 | 055 12 34 | +508 55 12 34 |
| St. Vincent & Grenadines | VC | +1 | (784) 430-1234 | (784) 430-1234 |
| Sudan | SD | +249 | 091 123 1234 | +249 91 123 1234 |
| Suriname | SR | +597 | 741-2345 | +597 741 2345 |
| Svalbard & Jan Mayen | SJ | +47 | 41 23 45 67 | +47 41 23 45 67 |
| Sweden | SE | +46 | 070-123 45 67 | +46 70 123 45 67 |
| Switzerland | CH | +41 | 078 123 45 67 | +41 78 123 45 67 |
| Syria | SY | +963 | 944 567 890 | +963 944 567 890 |
| Taiwan | TW | +886 | 0912 345 678 | +886 912 345 678 |
| Tajikistan | TJ | +992 | 91 712 3456 | +992 91 712 3456 |
| Tanzania | TZ | +255 | 0621 234 567 | +255 621 234 567 |
| Thailand | TH | +66 | 081 234 5678 | +66 81 234 5678 |
| Timor-Leste | TL | +670 | 7721 2345 | +670 7721 2345 |
| Togo | TG | +228 | 90 11 23 45 | +228 90 11 23 45 |
| Tokelau | TK | +690 | 7290 | +690 7290 |
| Tonga | TO | +676 | 771 5123 | +676 771 5123 |
| Trinidad & Tobago | TT | +1 | (868) 291-1234 | (868) 291-1234 |
| Tristan da Cunha | TA | +290 | 8999 | +290 8999 |
| Tunisia | TN | +216 | 20 123 456 | +216 20 123 456 |
| Türkiye | TR | +90 | 501 234 56 78 | +90 501 234 56 78 |
| Turkmenistan | TM | +993 | 8 66 123456 | +993 66 123456 |
| Turks & Caicos Islands | TC | +1 | (649) 231-1234 | (649) 231-1234 |
| Tuvalu | TV | +688 | 90 1234 | +688 90 1234 |
| U.S. Virgin Islands | VI | +1 | (340) 642-1234 | (340) 642-1234 |
| Uganda | UG | +256 | 0712 345678 | +256 712 345678 |
| Ukraine | UA | +380 | 050 123 4567 | +380 50 123 4567 |
| United Arab Emirates | AE | +971 | 050 123 4567 | +971 50 123 4567 |
| United Kingdom | GB | +44 | 07400 123456 | +44 7400 123456 |
| United States | US | +1 | (201) 555-0123 | (201) 555-0123 |
| Uruguay | UY | +598 | 094 231 234 | +598 94 231 234 |
| Uzbekistan | UZ | +998 | 91 234 56 78 | +998 91 234 56 78 |
| Vanuatu | VU | +678 | 591 2345 | +678 591 2345 |
| Vatican City | VA | +39 | 312 345 6789 | +39 312 345 6789 |
| Venezuela | VE | +58 | 0412-1234567 | +58 412 1234567 |
| Vietnam | VN | +84 | 912 345 678 | +84 912 345 678 |
| Wallis & Futuna | WF | +681 | 82 12 34 | +681 82 12 34 |
| Western Sahara | EH | +212 | 06 50 12 34 56 | +212 6 50 12 34 56 |
| Yemen | YE | +967 | 0712 345 678 | +967 712 345 678 |
| Zambia | ZM | +260 | 095 5123456 | +260 95 5123456 |
| Zimbabwe | ZW | +263 | 071 234 5678 | +263 71 234 5678 |
