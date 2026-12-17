# Compounding — private money manager

A mobile app (Android + iOS, built with Expo / React Native) to record every
expense and income, see where your money goes, get personalised tips, and split
bills with friends — with **no server and no access to anyone's data by the
developer**. Optional sync goes to a hidden folder in the user's own Google
Drive, optionally end-to-end encrypted.

## Features

**Record everything**
- Expenses, income and transfers between accounts (cash, bank, card, mobile wallet such as JazzCash/Easypaisa, savings).
- **All currencies** — every ISO 4217 currency plus BTC/ETH/USDT etc. Each entry keeps its own currency; dashboards convert to your main currency using daily rates.
- Categories **and sub-categories**, fully editable. Defaults include:
  - **Food** — Bananas, Milk, Milk shake, Protein shake, Dates, Peanut butter, Chicken, Beef, Mutton, Fish, Eggs, Oats, Roti, Chapati, Paratha, Naan, Rice, Atta, Daal, Vegetables, Fruits, Yogurt, Tea, Coffee, Lunch, Dinner, Restaurant, Food delivery…
  - **Travel** — Bykea, inDrive, Uber, Careem, Yango, Rickshaw, Bus, Metro, Train, Car, Airplane, Fuel, Parking, Tolls, Hotel
  - **Fitness** — Gym fees, Gym accessories, Supplements, Sports gear…
  - **Internet** — Internet fees, Mobile data, Mobile balance
  - **Apps** — Netflix, Amazon Prime, Spotify, F1 TV, YouTube Premium, Disney+, iCloud, Google One, ChatGPT, Claude…
  - plus Bills & Utilities, Home, Vehicle, Health, Shopping, Personal Care, Education, Entertainment, Family & Gifts, Charity (Zakat/Sadqah), Debt & Loans, Savings & Investing (incl. Committee/BC, Gold), Fees, and income categories.
- **Optional quantity + unit** on any expense (g, kg, ml, L, pcs, dozen, pack) — sub-categories suggest a unit (Chicken → kg, Eggs → dozen, Milk → L) and the app shows price per unit.
- Amount field doubles as a calculator (`350+150`, `3*450`).
- Recurring entries (salary, rent, internet, subscriptions) created automatically.
- Search + filters (type, category, account, month), CSV export, JSON backup/import.

**Receipt scanning (on-device)**
- Take a photo or pick one from the gallery (or paste e-receipt text). Text is recognised **on the phone** — Apple Vision on iOS, Google ML Kit (via Play Services) on Android — and the photo is deleted straight after.
- A local Expo module (`modules/receipt-ocr`) returns every text line *with its position*, so prices in the right-hand column are matched back to their item names even when the photo is a bit tilted.
- The parser (`src/lib/receipt.ts`) finds the place, date, items (with qty × unit price), subtotal, discount, tax %, service charge, tip, delivery fees and total; ignores cash/change/card/NTN/invoice lines; handles `1,800.00`, `1.800,00`, `Rs.450`, and common OCR misreads; and flags when items don't add up to the subtotal.
- In **Split a bill**: scanned items are added for everyone — tap names under each item to assign it — and the printed tax/service/tip/total are used exactly.
- In **New entry**: fills amount, place, date, and suggests a category from the shop name (e.g. Imtiaz → Groceries, PSO → Fuel, KFC → Fast food).
- You review and edit everything before it's used.

**Dashboard & visuals**
- Total balance, income / spent / saved for the month, budget left, owed-to-you / you-owe.
- Spending-by-category donut, daily spending pace vs budget, 6-month income vs spending bars, budget progress, recent entries. Light & dark mode.

**Tips**
- Personalised insights computed on-device: budget warnings at 80% / 100% and "on pace to overspend", savings rate vs target, 50/30/20 check, category jumps vs last month, biggest category, subscription total, eating-out share, unit prices, friends who owe you for 2+ weeks, goal monthly targets.
- A library of general money habits (pay yourself first, emergency fund, 48-hour rule…).

