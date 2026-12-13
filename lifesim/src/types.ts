export type Lang = "en" | "zh" | "id";
export type Names = Record<Lang, string>;
export type AgeBand = "child" | "teen" | "adult";
export type Mode = "walk" | "bus" | "train" | "car";

export interface Recipe {
  inputs: Record<string, number>;
  out: number;
  labour: number;
}

export interface GoodDef {
  id: string;
  names: Names;
  tier: 0 | 1 | 2 | 3;
  wholesale: number; // admin price when bought from a wholesaler
  ref: number; // reference retail price
  min: number; // lowest price an owner may set
  max: number; // highest price an owner may set
  consumer: boolean; // sold to people (NPC demand + player purchases)
  fullness?: number; // fullness restored when eaten
  recipe?: Recipe;
}

export interface ServiceDef {
  id: string;
  names: Names;
  ref: number;
  min: number;
  max: number;
  effect: { fitness?: number; energy?: number; health?: number };
}

export type BusinessKind = "producer" | "processor" | "retail" | "service";

export interface BusinessTypeDef {
  id: string;
  names: Names;
  kind: BusinessKind;
  price: number; // admin purchase price
  upkeep: number; // rent + upkeep per game day
  slots: number; // staff slots
  zone: string; // where it is built
  career: string; // career id of its workers
  wave: 1 | 2 | 3;
  produces?: string; // producer: raw good
  perStaff?: number; // producer: units per present staff per day
  makes?: string[]; // processor / cafe: goods it can make from stock
  sells?: string[]; // goods listed for sale
  services?: string[]; // service ids
}

export interface CareerDef {
  id: string;
  names: Names;
  sector: string;
  puzzle: PuzzleKind;
  entryWage: number;
}

export type PuzzleKind = "math" | "sequence" | "sort";

export interface PlaceDef {
  id: string;
  names: Names;
  weight: number; // share of NPC customers living here
}

export interface RoadDef {
  a: string;
  b: string;
  km: number;
  capacity: number; // vehicles per hour before it jams
}

export interface Settings {
  startCash: number;
  maxCatchUp: number;
  ticksPerMonth: number;
  npcScale: number;
  npcDemand: Record<string, number>;
  needs: { fullnessDecay: number; energyDecay: number; fitnessDecay: number; homeRent: number };
  tax: { incomePct: number; salesPct: number; propertyPct: number };
  law: {
    graceDays: number;
    warnDays: number;
    arrestDay: number;
    lateFeePct: number;
    interestPct: number;
    jailBase: number;
    jailStep: number;
    jailCap: number;
    repeatExtra: number;
    bailFeePct: number;
    ageCap: Record<AgeBand, number>; // max jail days per age band (0 = payment plan only)
  };
  transport: {
    secPerKm: Record<Mode, number>;
    fare: { bus: { base: number; perKm: number }; train: { base: number; perKm: number } };
    energyPerKm: Record<Mode, number>;
    fuelPerKm: number;
    tank: number;
    carUpkeep: number;
    waitSec: Record<Mode, number>;
    trafficScale: number;
    bpr: { alpha: number; beta: number };
    allowedLateSec: number;
    lateScaleSec: number;
  };
  work: { wageMin: number; wageMax: number; puzzleBonusPct: number; puzzlePenaltyPct: number; unpaidQuit: number };
  market: { priceSens: number; distSens: number; repSens: number; perStaffCustomers: number; adminBatches: number };
  shopMargin: number; // admin-run buyback of raw goods vs wholesale
  gov: {
    termDays: number; nominationDays: number; votingDays: number; firstElectionAfter: number; maxTerms: number;
    voterTeens: number; // 1 = teens may vote
    minRepCandidate: number; taxCooldown: number; activeWindowDays: number;
    limits: { maxIncomePct: number; maxSalesPct: number; maxPropertyPct: number; maxPatrol: number; maxSalary: Record<string, number> };
    caps: Record<string, number>; // most players per public role
  };
  crime: {
    pickpocketPct: number; pickpocketCap: number; robShopPct: number; robShopCap: number; adminShopLoot: number; embezzleCap: number;
    success: Record<string, number>; staffPenalty: number; evidence: Record<string, number>;
    autoCapPolice: number; autoCapNpc: number; referMin: number; chargeMin: number; convictMin: number;
    statuteDays: number; voteDays: number; discoverPct: number; investigateGain: number; investigateFail: number;
    penal: Record<string, { min: number; max: number; fine: number }>;
  };
}

export interface StaffMember {
  id: string;
  kind: "npc" | "player";
  playerId?: string;
  wage: number;
  unpaid: number;
}

