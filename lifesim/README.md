# Life Sim Tycoon (standalone game)

One real hour = one game day. Players start with $10,000, need food / energy / fitness, and build a living
through jobs, businesses and a real supply chain. Design document: "Life-sim tycoon: master game design".

No dependencies: Node 22.18+ (type stripping + `node:sqlite`).

```
npm start          # http://localhost:3100  (PORT, DB_PATH, ADMIN_KEY, LIFESIM_DEV=1 for the tick button)
npm test           # 47 tests (engine rules, government, justice, HTTP)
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
- **Government (players in charge)**: every 30 game days there is an election for president, finance, justice and interior
  minister (3 days to register, 3 days to vote; adults stand, teens and adults vote; term limit; ties by lot). Tax, fines and bail
  flow into the **government treasury**. The president sets tax rates and the finance minister sets officials' pay and the patrol
  budget, both inside the admin's constitutional limits (`settings.gov.limits`). Police, prosecutors and judges apply for a role and
  are approved by the interior or justice minister (a caretaker NPC government accepts while the office is vacant). Officials are
  paid from the treasury while they are active, and lose their office when jailed.
- **Crime and courts**: adults can pickpocket another adult, rob a shop, or (officials) embezzle from the treasury; failing means
  caught in the act. Evidence (0-100) decides what can happen: the city's own police only gather evidence up to a cap (45 with
  real officers on the force, 65 without), real police raise it by solving investigation puzzles; a case needs 30 to be sent up,
  prosecutors vote to charge (3 seats, majority), judges vote guilty / not guilty and each proposes jail days inside the penal range
  (the middle value is the sentence). Seats nobody fills are voted by NPC officials who follow the evidence (charge at 50, convict
  at 60). A conviction means jail, a fine to the treasury, repayment to the victim, lower reputation and loss of office.
  Crimes lapse after 10 days with no case. Children and teens can never commit or suffer crime.
- **Admin API** (`x-admin-key`, off when `ADMIN_KEY` is unset): change any numeric setting, override prices, overview.
- **Web app** (`web/`): home, map and traffic, shops, work, my business, law, ranking, admin.

## Not built yet (from the design)

Marriage and digital children, dating, gifts, player chat and moderation, 3D city, stock market, appeals, impeachment and
recall votes, bribery, a defence lawyer for the accused, vehicles beyond one
car (yachts, planes), property plots and leases, auctions and resale between players, trucking / delivery time,
bus and train companies, tax-officer jobs, top-up shop, real-time push. Storage is one JSON snapshot in
SQLite; the plan is Postgres tables behind the same engine.

## Balance note

`scripts/simulate.ts` shows the early game is tight: a job barely beats living costs, and a starter farm or shop
roughly breaks even over 100 days. Tune with the admin settings (wages, prices, demand, rent) before opening to players.
