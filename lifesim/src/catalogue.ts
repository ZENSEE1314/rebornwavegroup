import type {
  BusinessTypeDef, CareerDef, GoodDef, Lang, Names, PlaceDef, Recipe, RoadDef, ServiceDef, Settings,
} from "./types.ts";

const N = (en: string, zh: string, id: string): Names => ({ en, zh, id });

// ---------- raw materials (tier 0): id, en, zh, id, wholesale ----------
const RAW: [string, string, string, string, number][] = [
  ["rice", "Rice", "大米", "Beras", 1.0],
  ["wheat", "Wheat", "小麦", "Gandum", 0.8],
  ["vegetables", "Vegetables", "蔬菜", "Sayuran", 1.0],
  ["fruit", "Fruit", "水果", "Buah", 1.2],
  ["eggs", "Eggs", "鸡蛋", "Telur", 0.8],
  ["milk", "Milk", "牛奶", "Susu", 1.0],
  ["meat", "Meat", "肉", "Daging", 3.0],
  ["sugarcane", "Sugar cane", "甘蔗", "Tebu", 0.6],
  ["cotton", "Cotton", "棉花", "Kapas", 1.0],
  ["rubber", "Rubber", "橡胶", "Karet", 2.0],
  ["logs", "Logs", "原木", "Kayu gelondongan", 2.0],
  ["fish", "Fish", "鱼", "Ikan", 2.5],
  ["iron_ore", "Iron ore", "铁矿石", "Bijih besi", 3.0],
  ["copper_ore", "Copper ore", "铜矿石", "Bijih tembaga", 4.0],
  ["bauxite", "Bauxite", "铝土矿", "Bauksit", 3.0],
  ["coal", "Coal", "煤", "Batu bara", 2.0],
  ["sand", "Sand", "沙", "Pasir", 0.5],
  ["limestone", "Limestone", "石灰石", "Batu kapur", 0.6],
  ["gold_ore", "Gold ore", "金矿石", "Bijih emas", 40],
  ["lithium", "Lithium", "锂", "Litium", 15],
  ["crude_oil", "Crude oil", "原油", "Minyak mentah", 1.5],
];

// ---------- made goods: id, en, zh, id, tier, recipe ----------
const R = (inputs: Record<string, number>, out: number, labour: number): Recipe => ({ inputs, out, labour });
const MADE: [string, string, string, string, 1 | 2 | 3, Recipe][] = [
  ["steel", "Steel", "钢", "Baja", 1, R({ iron_ore: 2, coal: 1 }, 1, 0.5)],
  ["electricity", "Electricity", "电力", "Listrik", 1, R({ coal: 1 }, 2, 0.3)],
  ["aluminium", "Aluminium", "铝", "Aluminium", 1, R({ bauxite: 2, electricity: 1 }, 1, 0.5)],
  ["copper", "Copper", "铜", "Tembaga", 1, R({ copper_ore: 2, electricity: 1 }, 1, 0.5)],
  ["glass", "Glass", "玻璃", "Kaca", 1, R({ sand: 2 }, 1, 0.4)],
  ["cement", "Cement", "水泥", "Semen", 1, R({ limestone: 2, coal: 1 }, 1, 0.4)],
  ["petrol", "Petrol", "汽油", "Bensin", 1, R({ crude_oil: 1 }, 2, 0.3)],
  ["diesel", "Diesel", "柴油", "Solar", 1, R({ crude_oil: 1 }, 2, 0.3)],
  ["plastic", "Plastic", "塑料", "Plastik", 1, R({ crude_oil: 1 }, 1, 0.3)],
  ["timber", "Timber", "木材", "Kayu", 1, R({ logs: 1 }, 1, 0.4)],
  ["fabric", "Fabric", "布料", "Kain", 1, R({ cotton: 2 }, 1, 0.5)],
  ["flour", "Flour", "面粉", "Tepung", 1, R({ wheat: 2 }, 1, 0.3)],
  ["packed_rice", "Packed rice", "包装大米", "Beras kemasan", 1, R({ rice: 1 }, 1, 0.3)],
  ["sugar", "Sugar", "糖", "Gula", 1, R({ sugarcane: 2 }, 1, 0.3)],
  ["battery", "Battery", "电池", "Baterai", 2, R({ lithium: 1, copper: 1 }, 1, 2)],
  ["engine", "Engine", "发动机", "Mesin", 2, R({ steel: 4, aluminium: 2, copper: 1 }, 1, 8)],
  ["body_panel", "Body panel", "车身板", "Panel bodi", 2, R({ steel: 3, aluminium: 1 }, 1, 4)],
  ["wiring", "Wiring", "线束", "Kabel", 2, R({ copper: 2, plastic: 1 }, 1, 2)],
  ["tyre", "Tyre", "轮胎", "Ban", 2, R({ rubber: 2, plastic: 1 }, 1, 1)],
  ["window", "Car window", "车窗", "Jendela mobil", 2, R({ glass: 1 }, 1, 1)],
  ["seat", "Seat", "座椅", "Jok", 2, R({ fabric: 2, plastic: 1 }, 1, 1)],
  ["car", "Car", "汽车", "Mobil", 3, R({ engine: 1, body_panel: 1, wiring: 1, tyre: 4, window: 4, seat: 2, battery: 1 }, 1, 120)],
  ["meal", "Meal", "饭菜", "Makanan", 3, R({ packed_rice: 1, eggs: 1 }, 1, 1)],
  ["bread", "Bread", "面包", "Roti", 3, R({ flour: 1, eggs: 1, sugar: 1 }, 2, 0.5)],
];