export interface Business {
  id: string;
  type: string;
  name: string;
  ownerId: string | null; // null = run by the admin
  place: string;
  cash: number;
  stock: Record<string, number>;
  prices: Record<string, number>; // goods and services
  staff: StaffMember[];
  vacancyWage: number | null; // posted job for players
  rep: number;
  unpaidDays: number;
  activeTick: number; // owner worked here in this game day
  periodRevenue: number;
  periodCosts: number;
  soldToday: Record<string, number>;
  boughtPrice: number;
}

export interface TaxBill {
  id: string;
  kind: "sales" | "property";
  amount: number;
  issuedTick: number;
  dueTick: number;
  paid: boolean;
  fees: number; // late fees + interest added so far
  note: string;
}

export interface Vehicle {
  fuel: number;
  tank: number;
}

export interface Needs {
  fullness: number;
  energy: number;
  fitness: number;
  health: number;
  weight: number;
}

export interface PuzzleIssue {
  id: string;
  kind: PuzzleKind;
  prompt: string;
  answer: string;
  expiresAt: number;
  tick: number;
}

export interface LedgerEntry {
  tick: number;
  amount: number; // + in, - out
  reason: string;
  note?: string;
  balance: number;
}

export interface Player {
  id: string;
  name: string;
  token: string;
  ageBand: AgeBand;
  cash: number;
  needs: Needs;
  inventory: Record<string, number>;
  place: string;
  home: string;
  travel: { to: string; mode: Mode; arriveAt: number } | null;
  commuteMode: Mode;
  jobBusinessId: string | null;
  vehicle: Vehicle | null;
  reputation: number;
  bills: TaxBill[];
  offences: number;
  jailUntilTick: number; // 0 = free
  autoPay: boolean;
  activeTick: number;
  restedTick: number;
  workoutTick: number;
  puzzle: PuzzleIssue | null;
  shiftResult: { tick: number; result: "win" | "lose" } | null;
  ledger: LedgerEntry[];
  createdAt: number;
  lastTickApplied: number;
  log: { tick: number; text: string }[];
  crimeTick: number;
  lastConvictionDay: number;
  invPuzzle: { id: string; crimeId: string; answer: string; expiresAt: number } | null;
}

export type Office = "president" | "finance" | "justice" | "interior";
export type Role = "police" | "prosecutor" | "judge";
export interface OfficeSeat { holder: string | null; since: number; terms: number }
export interface Election {
  ns: number; // nomination opens
  vs: number; // voting opens
  ve: number; // term of the winners starts
  tallied: boolean;
  candidates: { office: Office; playerId: string; voters: string[] }[];
  voted: Record<string, Office[]>;
}
export interface Service { playerId: string; role: Role; status: "pending" | "active"; since: number }
export interface Gov {
  treasury: number;
  collected: number; // all tax and fines ever received
  offices: Record<Office, OfficeSeat>;
  termEnd: number;
  election: Election;
  salary: Record<Office | Role, number>;
  patrol: number; // daily spending on NPC patrols
  patrolPaid: number; // what was really spent yesterday
  services: Service[];
  taxChangedDay: number;
  news: { day: number; key: string; args: string[] }[];
}

export type CrimeKind = "pickpocket" | "rob_shop" | "embezzle";
export interface Crime {
  id: string;
  kind: CrimeKind;
  perpId: string;
  victimKind: "player" | "business" | "gov";
  victimId: string | null;
  amount: number;
  day: number;
  place: string;
  evidence: number; // 0-100
  reported: boolean;
  caught: boolean; // caught in the act
  status: "open" | "referred" | "closed";
  outcome: "none" | "convicted" | "acquitted" | "dropped" | "unsolved";
  caseId: string | null;
  investigators: Record<string, number>; // officer id -> last day investigated
}
export interface Case {
  id: string;
  crimeId: string;
  accusedId: string;
  stage: "charging" | "trial" | "closed";
  panel: string[]; // player prosecutors / judges on this stage
  npcSeats: number;
  votes: Record<string, string>;
  days: Record<string, number>;
  deadline: number;
  opened: number;
  result: "guilty" | "not_guilty" | "dropped" | null;
  sentence: number;
}

export interface World {
  version: 1;
  startedAt: number;
  tick: number; // last tick applied
  settings: Settings;
  places: PlaceDef[];
  roads: RoadDef[];
  businesses: Business[];
  players: Player[];
  treasury: { created: number; removed: number };
  traffic: Record<string, number>; // road key -> vehicles last tick
  stats: { npcSales: number; tickCount: number };
  nextId: number;
  prices: Record<string, { wholesale: number; ref: number; min: number; max: number }>; // admin price overrides
  gov: Gov;
  crimes: Crime[];
  cases: Case[];
}