**Plan**
- **Salary split** — divide your monthly salary into percentage buckets, e.g. *Essentials 55% · Guilt free 5% · Emergency fund 10% · Short term 15% · Investment 15%*. Enter the salary once and every bucket shows its amount; the Plan tab then shows how much of each bucket you've actually spent or put aside this month.
  - Ready-made splits to choose from: Essentials first (55/5/10/15/15), 50/30/20, 70/20/10, pay-yourself-first 80/20, 6 jars, 50/20/20/10 with giving, aggressive saver 50/10/40, debt crusher 50/20/30 — or build your own buckets.
  - Edit percentages in place; the app tells you when they don't add up to 100%. Each bucket says what counts toward it (needs / wants / savings groups, specific categories, and/or transfers into a savings account).
  - Rounding to the nearest 1, 5, 10, 50, 100 or 500, and an option to let the largest bucket absorb the difference so the buckets add up to your salary exactly. Split a fixed salary or whatever you actually received this month.
- **Rupee amounts instead of percentages** — a bucket can also be an *amount in any currency* (e.g. USD 100 a month, converted at the day's rate and shown next to its share of your salary; switching between % and amount keeps the same value), *the month's total from the year grid* (say, all your living costs), or *a goal's monthly contribution*. The screen shows what is **unassigned** (or over-allocated), so every rupee of your salary gets a job: e.g. Living 99,400 + Marriage fund 39,258 + University fund 18,333 + Mutual funds 10,000 = 166,991.
- **Subscriptions** — list every subscription (Netflix, Spotify, F1, gym, internet… with quick picks) with its **amount in any currency**, billing cycle (weekly / monthly / yearly), **next charge date** and the **account or card** it is charged to. On the date the app records the payment against that account, so card and account balances stay right. The screen shows the monthly and yearly total, what each card is carrying, and the next charges in order; a "Coming up" card on Home shows what is due in the next 10 days; and one tap adds a "Subscriptions" row to your year expense grid (yearly ones land in their own month).
- **Year budget grid** — plan every expense for all 12 months in one place. Add an expense once (*every month*, a *yearly total* spread evenly, or *pick months* such as an annual insurance) and it fills the whole year. Tap any month to change it, or tap an expense to **add / subtract / set** an amount across any range of months (e.g. rent +5,000 from July). Totals per month and per year, and an *Actual* row so you can see whether you stayed within plan. Start from your last 3 months of real spending, or copy last year.
- **Year plan & goals** — monthly expenses of 60,000 means you must earn 720,000 a year just to survive; anything above that is a plus. The cost of surviving can be typed, averaged from your real spending, or taken from the exact total of your year grid. Then add goals on top — travel, a party, a gadget, Umrah, a marriage fund — each with the money it needs that year, a priority and the amount you put toward it each month. The app projects where that monthly amount gets you by December (e.g. 39,258 a month → 4.71 lac of a 20 lac target), how many months the target would take at that pace and in which month you'd reach it, what you'd need to put aside to make the year, and your monthly picture: salary − living costs − contributions = left each month. The app shows what to put aside each month, which goals your income covers (living costs first, then must-haves, nice-to-haves and dreams), and whether you're left over or short.
- Budgeting styles: 50/30/20, zero-based, envelope, pay-yourself-first.
- Monthly budgets per category (with a suggestion based on your last 3 months).

**Money tracking** (drawer → Money)
- **Net worth** — everything you have (accounts, investments, money lent, committee money paid in) minus everything you owe (credit cards, borrowed money, overdrawn accounts), converted to your main currency. Items in a currency with no rate are listed as left out rather than guessed.
- **Credit cards** — give a card account a limit, a statement day and a payment due day. See what you owe, what is available, the percentage of the limit used (green under 30%, amber to 70%, red above) and when payment is due.
- **Loans & debts** — money you lent or borrowed, with a due date and an optional account. Record each repayment and see what is left. Anything overdue is marked, and a "Due soon" card on Home lists it.
- **Investments** — funds, shares, crypto, gold, property or savings certificates. Record what you put in and take out, and type in its worth now and then. The app shows the value, gain or loss, return % and a chart of the value over time. Values are typed in; nothing is looked up online.
- **Committees (BC / kameti)** — monthly amount, members, your payout month and due day. Tap each month as you pay it, and record the day you receive the pot.
- Lending, investing and committee payments move the account you pick, but are never income or spending.

**Reminders, app lock and sync** (per phone)
- **Reminders** (drawer → Reminders) — local notifications, made on the phone and working offline: subscriptions and bills, credit card payments (only while you owe), loans, committee instalments, an optional nightly "log your day" and a Sunday look-back. Choose how early and at what time. With the app lock on, notification text leaves amounts out.
- **App lock** (drawer → App lock) — a 4 or 6 digit PIN (easy ones like 1111 or 1234 are refused) plus fingerprint or face. Auto-lock after leaving the app: right away, 30 seconds, 1 or 5 minutes. Wrong PINs wait: 5 tries, then 30 s, 1 min, 5 min, 15 min, 1 h. The PIN is stored only as a salted hash in the phone's keychain and never goes to Drive. "Forgot PIN?" erases this phone's copy after a warning; a Drive backup is untouched.
- **Automatic Drive sync** — once Drive is connected, the app syncs a few seconds after each change, when you open or leave it, every 3 minutes while open, and now and then in the background (the phone decides when, at best about every 30 minutes, and only with internet). The switch lives in Backup & sync and belongs to this phone. Home offers to connect Drive once you have five entries.
- These three settings are saved in `device.json` and the keychain, never in the data that goes to Drive.

**Split bills**
- Friends and groups (trips, flatmates, office lunch).
- Split modes: **itemized** (each item shared by some people, equally or by custom %), equal, exact amounts, percentages, shares.
- **Discount, tax, service charge, tip** (each % or fixed; service/tip before or after tax), delivery/other fees (equal or proportional), and "total on receipt" reconciliation. All shared proportionally to what each person ordered, rounded so it always adds up exactly.
- One or multiple payers; your share counts as your spending, the rest becomes "owed to you".
- Per-currency balances, **fewest-payments settle-up** per group, record settlements, share a breakdown or reminder via WhatsApp etc.

## Design principles

The look and feel follow a short list of rules. Each one lives in one place so it stays consistent.

| Principle | What it means here | Where |
|---|---|---|
| Light and dark | Both themes everywhere. **Light is the default**; the sun/moon button on Home and every tab header flips it (More › Theme also offers "System"). | `src/ui/theme.ts`, `ThemeToggle.tsx` |
| Pulse to confirm success | Saving something pulses the thing that changed (balance, row, card) with a small scale and a green ring, plus a light haptic. A successful Drive sync pulses the cloud icon. | `Pulse`, `confirmed()` in `ui/motion.tsx` |
| Expand the same element | Activity rows and the **+** button grow into their details and menu instead of opening a new screen, so the eye never loses them. | `ExpandRow`, `EntryRow.tsx`, `ExpandingFab.tsx` |
| Crossfade icons with a blur | Icons that change (tab selected, sun/moon, plus/close, chevrons) crossfade through a short blur. | `MorphIcon` |
| Rubber band past the edge | Scrolling lists bounce, sheets drag down to dismiss and stretch when pulled up, and swiping months on Home stretches at the current month. | `useSwipeNav`, `Sheet`, `lib/motion.ts` |
| Reveal with masks | Charts wipe in left to right, progress bars slide in from behind their rounded mask, "More options" opens top to bottom. | `MaskReveal`, `Collapse` |
| Stage the focus, dim the rest | Focusing a field dims the others, expanding a row dims its neighbours, opening the **+** menu dims the screen. | `FocusStage`, `Scrim` |
| Frequency of use | The category, account and friend you use most come first, and the quick-add menu puts the action you use most nearest your thumb. | `lib/frequency.ts` |
| Fitts's law | Tap targets are at least 44 points, primary buttons are full width at the bottom, the tab bar is taller, and the **+** sits in the thumb corner. | `MIN_TARGET`, `ui/components.tsx` |
| Hick's law | Fewer choices at once: three salary splits (the rest behind "more"), advanced preferences and optional entry fields collapsed. | `MoreOptions` |
| Doherty threshold | Every response is under 400 ms. Presses react instantly, animations last 90–340 ms, and a test checks the Home calculations stay far below the limit on 5,000 entries. | `DURATION`, `lib/__tests__/design.test.ts` |

Motion respects the phone's "reduce motion" setting.

### Animation principles

The second set. The numbers (curves, delays, spring settings, shadow levels) live in `src/lib/motion.ts` and are unit-tested in `src/lib/__tests__/principles.test.ts`; the components that use them are in `src/ui/motion.tsx` unless noted.

| Principle | What it means here | Where |
|---|---|---|
| Exaggeration | The success pulse grows about 6%, not the 3% physics would give, because small motion is lost on a phone. | `Pulse`, `exaggerate()` |
| Origin awareness | Things grow from where you touched. The **+** menu opens from the button, sheets widen out of the tapped spot, the drawer pushes the screen aside from the left edge you dragged. | `origin`, `Sheet`, `ExpandingFab` |
| Staggering | Lists and menus arrive one after another: the first rows of Activity, Coming up on Home, budgets in Plan, the **+** menu items and the drawer items. The total delay is capped so it stays inside 400 ms. | `Stagger`, `staggerDelay()` |
| Squash and stretch | The tab capsule stretches long and thin while it travels between tabs and returns to normal on arrival. Buttons flatten when pressed and stretch as they spring back. Volume is kept constant so it looks solid. | `PillTabBar`, `Press`, `squashStretch()` |
| Rubber banding | Pulling past the end of a list, a sheet or the first/last tab resists and springs back. | `rubberBand()` |
| Doherty threshold | Under 400 ms for every response. Presses react in 90 ms. | `DOHERTY_MS`, `DURATION` |
| Anticipation | Before the **+** button launches its menu it presses in for a beat, and every button winds up (sinks) the moment the finger lands. | `ExpandingFab`, `Press` |
| Fitts's law | Tap targets of at least 44 points, the **+** and the tab pill in the thumb zone. | `MIN_TARGET` |
| Slow in, slow out | Everything that travels between two places eases in and out; arrivals decelerate, exits accelerate. No linear motion. | `ease`, `EASE` |
| Hick's law | Few choices at once, and the rest behind "More options". | `MoreOptions` |
| Follow through | Things overshoot and settle: the tab capsule, the drawer, the toggle knob, the **+** menu, buttons springing back. | `SPRING` |
| Arcs | Menu items swing in from the **+** button along a curve, the tab capsule lifts as it travels, and confetti flies in arcs. | `arcPoint()`, `arcSamples()` |
| Von Restorff effect | Only one item in a list is different. The subscription due within 3 days gets a gold edge and tint, and so does the budget that has used 85% or more. The gold colour is kept for these, the **+** and the active tab. | `Standout`, `pickStandout()` |
| Timing | How long a move takes depends on how far it goes: a nearly closed drawer closes faster than a fully open one, a tall block opens slower than a short one. | `durationFor()` |
| Interruptible motion | Nothing resets. Every animation starts from where it currently is, and dragging stops whatever is moving. Tap the **+** twice quickly, or grab the drawer mid-swing, and it reverses smoothly. | all of `motion.tsx`, `chrome.tsx` |
| Secondary action | While you save an entry, the balance on Home also rolls to its new figure as the note pulses. | `useCountUp`, `NoteAmount` |
| Solid drawing | One light for the whole app (above and slightly left). Shadows come in four levels, and everything raised uses them: the pill, the **+**, sheets, search, the banknote and the screen lying above the drawer. | `elevation()` in `ui/theme.ts` |
| Frequency of use | The category, account and friend you use most come first. | `lib/frequency.ts` |
| Peak–end rule | The high points get a celebration: a goal reaching its target, every debt settled, every rupee given a job. The end of an ordinary action gets a closing line, such as "Saved. Food is at 62% of its budget." | `Celebration`, `Toast`, `closingLine()` |

## Look and navigation

The app is built to feel like an app rather than a web page. All of it lives in `src/ui/chrome.tsx` unless noted.

| Pattern | Where you see it |
|---|---|
| Floating pill | The tab bar is an icon-only pill. A gold capsule slides to the active tab. |
| Shrink on scroll | The pill and the **+** button shrink while you scroll down and return when you scroll up. |
| Grows into a menu | The **+** button opens into its actions (`ExpandingFab`). |
| Swipe between tabs | Swipe left or right on any tab. Swiping right on Home opens the drawer. |
| Animated icons | Tab icons pop and morph from outline to filled, with a blur crossfade. |
| Search at the bottom | Activity has its search docked above the pill (`BottomSearch`), in thumb reach. |
| Push-over drawer | The menu (Accounts, Categories, Subscriptions, year plan, backup and so on) slides the screen aside. Drag from the left edge or tap the menu icon. |
| Collapsing title | Every screen has a large title that shrinks into the top bar as you scroll (`Screen title=...`). |
| Swipe back anywhere | On pushed screens, drag right from anywhere to go back. |

Buttons are keycaps (`Keycap` in `src/ui/motion.tsx`, used by `Button`, `Fab`, the PIN keypad): a squarer face that sits on a hard, darker bottom edge and sinks into it when pressed, then springs back. Primary is a navy face, secondary an outlined one, danger a red one, and ghost is just underlined text with a gold rule. Segmented controls are one outlined bar with a solid active segment, chips are squared tags, switches have a square knob, and colour pickers are tiles with a ring and a tick (`Swatch`). Text on any filled colour picks navy or white by contrast (`onColor`).

Look: a navy, teal, gold and grey palette (navy is the ink, teal means money in and good news, gold is the single highlight, grey is the ground; no bright blue), and Bricolage Grotesque for titles and figures (bundled, so it works offline). The Home balance is drawn as a banknote, with a rosette pattern and a gold security thread (`src/ui/Banknote.tsx`).

## Privacy model

| What | Where it goes |
|---|---|
| All your data | App-private storage on the phone |
| Google Drive sync (optional) | One backup file, uploaded **directly from the phone** to the app's hidden `appDataFolder` in **the user's own Drive**. Scope: `drive.appdata` only — the app can't see any other Drive files. |
| Encryption (optional) | Backup sealed on-device with AES-256-GCM, key from the user's passphrase via scrypt. Google stores only ciphertext. Passphrase kept in the OS keychain. |
| Receipt photos | Read on-device (Apple Vision on iPhone, ML Kit with the model bundled in the app on Android), deleted after reading, never uploaded |
| Exchange rates | The app ships with a built-in snapshot (`src/data/fallback-rates.json`), so conversion works with no internet; it can refresh from the free [fawazahmed0/exchange-api](https://github.com/fawazahmed0/exchange-api) (jsDelivr, Cloudflare fallback) when online, and you can set your own rate per currency. No user data is sent. |
| Analytics / ads / app server | None |

Two phones on the same Google account are merged record-by-record (newest edit wins, deletions are tombstones), so nothing is overwritten wholesale.

## Works without internet

Everything runs on the phone. Nothing in the app needs a connection:

| | Offline |
|---|---|
| Recording, dashboard, budgets, goals, year grid, salary split, subscriptions, split bills | ✅ all data is on the device |
| Receipt scanning | ✅ Apple Vision (iPhone) / ML Kit with the model **bundled in the app** (Android) — it adds a few MB to the APK but never downloads anything |
| Currency conversion | ✅ built-in rates, newer downloaded ones when available, and your own per-currency rates (**More → Exchange rates**) |
| Recurring entries and subscription charges | ✅ recorded when you open the app on or after the date |
| Google Drive sync (optional) | ⏳ waits quietly: the phone shows "offline", keeps everything locally, and syncs by itself (retrying after 1, 2, 4 … 15 minutes, and whenever you open the app) once there is a connection |

Only two things use the internet, and both are optional: refreshing exchange rates and Google Drive sync.

**Before a release build**, refresh the rates that ship inside the app:

```bash
node scripts/update-rates.mjs     # rewrites src/data/fallback-rates.json with today's rates
```

For installing on a phone use a standalone build (`--profile preview`), which carries its own code. The `development` profile loads its code from your computer, so it needs a network connection to that computer.

## Run it

```bash
npm install
npm test          # unit tests for split maths, balances, merge, encryption, recurring, insights
npm run typecheck
npm run lint
npx expo start --web   # quick UI preview in a browser (Drive sync is mobile-only)
```

Google Sign-In uses native code, so the phone app needs a **development build** (not Expo Go):

```bash
npx eas-cli@latest login
npx eas-cli@latest build --profile preview --platform android       # standalone APK you can install on your phone
npx expo start --dev-client   # only for the `development` profile: the app then loads its code from your computer
```

Use `--profile preview` for a standalone test APK, `--profile production` for the Play Store / App Store.

## Set up Google Drive sync

You only do this once, as the developer. Users never need any setup — they just tap **Connect Google Drive**.

1. **Google Cloud project** — at <https://console.cloud.google.com> create a project and enable the **Google Drive API**.
2. **OAuth consent screen** (Google Auth Platform) — type *External*, add the scope `https://www.googleapis.com/auth/drive.appdata`. This is a **non-sensitive** scope, so the app does not need Google's sensitive/restricted-scope security review. While in *Testing*, add your Google account as a test user; publish to production when ready.
3. **OAuth client IDs**
   - **Android**: package `com.selflesscompounding.app` + the SHA-1 of your signing key (`npx eas-cli@latest credentials`, or Play Console → App integrity once on Play).
   - **iOS**: bundle ID `com.selflesscompounding.app`. Copy its *iOS URL scheme* (`com.googleusercontent.apps.…`) into `app.json` → the `@react-native-google-signin/google-signin` plugin's `iosUrlScheme`.
   - **Web application**: needed by Google Sign-In on Android.
4. Paste the **Web** client ID (and the iOS one, if you build for iPhone) into the `env` block of each build profile in `eas.json`. Cloud builds do **not** upload gitignored files, so a local `.env` is only used by `npx expo start`. Client IDs are not secrets, so committing them is fine. (If you change the package / bundle ID in `app.json`, use the new one in step 3.)
5. Rebuild the app. The SHA-1 stays the same as long as EAS keeps using the same keystore.

## Project layout

```
src/
  app/            screens (Expo Router): (tabs)/index, activity, split, plan, more + modals
  lib/            pure logic, fully unit-tested
    split.ts        itemized / equal / exact / % / shares + tax, service, tip, discount, fees
    balances.ts     who-owes-whom per currency + fewest-payments settle-up
    ledger.ts       account balances, monthly summaries, recurring entries
    insights.ts     personalised tips + tips library
    allocation.ts   salary split: bucket amounts, rounding, planned-vs-actual
    presets.ts      ready-made salary splits
    yearplan.ts     year grid operations, cost of surviving, goals waterfall
    merge.ts        record-level merge for multi-device sync
    backup.ts       backup format + AES-256-GCM / scrypt encryption
    currencies.ts   ISO 4217 list with correct decimals
    defaults.ts     default categories / sub-categories / units
    receipt.ts      receipt OCR → items, tax, service, tip, total
  services/       device + network: storage, Google Drive, exchange rates, sync, keychain, receipt scan
modules/
  receipt-ocr/    local Expo native module: on-device OCR with line positions (Kotlin + Swift)
  state/          zustand store + derived hooks
  ui/             theme, components, SVG charts, pickers
```