// goods people buy, with a reference price and how full they make you
const CONSUMER: Record<string, { ref?: number; fullness?: number }> = {
  fruit: { ref: 2.5, fullness: 8 },
  vegetables: { ref: 2.2, fullness: 8 },
  eggs: { ref: 1.8, fullness: 10 },
  milk: { ref: 2.2, fullness: 8 },
  meat: { ref: 6.5, fullness: 14 },
  packed_rice: { ref: 2.8, fullness: 18 },
  bread: { ref: 5, fullness: 14 },
  meal: { ref: 8, fullness: 35 },
  petrol: { ref: 2.4 },
  diesel: { ref: 2.4 },
  car: {},
};

const r2 = (x: number) => Math.round(x * 100) / 100;

function buildGoods(): Record<string, GoodDef> {
  const goods: Record<string, GoodDef> = {};
  for (const [id, en, zh, idn, w] of RAW) {
    goods[id] = { id, names: N(en, zh, idn), tier: 0, wholesale: w, ref: 0, min: 0, max: 0, consumer: false };
  }
  for (const [id, en, zh, idn, tier, recipe] of MADE) {
    const cost = Object.entries(recipe.inputs).reduce((s, [g, q]) => s + q * (goods[g]?.wholesale ?? 0), 0);
    goods[id] = {
      id, names: N(en, zh, idn), tier,
      wholesale: r2((cost / recipe.out) * 1.3 + recipe.labour / recipe.out),
      ref: 0, min: 0, max: 0, consumer: false, recipe,
    };
  }
  for (const g of Object.values(goods)) {
    const c = CONSUMER[g.id];
    g.consumer = !!c;
    g.ref = r2(c?.ref ?? g.wholesale * (c ? 1.25 : 1.4));
    g.min = r2(g.ref * 0.5);
    g.max = r2(g.ref * 2);
    if (c?.fullness) g.fullness = c.fullness;
  }
  return goods;
}
export const GOODS: Record<string, GoodDef> = buildGoods();

export const SERVICES: Record<string, ServiceDef> = {
  workout: { id: "workout", names: N("Gym workout", "健身", "Latihan gym"), ref: 6, min: 3, max: 12, effect: { fitness: 12, energy: -10 } },
  medical: { id: "medical", names: N("Medical treatment", "治疗", "Perawatan medis"), ref: 40, min: 20, max: 80, effect: { health: 50 } },
  hotel_rest: { id: "hotel_rest", names: N("Hotel rest", "酒店休息", "Istirahat hotel"), ref: 25, min: 12, max: 50, effect: { energy: 70 } },
};

