# Life Sim Tycoon (standalone game)

One real hour = one game day. Players start with $10,000, need food / energy / fitness, and build a living
through jobs, businesses and a real supply chain. Design document: "Life-sim tycoon: master game design".

No dependencies: Node 22.18+ (type stripping + `node:sqlite`).

```
npm start          # http://localhost:3100  (PORT, DB_PATH, ADMIN_KEY, LIFESIM_DEV=1 for the tick button)
npm test           # 26 tests (engine rules + HTTP)
node scripts/simulate.ts 100   # economy check: bot strategies over 100 game days
```

## What is built (first playable slice)

- **Clock**: global game day = `floor(now / 1h)`; finished days are settled once (idempotent), a long outage is capped
  (`maxCatchUp`, default 72). Settled on every request and by a 30 s timer.
- **Needs**: fullness, energy, fitness, health, weight; eating, resting at home, running, gym, clinic, hotel.
- **Catalogue** (`src/catalogue.ts`): 21 raw materials, 24 made goods with recipes (ore to steel to engine to car),
  50 business types, 22 careers, 6 places and 7 roads. All text in English, 中文 and Bahasa Indonesia.
- **Business life cycle**: admin-run until bought; owner picks brand name and prices (inside the admin's band), hires
  NPC staff, posts jobs for players, buys supplies, deposits cash. No cash for 3 days = back to the admin.
  A shop with no staff and an absent owner is closed.
- **Customers**: NPC demand per good is split between open shops with stock by price, distance and reputation.
  Admin-run factories and shops buy from player sellers first (up to 1.1 x wholesale), so players' raw goods have buyers.
- **Jobs and puzzles**: apply, commute each day, a shift puzzle (math / sequence / sort, by age band) gives a bonus on a win
  and a capped pay cut on a loss; not playing is neutral.
- **Travel and traffic**: walk / bus / train / car, fares and fuel, BPR congestion from commuting cars, late pay.
- **Law**: sales + property tax each month, income tax on wages; unpaid bills get late fees, interest, frozen assets, then
  arrest on day 8. Jail days = min(cap, base + repeats + unpaid / step), limited by age band (children never jailed,
  and pay no tax); 1 jail day = 1 real hour; bail per remaining day.
- **Admin API** (`x-admin-key`, off when `ADMIN_KEY` is unset): change any numeric setting, override prices, overview.
- **Web app** (`web/`): home, map and traffic, shops, work, my business, law, ranking, admin.

## Not built yet (from the design)

Marriage and digital children, dating, gifts, player chat and moderation, 3D city, stock market, vehicles beyond one
car (yachts, planes), property plots and leases, auctions and resale between players, trucking / delivery time,
bus and train companies, police and tax-officer jobs, top-up shop, real-time push. Storage is one JSON snapshot in
SQLite; the plan is Postgres tables behind the same engine.

## Balance note

`scripts/simulate.ts` shows the early game is tight: a job barely beats living costs, and a starter farm or shop
roughly breaks even over 100 days. Tune with the admin settings (wages, prices, demand, rent) before opening to players.
