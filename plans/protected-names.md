# Protected company names: `@microsoft`, `@google` and `@atmos-energy` belong to the companies

## Context
- Squatters could take a big company's name and pose as it. So the names of the S&P 500 companies, their main brands and a curated list beyond the index are **protected**:
  - nobody can pick one in the studio
  - only the company itself can claim one, by proving who it is and paying
- **Decided 2026-11-03:**
  - **Usernames:** usernames may use hyphens and run to 30 characters, and `-`/`_` don't count when comparing names.
  - **Common-word names:** both the bare and the qualified forms are reserved (`@ball` and `@ball-corp`).
  - **Price:** claiming a name costs **$10,000 per handle**. The fee filters out impostors.
  - **Scope:** the S&P 500, plus their brands, plus about 150 extras (AI labs, global brands, platforms, competitors).
- **Source data:** `plans/List_of_S&P_500_companies.pdf`, 503 rows and 500 companies. Alphabet, Fox and News Corp have two share classes each.

## 1. Username format (`src/lib/username.ts`, migration `0015_username_format.sql`)

| | Anyone (studio) | Stored (database) |
|---|---|---|
| Characters | `a-z 0-9 - _` | same |
| Length | 3–30 | 2–30 |
| First character | a letter | a letter or digit |
| Separators | one at a time, never at the end | same |

- **The wider stored shape** is only reachable through an admin grant, so a verified company can hold `@3m`, `@hp`, `@ge` or `@pg`.
- **`usernameKey`** drops `-` and `_`, and `libraries.username_key` is unique. So `@john-doe`, `@john_doe` and `@johndoe` are one name, for everyone.
- **Lookups** (unlock, recovery by key or email) compare by key and check only the stored shape (`isStoredUsernameShape`). That way the holder of a reserved or protected name can always sign in and recover.

## 2. Mapping rules: legal name → handles (`src/lib/company-handles.ts`)
1. **Clean up:**
   - repair PDF line breaks (`Colgate- Palmolive`)
   - drop `(Class A/B/C)`
   - drop `(The)`, but remember it
   - move any other parenthesis to the front: `Lilly (Eli)` → `Eli Lilly`
2. **ASCII fold and lowercase:** `Estée` → `estee`.
3. **Apostrophes go:** `McDonald's` → `mcdonalds`.
4. **`&`:**
   - between words, it's a word break, plus an `and` form: `procter-gamble`, `procter-and-gamble`
   - inside a word, it's dropped: `AT&T` → `att`, `S&P` → `sp`, `PG&E` → `pge`
5. **Initials join:** `C.H. Robinson` → `ch-robinson`, `D. R. Horton` → `dr-horton`. A lone initial stays a word: `t-rowe-price`.
6. **Other punctuation goes;** spaces and hyphens become `-`.
7. **Legal suffixes are stripped from the end:**
   - inc, incorporated, corp, corporation, co, company, companies, plc, ltd, limited, llc, lp, nv, sa, ag, se
   - the result is the **bare** handle
   - also reserved: the **qualified** forms (the suffix as written, plus its twin, e.g. `ball-corporation`, `ball-corp`) and a `the-` form when step 1 dropped `(The)`
8. **One descriptive suffix is dropped for a short form:**
   - group, holdings, international, worldwide, technologies, platforms, networks, brands, …
   - `meta-platforms` → `meta`. `group holdings` drops both words.
   - only one word goes, so `american-international-group` never becomes `american`