// ---------- careers ----------
export const CAREERS: Record<string, CareerDef> = {};
const C = (id: string, en: string, zh: string, idn: string, sector: string, puzzle: CareerDef["puzzle"], entryWage: number) => {
  CAREERS[id] = { id, names: N(en, zh, idn), sector, puzzle, entryWage: Math.round(entryWage * 1.5) };
};
C("miner", "Miner", "矿工", "Penambang", "mining", "sequence", 38);
C("driller", "Driller", "钻井工", "Pengebor", "mining", "sequence", 42);
C("farmhand", "Farmhand", "农场工人", "Buruh tani", "farming", "math", 30);
C("fisher", "Fisher", "渔民", "Nelayan", "farming", "math", 32);
C("lumberjack", "Lumberjack", "伐木工", "Penebang kayu", "farming", "math", 33);
C("operator", "Machine operator", "机器操作员", "Operator mesin", "factory", "sort", 40);
C("mechanic", "Mechanic", "机械师", "Mekanik", "vehicles", "sort", 45);
C("salesperson", "Salesperson", "销售员", "Tenaga penjualan", "vehicles", "math", 42);
C("driver", "Driver", "司机", "Pengemudi", "transport", "sequence", 38);
C("cashier", "Cashier", "收银员", "Kasir", "retail", "math", 30);
C("cook", "Cook", "厨师", "Juru masak", "food", "sort", 34);
C("stock_clerk", "Stock clerk", "仓管员", "Petugas stok", "retail", "sort", 30);
C("trainer", "Fitness trainer", "健身教练", "Pelatih kebugaran", "health", "math", 36);
C("nurse", "Nurse", "护士", "Perawat", "health", "sequence", 44);
C("receptionist", "Receptionist", "前台", "Resepsionis", "hospitality", "math", 30);
C("builder", "Builder", "建筑工", "Pekerja bangunan", "building", "sort", 40);
export const POLICE_CAREERS = ["police", "traffic_officer", "tax_officer", "inspector", "security_guard", "prison_guard"];
C("police", "Police officer", "警察", "Polisi", "public", "sequence", 46);
C("traffic_officer", "Traffic officer", "交警", "Polisi lalu lintas", "public", "sequence", 44);
C("tax_officer", "Tax officer", "税务员", "Petugas pajak", "public", "math", 46);
C("inspector", "Inspector", "检查员", "Inspektur", "public", "sequence", 44);
C("security_guard", "Security guard", "保安", "Satpam", "public", "sequence", 34);
C("prison_guard", "Prison guard", "监狱看守", "Sipir", "public", "sort", 40);

// ---------- business types ----------
const FARM = N("farm", "农场", "Pertanian");
const MINE = N("mine", "矿场", "Tambang");
const WORKS = N("factory", "工厂", "Pabrik");
const compose = (good: Names, suf: Names): Names => ({
  en: `${good.en} ${suf.en}`.trim(),
  zh: `${good.zh}${suf.zh}`,
  id: `${suf.id} ${good.id}`.trim(),
});

export const BUSINESS_TYPES: Record<string, BusinessTypeDef> = {};
const addType = (t: BusinessTypeDef) => { BUSINESS_TYPES[t.id] = t; };

// producers: [good, suffix, zone, price, perStaff, career]
const PRODUCERS: [string, Names, string, number, number, string, 1 | 2 | 3][] = [
  ["rice", FARM, "farmland", 2200, 40, "farmhand", 1], ["wheat", FARM, "farmland", 2200, 40, "farmhand", 1],
  ["vegetables", FARM, "farmland", 2000, 40, "farmhand", 1], ["fruit", FARM, "farmland", 2400, 35, "farmhand", 1],
  ["eggs", FARM, "farmland", 2200, 45, "farmhand", 1], ["milk", FARM, "farmland", 2600, 35, "farmhand", 1],
  ["meat", FARM, "farmland", 3200, 14, "farmhand", 1], ["sugarcane", FARM, "farmland", 2000, 50, "farmhand", 1],
  ["cotton", FARM, "farmland", 2200, 40, "farmhand", 2], ["rubber", FARM, "farmland", 2800, 30, "farmhand", 2],
  ["logs", N("forestry", "林场", "Kehutanan"), "farmland", 3000, 30, "lumberjack", 2],
  ["fish", N("fishing boat", "渔船", "Kapal nelayan"), "harbor", 3200, 25, "fisher", 1],
  ["iron_ore", MINE, "mountains", 4500, 30, "miner", 2], ["copper_ore", MINE, "mountains", 5000, 25, "miner", 2],
  ["bauxite", MINE, "mountains", 4500, 30, "miner", 2], ["coal", MINE, "mountains", 4200, 35, "miner", 2],
  ["sand", N("pit", "采沙场", "Tambang pasir"), "mountains", 2500, 60, "miner", 2],
  ["limestone", N("quarry", "采石场", "Tambang batu"), "mountains", 3000, 50, "miner", 2],
  ["gold_ore", MINE, "mountains", 14000, 3, "miner", 3], ["lithium", MINE, "mountains", 9000, 8, "miner", 3],
  ["crude_oil", N("oil field", "油田", "Ladang minyak"), "harbor", 9000, 30, "driller", 2],
];
for (const [good, suf, zone, price, per, career, wave] of PRODUCERS) {
  const g = GOODS[good]!;
  addType({
    id: `${good}_source`, names: good === "gold_ore" || /ore|bauxite|coal|lithium/.test(good) ? compose(g.names, MINE) : compose(g.names, suf),
    kind: "producer", price, upkeep: r2(price / 120), slots: 3, zone, career, wave, produces: good, perStaff: per, sells: [good],
  });
}
// processors: one factory for each made good that is not a shop item
const SHOP_MADE = new Set(["meal", "bread"]);
for (const [id, , , , tier, recipe] of MADE) {
  if (SHOP_MADE.has(id)) continue;
  const g = GOODS[id]!;
  addType({
    id: `${id}_works`, names: compose(g.names, WORKS), kind: "processor",
    price: Math.round((2800 + recipe.labour * 40 + tier * 1800) / 100) * 100, upkeep: 0, slots: 3,
    zone: "industrial", career: "operator", wave: tier === 1 ? 1 : id === "car" || tier === 2 ? 2 : 3, makes: [id], sells: [id],
  });
}
for (const t of Object.values(BUSINESS_TYPES)) if (t.kind === "processor") t.upkeep = r2(t.price / 120);

const retail = (id: string, en: string, zh: string, idn: string, price: number, zone: string, career: string, wave: 1 | 2 | 3,
  extra: Partial<BusinessTypeDef>) =>
  addType({ id, names: N(en, zh, idn), kind: "retail", price, upkeep: r2(price / 120), slots: 3, zone, career, wave, ...extra });

retail("grocery", "Grocery", "杂货店", "Toko kelontong", 3000, "downtown", "cashier", 1,
  { sells: ["fruit", "vegetables", "eggs", "milk", "meat", "packed_rice", "bread"] });
retail("cafe", "Cafe", "咖啡馆", "Kafe", 3500, "downtown", "cook", 1,
  { sells: ["meal", "bread"], makes: ["meal", "bread"] });
retail("fuel_station", "Fuel station", "加油站", "SPBU", 8000, "downtown", "cashier", 1, { sells: ["petrol", "diesel"] });
retail("car_dealer", "Car dealer", "汽车经销商", "Dealer mobil", 12000, "downtown", "salesperson", 2, { sells: ["car"] });
addType({ id: "gym", names: N("Gym", "健身房", "Pusat kebugaran"), kind: "service", price: 5000, upkeep: 40, slots: 3, zone: "residential", career: "trainer", wave: 1, services: ["workout"] });
addType({ id: "clinic", names: N("Clinic", "诊所", "Klinik"), kind: "service", price: 7000, upkeep: 58, slots: 3, zone: "downtown", career: "nurse", wave: 1, services: ["medical"] });
addType({ id: "hotel", names: N("Hotel", "酒店", "Hotel"), kind: "service", price: 9000, upkeep: 75, slots: 3, zone: "downtown", career: "receptionist", wave: 1, services: ["hotel_rest"] });

// types in the design that are not built yet (shown as planned)
export const PLANNED_TYPES = [
  "Bus company", "Train company", "Taxi", "Trucking and delivery", "Construction company", "Real estate agent",
  "Parts shop and garage", "Clothing shop", "Electronics shop", "Furniture shop", "Jewellery shop", "Bank",
  "School and training centre", "Marina", "Airport", "Boat yard", "Aircraft factory",
];