9. **Curated additions** in `data/protected-names/brands.json`, keyed by the company's first ticker:
   - `primary`, for names over 30 characters (`fis`, `iff`, `maa`, `pca`, `pseg`, `alexandria-real-estate`, `federal-realty`) or a better-known name (`disney`, `t-mobile`, `amd`)
   - `aliases`: brands (`google`, `youtube`, `instagram`, `whatsapp`, `xbox`, `kfc`…) and brand tickers (`ibm`, `ups`, `cvs`)
   - `drop`, for forms too generic to reserve (News Corp's `news`)
   - `domains`
10. **Tickers aren't reserved automatically.** `A`, `ALL`, `IT`, `KEY`, `LOW`, `ON` and `NOW` are ordinary words.
11. **Forms that can't be a username are dropped,** because nobody could take them anyway. The build fails if a company has no primary that fits.
12. **Shared handles** (`fedex`, `honeywell`, `huntington`) map to every company that has them, and the reviewer decides.

**Data and build**
- `data/protected-names/sp500.csv` (from the PDF), `brands.json`, `extras.json`.
- `npm run build:protected-names` writes:
  - `src/lib/protected-names.data.ts`
  - `data/protected-names/review.md`: shared handles, grant-only handles, dropped forms, and companies with no known domain
- `npm test` runs the `--check` mode, which fails if either file is stale.

## 3. Matching (`src/lib/protected-names.ts`, server only)
- **Exact match:** compare by key plus a fold of `0`→`o` and `1`→`l`, applied to both sides. This catches `atmos_energy`, `atmosenergy` and `micr0soft`.
- **Close match,** for protected keys of 4+ characters:
  - the key plus a role word: official, support, help, team, store, login, …
  - or a role prefix plus the key: real, the, my, get, …
  - this blocks `microsoft-support` and `realtesla`, while `applesauce`, `targeted` and `ballet` stay free
- **Where it's enforced:** `checkUsername` returns `state: "protected"` with the company, and `createAccount` and `claimUsername` refuse the name. The list never reaches the client bundle.
- **Names already taken** before this shipped stay with their owners. Disputes go through the admin.

## 4. How a company claims its name
1. **Request** (My creations → Company name; `/library?claim=<name>` opens it prefilled):
   - the handle (and the company, if the handle is shared), plus the requester's name, job title and **work email**
   - free-mail domains are refused
   - if the data lists domains for the company, the email must be at one of them (or a subdomain)
   - an "I'm authorized" checkbox
   - one open request per account
   - email features must be on (Resend in production)
2. **Proofs:**
   - a six-digit code to the work email (`identicuz-org-code`, five tries, 15 minutes)
   - a DNS TXT record `_identicuz-verify.<domain>` = `identicuz-verify=<token>`, checked over DNS-over-HTTPS
3. **Review on `/admin`:**
   - only for library ids in `IMPRINT_ADMIN_IDS`; everyone else sees the missing page
   - every action needs the passcode again
   - the reviewer confirms the domain is the company's own (SEC filings, the official site), especially when it isn't on file
4. **Payment:** after approval, a **$10,000 invoice** goes to the work email.
   - Until Stripe billing exists (`plans/payments.md`), the invoice is sent by hand and the admin marks it paid with the invoice reference.
   - Later: a Stripe Invoice (card, ACH, wire) and `invoice.paid`.
5. **Grant:**
   - requires a recovery key and a confirmed security email at the claim's domain
   - in one transaction: the username becomes the handle, `username_events` gets `renamed`, `verified_orgs` gets the company, and a `company_name_granted` security event is logged and emailed
   - the requester's earlier username is kept on the claim
6. **Badge:** Link Hubs show "Verified · Adobe Inc." under the title.
7. **Withdrawal** (a chargeback, a dispute, the company asking):
   - the old username comes back if it's still free; otherwise the account picks a new one
   - the handle is protected again
   - the badge goes, and `company_name_revoked` is logged and emailed
8. **History:**
   - `org_claim_events` records every step and the admin who took it
   - rejection costs nothing, since nothing was charged
   - the other handles in a company's set stay reserved for it

**Tables (migration `0016_org_claims.sql`):** `org_claims`, `org_claim_events`, `verified_orgs`, and two new `security_events` kinds.

## 5. Still to do
- [ ] **Turn on Resend for `identicuz.com`.** Requests stay hidden in production until email works.
- [ ] **Set `IMPRINT_ADMIN_IDS`** on the deploy.
- [ ] **Stripe Invoice** for the fee, after billing (`plans/payments.md`), with a dispute webhook that revokes the grant.
- [ ] **Fill in domains** for the ~350 companies without one in `brands.json` (listed in `review.md`). The reviewer confirms a domain on every claim either way.
- [ ] **Show the badge on `/@name`** when Home pages ship (`plans/usernames.md`).
- [ ] **Terms:** protected names, the fee, no refund after a grant, withdrawal on dispute or chargeback.
- [ ] **Before deploying 0015,** run a read-only check on production (in the Neon SQL editor for the Netlify Database: `netlify database connect --query` only reaches the local dev database):
  - usernames that collide by key: `select username_key, count(*) from (select replace(replace(username,'-',''),'_','') username_key from libraries where username is not null) k group by 1 having count(*) > 1`
  - usernames that match a protected name
- [ ] **Review the reserved common words and surnames** (`tyler`, `williams`, `cooper`, `delta`, `target`, …) and drop any in `brands.json` that shouldn't be reserved.