// ---------- map ----------
export const PLACES: PlaceDef[] = [
  { id: "downtown", names: N("Downtown", "市中心", "Pusat kota"), weight: 0.3 },
  { id: "residential", names: N("Residential", "住宅区", "Perumahan"), weight: 0.4 },
  { id: "industrial", names: N("Industrial", "工业区", "Kawasan industri"), weight: 0.1 },
  { id: "harbor", names: N("Harbor", "港口", "Pelabuhan"), weight: 0.1 },
  { id: "farmland", names: N("Farmland", "农田", "Lahan pertanian"), weight: 0.05 },
  { id: "mountains", names: N("Mountains", "山区", "Pegunungan"), weight: 0.05 },
];
export const ROADS: RoadDef[] = [
  { a: "downtown", b: "residential", km: 4, capacity: 120 },
  { a: "downtown", b: "industrial", km: 6, capacity: 100 },
  { a: "downtown", b: "harbor", km: 5, capacity: 100 },
  { a: "residential", b: "farmland", km: 10, capacity: 80 },
  { a: "industrial", b: "farmland", km: 8, capacity: 80 },
  { a: "industrial", b: "mountains", km: 15, capacity: 60 },
  { a: "harbor", b: "industrial", km: 7, capacity: 80 },
];

// ---------- default admin settings ----------
export function defaultSettings(): Settings {
  return {
    startCash: 10000,
    maxCatchUp: 72,
    ticksPerMonth: 30,
    npcScale: 1,
    npcDemand: {
      fruit: 30, vegetables: 30, eggs: 25, milk: 15, meat: 10, packed_rice: 30, bread: 20, meal: 40, petrol: 30, diesel: 5,
      car: 1, workout: 15, medical: 3, hotel_rest: 10,
    },
    needs: { fullnessDecay: 25, energyDecay: 12, fitnessDecay: 1.5, homeRent: 10 },
    tax: { incomePct: 5, salesPct: 6, propertyPct: 1 },
    law: {
      graceDays: 3, warnDays: 7, arrestDay: 8, lateFeePct: 1, interestPct: 0.5,
      jailBase: 2, jailStep: 1000, jailCap: 14, repeatExtra: 1, bailFeePct: 10,
      ageCap: { child: 0, teen: 3, adult: 14 },
    },
    transport: {
      secPerKm: { walk: 40, bus: 12, train: 8, car: 6 },
      fare: { bus: { base: 1, perKm: 0.3 }, train: { base: 1.5, perKm: 0.4 } },
      energyPerKm: { walk: 1.5, bus: 0.5, train: 0.4, car: 0.3 },
      fuelPerKm: 0.05,
      tank: 40,
      carUpkeep: 6,
      waitSec: { walk: 0, bus: 20, train: 15, car: 0 },
      trafficScale: 25,
      bpr: { alpha: 0.15, beta: 4 },
      allowedLateSec: 120,
      lateScaleSec: 600,
    },
    work: { wageMin: 0.5, wageMax: 2.5, puzzleBonusPct: 10, puzzlePenaltyPct: 15, unpaidQuit: 3 },
    market: { priceSens: 3, distSens: 0.04, repSens: 0.5, perStaffCustomers: 60, adminBatches: 40 },
    shopMargin: 0.9,
    gov: {
      termDays: 30, nominationDays: 3, votingDays: 3, firstElectionAfter: 5, maxTerms: 2, voterTeens: 1,
      minRepCandidate: 40, taxCooldown: 3, activeWindowDays: 3,
      limits: {
        maxIncomePct: 20, maxSalesPct: 15, maxPropertyPct: 3, maxPatrol: 300,
        maxSalary: { president: 150, finance: 100, justice: 100, interior: 100, police: 60, prosecutor: 70, judge: 80 },
      },
      caps: { police: 20, prosecutor: 9, judge: 9 },
    },
    crime: {
      pickpocketPct: 5, pickpocketCap: 200, robShopPct: 20, robShopCap: 1000, adminShopLoot: 150, embezzleCap: 500,
      success: { pickpocket: 0.55, rob_shop: 0.5, embezzle: 0.7 }, staffPenalty: 0.25,
      evidence: { pickpocket: 25, rob_shop: 40, embezzle: 20 },
      autoCapPolice: 45, autoCapNpc: 65, referMin: 30, chargeMin: 50, convictMin: 60,
      statuteDays: 10, voteDays: 4, discoverPct: 8, investigateGain: 20, investigateFail: 5,
      penal: { pickpocket: { min: 1, max: 3, fine: 2 }, rob_shop: { min: 2, max: 6, fine: 2 }, embezzle: { min: 3, max: 10, fine: 3 } },
    },
  };
}

export const t = (n: Names, lang: Lang) => n[lang] ?? n.en;
