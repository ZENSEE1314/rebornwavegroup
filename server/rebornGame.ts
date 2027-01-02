// Reborn Wave gamified economy: pet lifecycle, spin-the-wheel, support/FAQ, admin config.
import { inEveryDataSpace } from "./tenantSpace";
import { randomUUID, timingSafeEqual } from "node:crypto";
import type { Express, Request, Response } from "express";
import { accrueEnergy } from "./petEnergy";
import { and, asc, desc, eq, getTableColumns, gte, lt, ne, sql, inArray, isNotNull, isNull, notInArray, notLike } from "drizzle-orm";
import { db } from "./db";
import { currentTenant, homeCompanySlug, DEFAULT_COMPANY_SLUG, IS_REBORN_DEPLOYMENT } from "./tenantContext";
import { registerClientErrorRoute } from "./errorWatch";
import { giftLevels, levelConfigs, levelCurve, MAX_LEVEL, GIFT_LEVELS_SINCE_KEY } from "./giftLevels";
import { FREE_START_TX_TYPE, SIGNUP_KGOLD_KEY, freeStartDescription } from "./signupKgold";
import { getCheckinConfig, saveCheckinConfig, checkinState, doCheckin, checkinStats, CYCLE_DAYS, WEEK_DAYS } from "./dailyCheckin";
import { packageFields, parseItemIds, memberWallet, quoteBill, spendPackageCredit, restorePackageCredit, issuePackages, refundPackagesOfTicket, takePackageUses, listActivePackages } from "./memberPackages";
import { payReferralCommission, reverseReferralCommission } from "./referralCommission";
import { agencyBase, cleanAgencyRates } from "@shared/agencyCommission";
import { registerPuzzleRoutes, recordSpend, voidSpend, restoreSpend } from "./puzzleEggs";
import { TOPUP_PACKAGES_KEY, cleanTopUpPackages } from "@shared/topUpPackages";
import { planSplit, readSplit, type SplitPlan } from "@shared/payments";
import { spendByStaff } from "@shared/expenseByStaff";
import { cleanSetup, dayCommission, nextTierAfter, readSetup, tierRanges, type TiersProblem } from "@shared/dailyCommission";
import { clampStartDay, labelOfDay, periodOf } from "@shared/payPeriod";
import { isPartnerAdmin, partnerAdminIds, setPartnerAdmin } from "./viewOnlyGuard";
import { companyCountry, companyMoney, roundMoney } from "./companyMoney";
import { formatMoneyIn, countryOf } from "@shared/countries";
import { payrollBonus, type BonusSettings } from "./payrollBonus";
import { RECEIPT_QR_KINDS, receiptQrText } from "@shared/receiptQr";
import { parseReceiptText } from "@shared/receiptText";
import { MAX_PERCENT, canEarn, commissionFor, commissionForPart, eligibleStaffOf, ruleOf, splitPartsOf } from "@shared/itemCommission";
import { cleanDays, clockInZone, dealOf, freeUnitsFor, freeUnitsGiven, type DealState, hasHappyWindow, inHappyHours, isHappyNow, isOffHours, isValidClock, MAX_DEAL_QTY, salePriceNow } from "@shared/happyHour";
import { bulkFreeDrinkPlan, cleanBulkProductIds, cleanFreeChoices, freeAllowance, freeDrinkConfig, isFreeDrinkChoice, parseFreeDrinkIds } from "@shared/freeDrinks";
import { CUSTOM_PALETTE, DEFAULT_APP_SKIN, DEFAULT_CUSTOM_COLOURS, cleanAppColours, isAppFont, isAppSkin, isPaletteChoice } from "@shared/appSkins";
import { cleanPayrollRules, computeContributions, defaultPayrollRules, asResidency } from "@shared/payrollRules";
import { storage } from "./storage";
import { isBrandImage } from "./pageBrand";
import { requireAuth, getUserId } from "./multiAuth";
import { isReferralHeld, referralReleaseAt } from "@shared/referral";
import { capOf, cleanStaffPriceCaps, emptyStaffPriceCaps, staffPriceModeFor, type StaffPriceCaps, type StaffPriceMode } from "@shared/staffPriceCap";
import bcrypt from "bcryptjs";
import { sendEmail } from "./emailService";
import { parseBroadcastImage, broadcastImageMarker, splitBroadcastImage, BROADCAST_IMAGE_KEY_PREFIX } from "@shared/broadcastImage";
import { getMetaSettings, saveMetaSettings, testMeta, connectTelegram, telegramStatus } from "./socialChat";
import { metaAppStatus, saveMetaApp, metaConnectStatus, metaConnectUrl, metaOAuthAvailable, metaPick, registerMetaConnect } from "./metaConnect";
import { crmRecordVisit, whatsappConfigured, whatsappAvailable, chatAvailable, waDigits, runReminders, runPackageReminders, getWhatsAppCloudSettings, saveWhatsAppCloudSettings, testWhatsAppCloud, AUTO_REPLY_OFF_KEY } from "./whatsappBot";
import { getWaWebStatus, startWhatsAppWeb, logoutWhatsAppWeb } from "./whatsappWeb";
import { sendAdminMessage, sendReviewRequest, notifyAdmins, sendWhatsApp, sendWhatsAppImage, sendToMember, notifyBookingCancelledByMember, locationReply, langForPhone, waText, fmtDMY, timeText, fmtBookingWhen, localizeBookingText, memberWaPhone } from "./whatsappBot";
import { generateLayaSupportReply } from "./layaAgent";
import { sendRebornAllNotification, sendRebornUserNotification, sendBridgeXNotifications, emitCompanyChange, BRIDGEX_INDUSTRIES } from "./bridgeX";
import { emitLiveUpdate, onLiveUpdate } from "./liveUpdates";
import { linkKaraokeBox, publishTvGift, registerTvRoutes } from "./tvDisplay";
import { isTvCode } from "./tvPairing";
import { tvPhoto, tableKey } from "./tvLogic";
import { cleanImportRows, matchKey } from "./inventoryImport";
import { cleanIndustries, REBORN_INDUSTRIES } from "@shared/industries";
import { cleanPackPrice, cleanUnitsPerPack, unitPriceFromPack, exactUnitCost } from "@shared/packPricing";
import { canUseExpenses, cleanTabAccess, type AdminRole } from "@shared/adminTabs";
import { breakEvenSales, cleanFixedCosts, dailyCosts, daysInMonth, type MonthlyActuals } from "@shared/fixedCosts";
import { COST_SECTIONS, classifyLine, monthlyReports, periodReport } from "@shared/accountingReport";
import { matchesAccountQuery, itemNamesText } from "@shared/accountSearch";
import { keptBottleTotals } from "@shared/keptBottles";
import { mergeRedemptionQueue, redemptionSourceOf } from "@shared/prizeRedemptions";
import { withDrinkCostOnly } from "@shared/closingKind";
import { baseUnits, costOfLine } from "@shared/lineCosts";
import { stockBoughtByKind } from "../shared/profitShare";
import { shareOut } from "../shared/billShares";
import { toUnits, unitsOfPack, enteredFromUnits, boxSuffix, parseBoxSuffix } from "../shared/boxUnits";
import { toBoxGender } from "../shared/singerGender";
import { SONG_LANGS } from "../shared/songFilter";
import { isSameSong } from "../shared/sameSong";
import { cleanSongQueueOrder, orderSongQueue } from "../shared/songQueueOrder";
import { runningExpenses } from "../shared/runningExpenses";
import { itemProfitReport, kindOf, wastageReport, type MenuKind, type SoldLine, type WasteLine } from "@shared/itemProfit";
import { hardLiquorReport } from "@shared/hardLiquor";
import { cleanRate } from "@shared/taxFees";
import { DEFAULT_PAY_DAYS, MAX_PAY_DAYS, MIN_PAY_DAYS, cleanNoLeaveMonths, leaveSummary, unpaidDeduction } from "@shared/payrollLeave";
import { fifoSaleCosts, loadFifo, registerStockLayers } from "./stockLayers";
import { summariseStock } from "./stockSummary";
import { registerSecurityRoutes } from "./security";
import { registerDrawerRoutes } from "./drawerRoutes";
import { registerItemClaimRoutes, issueItemClaims, voidItemClaims, restoreItemClaims } from "./itemClaims";
import { createRunOnce } from "./runOnce";
import { registerQuestRoutes } from "./quests";
import { registerTableSixRoutes } from "./tableForSix";
import { registerStaffContractRoutes } from "./staffContracts";
import { cleanBankDetails, type BankCheck } from "@shared/staffBank";
import { stationFor, STATIONS } from "@shared/station";
import { receiptKind, stockDayRows } from "@shared/orderTicket";
import { isFoodItem } from "@shared/foodItems";
import { VENUE_MODE, BACKGROUND_JOBS_OFF, CLOUD_URL } from "./venueMode";
import { cloudSyncStatus, enableVenueSync } from "./venueSync/cloudRoutes";
import { syncNow, venueSyncStatus } from "./venueSync/engine";
import { registerPayslipRoutes, savePayslip, runPayrollReminder, runBonusReminder, type PayslipDeps } from "./payslips";
import { bonusDueDate } from "@shared/bonusPay";
import { cleanLateReason, lateMinutesAt } from "@shared/lateCheckIn";
import { coveredAdvances } from "@shared/advances";
import { BRIDGE_VERSION_HEADER, boardForBridge } from "@shared/bridgeBoard";
import type { PayslipData } from "@shared/payslip";
import { registerVenueScanRoutes } from "./venueScan";
import { registerSupplierReorder, runSupplierReorderCheck } from "./supplierReorder";
import { searchSongCatalog, textPinyin } from "./songSearch";
import { createLateAnswers } from "./lateAnswers";
import { popularFirst, titleKey } from "./popularFirst";
import { isPinyinQuery, singersByPinyin } from "./singerPinyin";
import { TOP_SONGS_500 } from "./topSongs500";
import { summarizeOut } from "../shared/stockOut";
import QRCode from "qrcode";
import { tableQrPng } from "./tableQrPng";
import { pushEnabled, getVapidPublicKey, savePushSubscription, removePushSubscription, sendPushToUser, sendPushToUsers, type PushPayload } from "./push";
import { createBooking, bookingHoursSummary, todayStr, parseAreas, enabledAreas, areaSlotsForDate, areaSlotLabelsForDate, areaHoursTextForDate, areaOpenHourForDate, isTableTaken, isAreaBlocked, takenTablesForDate, bookingWhen, tableCap, isDateFullyBooked, availableSlotsForDate, areasWithSpace, setBookingTimezone, setBookingRules, tableDayLockOn, getBookingTimezone, BLOCK_ALL, BOOKING_OCCASIONS, specialRequestText, mentionsBirthday, hasPaxLimit, releaseTableAfterPayment, atCustomerPlace, serviceAddressFrom } from "./booking";
import { tr, pick, asLang, localeOf, userLang, reqLang, faqIn, rememberPetName, DEFAULT_PET_NAME, type Lang } from "./i18n";
import { translateTexts } from "./autoTranslate";
import { deliverySource, purchaseEntryFromDelivery } from "./accountingReset";
import { readReceiptPhoto, receiptAiReady, ReceiptReadError } from "./receiptAi";
import { karaokeSetupBat, karaokeSetupLegacyBat } from "./karaokeSetup";
import { cameraSetupBat, cleanSetupCameras } from "./cameraSetup";
import { BoxControlQueue, BridgeRegistry, PressDedupe, VocalFlipGuard, VocalPressClaim, desiredVocal, isBoxControl, isBoxSongAction, isBoxSongId, extraCopies } from "./boxControls";
import { isYoutubeConfigured, searchYoutubeKaraoke } from "./youtubeSearch";
import { cleanReceipt, type ReadReceipt, cleanSaveLines, matchProduct, receiptNote, payableDupKey, payableItemsOf, parseReceiptHead, splitPaidSuffix, PACK_UNIT_RE, expenseCategoryOf, applyMemory, supplierKeyOf, lineKeyOf, expenseKeyOf } from "./receiptLogic";
const RECEIPT_TIME_SUFFIX = "T05:00:00Z"; // noon in Jakarta / Singapore: a receipt has a day, not a time
import {
  pets, users, tokenTransactions, activationCodes, petPills,
  spinPrizes, spinResults, faqItems, supportTickets, supportMessages,
  kosGifts, songs, songRequests, friendships, chatMessages,
  appSettings, kosGiftTypes, adminLogs, topUpRequests, events,
  posProducts, referrals, posTickets, posTicketItems, stockMovements, ledgerEntries, receiptMemory, staffCharges, staffAdvances, staffItemCommissions, bottleKeeps, gameRanks, crmContacts, crmMessages, appointments,
  staffAttendance, workerShifts, leaveRequests, bridgeCompanies, bridgeCompanyMembers, bridgePositions, bridgeStaffProfiles, bridgeStaffReviews, commissionHistory, expenseUploads, expenseVendors, supplierPayables, cashDrawerSessions,
  venueCheckins, memberWalletTransactions, memberPackages, puzzleWins, puzzlePrizes,
} from "@shared/schema";
import { ilike, or } from "drizzle-orm";
import { registerFaqFiles, removeFilesOf, withFileViews, filesOf as faqFilesOf } from "./faqFiles";

// A snapped receipt is stored as a data URL (megabytes each). Reports and lists that read whole rows pulled every photo of the period into memory
// on each call (the admin screens ask every few seconds), which slowed the whole server down; they read these columns instead, where a photo
// only shows as "there is one" and /ledger/:id/photo or /expenses/:id/photo gives the picture itself.
const { photoUrl: _ledgerPhoto, ...LEDGER_COLUMNS } = getTableColumns(ledgerEntries);
const LEDGER_LIGHT = { ...LEDGER_COLUMNS, photoUrl: sql<string | null>`CASE WHEN ${ledgerEntries.photoUrl} IS NULL THEN NULL ELSE 'photo' END` };
const { photoUrl: _uploadPhoto, ...UPLOAD_COLUMNS } = getTableColumns(expenseUploads);
const UPLOAD_LIGHT = { ...UPLOAD_COLUMNS, photoUrl: sql<string | null>`CASE WHEN ${expenseUploads.photoUrl} IS NULL THEN NULL ELSE 'photo' END` };

// The items inside each ledger line, as one searchable string per line, so every accounts
// search box finds a sale/bill by an item name in it ("Bintang", "fried rice"), not only
// by name/invoice/amount. Sales/refunds/commissions read their bill's items, expense
// uploads their keyed-in lines, stock receipts the items parsed from the receipt note.
const TICKET_REF_TYPES = ["pos_order", "pos_refund", "pos_commission", "pos_commission_reversal", "pos_loss", "item_commission_pay", "item_commission_unpay"];
async function ledgerItemNames(rows: { id: number; refType: string | null; refId: string | null; note: string | null }[]): Promise<Map<number, string>> {
  const names = new Map<number, string[]>();
  const add = (ledgerId: number, name: string | null | undefined) => { if (name) names.set(ledgerId, [...(names.get(ledgerId) || []), name]); };
  const ticketRows = rows.filter((r) => TICKET_REF_TYPES.includes(r.refType || "") && Number(r.refId) > 0);
  if (ticketRows.length) {
    const ticketIds = Array.from(new Set(ticketRows.map((r) => Number(r.refId))));
    const items = await db.select({ orderId: posTicketItems.orderId, name: posTicketItems.name, productName: posProducts.name })
      .from(posTicketItems).leftJoin(posProducts, eq(posTicketItems.productId, posProducts.id))
      .where(and(inArray(posTicketItems.orderId, ticketIds), sql`${posTicketItems.status} <> 'rejected'`));
    const byTicket = new Map<number, string[]>();
    for (const it of items) byTicket.set(it.orderId, [...(byTicket.get(it.orderId) || []), it.name, it.productName || ""]);
    for (const r of ticketRows) for (const n of byTicket.get(Number(r.refId)) || []) add(r.id, n);
  }
  const uploadRows = rows.filter((r) => (r.refType === "expense_upload" || r.refType === "expense_void") && Number(r.refId) > 0);
  if (uploadRows.length) {
    const uploads = await db.select({ id: expenseUploads.id, items: expenseUploads.items }).from(expenseUploads)
      .where(inArray(expenseUploads.id, Array.from(new Set(uploadRows.map((r) => Number(r.refId))))));
    const byUpload = new Map(uploads.map((u) => [u.id, u.items]));
    for (const r of uploadRows) {
      try { for (const it of JSON.parse(byUpload.get(Number(r.refId)) || "[]")) add(r.id, it?.name); } catch { /* items not JSON: the note still searches */ }
    }
  }
  for (const r of rows) if (r.refType === "receipt" || r.refType === "stock_movement" || r.refType === "receipt_expense" || r.refType === "stock_out")
    for (const line of payableItemsOf({ kind: "stock", note: r.note }, null)) add(r.id, line.name);
  return new Map(Array.from(names.entries()).map(([id, list]) => [id, itemNamesText(list)]));
}

// KGOLD economy defaults (admin-editable via app_settings)
const SETTINGS_DEFAULTS: Record<string, string> = {
  giftFeePercent: "30",     // % kept by the club; recipient gets the rest
  kgoldPerRp: "10",         // 10 KGOLD = 1 RP (1 RP → 10 KGOLD)
  minBuyKgold: "1000000",   // minimum KGOLD purchase
  minCashoutRp: "1000",     // minimum RP a member can cash out
  taxPercent: "0",          // POS sales tax %
  serviceFeePercent: "0",   // POS service charge %
  taxKept: "0",             // the last tax % that was on, restored when the admin ticks tax on again
  serviceFeeKept: "0",      // the same for the service fee
  posCanChangeFees: "false", // the cashier may change the tax / service fee of one bill
  clubName: "Reborn Wave Group",
  receiptLogoUrl: "",       // data URL / image for receipts
  receiptFooter: "Thank you — see you again!",
  posAutoPrint: "false",    // open browser print dialog immediately after payment
  bookingImageUrl: "",      // legacy single floor-plan image (kept for back-compat)
  bookingNote: "",          // optional extra note shown with booking timings
  bookingTables: "V1,V2,1,2,3,4,5,T6,T7,T8,T9", // legacy single table list (back-compat)
  bookingAreas: "",         // JSON array of venue areas by level (empty → server defaults)
  googleReviewUrl: "",      // link sent after payment to collect a Google review
  businessAddress: "Ruko Oceanic Bliss, Jl. Pasir Putih Harbourfront – Batam Centre, Blok A No. 51, Sadai, Bengkong, Batam City, Riau Islands 29444",
  businessMapUrl: "",
  houseReferralUserId: "",  // admin account that owns un-referred signups (house commission)
  spinPoolPercent: "10",    // % of un-referred paid sales set aside into the Lucky Spin prize pool
  spinPoolMin: "1000000",   // spin only pays prizes when the pool is at/above this (min 1,000,000)
  spinPoolBalance: "0",     // current prize-pool reserve (auto: +contributions, -payouts)
  spinTokenCost: "1",       // tokens spent per spin (admin-set)
  spinAssumedBill: "500000", // representative bill used to estimate a %-voucher's pool cost
  mainAdminPassword: "",    // required to run the "reset numbers" action (set by the main admin)
  songRequestModeEnabled: "true",
  songQueueOrder: "fifo",   // "fifo" = first pick plays first (default); "roundrobin" = each table sings songsPerTurn, then the next table, cycling back
  songQueueMode: "user",    // round-robin turns go per member ("user") or per checked-in table ("table")
  songsPerTurn: "2",        // round-robin: songs each member/table sings per turn (1–3, Zen: 2 per table)
  songLookahead: "30",      // songs kept loaded on the karaoke system: 30 = every waiting song (2-6 = that many, 0 / 1 = off: one song at a time)
  timezone: "Asia/Jakarta", // club country timezone — booking slots, "today" and WhatsApp reminders use this
  bottleExpiryDays: "90",   // days a kept bottle stays valid before it expires
  receiptQrKind: "none", receiptQrLink: "", receiptQrCaption: "", // a QR at the bottom of the customer receipt: none | wifi | review | link
  wifiName: "", wifiPassword: "", wifiSecurity: "WPA", // the venue Wi-Fi, for the Wi-Fi QR in Admin > QR codes (WPA | WEP | nopass)
  payrollDay: "15",         // day of month payroll is recorded/paid (the admin reminder comes then)
  payrollStartDay: "1",     // the day a pay period starts: 1 = the calendar month, 16 = from the 16th to the 15th (paid on the 15th)
  overtimeHourlyRate: "0",  // RP paid per hour worked past the scheduled shift end
  appOrdersAutoAccept: "false", // off: an order from the member app rings every staff phone until someone accepts it; on: it goes straight to the kitchen
  referralHoldHours: "18",   // a new referral earns nothing for this many hours (anti-cheat: no signing a friend up and ordering on their account at once)
  referralOn: "false", referralPercent: "10", // the referrer earns RP credits on a referred member's paid bills (not on promo items); off until the admin turns it on
  appDiscountOn: "false", appDiscountPercent: "5", // items a member orders through the app get this % off
  allowNegativeStock: "false", // let staff sell items even when stock hits 0 (goes negative)
  bookingTableDayLock: "false", // a table booked at any time is closed for the rest of that day
  bookingAskHours: "true",      // ask guests how many hours they'll stay (off → default 2 hours)
  bookingAskSpecial: "true",
  bookingLastTime: "",          // "HH:MM" — no booking start times from this time onward (areas can override)    // ask guests for a special request (birthday, company event, note)
  appAndroidUrl: "https://github.com/ZENSEE1314/rebornwavegroup/releases/download/android-latest/reborn-wave.apk", // where /download/android sends people: a permanent GitHub release (EAS links expire in days; to update: gh release upload android-latest <apk> --clobber). Admin Settings can override
  appIosUrl: "",                // where /download/ios sends people (App Store / TestFlight link)
  // Gift levels (KOS): Lv.2 needs `Base` KGOLD in total, each next level `Growth` × that (2 = double), or an exact list.
  giftLevelSenderBase: "1000000", giftLevelSenderGrowth: "2", giftLevelSenderList: "",
  giftLevelReceiverBase: "1000000", giftLevelReceiverGrowth: "2", giftLevelReceiverList: "",
  petName: DEFAULT_PET_NAME, // what the pet is called everywhere in the app
  petImageUrl: "",          // the company's own pet picture (empty → Doluruu)
  petEggImageUrl: "",       // the company's own egg / blind-box picture
};
const DEFAULT_REMOVE_ITEM_PIN = "131313";
// Taking an item off a bill needs this PIN (app_settings `removeItemPin`, default above) so a cashier cannot quietly delete what was ordered.
async function removeItemPinOk(given: unknown): Promise<boolean> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, "removeItemPin"));
  const wanted = Buffer.from(row?.value?.trim() || DEFAULT_REMOVE_ITEM_PIN);
  const entered = Buffer.from(String(given ?? "").trim());
  return entered.length === wanted.length && timingSafeEqual(entered, wanted);
}
async function getSettings() {
  const rows = await db.select().from(appSettings);
  // Another company starts from its own name, not Reborn's name, address and app download.
  const tenant = currentTenant();
  const defaults = tenant ? { ...SETTINGS_DEFAULTS, clubName: tenant.name || SETTINGS_DEFAULTS.clubName, businessAddress: "", appAndroidUrl: "" } : SETTINGS_DEFAULTS;
  const map: Record<string, string> = { ...defaults };
  for (const r of rows) if (r.key in map || true) map[r.key] = r.value ?? map[r.key];
  const companySettingsResult = await db.execute(sql`SELECT s.config FROM bridge_company_settings s JOIN bridge_companies c ON c.id=s.company_id WHERE c.slug=${homeCompanySlug()} LIMIT 1`);
  const companyConfig: any = (companySettingsResult.rows || companySettingsResult as any)[0]?.config || {};
  rememberPetName(map.petName?.trim() || DEFAULT_PET_NAME);
  return {
    giftFeePercent: Number(map.giftFeePercent) || 30,
    kgoldPerRp: Number(map.kgoldPerRp) || 100,
    minBuyKgold: Number(map.minBuyKgold) || 1000000,
    minCashoutRp: Number(map.minCashoutRp) || 1000,
    taxPercent: Number(map.taxPercent) || 0,
    serviceFeePercent: Number(map.serviceFeePercent) || 0,
    taxKept: Number(map.taxKept) || 0,
    serviceFeeKept: Number(map.serviceFeeKept) || 0,
    posCanChangeFees: map.posCanChangeFees === "true",
    clubName: map.clubName || defaults.clubName,
    receiptLogoUrl: map.receiptLogoUrl || "",
    receiptFooter: map.receiptFooter || "",
    posAutoPrint: map.posAutoPrint === "true",
    bookingImageUrl: map.bookingImageUrl || "",
    bookingNote: map.bookingNote || "",
    bookingTables: map.bookingTables || "V1,V2,1,2,3,4,5,T6,T7,T8,T9",
    bookingAreas: map.bookingAreas || "",
    googleReviewUrl: map.googleReviewUrl || "",
    businessAddress: map.businessAddress || defaults.businessAddress,
    businessMapUrl: map.businessMapUrl || "",
    houseReferralUserId: map.houseReferralUserId || "",
    spinPoolPercent: Number(map.spinPoolPercent) || 10,
    spinPoolMin: Math.max(1000000, Number(map.spinPoolMin) || 1000000),
    spinPoolBalance: Number(map.spinPoolBalance) || 0,
    spinTokenCost: Math.max(1, Number(map.spinTokenCost) || 1),
    spinAssumedBill: Math.max(0, Number(map.spinAssumedBill) || 500000),
    mainAdminPassword: map.mainAdminPassword || "",
    songRequestModeEnabled: map.songRequestModeEnabled !== "false",
    songQueueOrder: cleanSongQueueOrder(map.songQueueOrder),
    songQueueMode: map.songQueueMode === "table" ? "table" : "user",
    songsPerTurn: Math.min(3, Math.max(1, Math.floor(Number(map.songsPerTurn) || 1))),
    songLookahead: Math.min(MAX_SONG_LOOKAHEAD, Math.max(0, Math.floor(Number(map.songLookahead) || 0))),
    timezone: map.timezone || "Asia/Jakarta",
    bottleExpiryDays: Math.max(1, Number(map.bottleExpiryDays) || 90),
    receiptQrKind: RECEIPT_QR_KINDS.includes(map.receiptQrKind as any) ? map.receiptQrKind : "none", receiptQrLink: map.receiptQrLink || "", receiptQrCaption: map.receiptQrCaption || "",
    wifiName: map.wifiName || "", wifiPassword: map.wifiPassword || "", wifiSecurity: ["WPA", "WEP", "nopass"].includes(map.wifiSecurity) ? map.wifiSecurity : "WPA",
    payrollDay: Math.min(28, Math.max(1, Number(map.payrollDay) || 1)),
    payrollStartDay: clampStartDay(map.payrollStartDay),
    overtimeHourlyRate: Math.max(0, Number(map.overtimeHourlyRate) || 0),
    allowNegativeStock: map.allowNegativeStock === "true",
    appOrdersAutoAccept: map.appOrdersAutoAccept !== "false",
    referralOn: map.referralOn === "true",
    referralHoldHours: Math.min(720, Math.max(0, Number(map.referralHoldHours) || 0)),
    referralPercent: Math.min(100, Math.max(0, Number(map.referralPercent) || 0)),
    appDiscountOn: map.appDiscountOn === "true",
    appDiscountPercent: Math.min(100, Math.max(0, Number(map.appDiscountPercent) || 0)),
    bookingTableDayLock: map.bookingTableDayLock === "true",
    bookingAskHours: map.bookingAskHours !== "false",
    bookingAskSpecial: map.bookingAskSpecial !== "false",
    bookingLastTime: map.bookingLastTime || "",
    appAndroidUrl: map.appAndroidUrl || defaults.appAndroidUrl,
    appIosUrl: map.appIosUrl || SETTINGS_DEFAULTS.appIosUrl,
    giftLevelSenderBase: Math.max(1, Number(map.giftLevelSenderBase) || 1000000),
    giftLevelSenderGrowth: Math.min(10, Math.max(1, Number(map.giftLevelSenderGrowth) || 2)),
    giftLevelSenderList: map.giftLevelSenderList || "",
    giftLevelReceiverBase: Math.max(1, Number(map.giftLevelReceiverBase) || 1000000),
    giftLevelReceiverGrowth: Math.min(10, Math.max(1, Number(map.giftLevelReceiverGrowth) || 2)),
    giftLevelReceiverList: map.giftLevelReceiverList || "",
    petName: map.petName?.trim() || DEFAULT_PET_NAME,
    petImageUrl: map.petImageUrl || "",
    petEggImageUrl: map.petEggImageUrl || "",
    loyalty: companyConfig.loyalty || { pointsSpendRp: 1000, rewardsEnabled: true, tiers: [] },
  };
}

// ── Notifications in each recipient's own language ─────────────────────────
// Numbers formatted the way the reader expects (1,000 / 1.000).
const fmtN = (n: number, lang: Lang) => Number(n || 0).toLocaleString(localeOf(lang));
type LangText = (lang: Lang) => { title: string; body: string };
// Group user ids by their saved language.
async function idsByLang(ids: string[]): Promise<Map<Lang, string[]>> {
  const out = new Map<Lang, string[]>();
  const uniq = Array.from(new Set(ids.filter(Boolean)));
  if (!uniq.length) return out;
  const rows = await db.select({ id: users.id, l: users.preferredLanguage }).from(users).where(inArray(users.id, uniq));
  const langOf = new Map<string, Lang>(rows.map((r) => [r.id, asLang(r.l)] as [string, Lang]));
  for (const id of uniq) { const l = langOf.get(id) || "en"; (out.get(l) || out.set(l, []).get(l)!).push(id); }
  return out;
}
// In-app + phone notification to one member, in their language.
async function notifyUserI18n(userId: string | null | undefined, type: string, text: LangText, data?: Record<string, unknown>) {
  if (!userId) return;
  const lang = await userLang(userId);
  return sendRebornUserNotification(userId, { type, ...text(lang), data });
}
// Web push to one member, in their language.
async function pushUserI18n(userId: string | null | undefined, make: (lang: Lang) => PushPayload) {
  if (!userId) return 0;
  return sendPushToUser(userId, make(await userLang(userId)));
}
// Same recipients as sendRebornStaffNotification, each in their own language.
export async function notifyStaffI18n(type: string, text: LangText, data?: Record<string, unknown>, opts?: { adminsOnly?: boolean }) {
  const company = (await db.select().from(bridgeCompanies).where(eq(bridgeCompanies.slug, homeCompanySlug())).limit(1))[0];
  if (!company) return;
  if (opts?.adminsOnly) { // main admins only (e.g. error alerts — Admin › Errors is admin-only)
    const admins = await db.select({ id: users.id }).from(users).where(eq(users.role, "admin"));
    for (const [lang, ids] of Array.from(await idsByLang(admins.map((a) => a.id)))) await sendBridgeXNotifications(company.id, ids, { type, ...text(lang), data });
    return;
  }
  const members = await db.select({ userId: bridgeCompanyMembers.userId }).from(bridgeCompanyMembers).where(and(
    eq(bridgeCompanyMembers.companyId, company.id),
    eq(bridgeCompanyMembers.status, "active"),
    inArray(bridgeCompanyMembers.role, ["owner", "admin", "manager", "staff"]),
  ));
  const roleUsers = await db.select({ id: users.id }).from(users).where(inArray(users.role, ["admin", "staff"]));
  const groups = await idsByLang([...members.map((m) => m.userId), ...roleUsers.map((u) => u.id)]);
  for (const [lang, ids] of Array.from(groups)) await sendBridgeXNotifications(company.id, ids, { type, ...text(lang), data });
  emitCompanyChange(company.id, String(data?.path || "notifications"));
}
// Same recipients as sendRebornAllNotification (every user), each in their own language.
async function notifyAllI18n(type: string, text: LangText, data?: Record<string, unknown>) {
  const company = (await db.select().from(bridgeCompanies).where(eq(bridgeCompanies.slug, homeCompanySlug())).limit(1))[0];
  if (!company) return;
  const allUsers = await db.select({ id: users.id }).from(users);
  const groups = await idsByLang(allUsers.map((u) => u.id));
  for (const [lang, ids] of Array.from(groups)) await sendBridgeXNotifications(company.id, ids, { type, ...text(lang), data });
  emitCompanyChange(company.id, String(data?.path || "notifications"));
}
// Same recipients as sendPushToAdmins (staff + admins), each in their own language.
export async function pushAdminsI18n(make: (lang: Lang) => PushPayload, exceptUserId?: string) {
  const admins = (await db.select({ id: users.id }).from(users).where(inArray(users.role, ["staff", "admin"]))).filter((person) => person.id !== exceptUserId);
  let sent = 0;
  for (const [lang, ids] of Array.from(await idsByLang(admins.map((a) => a.id)))) sent += await sendPushToUsers(ids, make(lang));
  return sent;
}

// ── Multi-tenant resolver ────────────────────────────────────────────────────
// Resolves which business a request belongs to, so the same app serves every
// company. Order: explicit tenant header → request host (custom domain) →
// the flagship Reborn company as the default. Cached briefly to avoid a lookup
// on every call. When nothing matches (localhost, railway host, no header) it
// returns Reborn, so existing behaviour is unchanged.
const _tenantCache = new Map<string, { row: any; at: number }>();
// The home company of each data space (Reborn on the platform, the tenant in its own space), by slug.
const _homeCache = new Map<string, { row: any; at: number }>();
async function rebornDefault() {
  const _rebornCache = _homeCache.get(homeCompanySlug());
  if (_rebornCache && Date.now() - _rebornCache.at < 60000) return _rebornCache.row;
  const row = (await db.select().from(bridgeCompanies).where(eq(bridgeCompanies.slug, homeCompanySlug())).limit(1))[0] || null;
  _homeCache.set(homeCompanySlug(), { row, at: Date.now() });
  return row;
}
async function companyForReq(req: Request) {
  // Inside a company's own data space there is exactly one company: its own.
  if (currentTenant()) return rebornDefault();
  const slug = String(req.header("x-tenant-slug") || "").toLowerCase().trim();
  const idHdr = Number(req.header("x-tenant-id")) || 0;
  const host = String(req.hostname || "").toLowerCase().split(":")[0];
  // The platform's own hosts are never a tenant domain → use the default.
  const isPlatformHost = !host || host === "localhost" || host.endsWith("railway.app") || host.endsWith("rebornwave.group");
  const key = idHdr ? `id:${idHdr}` : slug ? `slug:${slug}` : `host:${host}`;
  const hit = _tenantCache.get(key);
  if (hit && Date.now() - hit.at < 60000) return hit.row;
  let row: any = null;
  if (idHdr) row = (await db.select().from(bridgeCompanies).where(eq(bridgeCompanies.id, idHdr)).limit(1))[0];
  if (!row && slug) row = (await db.select().from(bridgeCompanies).where(eq(bridgeCompanies.slug, slug)).limit(1))[0];
  if (!row && host && !isPlatformHost) row = (await db.select().from(bridgeCompanies).where(eq(bridgeCompanies.websiteDomain, host)).limit(1))[0];
  if (!row) row = await rebornDefault();
  _tenantCache.set(key, { row, at: Date.now() });
  return row || null;
}
// Company row for a request (tenant-aware); pass req to scope, omit for default.
async function rebornCompany(req?: Request) {
  if (req) return companyForReq(req);
  return rebornDefault();
}
// Convenience: the resolved company id for a request (0 if none).
async function rebornCompanyId(req?: Request): Promise<number> {
  const c = await rebornCompany(req);
  return c?.id || 0;
}

// Workplace attendance QR code (staff scan to clock in). Persisted; admin can rotate.
async function currentAttendCode(): Promise<string> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, "attendCode"));
  if (row?.value) return row.value;
  return rotateAttendCode();
}
async function rotateAttendCode(): Promise<string> {
  const code = randomVenueCode() + randomVenueCode();
  await db.insert(appSettings).values({ key: "attendCode", value: code, updatedAt: new Date() })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: code, updatedAt: new Date() } });
  return code;
}

// A stored poster (data URL) → a cacheable link that changes whenever the poster does.
function eventImageLink(e: { id: number; imageUrl: string | null }): string | null {
  if (!e.imageUrl || !e.imageUrl.startsWith("data:")) return e.imageUrl;
  let h = 0; for (let i = 0; i < e.imageUrl.length; i += 97) h = (h * 31 + e.imageUrl.charCodeAt(i)) | 0;
  return `/api/reborn/events/${e.id}/image?v=${(h >>> 0).toString(36)}${e.imageUrl.length.toString(36)}`;
}

// A page that got a picture address instead of the picture sends it back unchanged: keep the stored picture, or copy the one it names.
async function pictureFromAddress(address: unknown): Promise<string | null> {
  const text = typeof address === "string" ? address : "";
  const id = text.startsWith(PRODUCT_IMAGE_ROUTE) ? Number(text.slice(PRODUCT_IMAGE_ROUTE.length).split("?")[0]) : 0;
  if (!id) return text || null;
  const [row] = await db.select({ imageUrl: posProducts.imageUrl }).from(posProducts).where(eq(posProducts.id, id)).limit(1);
  return row?.imageUrl ?? null;
}
// Product pictures are stored inside the row as data: URLs (~70 KB each); lists send a short address instead so the page loads fast and the browser keeps each picture.
const PRODUCT_IMAGE_ROUTE = "/api/reborn/pos/product-image/";
function productImageLink(p: { id: number; imageUrl: string | null }): string | null {
  if (!p.imageUrl || !p.imageUrl.startsWith("data:")) return p.imageUrl;
  let h = 0; for (let i = 0; i < p.imageUrl.length; i += 97) h = (h * 31 + p.imageUrl.charCodeAt(i)) | 0;
  return `${PRODUCT_IMAGE_ROUTE}${p.id}?v=${(h >>> 0).toString(36)}${p.imageUrl.length.toString(36)}`;
}
// Event dates are plain YYYY-MM-DD (or null = an ongoing announcement).
function isoDay(v: any): string | null { const s = String(v || "").trim(); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null; }
// Active events that haven't ended, nearest first (undated announcements last).
// With `on`, only events happening that day.
export async function upcomingEvents(on?: string) {
  const today = todayStr();
  const rows = await db.select().from(events).where(eq(events.active, true)).orderBy(desc(events.sortOrder), desc(events.createdAt)).limit(100);
  const last = (e: typeof rows[number]) => e.endDate && e.startDate && e.endDate >= e.startDate ? e.endDate : e.startDate;
  const live = rows.filter((e) => !e.startDate || (last(e) || "") >= today);
  const list = on ? live.filter((e) => e.startDate && e.startDate <= on && on <= (last(e) || "")) : live;
  return list.sort((a, b) => (a.startDate ? 0 : 1) - (b.startDate ? 0 : 1) || String(a.startDate || "").localeCompare(String(b.startDate || ""))).slice(0, 30);
}

// Active dated events whose last day has passed, most recent first (the Events page keeps them for members to browse).
export async function pastEvents() {
  const today = todayStr();
  const rows = await db.select().from(events).where(eq(events.active, true)).orderBy(desc(events.startDate)).limit(300);
  const last = (e: typeof rows[number]) => (e.endDate && e.startDate && e.endDate >= e.startDate ? e.endDate : e.startDate) || "";
  return rows.filter((e) => e.startDate && last(e) < today).sort((a, b) => last(b).localeCompare(last(a))).slice(0, PAST_EVENTS_LIMIT);
}
const PAST_EVENTS_LIMIT = 60;

// Songs on now count as sung, every waiting song is cancelled (a new night / a reset starts with an empty queue).
async function clearSongQueue(note: string) {
  await db.update(songRequests).set({ status: "confirmed" }).where(eq(songRequests.status, "playing"));
  await db.update(songRequests).set({ status: "cancelled", adminNote: note }).where(eq(songRequests.status, "pending"));
  emitLiveUpdate("/api/reborn/song-queue", { action: "QUEUE_CLEARED" });
}

// The venue day runs 08:00 → 08:00 (WIB); at 8am everyone is checked out.
const VENUE_DAY_START_HOUR = 8;
async function ensureVenueSession(rotate = false) {
  const day = wibDay(new Date(Date.now() - VENUE_DAY_START_HOUR * 3600_000));
  const rows = await db.select().from(appSettings).where(inArray(appSettings.key, ["venueSessionDay", "venueSessionCode"]));
  const values = Object.fromEntries(rows.map((row) => [row.key, row.value || ""]));
  let code = values.venueSessionCode;
  if (rotate || values.venueSessionDay !== day || !code) {
    // New venue day (8am): everyone from earlier days is checked out of KOS.
    if (values.venueSessionDay !== day) {
      await db.update(venueCheckins).set({ checkedOutAt: new Date() }).where(and(sql`${venueCheckins.venueDay} <> ${day}`, sql`${venueCheckins.checkedOutAt} IS NULL`));
      await clearSongQueue("New night"); // KOS starts fresh: no song of last night is left waiting
    }
    code = randomVenueCode();
    for (const [key, value] of [["venueSessionDay", day], ["venueSessionCode", code]]) {
      await db.insert(appSettings).values({ key, value, updatedAt: new Date() })
        .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
    }
  }
  return { day, code };
}

function randomVenueCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

// A table's bill was paid: once no other bill is open at that table, the guest has
// left — their booking stops holding the table so it can be booked again tonight.
async function freeTableAfterBill(companyId: number | null, table: string | null | undefined) {
  const label = String(table || "").trim();
  if (!label) return;
  try {
    const open = await db.select({ id: posTickets.id }).from(posTickets).where(and(eq(posTickets.status, "open"), eq(posTickets.onAccount, false), eq(posTickets.tableNumber, label), ...(companyId ? [eq(posTickets.companyId, companyId)] : []))).limit(1);
    if (open.length) return; // the table still has an open bill
    const released = await releaseTableAfterPayment(label);
    if (released) emitLiveUpdate("/api/reborn/admin/bookings", { action: "TABLE_FREED" });
  } catch (e) { console.warn("free table after bill", e); }
}
// Venue day (08:00 → 08:00 WIB) of a stored UTC timestamp: +7h for WIB, −8h for the 8am start.
const VENUE_DAY_OF = (col: any) => sql`(${col} - interval '1 hour')::date`;
// The number of a paid bill within its venue day (1st customer = 1, 2nd = 2 ..., restarting every venue day) and that day's date; refunded bills keep their number.
async function receiptNumbers(companyId: number | null, ids: number[]): Promise<Map<number, { seq: number; day: string }>> {
  const result = new Map<number, { seq: number; day: string }>();
  if (!ids.length) return result;
  const rows = await db.execute(sql`SELECT id, seq, day FROM (
      SELECT id, row_number() OVER (PARTITION BY ${VENUE_DAY_OF(sql`paid_at`)} ORDER BY paid_at, id)::int AS seq, to_char(${VENUE_DAY_OF(sql`paid_at`)}, 'YYYY-MM-DD') AS day
      FROM pos_tickets WHERE company_id = ${companyId} AND status IN ('paid', 'refunded') AND paid_at IS NOT NULL) numbered
    WHERE id IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`);
  for (const r of ((rows as any).rows || rows) as any[]) result.set(Number(r.id), { seq: Number(r.seq), day: String(r.day) });
  return result;
}
async function buildDailyClosingReport(day: string) {
  const tickets = await db.select().from(posTickets).where(and(
    eq(posTickets.status, "paid"),
    sql`${VENUE_DAY_OF(sql`${posTickets.paidAt}`)} = ${day}::date`,
  ));
  const ids = tickets.map((ticket) => ticket.id);
  const sold = ids.length ? await db.select({
    productId: posTicketItems.productId,
    name: posTicketItems.name,
    qty: posTicketItems.qty,
    lineTotal: posTicketItems.lineTotal,
    unitCost: posProducts.cost,
    station: posTicketItems.station,
    category: posProducts.category,
    isService: posProducts.isService,
    packageKind: posProducts.packageKind,
    bundleItemId: posProducts.bundleItemId,
    bundleQty: posProducts.bundleQty,
  }).from(posTicketItems).leftJoin(posProducts, eq(posTicketItems.productId, posProducts.id)).where(and(
    inArray(posTicketItems.orderId, ids),
    sql`${posTicketItems.status} <> 'rejected'`,
  )) : [];
  // The cost of what was sold comes from the deliveries the units were taken from (oldest first), shared by the units each line took (a bundle takes its units from its base item).
  const costLines = sold.map((item) => ({ productId: item.productId, qty: Number(item.qty) || 0, bundleItemId: item.bundleItemId, bundleQty: item.bundleQty }));
  const units = baseUnits(costLines);
  const dayFrom = venueDayStart(day);
  const fifoCosts = await fifoSaleCosts(units, dayFrom, new Date(dayFrom.getTime() + 24 * 3_600_000));
  const grouped = new Map<string, { name: string; kind: MenuKind; quantity: number; sales: number; cost: number }>();
  for (let index = 0; index < sold.length; index++) {
    const item = sold[index];
    const key = `${item.productId || "custom"}:${item.name}`;
    const kind = kindOf({ productId: item.productId, category: item.category, station: item.station, isService: !!item.isService, isPackage: !!item.packageKind });
    const row = grouped.get(key) || { name: item.name, kind, quantity: 0, sales: 0, cost: 0 };
    row.quantity += Number(item.qty) || 0;
    row.sales += Number(item.lineTotal) || 0;
    row.cost += costOfLine(costLines[index], units, fifoCosts) ?? (Number(item.unitCost) || 0) * costLines[index].qty;
    grouped.set(key, row);
  }
  const totals = tickets.reduce((sum, ticket) => {
    sum.subtotal += Number(ticket.subtotal) || 0;
    sum.discount += Number(ticket.discount) || 0;
    sum.serviceFee += Number(ticket.serviceFee) || 0;
    sum.tax += Number(ticket.tax) || 0;
    sum.revenue += Number(ticket.total) || 0;
    sum.commission += (Number(ticket.commissionAmount) || 0) + (Number(ticket.bringerAmount) || 0); // commission paid out of these sales: our own cost
    const pkg = Number(ticket.packageCreditUsed) || 0; // paid with package credit (its money came in when the package was sold)
    const paid = (Number(ticket.total) || 0) - pkg;
    sum.packageCredit += pkg;
    const toppedUp = Number(ticket.topupCash) || 0; // handed over on top of the bill and kept as the member's credits: in the till, not a sale
    if (ticket.paymentMethod === "cash") sum.cash += paid + toppedUp;
    const exchanged = Number(ticket.extraMoney) || 0; // paid out in cash against the customer's card: the card took it in, the till gave it out, it is not a sale
    sum.extraMoney += exchanged;
    if (ticket.paymentMethod === "card") { sum.card += paid + exchanged + toppedUp; sum.cash -= exchanged; }
    if (ticket.paymentMethod === "credits") sum.credits += paid;
    if (ticket.paymentMethod === "split") for (const part of readSplit(ticket.paymentSplit)) sum[part.method] += part.amount; // a bill paid with several methods counts each part where it was paid
    return sum;
  }, { subtotal: 0, discount: 0, serviceFee: 0, tax: 0, revenue: 0, commission: 0, cash: 0, card: 0, credits: 0, packageCredit: 0, extraMoney: 0 });
  const items = withDrinkCostOnly(Array.from(grouped.values())).sort((a, b) => b.sales - a.sales);
  const cost = items.reduce((sum, item) => sum + item.cost, 0);
  // Bills the customer has not paid (kept open "on account"): carried over to the next day, listed on the closing report.
  const unpaid = await db.select().from(posTickets).where(and(eq(posTickets.status, "open"), eq(posTickets.onAccount, true)));
  const onAccount = { count: unpaid.length, total: unpaid.reduce((sum, t) => sum + Number(t.total), 0), bills: unpaid.slice(0, 50).map((t) => ({ orderNo: t.orderNo, customer: t.onAccountCustomer || "", phone: t.onAccountPhone || "", total: Number(t.total), since: t.onAccountDay || "" })) };
  const drawer = await db.select().from(cashDrawerSessions).where(and(eq(cashDrawerSessions.day, day), isNotNull(cashDrawerSessions.closedAt))).orderBy(asc(cashDrawerSessions.openedAt));
  return { day, closedAt: new Date().toISOString(), ticketCount: tickets.length, items, onAccount, drawer, totals: { ...totals, cost, salesNet: totals.subtotal - totals.discount, profit: totals.revenue - totals.tax - cost - totals.commission } };
}
// Pay a POS bill from the member's RP credits: one atomic UPDATE that only
// succeeds when the balance covers it. Returns the new balance, or null (+ current
// balance) when there isn't enough. Credits were booked as income at top-up, so
// the sale itself adds no second income entry to the ledger.
async function payWithCredits(userId: string, total: number, orderNo: string, ticketId: number): Promise<{ ok: true; balance: number } | { ok: false; balance: number }> {
  const [row] = await db.update(users).set({ credits: sql`${users.credits} - ${total}`, updatedAt: new Date() })
    .where(and(eq(users.id, userId), sql`${users.credits} >= ${total}`)).returning({ credits: users.credits });
  if (!row) { const [u] = await db.select({ credits: users.credits }).from(users).where(eq(users.id, userId)); return { ok: false, balance: Number(u?.credits || 0) }; }
  await db.insert(memberWalletTransactions).values({ userId, type: "pos_payment", rpAmount: String(-total), kgoldAmount: 0, description: `Paid bill ${orderNo} with RP credits`, referenceType: "pos_order", referenceId: String(ticketId) });
  return { ok: true, balance: Number(row.credits) };
}
const posMethod = (m: any) => (m === "card" ? "card" : m === "credits" ? "credits" : "cash");
// A bill paid with several methods together (shared/payments.ts): the screen sends `payments: [{ method, amount, reference? }]`. Fewer than two real parts is an ordinary single-method payment (null here).
const MAX_PAY_PARTS = 3;
const paymentsOf = (req: Request): { method: "cash" | "card" | "credits"; amount: number; reference: string }[] =>
  (Array.isArray(req.body?.payments) ? req.body.payments.slice(0, MAX_PAY_PARTS) : [])
    .map((part: any) => ({ method: posMethod(part?.method), amount: Math.max(0, Number(part?.amount) || 0), reference: String(part?.reference || "").trim() }))
    .filter((part: { amount: number }) => part.amount > 0);
const splitCreditsOf = (req: Request) => (paymentsOf(req).length >= 2 ? paymentsOf(req).filter((part) => part.method === "credits").reduce((sum, part) => sum + part.amount, 0) : 0);
const splitPlanOf = (req: Request, due: number): null | { plan: SplitPlan; error?: string; reference: string; creditsAmount: number } => {
  const parts = paymentsOf(req);
  if (parts.length < 2) return null;
  const input = { cash: 0, card: 0, credits: 0, cardReference: "" };
  for (const part of parts) { input[part.method] += part.amount; if (part.method === "card") input.cardReference = part.reference; }
  const plan = planSplit(input, due);
  const lang = reqLang(req);
  const cashNeeded = Math.max(0, due - input.credits - input.card);
  const error = plan.problem === "tooMuch" ? pick(lang, { en: "RP credits and card add up to more than the bill (RP {n})", zh: "RP 余额和刷卡的总额超过账单（RP {n}）", id: "Kredit RP dan kartu melebihi tagihan (RP {n})" }, { n: fmtN(due, lang) })
    : plan.problem === "needCardReference" ? pick(lang, { en: "Enter the card approval or receipt number", zh: "请输入刷卡授权码或小票号码", id: "Masukkan kode persetujuan kartu atau nomor struk" })
    : plan.problem === "cashShort" ? pick(lang, { en: "Cash received must be at least RP {n}", zh: "收到的现金至少需为 RP {n}", id: "Uang tunai yang diterima minimal RP {n}" }, { n: fmtN(cashNeeded, lang) })
    : undefined;
  return { plan, error, reference: input.cardReference, creditsAmount: input.credits };
};
const needMemberForCredits = (req: Request) => tr(req, { en: "Enter the member code to pay with their RP credits", zh: "使用 RP 余额付款前请输入会员码", id: "Masukkan kode member untuk membayar dengan kredit RP" });
// "package" = the whole bill was paid with package credit (server/memberPackages.ts).
const methodLabel = (m: string, lang: Lang) => m === "card" ? pick(lang, { en: "CARD", zh: "刷卡", id: "KARTU" }) : m === "credits" ? pick(lang, { en: "RP CREDITS", zh: "RP 余额", id: "KREDIT RP" }) : m === "package" ? pick(lang, { en: "PACKAGE CREDIT", zh: "套餐余额", id: "KREDIT PAKET" }) : m === "split" ? pick(lang, { en: "SPLIT PAYMENT", zh: "分开付款", id: "BAYAR CAMPUR" }) : pick(lang, { en: "CASH", zh: "现金", id: "TUNAI" });
const notEnoughCredits = (req: Request, total: number, balance: number) => tr(req, { en: "Not enough RP credits: the bill is RP {n}, the member has RP {b}.", zh: "RP 余额不足：账单 RP {n}，会员余额 RP {b}。", id: "Kredit RP tidak cukup: tagihan RP {n}, saldo member RP {b}." }, { n: fmtN(total, reqLang(req)), b: fmtN(balance, reqLang(req)) });

// Contribute the pool % only for UN-referred buyers (a referred buyer's 10% is their
// referrer's commission instead). House-account referrals count as un-referred.
async function contributeSpinPoolIfUnreferred(userId: string | null | undefined, saleTotal: number) {
  try {
    if (!userId) return;
    const [u] = await db.select({ ref: users.referredById }).from(users).where(eq(users.id, userId));
    const houseId = (await db.select().from(appSettings).where(eq(appSettings.key, "houseReferralUserId")))[0]?.value || "";
    const referred = u?.ref && u.ref !== houseId;
    if (!referred) await contributeSpinPool(saleTotal);
  } catch (e) { console.error("pool unreferred", e); }
}
// Prize-pool helpers (stored in app_settings.spinPoolBalance as a number string).
async function getSpinPool(): Promise<number> {
  const [r] = await db.select().from(appSettings).where(eq(appSettings.key, "spinPoolBalance"));
  return Number(r?.value) || 0;
}
async function adjustSpinPool(delta: number): Promise<number> {
  await db.insert(appSettings).values({ key: "spinPoolBalance", value: String(Math.max(0, delta)), updatedAt: new Date() })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: sql`GREATEST(0, COALESCE(${appSettings.value}::numeric,0) + ${delta})::text`, updatedAt: new Date() } });
  return getSpinPool();
}
async function setSpinPool(value: number): Promise<void> {
  await db.insert(appSettings).values({ key: "spinPoolBalance", value: String(Math.max(0, value)), updatedAt: new Date() })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: String(Math.max(0, value)), updatedAt: new Date() } });
}
// Contribute a % of a paid sale into the prize pool (called from POS/app pay).
async function contributeSpinPool(saleTotal: number) {
  try {
    const pct = Number((await db.select().from(appSettings).where(eq(appSettings.key, "spinPoolPercent")))[0]?.value) || 10;
    const add = Math.round(saleTotal * pct / 100);
    if (add > 0) await adjustSpinPool(add);
  } catch (e) { console.error("spin pool contribute", e); }
}
const DEFAULT_GIFT_TYPES = [
  { name: "Rose", emoji: "🌹", animation: "rose", kgoldCost: 100, sortOrder: 0 },
  { name: "Heart", emoji: "❤️", animation: "heart", kgoldCost: 500, sortOrder: 1 },
  { name: "Fireworks", emoji: "🎆", animation: "fireworks", kgoldCost: 5000, sortOrder: 2 },
  { name: "Diamond", emoji: "💎", animation: "diamonds", kgoldCost: 20000, sortOrder: 3 },
  { name: "Crown", emoji: "👑", animation: "crown", kgoldCost: 100000, sortOrder: 4 },
  { name: "Sports Car", emoji: "🏎️", animation: "car", kgoldCost: 500000, sortOrder: 5 },
  ...NEW_GIFT_TYPES_V2(),
  ...NEW_GIFT_TYPES_V3(),
];
// Top-tier gifts (5,201,314 = "520 1314", "I love you forever"). Added once per venue like V2 (`giftsV3Added_<company>`).
function NEW_GIFT_TYPES_V3() {
  return [
    { name: "Golden Castle", emoji: "🏰", animation: "castle", kgoldCost: 5000000, sortOrder: 11 },
    { name: "520 Love", emoji: "💕", animation: "love520", kgoldCost: 5200000, sortOrder: 12 },
    { name: "520 1314 Forever", emoji: "💍", animation: "ring", kgoldCost: 5201314, sortOrder: 13 },
    { name: "Private Jet", emoji: "✈️", animation: "jet", kgoldCost: 10000000, sortOrder: 14 },
    { name: "Love You Forever 1314", emoji: "💖", animation: "forever", kgoldCost: 13140000, sortOrder: 15 },
  ];
}
// Big gifts added later (each with its own full-screen scene + sound). Added once
// to every venue that already has gifts (`giftsV2Added_<company>` flag), so an
// admin who deletes one doesn't get it back.
function NEW_GIFT_TYPES_V2() {
  return [
    { name: "Kiss", emoji: "💋", animation: "kiss", kgoldCost: 250000, sortOrder: 6 },
    { name: "Doluruu Thumbs Up", emoji: "👍", animation: "thumbsup", kgoldCost: 750000, sortOrder: 7 },
    { name: "Lion Roar", emoji: "🦁", animation: "lion", kgoldCost: 1250000, sortOrder: 8 },
    { name: "Big Whale", emoji: "🐋", animation: "whale", kgoldCost: 1750000, sortOrder: 9 },
    { name: "Rocket", emoji: "🚀", animation: "rocket", kgoldCost: 1000000000, sortOrder: 10 },
  ];
}
// Runs once per venue at a time: the gift list is loaded by many phones at once,
// and each used to add the new gifts again (duplicates). Now one in-process run
// per venue + an atomic "claim" of the flag row, so only one request ever adds them.
const giftSeedRuns = new Map<string, Promise<void>>();
function seedGiftTypesIfEmpty(companyId?: number): Promise<void> {
  const key = String(companyId ?? "all");
  const running = giftSeedRuns.get(key);
  if (running) return running;
  const run = seedGiftTypesOnce(companyId).finally(() => giftSeedRuns.delete(key));
  giftSeedRuns.set(key, run);
  return run;
}
async function claimFlag(flag: string): Promise<boolean> {
  const rows = await db.insert(appSettings).values({ key: flag, value: "1", updatedAt: new Date() }).onConflictDoNothing().returning({ key: appSettings.key });
  return rows.length > 0;
}
async function seedGiftTypesOnce(companyId?: number) {
  const cond = companyId ? eq(kosGiftTypes.companyId, companyId) : undefined;
  const existing = await db.select({ id: kosGiftTypes.id }).from(kosGiftTypes).where(cond as any).limit(1);
  if (existing.length === 0) {
    if (await claimFlag(`giftsSeeded_${companyId ?? "all"}`)) await db.insert(kosGiftTypes).values(DEFAULT_GIFT_TYPES.map((g) => ({ ...g, companyId: companyId ?? null })));
    await claimFlag(`giftsV2Added_${companyId ?? "all"}`); // defaults already include the new gifts
    await claimFlag(`giftsV3Added_${companyId ?? "all"}`);
    return;
  }
  const names = new Set((await db.select({ name: kosGiftTypes.name }).from(kosGiftTypes).where(cond as any)).map((r) => r.name));
  for (const [flag, list] of [["giftsV2Added", NEW_GIFT_TYPES_V2()], ["giftsV3Added", NEW_GIFT_TYPES_V3()]] as const) {
    if (!(await claimFlag(`${flag}_${companyId ?? "all"}`))) continue; // added before (or right now by another request)
    const add = list.filter((g) => !names.has(g.name));
    if (add.length) await db.insert(kosGiftTypes).values(add.map((g) => ({ ...g, companyId: companyId ?? null })));
  }
  // The first version of the top gifts borrowed older scenes; move them onto their own clips once.
  if (await claimFlag(`giftsV3Art_${companyId ?? "all"}`)) {
    for (const g of NEW_GIFT_TYPES_V3()) await db.update(kosGiftTypes).set({ animation: g.animation }).where(sql`${kosGiftTypes.name} = ${g.name} AND ${kosGiftTypes.kgoldCost} = ${g.kgoldCost}${companyId ? sql` AND ${kosGiftTypes.companyId} = ${companyId}` : sql``}`);
  }
}
// One-off cleanup of the duplicate gifts that race created: keep the oldest of each
// (venue, name, price); gifts already sent are moved onto the one we keep.
async function dedupeGiftTypes() {
  try {
    await db.execute(sql`UPDATE kos_gifts g SET gift_type_id = k.keep FROM (
        SELECT id, MIN(id) OVER (PARTITION BY company_id, name, kgold_cost) AS keep FROM kos_gift_types) k
      WHERE g.gift_type_id = k.id AND k.id <> k.keep`);
    const r: any = await db.execute(sql`DELETE FROM kos_gift_types t USING kos_gift_types k
      WHERE t.company_id IS NOT DISTINCT FROM k.company_id AND t.name = k.name AND t.kgold_cost = k.kgold_cost AND t.id > k.id`);
    const n = r?.rowCount ?? 0;
    if (n) console.log(`[kos] removed ${n} duplicate gift types`);
  } catch (e) { console.warn("[kos] dedupe gift types", e); }
}

const LIFE_DAYS = 15;
const FEEDS_PER_DAY = 2;
const EGG_HATCH_DAYS = 15;
const SPIN_COST = 1;
const DAY_MS = 24 * 60 * 60 * 1000;
const FEED_GAP_MS = 4 * 60 * 60 * 1000;    // pet gets hungry ~every 4h; feeds must be spaced
const TOKEN_CYCLE_MS = 24 * 60 * 60 * 1000; // 2 feeds within this rolling window = 1 token
const MAX_PETS = 2;                 // living pets a member can hold at once
const DECAY_PER_MIN = 100 / 240;    // stats fall 100 → 0 over 4 hours
const ACTION_ENERGY_COST = 10;      // feed/play/clean each cost energy
const STAT_GAIN = 50;               // play/clean raise their bar by 50%
const FEED_GAIN = 50;               // each feed raises hunger by 50% (feed to full any time)
const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));

// Day string in Indonesia time (WIB, UTC+7) so daily resets align with the club.
function wibDay(d: Date = new Date()): string {
  return new Date(d.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
const addDays = (n: number, from: Date = new Date()) => new Date(from.getTime() + n * DAY_MS);
const daysLeft = (until: Date | null) =>
  until ? Math.max(0, Math.ceil((new Date(until).getTime() - Date.now()) / DAY_MS)) : 0;

async function isAdmin(userId: string | null): Promise<boolean> {
  if (!userId) return false;
  const u = await storage.getUser(userId);
  return u?.role === "admin";
}
// A login that ran out is "sign in again" (401), not "you are not staff": the error log skips it.
const signInAgain = (req: Request, res: Response) => res.status(401).json({ message: tr(req, { en: "Please sign in again", zh: "请重新登录", id: "Silakan masuk lagi" }) });
function requireAdmin(handler: (req: Request, res: Response) => Promise<any>) {
  return async (req: Request, res: Response) => {
    const uid = getUserId(req);
    if (!uid) return signInAgain(req, res);
    if (!(await isAdmin(uid))) return res.status(403).json({ message: tr(req, { en: "Admin only", zh: "仅限管理员", id: "Khusus admin" }) });
    return handler(req, res);
  };
}
// Staff (sub-admin) OR full admin — for day-to-day approvals
async function isStaff(userId: string | null): Promise<boolean> {
  if (!userId) return false;
  const u = await storage.getUser(userId);
  return u?.role === "admin" || u?.role === "staff";
}
// Bank account for the salary (shared/staffBank.ts): typed by the staff member or by the admin; null = the request did not carry bank fields, so nothing changes.
function bankMessage(req: Request, error: "badNumber" | "incomplete") {
  return error === "badNumber"
    ? tr(req, { en: "That account number does not look right. Use 5 to 34 letters or numbers.", zh: "账号格式不对。请输入 5 至 34 位字母或数字。", id: "Nomor rekening tidak sesuai. Gunakan 5 sampai 34 huruf atau angka." })
    : tr(req, { en: "Please type the bank name and the account number.", zh: "请填写银行名称和账号。", id: "Isi nama bank dan nomor rekening." });
}
function bankColumns(check: BankCheck | null) {
  if (!check || !check.ok) return {};
  const { bankName, accountNumber, accountHolder } = check.value;
  return { bankName: bankName || null, bankAccountNumber: accountNumber || null, bankAccountHolder: accountHolder || null, bankUpdatedAt: new Date() };
}
function requireStaff(handler: (req: Request, res: Response) => Promise<any>) {
  return async (req: Request, res: Response) => {
    const uid = getUserId(req);
    if (!uid) return signInAgain(req, res);
    if (!(await isStaff(uid))) return res.status(403).json({ message: tr(req, { en: "Staff only", zh: "仅限员工", id: "Khusus staf" }) });
    return handler(req, res);
  };
}
// Admin-panel role: "admin" (main admin), "manager" (staff account whose company
// role is manager — staff tabs + daily sales), "staff", or "user".
// Staff / boss buy at the item's cost (no service fee, no tax): only a manager or the main admin may ring it up.
type AtCost = { who: "staff" | "boss"; name: string; mode: StaffPriceMode; userId?: string; percent?: number };
const STAFF_PRICE_CAPS_KEY = "staffPriceCaps";
async function staffPriceCapsOf(): Promise<StaffPriceCaps> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, STAFF_PRICE_CAPS_KEY)).limit(1);
  try { return cleanStaffPriceCaps(JSON.parse(row?.value || "{}")); } catch { return emptyStaffPriceCaps(); }
}
// What a person's staff-price bills this month add up to at the receipt price (before any discount); refunded bills and bills that only got the staff discount do not count.
async function staffPriceSpentThisMonth(userId: string): Promise<number> {
  const zone = countryOf(companyCountry()).timezone;
  const result = await db.execute(sql`SELECT COALESCE(SUM(subtotal::numeric), 0) AS spent FROM pos_tickets WHERE staff_price_user_id = ${userId} AND staff_price_mode IN ('cost', 'half') AND status = 'paid' AND ((paid_at AT TIME ZONE 'UTC') AT TIME ZONE ${zone}) >= date_trunc('month', now() AT TIME ZONE ${zone})`);
  return Number(((result as any).rows || result)[0]?.spent) || 0;
}
// A staff / boss price on a bill, ticked in the POS: "half" = 50% off, "cost" = every item at its cost, both with no service fee and no tax.
// The person is picked from a list; once their month's receipt prices reach the cap the main admin set, the bill gets the normal price less the staff discount instead.
// `staffPrice` is open to every POS user (the bill says who it was for, the admin log keeps who rang it up); the older `atCost` field stays manager / main admin only.
async function atCostRequest(req: any): Promise<{ atCost: AtCost | null; error?: string }> {
  const price = req.body?.staffPrice;
  if (price && (price.mode === "half" || price.mode === "cost")) {
    const userId = String(price.userId || "").trim() || undefined;
    const person = userId ? await storage.getUser(userId) : null;
    const base: AtCost = { mode: price.mode, who: person ? (person.role === "admin" ? "boss" : "staff") : price.who === "boss" ? "boss" : "staff", name: String(price.name || "").trim().slice(0, 60), ...(person ? { userId } : {}) };
    if (!person) return { atCost: base };
    const caps = await staffPriceCapsOf();
    const cap = capOf(caps, person.id);
    const mode = staffPriceModeFor(price.mode, cap > 0 ? await staffPriceSpentThisMonth(person.id) : 0, cap);
    return { atCost: mode === "percent" ? { ...base, mode, percent: caps.discountPercent } : base };
  }
  const raw = req.body?.atCost;
  if (!raw || (raw.who !== "staff" && raw.who !== "boss")) return { atCost: null };
  const role = await adminRole(getUserId(req));
  if (role !== "admin" && role !== "manager") return { atCost: null, error: tr(req, { en: "Only a manager or the main admin can sell at cost.", zh: "只有经理或主管理员可以按成本价销售。", id: "Hanya manajer atau admin utama yang bisa menjual dengan harga modal." }) };
  return { atCost: { who: raw.who, name: String(raw.name || "").trim().slice(0, 60), mode: "cost" } };
}
// Damage / waste that a staff member pays for: written down at cost (no tax, no service fee) and taken from their next pay (Admin › Payroll).
async function chargeStaff(req: any, o: { userId: unknown; productId?: number | null; name: string; qty: number; amount: number; reason: string; source: string; refId: string }) {
  const userId = String(o.userId || "");
  if (!userId || !(o.amount > 0)) return false;
  if (!(await storage.getUser(userId))) return false;
  await db.insert(staffCharges).values({ companyId: await rebornCompanyId(req), userId, productId: o.productId ?? null, name: o.name, qty: o.qty, amount: String(o.amount), reason: o.reason.slice(0, 200), source: o.source, refId: o.refId, createdBy: getUserId(req) });
  return true;
}
const staffPriceColumns = (a: AtCost | null) => ({ staffPriceUserId: a?.userId ?? null, staffPriceMode: a?.userId ? a.mode : null });
const atCostLabel = (a: AtCost) => `${a.mode === "percent" ? `Staff discount ${a.percent ?? 0}% (monthly cap reached)` : a.mode === "half" ? "Staff price 50% off" : "At cost"} · ${a.who === "boss" ? "Boss" : "Staff"}${a.name ? `: ${a.name}` : ""}`;
const VENUE_PACK_URL = "https://github.com/ZENSEE1314/rebornwavegroup/releases/download/venue-latest/RebornVenue-windows.zip"; // built by GitHub (.github/workflows/venue-pack.yml)
const POS_APP_URL = "https://github.com/ZENSEE1314/rebornwavegroup/releases/download/pos-desktop-latest/RebornPOS-Setup.exe"; // built by GitHub (.github/workflows/pos-desktop.yml)
const OVERLAY_APK_URL = "https://github.com/ZENSEE1314/rebornwavegroup/releases/download/tv-overlay-latest/reborn-tv-overlay.apk";
async function adminRole(userId: string | null): Promise<"admin" | "manager" | "staff" | "user"> {
  if (!userId) return "user";
  const u = await storage.getUser(userId);
  if (u?.role === "admin") return "admin";
  if (u?.role !== "staff") return "user";
  const r = await db.execute(sql`SELECT m.role FROM bridge_company_members m JOIN bridge_companies c ON c.id=m.company_id WHERE c.slug=${homeCompanySlug()} AND m.user_id=${userId} LIMIT 1`);
  const role = ((r as any).rows || r)[0]?.role;
  return role === "manager" || role === "owner" || role === "admin" ? "manager" : "staff";
}
// A Security account: a plain staff account whose payroll profile says "Security guard". It gets only the Users (staff + members) and Security tabs.
async function isSecurityAccount(userId: string | null): Promise<boolean> {
  if (!userId || (await adminRole(userId)) !== "staff") return false;
  const r = await db.execute(sql`SELECT p.staff_kind FROM bridge_staff_profiles p JOIN bridge_companies c ON c.id=p.company_id WHERE c.slug=${homeCompanySlug()} AND p.user_id=${userId} LIMIT 1`);
  return ((r as any).rows || r)[0]?.staff_kind === "guard";
}
function requireManager(handler: (req: Request, res: Response) => Promise<any>) {
  return async (req: Request, res: Response) => {
    const role = await adminRole(getUserId(req));
    if (role !== "admin" && role !== "manager") return res.status(403).json({ message: tr(req, { en: "Manager or admin only", zh: "仅限经理或管理员", id: "Khusus manajer atau admin" }) });
    return handler(req, res);
  };
}
// Audit log: who did what
async function logAdmin(req: Request, o: { targetUserId?: string; targetType: string; targetId?: string; action: string; entityType: string; oldValues?: any; newValues?: any; description: string }) {
  try {
    await db.insert(adminLogs).values({
      adminUserId: getUserId(req)!, targetUserId: o.targetUserId || null, targetType: o.targetType,
      targetId: o.targetId ? String(o.targetId) : null, action: o.action, entityType: o.entityType,
      oldValues: o.oldValues ?? null, newValues: o.newValues ?? null, description: o.description,
      ipAddress: (req.headers["x-forwarded-for"] as string)?.split(",")[0] || req.ip || null,
      userAgent: req.headers["user-agent"] || null,
    });
  } catch (e) { console.error("logAdmin", e); }
}

// Resolve a pet's live state: hatch eggs, mark expired pets sick, and apply
// Tamagotchi stat decay (hunger/joy/cleanliness fall to 0 over 4h; energy
// regenerates while sleeping, otherwise decays). Persists the computed values.
async function refreshPet(pet: any) {
  const now = new Date();
  if (pet.isEgg) {
    if (pet.hatchAt && new Date(pet.hatchAt).getTime() <= now.getTime()) {
      const patch = {
        isEgg: false, name: "Doluruu", activatedAt: now, expiresAt: addDays(LIFE_DAYS, now),
        lifeStatus: "active", feedsToday: 0, lastFeedDay: null,
        hunger: 70, happiness: 70, cleanliness: 70, energy: 70, isSleeping: false,
        lastDecayTime: now, updatedAt: now,
      };
      await db.update(pets).set(patch).where(eq(pets.id, pet.id));
      return { ...pet, ...patch };
    }
    return pet;
  }

  let lifeStatus = pet.lifeStatus || "active";
  if (pet.expiresAt && new Date(pet.expiresAt).getTime() < now.getTime() && lifeStatus === "active") lifeStatus = "sick";

  const anchor = pet.lastDecayTime ? new Date(pet.lastDecayTime) : new Date(pet.updatedAt || now);
  const mins = Math.max(0, (now.getTime() - anchor.getTime()) / 60000);
  let hunger = pet.hunger ?? 60, happiness = pet.happiness ?? 60, cleanliness = pet.cleanliness ?? 60;
  // Energy has its own clock (see petEnergy.ts): +5/hour resting, +5/10 min asleep.
  const acc = accrueEnergy(pet.energy ?? 60, !!pet.isSleeping, pet.lastEnergyUpdate, now);
  const energy = acc.energy;
  const energyChanged = energy !== pet.energy || !pet.lastEnergyUpdate || acc.anchor.getTime() !== new Date(pet.lastEnergyUpdate).getTime();
  if (mins >= 1) {
    hunger = clamp(hunger - mins * DECAY_PER_MIN);
    happiness = clamp(happiness - mins * DECAY_PER_MIN);
    cleanliness = clamp(cleanliness - mins * DECAY_PER_MIN);
    await db.update(pets).set({ hunger, happiness, cleanliness, energy, lastEnergyUpdate: acc.anchor, lifeStatus, lastDecayTime: now, updatedAt: now }).where(eq(pets.id, pet.id));
  } else if (lifeStatus !== pet.lifeStatus || energyChanged) {
    await db.update(pets).set({ lifeStatus, energy, lastEnergyUpdate: acc.anchor, updatedAt: now }).where(eq(pets.id, pet.id));
  }
  return { ...pet, hunger, happiness, cleanliness, energy, lastEnergyUpdate: acc.anchor, lifeStatus };
}

function petView(pet: any) {
  const now = Date.now();
  // lastFeedDay stores the current token-cycle start (ISO); feedsToday = feeds in cycle
  const cycleStart = pet.lastFeedDay ? new Date(pet.lastFeedDay).getTime() : 0;
  const cycleActive = !!cycleStart && now - cycleStart < TOKEN_CYCLE_MS;
  const feedsInCycle = cycleActive ? (pet.feedsToday || 0) : 0;
  const cycleMsLeft = cycleActive ? Math.max(0, cycleStart + TOKEN_CYCLE_MS - now) : 0;
  const lastFed = pet.lastFedAt ? new Date(pet.lastFedAt).getTime() : 0;
  const nextFeedMs = lastFed ? Math.max(0, lastFed + FEED_GAP_MS - now) : 0;
  const tokenEarnedThisCycle = cycleActive && pet.lastTokenClaim ? new Date(pet.lastTokenClaim).getTime() >= cycleStart : false;
  const active = !pet.isEgg && pet.lifeStatus === "active";
  return {
    id: pet.id, name: pet.name, gender: pet.gender,
    isEgg: pet.isEgg, lifeStatus: pet.lifeStatus, isSleeping: !!pet.isSleeping,
    hatchDaysLeft: pet.isEgg ? daysLeft(pet.hatchAt) : 0,
    daysLeft: pet.isEgg ? 0 : daysLeft(pet.expiresAt),
    happiness: clamp(pet.happiness ?? 60), hunger: clamp(pet.hunger ?? 60),
    cleanliness: clamp(pet.cleanliness ?? 60), energy: clamp(pet.energy ?? 60),
    feedsInCycle, feedsNeeded: FEEDS_PER_DAY, tokenEarnedToday: tokenEarnedThisCycle,
    cycleActive, cycleHoursLeft: Math.ceil(cycleMsLeft / 3600000),
    nextFeedMinutes: Math.ceil(nextFeedMs / 60000),
    // Feed whenever the belly isn't full; nextFeedMinutes just tells when the next feed will COUNT toward the token.
    canFeed: active && clamp(pet.hunger ?? 60) < 100,
    tokenFeedReady: active && nextFeedMs === 0 && !(cycleActive && feedsInCycle >= FEEDS_PER_DAY),
    totalTokensEarned: pet.totalTokensEarned || 0,
  };
}

const DEFAULT_PRIZES = [
  { label: "Free can of beer", prizeType: "item", value: 0, weight: 8, colorHex: "#f59e0b" },
  { label: "10% discount voucher", prizeType: "voucher_percent", value: 10, weight: 15, colorHex: "#4ecdc4" },
  { label: "50% discount voucher", prizeType: "voucher_percent", value: 50, weight: 3, colorHex: "#a855f7" },
  { label: "Free Martell", prizeType: "item", value: 0, weight: 1, colorHex: "#c9a84c" },
  { label: "Free spin", prizeType: "free_spin", value: 0, weight: 15, colorHex: "#45b7d1" },
  { label: "50,000 RP discount voucher", prizeType: "voucher_amount", value: 50000, weight: 6, colorHex: "#22c55e" },
  { label: "100,000 RP discount voucher", prizeType: "voucher_amount", value: 100000, weight: 2, colorHex: "#ec4899" },
  { label: "Revival pill", prizeType: "pill", value: 0, weight: 5, colorHex: "#fb7185" },
  { label: "Free dish", prizeType: "item", value: 0, weight: 10, colorHex: "#f97316" },
  { label: "Nothing", prizeType: "nothing", value: 0, weight: 35, colorHex: "#64748b" },
];

const DEFAULT_FAQ = [
  { question: "How do I activate my pet?", answer: "Buy a blindbox package at the club, then open Pet Care and enter the activation code printed on your package. Your Doluruu will come to life for 15 days.", keywords: "activate,activation,code,package,start pet,new pet" },
  { question: "How do I earn tokens?", answer: "Feed your pet 2 times a day. Each full day of feeding (2 feeds) earns you 1 token. Tokens can be spent on the Spin the Wheel game for prizes.", keywords: "token,earn,feed,feeding,reward" },
  { question: "Why did my pet get sick?", answer: "A pet lives for 15 days. After that it gets sick and stops earning tokens. Visit us and spend 300,000 RP to receive a free revival pill from staff — it extends your pet another 15 days.", keywords: "sick,dead,expired,pill,revive,extend,15 days" },
  { question: "What is the Doluruu egg?", answer: "If you win a Doluruu egg on the wheel, it hatches into a brand-new pet after 15 days, which you can then feed for another 15 days of tokens.", keywords: "egg,hatch,new pet" },
  { question: "How do I claim a prize I won?", answer: "Prizes you win on the wheel appear under 'My Prizes'. Show it to our staff at the club — an admin will confirm and hand over your prize.", keywords: "prize,redeem,claim,voucher,wheel,spin" },
];

async function seedPrizesIfEmpty(companyId?: number) {
  const cond = companyId ? eq(spinPrizes.companyId, companyId) : undefined;
  const existing = await db.select({ id: spinPrizes.id }).from(spinPrizes).where(cond as any).limit(1);
  if (existing.length === 0) {
    await db.insert(spinPrizes).values(DEFAULT_PRIZES.map((p, i) => ({ ...p, companyId: companyId ?? null, sortOrder: i })));
  }
}
async function seedFaqIfEmpty() {
  // The starter answers describe Reborn's club; another company writes its own in Admin > FAQ.
  if (currentTenant()) return;
  const existing = await db.select({ id: faqItems.id }).from(faqItems).limit(1);
  if (existing.length === 0) {
    await db.insert(faqItems).values(DEFAULT_FAQ.map((f, i) => ({ ...f, sortOrder: i })));
  }
}

// Curated Chinese/Mandopop hits [chinese title, pinyin, singer]
const DEFAULT_SONGS: [string, string, string][] = [
  ["月亮代表我的心", "Yuè Liàng Dài Biǎo Wǒ De Xīn", "邓丽君 Teresa Teng"],
  ["甜蜜蜜", "Tián Mì Mì", "邓丽君 Teresa Teng"],
  ["吻别", "Wěn Bié", "张学友 Jacky Cheung"],
  ["七里香", "Qī Lǐ Xiāng", "周杰伦 Jay Chou"],
  ["晴天", "Qíng Tiān", "周杰伦 Jay Chou"],
  ["稻香", "Dào Xiāng", "周杰伦 Jay Chou"],
  ["青花瓷", "Qīng Huā Cí", "周杰伦 Jay Chou"],
  ["告白气球", "Gào Bái Qì Qiú", "周杰伦 Jay Chou"],
  ["简单爱", "Jiǎn Dān Ài", "周杰伦 Jay Chou"],
  ["夜曲", "Yè Qǔ", "周杰伦 Jay Chou"],
  ["菊花台", "Jú Huā Tái", "周杰伦 Jay Chou"],
  ["说好不哭", "Shuō Hǎo Bù Kū", "周杰伦 Jay Chou"],
  ["江南", "Jiāng Nán", "林俊杰 JJ Lin"],
  ["修炼爱情", "Xiū Liàn Ài Qíng", "林俊杰 JJ Lin"],
  ["曹操", "Cáo Cāo", "林俊杰 JJ Lin"],
  ["她说", "Tā Shuō", "林俊杰 JJ Lin"],
  ["十年", "Shí Nián", "陈奕迅 Eason Chan"],
  ["浮夸", "Fú Kuā", "陈奕迅 Eason Chan"],
  ["富士山下", "Fù Shì Shān Xià", "陈奕迅 Eason Chan"],
  ["泡沫", "Pào Mò", "邓紫棋 G.E.M."],
  ["光年之外", "Guāng Nián Zhī Wài", "邓紫棋 G.E.M."],
  ["喜欢你", "Xǐ Huān Nǐ", "邓紫棋 G.E.M."],
  ["遇见", "Yù Jiàn", "孙燕姿 Stefanie Sun"],
  ["天黑黑", "Tiān Hēi Hēi", "孙燕姿 Stefanie Sun"],
  ["我怀念的", "Wǒ Huái Niàn De", "孙燕姿 Stefanie Sun"],
  ["听海", "Tīng Hǎi", "张惠妹 A-Mei"],
  ["温柔", "Wēn Róu", "五月天 Mayday"],
  ["突然好想你", "Tū Rán Hǎo Xiǎng Nǐ", "五月天 Mayday"],
  ["童话", "Tóng Huà", "光良 Michael Wong"],
  ["至少还有你", "Zhì Shǎo Hái Yǒu Nǐ", "林忆莲 Sandy Lam"],
  ["红豆", "Hóng Dòu", "王菲 Faye Wong"],
  ["我愿意", "Wǒ Yuàn Yì", "王菲 Faye Wong"],
  ["传奇", "Chuán Qí", "王菲 Faye Wong"],
  ["挪威的森林", "Nuó Wēi De Sēn Lín", "伍佰 Wu Bai"],
  ["龙的传人", "Lóng De Chuán Rén", "王力宏 Leehom Wang"],
  ["你不知道的事", "Nǐ Bù Zhī Dào De Shì", "王力宏 Leehom Wang"],
  ["日不落", "Rì Bù Luò", "蔡依林 Jolin Tsai"],
  ["倒带", "Dào Dài", "蔡依林 Jolin Tsai"],
  ["崇拜", "Chóng Bài", "梁静茹 Fish Leong"],
  ["勇气", "Yǒng Qì", "梁静茹 Fish Leong"],
  ["小酒窝", "Xiǎo Jiǔ Wō", "林俊杰 JJ Lin & 蔡卓妍 Charlene Choi"],
  ["忽然之间", "Hū Rán Zhī Jiān", "莫文蔚 Karen Mok"],
  ["因为爱情", "Yīn Wèi Ài Qíng", "陈奕迅 & 王菲"],
  ["后来", "Hòu Lái", "刘若英 Rene Liu"],
  ["情非得已", "Qíng Fēi Dé Yǐ", "庾澄庆 Harlem Yu"],
  ["对面的女孩看过来", "Duì Miàn De Nǚ Hái Kàn Guò Lái", "任贤齐 Richie Jen"],
  ["死了都要爱", "Sǐ Le Dōu Yào Ài", "信乐团 Shin"],
  ["小幸运", "Xiǎo Xìng Yùn", "田馥甄 Hebe Tien"],
  ["演员", "Yǎn Yuán", "薛之谦 Joker Xue"],
  ["丑八怪", "Chǒu Bā Guài", "薛之谦 Joker Xue"],
  ["平凡之路", "Píng Fán Zhī Lù", "朴树 Pu Shu"],
  ["成都", "Chéng Dū", "赵雷 Zhao Lei"],
  ["海阔天空", "Hǎi Kuò Tiān Kōng", "Beyond"],
  ["光辉岁月", "Guāng Huī Suì Yuè", "Beyond"],
  ["月半小夜曲", "Yuè Bàn Xiǎo Yè Qǔ", "李克勤 Hacken Lee"],
  ["爱如潮水", "Ài Rú Cháo Shuǐ", "张信哲 Jeff Chang"],
  ["味道", "Wèi Dào", "辛晓琪 Winnie Hsin"],
  ["天涯", "Tiān Yá", "任贤齐 Richie Jen"],
  ["约定", "Yuē Dìng", "周蕙 Where Chou"],
  ["征服", "Zhēng Fú", "那英 Na Ying"],
];
let songCatalogReady = false;
async function seedSongsIfEmpty() {
  if (songCatalogReady) return;
  const existing = await db.select({ title: songs.title, artist: songs.artist }).from(songs);
  const key = (title: unknown, artist: unknown) => `${String(title || "").trim().toLocaleLowerCase()}|${String(artist || "").trim().toLocaleLowerCase()}`;
  const known = new Set(existing.map((row)=>key(row.title,row.artist)));
  const missing = TOP_SONGS_500.filter((row)=>!known.has(key(row.title,row.artist))).map((row,index)=>({
    title: row.title, titlePinyin: textPinyin(row.title), artist: row.artist, artistPinyin: textPinyin(row.artist),
    isHit: true, requestCount: Math.max(1, 500-index), spotifyUrl: null,
  }));
  for (let i=0;i<missing.length;i+=100) await db.insert(songs).values(missing.slice(i,i+100));
  if (existing.length === 0 && !missing.length) await db.insert(songs).values(DEFAULT_SONGS.map(([zh, py, artist], i) => ({ title: zh, titlePinyin: py, artist, isHit: true, requestCount: DEFAULT_SONGS.length-i })));
  songCatalogReady = true;
}

// ── App features the admin can switch off for members ─────────────────────
// Stored as a JSON array of feature keys in app_settings.disabledFeatures.
export const APP_FEATURE_KEYS = ["pet", "order", "bottles", "spin", "games", "bookings", "loyalty", "kos", "songs", "referral", "support", "chat", "history", "service", "puzzle", "quests"] as const;
// Per data space: each company switches its own features on and off.
const _disabledCaches = new Map<string, { at: number; list: string[] }>();
export async function disabledFeatures(): Promise<string[]> {
  const _disabledCache = _disabledCaches.get(homeCompanySlug());
  if (_disabledCache && Date.now() - _disabledCache.at < 15000) return _disabledCache.list;
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, "disabledFeatures"));
  let list: string[] = [];
  try { const v = JSON.parse(row?.value || "[]"); if (Array.isArray(v)) list = v.filter((k) => (APP_FEATURE_KEYS as readonly string[]).includes(k)); } catch {}
  _disabledCaches.set(homeCompanySlug(), { at: Date.now(), list });
  return list;
}
// Saves which features are off for this company. Used by the company's own Admin › App
// features and by BridgeX, which sets them per company.
// The industries a company offers (set by its BridgeX admin). Until one is saved: Reborn has its own sections, another
// company has the one industry it was set up with.
const INDUSTRIES_KEY = "industries";
export async function companyIndustries(): Promise<string[]> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, INDUSTRIES_KEY));
  if (row?.value) { try { return cleanIndustries(JSON.parse(row.value)); } catch { /* unreadable: fall back to the default below */ } }
  if (IS_REBORN_DEPLOYMENT && homeCompanySlug() === DEFAULT_COMPANY_SLUG) return REBORN_INDUSTRIES;
  const [company] = await db.select({ industry: bridgeCompanies.industry }).from(bridgeCompanies).where(eq(bridgeCompanies.slug, homeCompanySlug())).limit(1);
  const preset = BRIDGEX_INDUSTRIES.find((item) => item.key === company?.industry);
  return preset ? [preset.name] : [];
}
/** Items keep only industries the company offers (an old "Bar" or "KTV" that is no longer in the list is dropped). Returns how many items changed. */
export async function tidyProductIndustries(): Promise<number> {
  const offered = await companyIndustries();
  const rows = await db.select({ id: posProducts.id, department: posProducts.department }).from(posProducts).where(isNotNull(posProducts.department));
  let changed = 0;
  for (const row of rows) {
    const kept = (row.department || "").split(",").map((name) => name.trim()).filter((name) => offered.includes(name));
    const next = kept.join(",") || null;
    if (next !== (row.department || null)) { await db.update(posProducts).set({ department: next }).where(eq(posProducts.id, row.id)); changed++; }
  }
  return changed;
}
export async function saveCompanyIndustries(raw: unknown): Promise<string[]> {
  const list = cleanIndustries(raw);
  const value = JSON.stringify(list);
  await db.insert(appSettings).values({ key: INDUSTRIES_KEY, value, updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
  await tidyProductIndustries();
  return list;
}

export async function saveDisabledFeatures(keys: unknown): Promise<string[]> {
  const raw = Array.isArray(keys) ? keys : [];
  const list = Array.from(new Set(raw.map(String).filter((k: string) => (APP_FEATURE_KEYS as readonly string[]).includes(k))));
  const value = JSON.stringify(list);
  await db.insert(appSettings).values({ key: "disabledFeatures", value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
  _disabledCaches.delete(homeCompanySlug());
  return list;
}

// ── Call service: a member seated at a table asks staff to come ───────────
// Open calls are kept in this company's settings, so every server and every staff
// screen sees the same list. A call leaves the list when staff tap Done, or after a while.
const SERVICE_CALLS_KEY = "serviceCalls";
const SERVICE_CALL_COOLDOWN_MS = 60_000;
const SERVICE_CALL_SHOWN_MS = 30 * 60_000;
interface ServiceCallPerson { id: string; name: string }
interface ServiceCall {
  id: string; table: string; userId: string; name: string; at: number;
  assignedTo?: ServiceCallPerson; // a manager picked who goes to this table
  acceptedBy?: ServiceCallPerson; // someone tapped Accept: the alerts stop
  acceptedAt?: number;
  alertedAt: number; alerts: number; // staff are told again until someone accepts
}
const SERVICE_CALL_REMIND_MS = 45_000;
const SERVICE_CALL_MAX_ALERTS = 20;
const SERVICE_CALL_CHECK_MS = 30_000;
async function openServiceCalls(): Promise<ServiceCall[]> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, SERVICE_CALLS_KEY));
  try {
    const list = JSON.parse(row?.value || "[]");
    return Array.isArray(list) ? list.filter((call: ServiceCall) => Date.now() - Number(call.at) < SERVICE_CALL_SHOWN_MS) : [];
  } catch { return []; }
}
// One change at a time per company, so two staff tapping together cannot overwrite each other.
const serviceCallLocks = new Map<string, Promise<unknown>>();
async function changeServiceCalls<T>(change: (calls: ServiceCall[]) => { calls: ServiceCall[]; result: T }): Promise<T> {
  const space = homeCompanySlug();
  const run = (serviceCallLocks.get(space) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const { calls, result } = change(await openServiceCalls());
    await saveServiceCalls(calls);
    return result;
  });
  serviceCallLocks.set(space, run);
  return run;
}
async function personName(userId: string): Promise<string> {
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  return [u?.firstName, u?.lastName].filter(Boolean).join(" ") || u?.username || u?.email || "Staff";
}
// Tells staff a table is calling, with the long urgent buzz. A call assigned to someone goes
// only to them; otherwise to every staff member and admin.
async function alertServiceCall(call: ServiceCall) {
  const text = (lang: Lang) => ({
    title: pick(lang, { en: "🔔 Table {t} is calling", zh: "🔔 {t} 桌呼叫服务", id: "🔔 Meja {t} memanggil" }, { t: call.table }),
    body: call.assignedTo
      ? pick(lang, { en: "{name} asks for service — you are asked to attend.", zh: "{name} 需要服务——请您前往处理。", id: "{name} meminta layanan — Anda ditugaskan melayani." }, { name: call.name })
      : pick(lang, { en: "{name} asks for service. Tap Accept to attend.", zh: "{name} 需要服务。点击“接单”前往处理。", id: "{name} meminta layanan. Ketuk Terima untuk melayani." }, { name: call.name }),
  });
  const make = (lang: Lang) => ({ ...text(lang), url: "/pos", tag: `service-${call.table}`, urgent: true });
  if (call.assignedTo) await pushUserI18n(call.assignedTo.id, make);
  else await pushAdminsI18n(make);
}
// Called every few seconds: a call nobody has accepted yet is announced again.
const SUPPLIER_REORDER_CHECK_MS = 30 * 60_000;
export async function remindServiceCalls() {
  const due = (await openServiceCalls()).filter((call) => !call.acceptedBy && call.alerts < SERVICE_CALL_MAX_ALERTS && Date.now() - call.alertedAt >= SERVICE_CALL_REMIND_MS);
  for (const call of due) {
    await changeServiceCalls((calls) => ({ calls: calls.map((c) => c.id === call.id && !c.acceptedBy ? { ...c, alertedAt: Date.now(), alerts: c.alerts + 1 } : c), result: null }));
    await alertServiceCall(call).catch((error) => console.error("[service call] reminder", error));
  }
}
// An order a staff member or admin entered (a table's bill in the POS, or the app for a guest) is announced to everyone else on the team until one of them taps Accept.
const ORDER_ALERTS_KEY = "orderAlerts";
const ORDER_ALERT_SHOWN_MS = 30 * 60_000;
interface StaffOrderAlert { id: string; ticketId: number; orderNo: string; table: string; byId: string; byName: string; lines: string[]; at: number; alertedAt: number; alerts: number; acceptedBy?: { id: string; name: string } }
async function openOrderAlerts(): Promise<StaffOrderAlert[]> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, ORDER_ALERTS_KEY));
  try {
    const list = JSON.parse(row?.value || "[]");
    return Array.isArray(list) ? list.filter((alert: StaffOrderAlert) => Date.now() - Number(alert.at) < ORDER_ALERT_SHOWN_MS) : [];
  } catch { return []; }
}
const orderAlertLocks = new Map<string, Promise<unknown>>();
// One change at a time per company, so two staff tapping together cannot overwrite each other.
async function changeOrderAlerts<T>(change: (alerts: StaffOrderAlert[]) => { alerts: StaffOrderAlert[]; result: T }): Promise<T> {
  const space = homeCompanySlug();
  const run = (orderAlertLocks.get(space) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const { alerts, result } = change(await openOrderAlerts());
    const value = JSON.stringify(alerts);
    await db.insert(appSettings).values({ key: ORDER_ALERTS_KEY, value, updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
    emitLiveUpdate("/api/reborn/pos/order-alerts", { action: "ORDER_ALERTS" });
    return result;
  });
  orderAlertLocks.set(space, run);
  return run;
}
async function pushStaffOrderAlert(alert: StaffOrderAlert) {
  await pushAdminsI18n((lang) => ({
    title: pick(lang, { en: "🛎️ New order · Table {t}", zh: "🛎️ 新订单 · {t} 桌", id: "🛎️ Pesanan baru · Meja {t}" }, { t: alert.table || "-" }),
    body: pick(lang, { en: "{n} entered: {items}. Tap Accept.", zh: "{n} 已下单：{items}。请点接单。", id: "{n} memesan: {items}. Ketuk Terima." }, { n: alert.byName, items: alert.lines.join(", ") }),
    url: "/pos", tag: `staff-order-${alert.id}`, urgent: true,
  }), alert.byId);
}
async function announceStaffOrder(ticket: { id: number; orderNo: string; tableNumber: string | null }, byId: string, lines: { qty: number; name: string }[]) {
  const alert: StaffOrderAlert = { id: `${ticket.id}-${Date.now().toString(36)}`, ticketId: ticket.id, orderNo: ticket.orderNo, table: ticket.tableNumber || "", byId, byName: await personName(byId), lines: lines.map((line) => `${line.qty}× ${line.name}`), at: Date.now(), alertedAt: Date.now(), alerts: 1 };
  await changeOrderAlerts((alerts) => ({ alerts: [...alerts, alert], result: null }));
  await pushStaffOrderAlert(alert);
}
async function remindStaffOrders() {
  const due = (await openOrderAlerts()).filter((alert) => !alert.acceptedBy && alert.alerts < ORDER_MAX_ALERTS && Date.now() - alert.alertedAt >= ORDER_REMIND_MS);
  for (const alert of due) {
    await changeOrderAlerts((alerts) => ({ alerts: alerts.map((a) => a.id === alert.id && !a.acceptedBy ? { ...a, alertedAt: Date.now(), alerts: a.alerts + 1 } : a), result: null }));
    await pushStaffOrderAlert(alert).catch((error) => console.error("[order alert] reminder", error));
  }
}
// A member's order nobody has accepted yet is announced again, like a service call: every staff member and admin, until someone accepts (or rejects) every item.
const ORDER_REMIND_MS = 45_000;
const ORDER_MAX_ALERTS = 20;
const orderAlerts = new Map<string, { at: number; count: number }>();
const ORDER_ALERT_RESET_FLAG = "appOrdersAutoAcceptOffForAlert";
// The saved "go straight to the kitchen" choice is switched off once per company, so the new alert works for venues that had saved it ON; the admin can tick it again in Settings.
async function switchOffAutoAcceptOnce() {
  if (!(await claimFlag(ORDER_ALERT_RESET_FLAG))) return;
  await db.insert(appSettings).values({ key: "appOrdersAutoAccept", value: "false", updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value: "false", updatedAt: new Date() } });
}
const SONG_LOOKAHEAD_FLAG = "songLookaheadAllByDefault";
const SONG_LOOKAHEAD_ALL_AGAIN_FLAG = "songLookaheadAllAgain2026Dec"; // the choice was found back on 3 ("playing + 2") at some venues: put it on "all waiting songs" once more; the admin can still pick a number afterwards
const DEFAULT_SONG_LOOKAHEAD = "30";
// The saved "one song at a time" choice (0 / 1, or none) is raised to 30 (all waiting songs) once per company, so every queued song is already on the karaoke system; a higher saved number stays.
async function raiseSongLookaheadOnce() {
  const again = await claimFlag(SONG_LOOKAHEAD_ALL_AGAIN_FLAG);
  if (!(await claimFlag(SONG_LOOKAHEAD_FLAG)) && !again) return;
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, "songLookahead"));
  if (Number(row?.value) >= Number(DEFAULT_SONG_LOOKAHEAD)) return;
  await db.insert(appSettings).values({ key: "songLookahead", value: DEFAULT_SONG_LOOKAHEAD, updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value: DEFAULT_SONG_LOOKAHEAD, updatedAt: new Date() } });
}
export async function remindPendingOrders() {
  await switchOffAutoAcceptOnce();
  await raiseSongLookaheadOnce().catch((error) => console.error("[song lookahead]", error));
  await remindStaffOrders().catch((error) => console.error("[order alert] reminder", error));
  const space = homeCompanySlug();
  const rows = ((await db.execute(sql`SELECT t.id, t.order_no, t.table_number, t.member_name, MIN(COALESCE(i.added_at, t.created_at)) AS since FROM pos_ticket_items i JOIN pos_tickets t ON t.id = i.order_id
    WHERE t.status = 'open' AND i.status = 'pending' AND t.source = 'app' GROUP BY t.id, t.order_no, t.table_number, t.member_name`)) as any).rows ?? [];
  const waiting = new Set<string>(rows.map((r: any) => `${space}:${r.id}`));
  for (const key of Array.from(orderAlerts.keys())) if (key.startsWith(`${space}:`) && !waiting.has(key)) orderAlerts.delete(key);
  for (const r of rows) {
    const key = `${space}:${r.id}`;
    const seen = orderAlerts.get(key) ?? { at: new Date(r.since).getTime(), count: 0 };
    orderAlerts.set(key, seen);
    if (seen.count >= ORDER_MAX_ALERTS || Date.now() - seen.at < ORDER_REMIND_MS) continue;
    orderAlerts.set(key, { at: Date.now(), count: seen.count + 1 });
    await pushAdminsI18n((lang) => ({
      title: pick(lang, { en: "🛎️ Order {no} is waiting", zh: "🛎️ 订单 {no} 等待接单", id: "🛎️ Pesanan {no} menunggu" }, { no: r.order_no }),
      body: pick(lang, { en: "Table {t} · {name} — tap Accept.", zh: "{t} 号桌 · {name} —— 请点接单。", id: "Meja {t} · {name} — ketuk Terima." }, { t: r.table_number, name: r.member_name || pick(lang, { en: "member", zh: "会员", id: "member" }) }),
      url: "/pos", tag: `order-${r.id}`, urgent: true,
    })).catch((error) => console.error("[order] reminder", error));
  }
}
async function saveServiceCalls(calls: ServiceCall[]) {
  const value = JSON.stringify(calls);
  await db.insert(appSettings).values({ key: SERVICE_CALLS_KEY, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
  emitLiveUpdate("/api/reborn/venue/service-calls", { action: "SERVICE_CALLS" });
}

// Member actions that belong to each feature (POST/PUT/DELETE only; reads stay open).
const FEATURE_API: Array<[string, RegExp]> = [
  ["service", /^\/api\/reborn\/venue\/call-service/],
  ["pet", /^\/api\/reborn\/(action|feed|use-pill|pet-home\/)/],
  ["order", /^\/api\/reborn\/shop\/order/],
  ["spin", /^\/api\/reborn\/(spin$|lucky-spin$|prizes\/)/],
  ["games", /^\/api\/reborn\/games\/(rooms|number)/],
  ["bookings", /^\/api\/reborn\/booking$/],
  ["kos", /^\/api\/reborn\/kos\/(buy|gift|cashout)/],
  ["songs", /^\/api\/reborn\/songs\/request/],
  ["chat", /^\/api\/reborn\/chat\/(request|send)/],
  ["support", /^\/api\/reborn\/support\/ask/],
];

// A table has each song in the queue once, whichever path picked it (app, WhatsApp, box screen, another member
// at the same table): a second tap / second path gets the request that is already there, never a double order.
export async function queueSongOnce(values: typeof songRequests.$inferInsert) {
  const since = venueDayStart((await ensureVenueSession()).day);
  return db.transaction(async (tx: any) => {
    // Two taps can arrive together, on different paths: the second waits here until the first is saved, then sees it.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`songqueue:${values.companyId}`}))`);
    const waiting: (typeof songRequests.$inferSelect)[] = await tx.select().from(songRequests).where(and(
      or(eq(songRequests.status, "playing"), and(eq(songRequests.status, "pending"), sql`${songRequests.createdAt} >= ${since}`)),
      ...(values.companyId == null ? [] : [eq(songRequests.companyId, values.companyId)]),
    ));
    const myTable = values.tableLabel ? tableKey(values.tableLabel) : "";
    const already = waiting.find((row) => isSameSong(row, values) && (row.userId === values.userId || (!!myTable && !!row.tableLabel && tableKey(row.tableLabel) === myTable)));
    if (already) return { request: already, isRepeat: true };
    const [request]: (typeof songRequests.$inferSelect)[] = await tx.insert(songRequests).values(values).returning();
    return { request, isRepeat: false };
  });
}

// Song queue order is an admin setting (Admin › Settings › Song options):
//  - "fifo" (default, Zen 2026-12-28): strict first-pick-first-play across
//    app/WhatsApp/box — a new pick never jumps or cuts other people's songs.
//  - "roundrobin" (Zen 2026-12-29): each table sings `songsPerTurn` songs
//    (2), then the next table sings theirs; when all tables had a turn it
//    cycles back for the next 2. A picks 3, B picks 3 -> A A B B A B.
// Only an explicit staff "Play next" (bumped_at) moves a song up, both modes.
// Ordering itself is pure + tested in shared/songQueueOrder.ts.
async function fairSongQueue(cid: number | null) {
  const session = await ensureVenueSession();
  const since = venueDayStart(session.day);
  // Tonight's waiting songs only (the venue day starts 8am) — yesterday's leftovers never block the queue.
  const where = and(eq(songRequests.status, "pending"), sql`${songRequests.createdAt} >= ${since}`, ...(cid == null ? [] : [eq(songRequests.companyId, cid)]));
  const pending = await db.select().from(songRequests).where(where).orderBy(songRequests.createdAt, songRequests.id).limit(300);
  type Q = typeof pending[number] & { position: number; round: number; table: string | null; group: string };
  if (!pending.length) return [] as Q[];
  const settings = await getSettings();
  const byTable = settings.songQueueMode === "table";
  const ids = Array.from(new Set(pending.map((r) => r.userId)));
  // Where each requester is sitting right now (falls back to the table saved on the request).
  const seats = await db.select({ userId: venueCheckins.userId, table: venueCheckins.tableLabel }).from(venueCheckins)
    .where(and(inArray(venueCheckins.userId, ids), eq(venueCheckins.venueDay, session.day), eq(venueCheckins.sessionCode, session.code), sql`${venueCheckins.checkedOutAt} IS NULL`));
  const seatOf = new Map(seats.map((x) => [x.userId, x.table || null]));
  const tableOf = (r: { userId: string; tableLabel: string | null }) => seatOf.get(r.userId) || r.tableLabel || null;
  const groupOf = (userId: string, table: string | null) => (byTable && table ? `t:${table}` : `u:${userId}`);
  // Round-robin only: songs already sung / on now / skipped tonight use up that table's turn.
  const sung = new Map<string, number>();
  if (settings.songQueueOrder === "roundrobin") {
    const doneWhere = and(inArray(songRequests.status, ["confirmed", "playing", "skipped"]), sql`${songRequests.confirmedAt} >= ${since}`, ...(cid == null ? [] : [eq(songRequests.companyId, cid)]));
    const done = await db.select({ userId: songRequests.userId, table: songRequests.tableLabel }).from(songRequests).where(doneWhere).limit(2000);
    for (const d of done) { const g = groupOf(d.userId, d.table); sung.set(g, (sung.get(g) || 0) + 1); }
  }
  const rows = pending.map((r) => { const table = tableOf(r); return { ...r, table, group: groupOf(r.userId, table) }; });
  return orderSongQueue(rows, { order: settings.songQueueOrder, perTurn: settings.songsPerTurn, sung })
    .map((r, i) => ({ ...r, position: i + 1 })) as Q[];
}

// ── Song queue: now playing + advance (no staff approval) ───────────────────
// A request joins the fair queue straight away. The karaoke bridge (or staff with
// Next / Skip) moves the queue on: the song on now is marked sung (or skipped) and
// the first song of the fair queue starts playing.
async function songNowPlaying(cid: number | null) {
  const since = venueDayStart((await ensureVenueSession()).day);
  const [row] = await db.select().from(songRequests).where(and(eq(songRequests.status, "playing"), sql`${songRequests.confirmedAt} >= ${since}`, ...(cid == null ? [] : [eq(songRequests.companyId, cid)]))).orderBy(desc(songRequests.confirmedAt)).limit(1);
  return row || null;
}
async function karaokeCodes(songIds: number[]) {
  const ids = Array.from(new Set(songIds.filter(Boolean)));
  if (!ids.length) return new Map<number, string | null>();
  const rows = await db.select({ id: songs.id, code: songs.karaokeCode }).from(songs).where(inArray(songs.id, ids));
  return new Map(rows.map((r) => [r.id, r.code || null]));
}
// Admin › Requests › Pause: the song on now stops (the karaoke bridge reads `paused`) and the
// queue doesn't move on until Resume. Its own app_settings key, so saving Settings never resets it.
const MAX_SONG_LOOKAHEAD = 30; // "all waiting songs": the most the app asks the karaoke system to hold ahead
const SONG_PAUSE_KEY = "songQueuePaused";
async function songQueuePaused(): Promise<boolean> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, SONG_PAUSE_KEY));
  return row?.value === "true";
}
async function setSongQueuePaused(paused: boolean) {
  const value = paused ? "true" : "false";
  await db.insert(appSettings).values({ key: SONG_PAUSE_KEY, value, updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}
// Admin › Requests › the two switches: "Table songs" (members' requests join the queue) and "Song system songs" (songs ordered on the box itself stay,
// at most `songsPerTurn` of them, like one more table). Own app_settings keys, so saving Settings never resets them. Off = "false".
const SONG_TABLES_KEY = "songTablesOn";
const SONG_SYSTEM_KEY = "songSystemOn";
export async function songSwitches(): Promise<{ tablesOn: boolean; systemOn: boolean }> {
  const rows = await db.select().from(appSettings).where(inArray(appSettings.key, [SONG_TABLES_KEY, SONG_SYSTEM_KEY]));
  const off = (key: string) => rows.find((r) => r.key === key)?.value === "false";
  return { tablesOn: !off(SONG_TABLES_KEY), systemOn: !off(SONG_SYSTEM_KEY) };
}
async function setSongSwitch(key: string, on: boolean) {
  const value = on ? "true" : "false";
  await db.insert(appSettings).values({ key, value, updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}
// The karaoke bridge, when the box takes turns with its own songs: `hold` = finish only (a box song is next), `startId` = start the song the box plays now.
async function advanceSongQueue(cid: number | null, how: "done" | "skip", by?: string | null, pickNext: { hold?: boolean; startId?: number } = {}) {
  const current = await songNowPlaying(cid);
  if (current) await db.update(songRequests).set({ status: how === "skip" ? "skipped" : "confirmed", adminId: by || current.adminId }).where(eq(songRequests.id, current.id));
  // Paused: the song on now may finish, but the next one waits for Resume.
  const queue = pickNext.hold || (await songQueuePaused()) || !(await songSwitches()).tablesOn ? [] : await fairSongQueue(cid);
  const next = queue.find((r) => r.id === pickNext.startId) || queue[0];
  let playing: any = null;
  if (next) {
    [playing] = await db.update(songRequests).set({ status: "playing", confirmedAt: new Date(), tableLabel: next.table || next.tableLabel || null }).where(and(eq(songRequests.id, next.id), eq(songRequests.status, "pending"))).returning();
    if (playing) {
      const song = [playing.title, playing.artist].filter(Boolean).join(" — ");
      notifyUserI18n(playing.userId, "song_now", (lang) => ({
        title: pick(lang, { en: "🎤 You're on now!", zh: "🎤 轮到你唱了！", id: "🎤 Giliranmu sekarang!" }),
        body: song,
      }), { path: "/songs", songRequestId: playing.id, status: "playing" }).catch(() => {});
      // The member after them: "you're up next".
      const after = queue.find((r) => r.id !== next.id);
      if (after && after.userId !== playing.userId) notifyUserI18n(after.userId, "song_next", (lang) => ({
        title: pick(lang, { en: "🎶 You're up next", zh: "🎶 下一首就是你", id: "🎶 Kamu berikutnya" }),
        body: [after.title, after.artist].filter(Boolean).join(" — "),
      }), { path: "/songs", songRequestId: after.id }).catch(() => {});
    }
  }
  emitLiveUpdate("/api/reborn/song-queue", { action: how === "skip" ? "SKIPPED" : "NEXT" });
  emitLiveUpdate("/api/reborn/songs/my-requests", { action: "QUEUE_MOVED" });
  emitLiveUpdate("/api/reborn/admin/song-requests", { action: "QUEUE_MOVED" });
  return { finished: current, playing };
}
// A request's place in tonight's fair queue (1 = next), for replies.
export async function songQueuePosition(cid: number | null, requestId: number): Promise<number | null> {
  return (await fairSongQueue(cid)).find((r) => r.id === requestId)?.position || null;
}
// The queue everyone can see: now singing + every waiting song (first name + table only).
async function songQueueBoard(cid: number | null, viewerId?: string | null) {
  const [now, fairQueue, paused, switches] = await Promise.all([songNowPlaying(cid), fairSongQueue(cid), songQueuePaused(), songSwitches()]);
  const queue = switches.tablesOn ? fairQueue : []; // table songs off: the waiting songs are kept but not shown or loaded
  const ids = Array.from(new Set([...(now ? [now.userId] : []), ...queue.map((r) => r.userId)]));
  const people = ids.length ? await db.select({ id: users.id, firstName: users.firstName, username: users.username }).from(users).where(inArray(users.id, ids)) : [];
  const nameOf = new Map(people.map((u) => [u.id, (u.firstName || u.username || "").trim()]));
  const codes = await karaokeCodes([...(now?.songId ? [now.songId] : []), ...queue.map((r) => r.songId || 0)]);
  const view = (r: any) => ({ id: r.id, title: r.title, vocal: r.vocal || "karaoke", repeat: r.repeatCount || 0, boxQueries: boxQueries(r.title), artist: r.artist || "", performanceMode: r.performanceMode, table: r.table || r.tableLabel || null, name: nameOf.get(r.userId) || "", mine: !!viewerId && r.userId === viewerId, karaokeCode: r.songId ? codes.get(r.songId) || null : null });
  const s = await getSettings();
  return {
    mode: s.songQueueMode, orderMode: s.songQueueOrder, perTurn: s.songsPerTurn, lookahead: s.songLookahead, paused, tablesOn: switches.tablesOn, systemOn: switches.systemOn, waiting: fairQueue.length,
    nowPlaying: now ? { ...view(now), startedAt: now.confirmedAt } : null,
    queue: queue.map((r) => ({ ...view(r), position: r.position, round: r.round + 1, group: r.group, playNext: !!r.bumpedAt })),
  };
}

// ── Karaoke system bridge ────────────────────────────────────────────────────
// A small program at the club (next to the karaoke system) uses these with the
// token from Admin › Requests › Karaoke system: it reads the queue, plays the song
// on now, and calls "next" when a song ends. It can also upload the karaoke
// system's song list so requests carry the system's song number (karaoke_code).
async function bridgeTokenOk(req: Request): Promise<boolean> {
  const given = String(req.get("x-karaoke-token") || req.query.token || "");
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, "karaokeToken"));
  const want = row?.value || "";
  if (!want || given.length !== want.length) return false;
  let diff = 0; for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}
async function karaokeAuth(req: Request): Promise<boolean> {
  if (!(await bridgeTokenOk(req))) return false;
  const now = Date.now();
  if (now - karaokeLastSeenWrite > 60_000) { // remember the bridge is online (at most once a minute)
    karaokeLastSeenWrite = now;
    await db.insert(appSettings).values({ key: "karaokeLastSeen", value: new Date(now).toISOString(), updatedAt: new Date() })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: new Date(now).toISOString(), updatedAt: new Date() } }).catch(() => {});
  }
  return true;
}
let karaokeLastSeenWrite = 0;
const addItemsOnce = createRunOnce();

// ── Searching the karaoke box's own song list ───────────────────────────────
// The box sits on the venue Wi-Fi and the cloud cannot reach it, so the bridge program (venue/karaoke-bridge.mjs) holds a long request open here; a member's search
// becomes a job it picks up at once, runs on the box and answers. No bridge connected (not polling for 45 s) = no box results, the search still shows the library.
const BOX_SEARCH_WAIT_MS = 15_000; // the venue PC's round trip to this server is ~2 s each way, so 6 s lost searches to the library fallback
const BRIDGE_HOLD_MS = 20_000;
const BOX_JOB_KEEP_MS = 90_000; // how long a late answer from the box is still taken
const BOX_ANSWER_KEEP_MS = 10 * 60_000;
const BOX_EMPTY_KEEP_MS = 60_000; // "no such song" is kept briefly, so the app stops asking again
const BRIDGE_ONLINE_MS = 120_000; // the venue line drops calls for a minute at times; a connector that polled within 2 minutes still counts as connected
const BOX_RESULT_LIMIT = 40;
// The box finds Chinese songs by the pinyin initials of the title ("天后" = th, "小幸运" = xxy), not reliably by the characters: the bridge tries the text and the initials.
const boxQueries = (text: string): string[] => {
  const initials = textPinyin(text).split(" ").map((word) => word[0] || "").join("");
  return initials && initials !== text ? [text, initials] : [text];
};
interface BoxJob { id: string; payload: { kind: string; [k: string]: unknown }; resolve: (body: any | null) => void }
const boxJobsWaiting = new Map<string, BoxJob[]>();   // company -> jobs no bridge has taken yet
const boxJobsTaken = new Map<string, BoxJob>();        // job id -> job a bridge is working on
const boxBridgeWaiters = new Map<string, Array<() => void>>(); // company -> bridge requests waiting for a job
const boxBridgeSeen = new Map<string, number>();       // company -> last time the bridge asked for work
const isBoxOnline = (key: string) => Date.now() - (boxBridgeSeen.get(key) || 0) <= BRIDGE_ONLINE_MS;
const wakeBoxBridge = (key: string) => { for (const wake of boxBridgeWaiters.get(key) || []) wake(); boxBridgeWaiters.set(key, []); };
// A question for the box (kind: search | singers | singer | photo); the answer is what the bridge sends back, or null (no bridge, or too slow).
// A search the box answers too late is kept and given to the next ask (the app asks again by itself), see lateAnswers.ts.
const boxAnswers = createLateAnswers<any>({ giveUpMs: BOX_JOB_KEEP_MS, keepMs: (answer) => (!answer || answer.loading || "data" in answer ? 0 : (answer.songs || answer.singers || []).length ? BOX_ANSWER_KEEP_MS : BOX_EMPTY_KEEP_MS) });
async function askKaraokeBox(key: string, payload: BoxJob["payload"], waitMs = BOX_SEARCH_WAIT_MS): Promise<any | null> {
  if (!isBoxOnline(key)) return null;
  return boxAnswers.ask(`${key}|${JSON.stringify(payload)}`, (deliver) => {
    const job: BoxJob = { id: randomUUID(), payload, resolve: deliver };
    setTimeout(() => {
      boxJobsTaken.delete(job.id);
      boxJobsWaiting.set(key, (boxJobsWaiting.get(key) || []).filter((j) => j.id !== job.id));
    }, BOX_JOB_KEEP_MS).unref();
    boxJobsWaiting.set(key, [...(boxJobsWaiting.get(key) || []), job]);
    wakeBoxBridge(key);
  }, waitMs);
}
type BoxSong = { code: string; title: string; artist: string; photo: string };
async function searchKaraokeBox(key: string, q: string): Promise<BoxSong[] | null> {
  const answer = await askKaraokeBox(key, { kind: "search", q, queries: boxQueries(q) });
  return answer ? answer.songs : null;
}
const BOX_PAGE_LIMIT = 60;
const SINGER_PHOTO_WAIT_MS = 6000; // a pinyin match is shown without a photo rather than kept waiting
const SINGER_PINYIN_SIZE = 24;
const BOX_PHOTO_MAX_CHARS = 600_000;
const BOX_PHOTO_FILE = /^[A-Za-z0-9_.-]{1,60}\.(jpg|jpeg|png)$/i;
// The box lists groups such as "女歌手" (female singers) beside real artists; they hold thousands of songs, so they led the gallery. Members pick a real artist first.
export const GENERIC_SINGER_GROUPS = new Set(["女歌手", "男歌手", "男女对唱", "组合", "乐队", "合唱", "群星", "其他", "其它", "未知", "港台女歌手", "港台男歌手", "内地女歌手", "内地男歌手", "欧美女歌手", "欧美男歌手", "日韩女歌手", "日韩男歌手", "女歌星", "男歌星", "对唱", "歌手组合", "多人组合", "various artists", "various", "unknown", "others", "other"]);
// Also the box's list categories ("Korean Songs", "Cantonese hits", "经典老歌"...): they are not artists.
export const SINGER_CATEGORY_RE = /(songs?|music|hits?|oldies|karaoke|歌曲|金曲|老歌|经典|热门|新歌|排行)\s*$|^(korean|japanese|english|chinese|cantonese|hokkien|indonesian|malay|thai|vietnamese)\b/i;
export const isGenericSinger = (name: unknown) => { const n = String(name ?? "").trim(); return GENERIC_SINGER_GROUPS.has(n.toLowerCase()) || SINGER_CATEGORY_RE.test(n); };
const clean = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);
const cleanBoxSongs = (list: unknown): BoxSong[] => (Array.isArray(list) ? list : []).slice(0, BOX_PAGE_LIMIT).map((x: any) => ({ code: clean(x?.code, 40), title: clean(x?.title), artist: clean(x?.artist), photo: BOX_PHOTO_FILE.test(clean(x?.photo, 60)) ? clean(x?.photo, 60) : "" })).filter((x) => x.code && x.title);
// What the bridge may send back, shaped per question so a wrong or huge answer cannot reach the members.
function cleanBoxAnswer(kind: string, body: any) {
  if (kind === "singers") return { singers: (Array.isArray(body?.singers) ? body.singers : []).slice(0, BOX_PAGE_LIMIT).map((x: any) => ({ name: clean(x?.name), pinyin: clean(x?.pinyin), photo: BOX_PHOTO_FILE.test(clean(x?.photo, 60)) ? clean(x?.photo, 60) : "", songs: Number(x?.songs) || 0 })).filter((x: any) => x.name && !isGenericSinger(x.name)), maxPage: Math.max(1, Number(body?.maxPage) || 1), loading: !!body?.loading };
  if (kind === "photo") { const data = clean(body?.data, BOX_PHOTO_MAX_CHARS + 1); return data.length > BOX_PHOTO_MAX_CHARS ? { data: "", type: "" } : { data, type: /^image\/(jpeg|png)$/.test(clean(body?.type, 20)) ? clean(body?.type, 20) : "image/jpeg" }; }
  return { songs: cleanBoxSongs(body?.songs), maxPage: Math.max(1, Number(body?.maxPage) || 1), loading: !!body?.loading }; // search | singer
}
const normSong = (v: unknown) => String(v || "").toLowerCase().replace(/[\s·・\-–—_'"“”‘’()（）\[\]【】.,，。!！?？]/g, "");
// Add / update songs from the karaoke system's list: [{ code, title, artist }].
async function importKaraokeCatalog(list: Array<{ code?: unknown; title?: unknown; artist?: unknown }>) {
  const rows = (list || []).map((x) => ({ code: String(x?.code ?? "").trim(), title: String(x?.title ?? "").trim(), artist: String(x?.artist ?? "").trim() }))
    .filter((x) => x.code && x.title).slice(0, 60000);
  const all = await db.select({ id: songs.id, title: songs.title, artist: songs.artist, code: songs.karaokeCode }).from(songs);
  const byCode = new Map(all.filter((x) => x.code).map((x) => [x.code!, x.id]));
  const byName = new Map(all.map((x) => [`${normSong(x.title)}|${normSong(x.artist)}`, x.id]));
  let linked = 0, added = 0;
  for (const r of rows) {
    if (byCode.has(r.code)) continue;
    const id = byName.get(`${normSong(r.title)}|${normSong(r.artist)}`);
    if (id) { await db.update(songs).set({ karaokeCode: r.code }).where(eq(songs.id, id)); byCode.set(r.code, id); linked++; continue; }
    const [row] = await db.insert(songs).values({ title: r.title, titlePinyin: textPinyin(r.title), artist: r.artist, artistPinyin: textPinyin(r.artist), karaokeCode: r.code, isHit: false, requestCount: 0 }).returning({ id: songs.id });
    byCode.set(r.code, row.id); byName.set(`${normSong(r.title)}|${normSong(r.artist)}`, row.id); added++;
  }
  return { received: rows.length, linked, added };
}

// ── Venue day + table check-in ──────────────────────────────────────────────
function venueDayStart(day: string): Date { return new Date(`${day}T${String(VENUE_DAY_START_HOUR - 7).padStart(2, "0")}:00:00Z`); }
// Every table gets one fixed QR (it never changes, so it can be printed and
// stuck on the table). The signature stops people guessing other tables.
async function tableQrSecret(): Promise<string> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, "tableQrSecret"));
  if (row?.value) return row.value;
  const v = randomVenueCode() + randomVenueCode() + randomVenueCode();
  await db.insert(appSettings).values({ key: "tableQrSecret", value: v, updatedAt: new Date() }).onConflictDoNothing();
  const [again] = await db.select().from(appSettings).where(eq(appSettings.key, "tableQrSecret"));
  return again?.value || v;
}
async function tableSig(label: string): Promise<string> {
  const { createHmac } = await import("crypto");
  return createHmac("sha256", await tableQrSecret()).update(label).digest("base64url").slice(0, 10);
}
// Extra tables the admin added just for QR codes (Admin > QR codes), beyond the booking areas.
// The address a box on the venue network should call: https on the public host (the host's proxy ends TLS, so req.protocol can say http); a local address keeps its own scheme.
function publicBase(req: Request): string {
  const host = req.get("host") || "";
  const forwarded = String(req.get("x-forwarded-proto") || "").split(",")[0].trim();
  const isLocal = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
  return `${forwarded || (isLocal ? req.protocol : "https")}://${host}`;
}
const BOX_REQUESTER = "box"; // the "member" of a song asked for at the karaoke box's own touch screen: it has no account, the request counts for its table
const BOX_TOP_SONGS = 60;
const EXTRA_TABLES_KEY = "extraTables";
const MAX_EXTRA_TABLES = 300;
const MAX_TABLE_LABEL_LENGTH = 20;
async function extraTables(): Promise<string[]> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, EXTRA_TABLES_KEY));
  try { const list = JSON.parse(row?.value || "[]"); return Array.isArray(list) ? list.map(String) : []; } catch { return []; }
}
async function saveExtraTables(labels: string[]) {
  const value = JSON.stringify(labels);
  await db.insert(appSettings).values({ key: EXTRA_TABLES_KEY, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}
// "1-20", "A1, A2, A3" or one per line → table labels. A number range makes one table per number.
function tableLabelsFrom(input: unknown): string[] {
  const labels: string[] = [];
  for (const part of String(input ?? "").split(/[,\n;]/)) {
    const text = part.trim();
    if (!text) continue;
    const range = /^(\d{1,4})\s*[-–]\s*(\d{1,4})$/.exec(text);
    if (range && Number(range[2]) >= Number(range[1]) && Number(range[2]) - Number(range[1]) < MAX_EXTRA_TABLES) {
      for (let n = Number(range[1]); n <= Number(range[2]); n++) labels.push(String(n));
    } else if (text.length <= MAX_TABLE_LABEL_LENGTH) labels.push(text);
  }
  return labels;
}
// All tables: those set up in the booking areas (label + area name), then the extra ones.
async function venueTables(): Promise<{ label: string; area: string; extra?: boolean }[]> {
  const s = await getSettings();
  const out: { label: string; area: string; extra?: boolean }[] = []; const seen = new Set<string>();
  for (const a of enabledAreas(s.bookingAreas)) for (const t of a.tables) if (!seen.has(t)) { seen.add(t); out.push({ label: t, area: a.name }); }
  for (const label of await extraTables()) if (!seen.has(label)) { seen.add(label); out.push({ label, area: "", extra: true }); }
  return out;
}
// The table a booking is for ("KTV Lounge (Level 1) · Table V1" → "V1").
function bookingTable(title?: string | null): string | null {
  const m = /·\s*Table\s+(.+)$/.exec(String(title || ""));
  return m ? m[1].trim() : null;
}
async function venueCheckIn(userId: string, table: string | null) {
  const session = await ensureVenueSession();
  const company = await rebornCompany();
  const [row] = await db.insert(venueCheckins).values({ companyId: company?.id || null, userId, venueDay: session.day, sessionCode: session.code, tableLabel: table, checkedInAt: new Date(), checkedOutAt: null })
    .onConflictDoUpdate({ target: [venueCheckins.venueDay, venueCheckins.userId], set: { companyId: company?.id || null, sessionCode: session.code, ...(table ? { tableLabel: table } : {}), checkedInAt: new Date(), checkedOutAt: null } }).returning();
  emitLiveUpdate("kos", { type: "venue_checkin", userId });
  return row;
}
// A member whose table booking is confirmed is checked in to KOS at that table
// automatically from 2 hours before the booking until it ends — no scan needed.
async function autoCheckinFromBooking(userId: string) {
  const now = Date.now();
  const rows = await db.select({ title: appointments.title, at: appointments.appointmentDate, duration: appointments.duration }).from(appointments)
    .where(and(eq(appointments.userId, userId), inArray(appointments.status, ["confirmed", "seated"]), sql`${appointments.appointmentDate} BETWEEN ${new Date(now - 12 * 3600_000)} AND ${new Date(now + 2 * 3600_000)}`))
    .orderBy(desc(appointments.appointmentDate)).limit(5);
  const hit = rows.find((r) => bookingTable(r.title) && new Date(r.at).getTime() + (r.duration || 120) * 60_000 > now);
  if (!hit) return null;
  const table = bookingTable(hit.title)!;
  const session = await ensureVenueSession();
  const [cur] = await db.select().from(venueCheckins).where(and(eq(venueCheckins.userId, userId), eq(venueCheckins.venueDay, session.day))).limit(1);
  // Respect a manual check-out / table scan already made today.
  if (cur && (cur.tableLabel || cur.checkedOutAt)) return cur.checkedOutAt ? null : cur;
  return venueCheckIn(userId, table);
}
// A no-show auto-cancel whose guests turn up late can still be marked Arrived while
// its time hasn't ended — unless the table was booked by someone else meanwhile.
const isNoShowCancel = (r: { status: string; adminNote?: string | null }) => r.status === "cancelled" && /^No-show/.test(r.adminNote || "");
const bookingEnd = (r: { appointmentDate: Date | string; duration: number | null }) => new Date(r.appointmentDate).getTime() + (r.duration || 120) * 60_000;
async function tableTakenByOther(r: typeof appointments.$inferSelect): Promise<boolean> {
  if (!r.notes) return false;
  const start = new Date(r.appointmentDate).getTime(), end = bookingEnd(r);
  const rows = await db.select().from(appointments).where(and(eq(appointments.notes, r.notes), sql`${appointments.appointmentDate} BETWEEN ${new Date(start - 12 * 3600_000)} AND ${new Date(end)}`));
  return rows.some((o) => o.id !== r.id && ["pending", "scheduled", "confirmed", "seated", "blocked"].includes(o.status) && new Date(o.appointmentDate).getTime() < end && bookingEnd(o) > start);
}
// WhatsApp the member a welcome once their booking is marked Arrived (staff or table scan).
async function notifyArrived(row: typeof appointments.$inferSelect) {
  if (!row.userId) return;
  const phone = await memberWaPhone(row.userId);
  if (!phone) return;
  const lang = await langForPhone(phone, row.userId);
  const club = (await getSettings()).clubName || "Reborn Wave";
  const ok = await sendToMember(phone, waText(lang, "arrivedWelcome", { club, what: localizeBookingText(lang, row.title) }), row.userId);
  if (!ok) console.warn(`[wa] booking #${row.id} arrived: WhatsApp not delivered to ${phone}`);
}
// The member scanned the QR of the table they booked: they're at the club, so the
// booking becomes Arrived (seated) by itself — also a late no-show if the table is still free.
async function markArrivedFromScan(userId: string, table: string) {
  const now = Date.now();
  const rows = await db.select().from(appointments)
    .where(and(eq(appointments.userId, userId), inArray(appointments.status, ["pending", "scheduled", "confirmed", "cancelled"]), sql`${appointments.appointmentDate} BETWEEN ${new Date(now - 12 * 3600_000)} AND ${new Date(now + 2 * 3600_000)}`))
    .orderBy(desc(appointments.appointmentDate)).limit(10);
  const hit = rows.find((r) => (r.status !== "cancelled" || isNoShowCancel(r)) && bookingTable(r.title) === table && bookingEnd(r) > now);
  if (!hit || (hit.status === "cancelled" && await tableTakenByOther(hit))) return null;
  const [row] = await db.update(appointments).set({ status: "seated", ...(hit.status === "cancelled" ? { adminNote: null } : {}), updatedAt: new Date() }).where(eq(appointments.id, hit.id)).returning();
  emitLiveUpdate("/api/reborn/admin/bookings", { action: "ARRIVED", resource: String(hit.id) });
  if (row) void notifyArrived(row).catch((e) => console.warn("arrived WhatsApp", e));
  return row;
}
// "By table" song queue: a member must be checked in at a table (table QR or
// confirmed table booking) before they can request a song — app and WhatsApp.
// The table a WhatsApp song request belongs to, so it queues with that table's songs
// (appended behind them) instead of as a separate group that can jump the queue.
export async function songTableLabel(userId: string): Promise<string | null> {
  return (await activeCheckin(userId).catch(() => null))?.tableLabel || null;
}
export async function songNeedsTableScan(userId: string): Promise<boolean> {
  if ((await getSettings()).songQueueMode !== "table") return false;
  return !(await activeCheckin(userId).catch(() => null))?.tableLabel;
}
// The member's live check-in for today (auto check-in from their booking first).
// Everyone still checked in tonight at table `from` (the same table however it is written: "V3", "Table V3", "meja v3") is now at `to`: used when a bill's table is renamed.
async function moveCheckinsToTable(from: string | null, to: string): Promise<number> {
  if (!from || !to || tableKey(from) === tableKey(to)) return 0;
  const session = await ensureVenueSession();
  const active = await db.select({ id: venueCheckins.id, table: venueCheckins.tableLabel }).from(venueCheckins)
    .where(and(eq(venueCheckins.venueDay, session.day), eq(venueCheckins.sessionCode, session.code), sql`${venueCheckins.checkedOutAt} IS NULL`));
  const ids = active.filter((row) => row.table && tableKey(row.table) === tableKey(from)).map((row) => row.id);
  if (!ids.length) return 0;
  await db.update(venueCheckins).set({ tableLabel: to }).where(inArray(venueCheckins.id, ids));
  return ids.length;
}
async function activeCheckin(userId: string) {
  const session = await ensureVenueSession();
  const find = async () => (await db.select().from(venueCheckins).where(and(eq(venueCheckins.userId, userId), eq(venueCheckins.venueDay, session.day), eq(venueCheckins.sessionCode, session.code), sql`${venueCheckins.checkedOutAt} IS NULL`)).limit(1))[0] || null;
  const row = await find();
  if (row?.tableLabel) return row;
  return (await autoCheckinFromBooking(userId).catch(() => null)) ? await find() : row;
}

// A pack (24 cans) and what a whole pack costs: the cost of one unit is worked out from them. The selling price is never touched.
function packPricingFields(b: { unitsPerPack?: unknown; packPrice?: unknown }): { unitsPerPack: number | null; packPrice: string | null; cost?: string } {
  const unitsPerPack = cleanUnitsPerPack(b.unitsPerPack);
  const packCost = cleanPackPrice(b.packPrice);
  const computed = unitPriceFromPack(packCost, unitsPerPack);
  if (computed === null) return { unitsPerPack, packPrice: packCost === null ? null : String(packCost) }; // units alone are kept too
  return { unitsPerPack, packPrice: String(packCost), cost: String(computed) };
}

const PAYROLL_REMINDER_CHECK_MS = 60 * 60 * 1000;
const OFFLINE_SALE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // a sale saved offline is taken for a week at most
// Happy-hour columns from a request: a time that is not "HH:MM" clears the window; no window = no happy price and no "only in the window".
const happyFieldsOf = (b: any) => {
  const hasWindow = isValidClock(b.happyStart) && isValidClock(b.happyEnd) && b.happyStart !== b.happyEnd;
  const price = b.happyPrice === "" || b.happyPrice === null || b.happyPrice === undefined ? null : Math.max(0, Number(b.happyPrice));
  const deal = dealOf({ happyBuyQty: Math.min(MAX_DEAL_QTY, Number(b.happyBuyQty)), happyFreeQty: Math.min(MAX_DEAL_QTY, Number(b.happyFreeQty)) });
  return {
    happyStart: hasWindow ? b.happyStart : null, happyEnd: hasWindow ? b.happyEnd : null,
    happyPrice: hasWindow && price !== null && Number.isFinite(price) ? String(price) : null,
    happyOnly: hasWindow && !!b.happyOnly,
    happyDays: hasWindow ? cleanDays(b.happyDays) || null : null,
    happyBuyQty: hasWindow && deal ? deal.buy : 0, happyFreeQty: hasWindow && deal ? deal.free : 0,
  };
};
// The two per-item ticks (app-order discount, referral commission) from a request: only what was sent is changed.
const saleTicksOf = (b: any) => ({
  ...(b?.appDiscountOk === undefined || b.appDiscountOk === null ? {} : { appDiscountOk: !!b.appDiscountOk }),
  ...(b?.referralOk === undefined || b.referralOk === null ? {} : { referralOk: !!b.referralOk }),
});
// The item staff-commission rule from a request (kind "percent" | "fixed" + value); anything else clears it.
const staffCommissionFields = (b: any) => {
  const rule = ruleOf({ kind: b?.staffCommissionKind, value: b?.staffCommissionValue });
  const staffIds = eligibleStaffOf(b?.staffCommissionStaffIds);
  return { staffCommissionKind: rule ? rule.kind : null, staffCommissionValue: String(rule ? rule.value : 0), staffCommissionStaffIds: rule && staffIds.length ? JSON.stringify(staffIds) : null };
};
const DEADLOCK_CODE = "40P01";
const DEADLOCK_RETRIES = 3;
// Two staff changing the same bill at once can make Postgres cancel one of them ("deadlock detected"): that one is simply run again.
async function retryOnDeadlock<T>(job: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await job(); } catch (error: any) {
      if (error?.code !== DEADLOCK_CODE || attempt >= DEADLOCK_RETRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, 60 * (attempt + 1)));
    }
  }
}
const STOCK_OUT_REASON_MAX = 200;
const STOCK_OUT_CORRECTION = "Count correction"; // the one reason that is not a loss of money
const STOCK_IN_MAX_AGE_MS = 366 * 24 * 60 * 60 * 1000;
const BOTTLE_SLIP_DIGITS = 5;
const bottleSlipNo = (id: number) => `BK${String(id).padStart(BOTTLE_SLIP_DIGITS, "0")}`;
const BOTTLE_HISTORY_ACTIONS = ["store", "collect", "edit"];
const BOTTLE_HISTORY_LIMIT = 300;
const STOCK_IN_FUTURE_SLACK_MS = 5 * 60 * 1000;
const MAX_SHIFTS_AT_ONCE = 300;
const SHIFT_DATES_IN_NOTICE = 6;

import { checkSecret, hashSecret, isHashedSecret, MIN_MAIN_ADMIN_PASSWORD_LENGTH } from "./adminSecret";
import { canSaveSecrets, isSecretName, removeSecret, saveSecret, secretStates } from "./secrets";

/** One-off at start-up (every company's data): a main-admin password still saved as readable text is turned into a hash. */
export async function migrateMainAdminPassword(): Promise<void> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, "mainAdminPassword"));
  if (!row?.value || isHashedSecret(row.value)) return;
  await db.update(appSettings).set({ value: await hashSecret(row.value), updatedAt: new Date() }).where(eq(appSettings.key, "mainAdminPassword"));
  console.log("[security] the main-admin password was saved as readable text: it is now a hash");
}

const TICKED_CLEANUP_FIRST_MS = 30_000;
const TICKED_CLEANUP_EVERY_MS = 30 * 60_000;
export function registerRebornRoutes(app: Express) {
  // The main-admin password check (reset buttons): a hash is compared; the old readable form is accepted once and replaced by a hash.
  async function verifyMainAdminPassword(given: string, stored: string): Promise<boolean> {
    const result = await checkSecret(stored, given);
    if (result.ok && result.upgrade) await db.update(appSettings).set({ value: result.upgrade, updatedAt: new Date() }).where(eq(appSettings.key, "mainAdminPassword"));
    return result.ok;
  }
  // A table's call keeps alerting staff until someone accepts it.
  if (!BACKGROUND_JOBS_OFF) setInterval(() => { void inEveryDataSpace(remindServiceCalls); }, SERVICE_CALL_CHECK_MS);
  if (!BACKGROUND_JOBS_OFF) setInterval(() => { void inEveryDataSpace(remindPendingOrders); }, SERVICE_CALL_CHECK_MS);
  // Low stock → a drafted message to the supplier, waiting for the admin's approval (when switched on).
  if (!BACKGROUND_JOBS_OFF) setInterval(() => { void inEveryDataSpace(async () => { await runSupplierReorderCheck(); }).catch((error) => console.error("[supplier reorder]", error)); }, SUPPLIER_REORDER_CHECK_MS);

  // Payday: once a month the admins are told who is still unpaid for the month that ended.
  const payslipDeps: PayslipDeps = {
    requireStaff,
    requireAdmin,
    userId: (req) => getUserId(req) as string,
    companyId: (req) => rebornCompanyId(req),
    userLang: (userId) => userLang(userId),
    notifyUser: (userId, text, data) => notifyUserI18n(userId, "payslip", (lang) => ({ title: pick(lang, { en: "Payslip", zh: "工资单", id: "Slip gaji" }), body: text[lang] }), data),
    notifyAdmins: (text) => notifyStaffI18n("payday", (lang) => ({ title: pick(lang, { en: "Payday", zh: "发薪日", id: "Hari gajian" }), body: text[lang] }), undefined, { adminsOnly: true }),
    payrollDay: async () => (await getSettings()).payrollDay,
    payrollStartDay: async () => (await getSettings()).payrollStartDay,
  };
  if (!BACKGROUND_JOBS_OFF) setInterval(() => { void inEveryDataSpace(async () => { await runPayrollReminder(payslipDeps); await runBonusReminder(payslipDeps); }).catch((error) => console.error("[payroll reminder]", error)); }, PAYROLL_REMINDER_CHECK_MS);

  console.log("*** REBORN GAME ROUTES REGISTERED");
  void dedupeGiftTypes();

  // Block member actions for features the admin turned off (admins/staff can still test them).
  app.use(async (req, res, next) => {
    if (req.method === "GET" || !req.path.startsWith("/api/reborn/")) return next();
    const hit = FEATURE_API.find(([, re]) => re.test(req.path));
    if (!hit) return next();
    try {
      if (!(await disabledFeatures()).includes(hit[0])) return next();
      const uid = getUserId(req);
      const u = uid ? await storage.getUser(uid) : null;
      if (u && ((u as any).role === "admin" || (u as any).role === "staff")) return next();
      return res.status(403).json({ message: tr(req, { en: "This feature is turned off right now.", zh: "此功能目前已关闭。", id: "Fitur ini sedang dinonaktifkan." }), featureOff: hit[0] });
    } catch { return next(); }
  });
  // The pet's name and pictures, set by the company's admin (Admin > Pet).
  app.get("/api/reborn/pet-brand", async (_req, res) => {
    const s = await getSettings();
    res.set("Cache-Control", "no-cache").json({ name: s.petName, imageUrl: s.petImageUrl, eggImageUrl: s.petEggImageUrl });
  });
  app.get("/api/reborn/features", async (_req, res) => {
    res.set("Cache-Control", "no-cache").json({ disabled: await disabledFeatures() });
  });
  app.post("/api/reborn/admin/features", requireAdmin(async (req, res) => {
    const list = await saveDisabledFeatures(req.body?.disabled);
    await logAdmin(req, { targetType: "settings", action: "features", entityType: "settings", description: `App features off: ${list.join(", ") || "none"}` });
    res.json({ disabled: list, message: tr(req, { en: "Saved", zh: "已保存", id: "Tersimpan" }) });
  }));
  // Apply the club's saved timezone to booking/reminder time math at boot.
  getSettings().then((s) => { setBookingTimezone(s.timezone); setBookingRules({ tableDayLock: s.bookingTableDayLock, lastBooking: s.bookingLastTime }); }).catch(() => {});

  // ── Pets ────────────────────────────────────────────────────────────────
  app.get("/api/reborn/pets", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const rows = await db.select().from(pets).where(and(eq(pets.userId, userId), eq(pets.isActive, true)));
      const refreshed = [];
      for (const p of rows) refreshed.push(petView(await refreshPet(p)));
      res.json(refreshed);
    } catch (e) { console.error("reborn pets", e); res.status(500).json({ message: tr(req, { en: "Failed to load pets", zh: "宠物加载失败", id: "Gagal memuat peliharaan" }) }); }
  });

  app.post("/api/reborn/activate", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const code = String(req.body?.code || "").trim().toUpperCase();
      if (!code) return res.status(400).json({ message: tr(req, { en: "Enter your activation code", zh: "请输入激活码", id: "Masukkan kode aktivasi" }) });
      const [row] = await db.select().from(activationCodes).where(eq(activationCodes.code, code));
      if (!row) return res.status(404).json({ message: tr(req, { en: "Code not found. Check the code on your package.", zh: "找不到该激活码，请核对包装上的代码。", id: "Kode tidak ditemukan. Periksa kode di kemasanmu." }) });
      if (row.used) return res.status(400).json({ message: tr(req, { en: "This code has already been used.", zh: "此激活码已被使用。", id: "Kode ini sudah dipakai." }) });
      const living = await db.select({ id: pets.id }).from(pets).where(and(eq(pets.userId, userId), eq(pets.isActive, true), sql`${pets.lifeStatus} != 'dead'`));
      if (living.length >= MAX_PETS) return res.status(400).json({ message: tr(req, { en: "You can only have {n} pets at a time.", zh: "你最多只能同时拥有 {n} 只宠物。", id: "Kamu hanya bisa memiliki {n} peliharaan sekaligus." }, { n: MAX_PETS }) });
      const now = new Date();
      const [pet] = await db.insert(pets).values({
        userId, toyId: 0, name: row.petName || "Doluruu", type: "virtual",
        gender: row.petGender || "male", isActive: true, lifeStatus: "active",
        activatedAt: now, expiresAt: addDays(LIFE_DAYS, now), feedsToday: 0,
        happiness: 60, hunger: 60, cleanliness: 60, energy: 60,
      }).returning();
      await db.update(activationCodes).set({ used: true, usedByUserId: userId, usedAt: now }).where(eq(activationCodes.id, row.id));
      res.json({ message: tr(req, { en: "Your Doluruu is alive! Feed it 2 times a day to earn tokens.", zh: "你的 Doluruu 活过来啦！每天喂 2 次即可赚取代币。", id: "Doluruu kamu sudah hidup! Beri makan 2 kali sehari untuk mendapatkan token." }), pet: petView(pet) });
    } catch (e) { console.error("reborn activate", e); res.status(500).json({ message: tr(req, { en: "Activation failed", zh: "激活失败", id: "Aktivasi gagal" }) }); }
  });

  app.post("/api/reborn/feed", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const petId = Number(req.body?.petId);
      const [petRow] = await db.select().from(pets).where(and(eq(pets.id, petId), eq(pets.userId, userId)));
      if (!petRow) return res.status(404).json({ message: tr(req, { en: "Pet not found", zh: "找不到该宠物", id: "Peliharaan tidak ditemukan" }) });
      const pet = await refreshPet(petRow);
      if (pet.isEgg) return res.status(400).json({ message: tr(req, { en: "This is still an egg — it needs to hatch first.", zh: "这还是一颗蛋——需要先孵化。", id: "Ini masih telur — harus menetas dulu." }) });
      if (pet.lifeStatus !== "active") return res.status(400).json({ message: tr(req, { en: "Your pet is sick. Get a revival pill from staff after a 300,000 RP visit.", zh: "你的宠物生病了。单次到店消费满 300,000 RP 后可向员工领取复活药丸。", id: "Peliharaanmu sedang sakit. Dapatkan pil kebangkitan dari staf setelah berkunjung dan belanja 300.000 RP." }) });

      const today = wibDay();
      let feeds = pet.lastFeedDay === today ? (pet.feedsToday || 0) : 0;
      if (feeds >= FEEDS_PER_DAY) return res.status(400).json({ message: tr(req, { en: "You've already fed your pet 2 times today. Come back tomorrow!", zh: "你今天已经喂过 2 次了，明天再来吧！", id: "Kamu sudah memberi makan 2 kali hari ini. Kembali lagi besok!" }) });
      feeds += 1;

      const now = new Date();
      const stat = (v: number) => Math.min(100, (v || 0) + 12);
      const update: any = {
        feedsToday: feeds, lastFeedDay: today, lastFedAt: now, updatedAt: now,
        hunger: stat(pet.hunger), happiness: stat(pet.happiness), energy: stat(pet.energy),
      };

      let tokenAwarded = false;
      const earnedToday = pet.lastTokenClaim ? wibDay(new Date(pet.lastTokenClaim)) === today : false;
      if (feeds >= FEEDS_PER_DAY && !earnedToday) {
        update.lastTokenClaim = now;
        update.totalTokensEarned = (pet.totalTokensEarned || 0) + 1;
        await db.update(users).set({ tokens: sql`${users.tokens} + 1`, updatedAt: now }).where(eq(users.id, userId));
        await db.insert(tokenTransactions).values({
          userId, tokens: 1, type: "earned", status: "completed",
          description: `Daily care token from ${pet.name}`, relatedId: pet.id,
        });
        tokenAwarded = true;
      }
      await db.update(pets).set(update).where(eq(pets.id, pet.id));
      const [fresh] = await db.select().from(pets).where(eq(pets.id, pet.id));
      res.json({
        message: tokenAwarded ? tr(req, { en: "Full belly! You earned 1 token 🎉", zh: "吃饱啦！你获得了 1 个代币 🎉", id: "Kenyang! Kamu mendapat 1 token 🎉" }) : tr(req, { en: "Fed! {n} more feed(s) today for your token.", zh: "喂好了！今天再喂 {n} 次即可获得代币。", id: "Sudah diberi makan! {n} kali lagi hari ini untuk mendapatkan token." }, { n: FEEDS_PER_DAY - feeds }),
        tokenAwarded, pet: petView(fresh),
      });
    } catch (e) { console.error("reborn feed", e); res.status(500).json({ message: tr(req, { en: "Feeding failed", zh: "喂食失败", id: "Gagal memberi makan" }) }); }
  });

  app.post("/api/reborn/action", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const petId = Number(req.body?.petId);
      const action = String(req.body?.action || "");
      const [petRow] = await db.select().from(pets).where(and(eq(pets.id, petId), eq(pets.userId, userId)));
      if (!petRow) return res.status(404).json({ message: tr(req, { en: "Pet not found", zh: "找不到该宠物", id: "Peliharaan tidak ditemukan" }) });
      const pet = await refreshPet(petRow);
      if (pet.isEgg) return res.status(400).json({ message: tr(req, { en: "This is still an egg — it needs to hatch first.", zh: "这还是一颗蛋——需要先孵化。", id: "Ini masih telur — harus menetas dulu." }) });
      if (pet.lifeStatus !== "active") return res.status(400).json({ message: tr(req, { en: "Your pet is sick. Get a revival pill from staff after a 300,000 RP visit.", zh: "你的宠物生病了。单次到店消费满 300,000 RP 后可向员工领取复活药丸。", id: "Peliharaanmu sedang sakit. Dapatkan pil kebangkitan dari staf setelah berkunjung dan belanja 300.000 RP." }) });

      const now = new Date(); const today = wibDay();
      let hunger = pet.hunger, happiness = pet.happiness, cleanliness = pet.cleanliness, energy = pet.energy;
      const update: any = { updatedAt: now, lastDecayTime: now, isSleeping: false };
      let tokenAwarded = false; let message = "";

      // Switching between awake/asleep changes the energy rate; restart its clock.
      if (action === "sleep" || action === "wake") update.lastEnergyUpdate = now;
      if (action === "sleep") {
        update.isSleeping = true; update.sleepStartTime = now;
        message = tr(req, { en: "Zzz… your pet is sleeping and will regain energy over time.", zh: "Zzz… 你的宠物正在睡觉，会慢慢恢复体力。", id: "Zzz… peliharaanmu sedang tidur dan energinya akan pulih perlahan." });
      } else if (action === "wake") {
        message = tr(req, { en: "Rise and shine! ☀️", zh: "起床啦！☀️", id: "Ayo bangun! ☀️" }); // isSleeping already cleared via update default
      } else if (action === "feed") {
        const nowMs = now.getTime();
        if (hunger >= 100) return res.status(400).json({ message: tr(req, { en: "Your pet is full — no need to feed right now.", zh: "你的宠物吃饱了——现在不用喂。", id: "Peliharaanmu sudah kenyang — tidak perlu diberi makan sekarang." }) });
        if (energy <= 0) return res.status(400).json({ message: tr(req, { en: "Too tired! Tap Sleep to recover energy first.", zh: "太累了！先点“睡觉”恢复体力吧。", id: "Terlalu lelah! Ketuk Tidur untuk memulihkan energi dulu." }) });
        // Feed the belly any time it's hungry (+50%); the token needs 2 feeds spaced ~4h apart within 24h.
        hunger = clamp(hunger + FEED_GAIN); energy = clamp(energy - ACTION_ENERGY_COST);
        const lastCounted = pet.lastFedAt ? new Date(pet.lastFedAt).getTime() : 0; // last feed that counted toward a token
        const spaced = !lastCounted || nowMs - lastCounted >= FEED_GAP_MS;
        if (spaced) {
          let cycleStart = pet.lastFeedDay ? new Date(pet.lastFeedDay).getTime() : 0;
          let feeds = (cycleStart && nowMs - cycleStart < TOKEN_CYCLE_MS) ? (pet.feedsToday || 0) : 0;
          if (!cycleStart || nowMs - cycleStart >= TOKEN_CYCLE_MS) { cycleStart = nowMs; feeds = 0; }
          feeds += 1;
          update.feedsToday = feeds; update.lastFeedDay = new Date(cycleStart).toISOString(); update.lastFedAt = now;
          const earned = pet.lastTokenClaim ? new Date(pet.lastTokenClaim).getTime() >= cycleStart : false;
          if (feeds >= FEEDS_PER_DAY && !earned) {
            update.lastTokenClaim = now; update.totalTokensEarned = (pet.totalTokensEarned || 0) + 1;
            await db.update(users).set({ tokens: sql`${users.tokens} + 1`, updatedAt: now }).where(eq(users.id, userId));
            await db.insert(tokenTransactions).values({ userId, tokens: 1, type: "earned", status: "completed", description: `Daily care token from ${pet.name}`, relatedId: pet.id });
            tokenAwarded = true;
            message = tr(req, { en: "Full belly! You earned today's token 🎉", zh: "吃饱啦！你获得了今天的代币 🎉", id: "Kenyang! Kamu mendapat token hari ini 🎉" });
          } else {
            message = tr(req, { en: "Yum! +50% hunger · {n} more spaced feed(s) for today's token.", zh: "好吃！饱食度 +50% · 再间隔喂食 {n} 次即可获得今天的代币。", id: "Nyam! Kenyang +50% · {n} kali makan berjeda lagi untuk token hari ini." }, { n: Math.max(0, FEEDS_PER_DAY - feeds) });
          }
        } else {
          message = tr(req, { en: "Yum! +50% hunger. (Feed ~4h apart to count toward your token.)", zh: "好吃！饱食度 +50%。（每次喂食间隔约 4 小时才会计入代币。）", id: "Nyam! Kenyang +50%. (Beri makan berjarak ~4 jam agar dihitung untuk token.)" });
        }
      } else if (action === "play" || action === "clean") {
        if (energy <= 0) return res.status(400).json({ message: tr(req, { en: "Too tired! Tap Sleep to recover energy first.", zh: "太累了！先点“睡觉”恢复体力吧。", id: "Terlalu lelah! Ketuk Tidur untuk memulihkan energi dulu." }) });
        energy = clamp(energy - ACTION_ENERGY_COST);
        if (action === "play") { happiness = clamp(happiness + STAT_GAIN); message = tr(req, { en: "So much fun! +50% joy", zh: "玩得好开心！快乐度 +50%", id: "Seru sekali! Kebahagiaan +50%" }); }
        else { cleanliness = clamp(cleanliness + STAT_GAIN); message = tr(req, { en: "Squeaky clean! +50% clean", zh: "干干净净！清洁度 +50%", id: "Bersih kinclong! Kebersihan +50%" }); }
      } else {
        return res.status(400).json({ message: tr(req, { en: "Unknown action", zh: "未知操作", id: "Aksi tidak dikenal" }) });
      }
      update.hunger = hunger; update.happiness = happiness; update.cleanliness = cleanliness; update.energy = energy;
      await db.update(pets).set(update).where(eq(pets.id, petId));
      const [fresh] = await db.select().from(pets).where(eq(pets.id, petId));
      res.json({ message, tokenAwarded, pet: petView(fresh) });
    } catch (e) { console.error("reborn action", e); res.status(500).json({ message: tr(req, { en: "Action failed", zh: "操作失败", id: "Aksi gagal" }) }); }
  });

  app.post("/api/reborn/use-pill", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const petId = Number(req.body?.petId);
      const [petRow] = await db.select().from(pets).where(and(eq(pets.id, petId), eq(pets.userId, userId)));
      if (!petRow) return res.status(404).json({ message: tr(req, { en: "Pet not found", zh: "找不到该宠物", id: "Peliharaan tidak ditemukan" }) });
      const [pill] = await db.select().from(petPills).where(and(eq(petPills.userId, userId), eq(petPills.status, "available"))).limit(1);
      if (!pill) return res.status(400).json({ message: tr(req, { en: "You don't have a revival pill. Visit us and spend 300,000 RP to get one from staff.", zh: "你没有复活药丸。到店消费满 300,000 RP 即可向员工领取。", id: "Kamu tidak punya pil kebangkitan. Kunjungi kami dan belanja 300.000 RP untuk mendapatkannya dari staf." }) });
      const now = new Date();
      await db.update(petPills).set({ status: "used", usedAt: now }).where(eq(petPills.id, pill.id));
      await db.update(pets).set({
        lifeStatus: "active", expiresAt: addDays(LIFE_DAYS, now), feedsToday: 0, lastFeedDay: null,
        pillsUsed: (petRow.pillsUsed || 0) + 1, updatedAt: now,
      }).where(eq(pets.id, petId));
      const [fresh] = await db.select().from(pets).where(eq(pets.id, petId));
      res.json({ message: tr(req, { en: "Revived! Your Doluruu is healthy for another 15 days.", zh: "复活成功！你的 Doluruu 将再健康 15 天。", id: "Bangkit kembali! Doluruu kamu sehat untuk 15 hari lagi." }), pet: petView(fresh) });
    } catch (e) { console.error("reborn pill", e); res.status(500).json({ message: tr(req, { en: "Revive failed", zh: "复活失败", id: "Gagal membangkitkan" }) }); }
  });

  app.get("/api/reborn/pills", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const rows = await db.select().from(petPills).where(and(eq(petPills.userId, userId), eq(petPills.status, "available")));
      res.json({ available: rows.length });
    } catch { res.json({ available: 0 }); }
  });

  // ── Spin the wheel ───────────────────────────────────────────────────────
  app.get("/api/reborn/spin/prizes", async (req, res) => {
    try {
      const cid = await rebornCompanyId(req);
      await seedPrizesIfEmpty(cid);
      const rows = await db.select().from(spinPrizes).where(and(eq(spinPrizes.companyId, cid), eq(spinPrizes.active, true))).orderBy(spinPrizes.sortOrder);
      res.json({ cost: (await getSettings()).spinTokenCost, prizes: rows });
    } catch (e) { console.error("spin prizes", e); res.status(500).json({ message: tr(req, { en: "Failed to load prizes", zh: "奖品加载失败", id: "Gagal memuat hadiah" }) }); }
  });

  app.post("/api/reborn/spin", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const cid = await rebornCompanyId(req);
      await seedPrizesIfEmpty(cid);
      const spinSettings = await getSettings();
      const spinCost = spinSettings.spinTokenCost;
      const user = await storage.getUser(userId);
      if (!user || (user.tokens || 0) < spinCost) return res.status(400).json({ message: tr(req, { en: "Not enough tokens (need {n}). Feed your pet to earn more.", zh: "代币不足（需要 {n} 个）。喂养宠物来赚取更多吧。", id: "Token tidak cukup (butuh {n}). Beri makan peliharaanmu untuk mendapatkan lebih banyak." }, { n: spinCost }) });

      const prizes = await db.select().from(spinPrizes).where(and(eq(spinPrizes.companyId, cid), eq(spinPrizes.active, true))).orderBy(spinPrizes.sortOrder);
      if (prizes.length === 0) return res.status(400).json({ message: tr(req, { en: "The wheel isn't set up yet. Please check back soon.", zh: "转盘尚未设置，请稍后再来。", id: "Roda belum disiapkan. Silakan cek lagi nanti." }) });
      // Prize pool gating: real prizes can only be won when the pool is funded and can
      // afford them. Below the minimum (or empty) only free outcomes (nothing/free spin).
      const pool = await getSpinPool();
      const gate = pool >= spinSettings.spinPoolMin;
      const isFree = (p: any) => p.prizeType === "nothing" || p.prizeType === "free_spin";
      // A %-voucher's pool cost = voucher% × the assumed bill (real cost is unknown at spin time).
      const prizeCost = (p: any) => p.prizeType === "voucher_percent"
        ? Math.round((Number(p.value) || 0) / 100 * spinSettings.spinAssumedBill)
        : (Number(p.costRp) || 0);
      let candidates = prizes.filter((p) => isFree(p) || (gate && prizeCost(p) <= pool));
      if (candidates.length === 0) candidates = prizes.filter((p) => p.prizeType === "nothing");
      if (candidates.length === 0) candidates = prizes; // last-resort safety
      const total = candidates.reduce((s, p) => s + Math.max(0, p.weight || 0), 0) || 1;
      let r = Math.random() * total;
      let picked = candidates[candidates.length - 1];
      for (const p of candidates) { r -= Math.max(0, p.weight || 0); if (r <= 0) { picked = p; break; } }
      const index = Math.max(0, prizes.findIndex((p) => p.id === picked.id));

      const now = new Date();
      // Spend a token
      await db.update(users).set({ tokens: sql`${users.tokens} - ${spinCost}`, updatedAt: now }).where(eq(users.id, userId));
      await db.insert(tokenTransactions).values({ userId, tokens: -spinCost, type: "spent", status: "completed", description: "Spin the Wheel" });

      let status = "won";
      let freeSpin = false;
      if (picked.prizeType === "free_spin") {
        freeSpin = true;
        await db.update(users).set({ tokens: sql`${users.tokens} + ${spinCost}`, updatedAt: now }).where(eq(users.id, userId));
      } else if (picked.prizeType === "pill") {
        await db.insert(petPills).values({ userId, grantedBy: "spin", note: "Won on the wheel" });
      } else if (picked.prizeType === "egg") {
        await db.insert(pets).values({
          userId, toyId: 0, name: "Doluruu Egg", type: "virtual",
          gender: Math.random() < 0.5 ? "male" : "female", isActive: true, isEgg: true,
          hatchAt: addDays(EGG_HATCH_DAYS, now), lifeStatus: "active",
        });
      } else if (picked.prizeType !== "nothing") {
        status = "unused"; // won; member must "Use" it (max 1 per 24h) before staff confirm
      }

      const [result] = await db.insert(spinResults).values({
        userId, companyId: cid, prizeId: picked.id, prizeLabel: picked.label, prizeType: picked.prizeType,
        tokensSpent: spinCost, status,
      }).returning();

      // Draw the prize's cost from the pool and record it as an expense (accountable).
      const cost = prizeCost(picked);
      if (cost > 0) {
        await adjustSpinPool(-cost);
        const label = picked.prizeType === "voucher_percent" ? `${picked.label} (est. ${picked.value}% of RP ${spinSettings.spinAssumedBill.toLocaleString()})` : picked.label;
        await db.insert(ledgerEntries).values({ kind: "expense", category: "spin_prize", amount: String(cost), note: `Spin prize: ${label}`, refType: "spin_result", refId: String(result.id), userId });
      }

      const fresh = await storage.getUser(userId);
      res.json({
        prizeIndex: index, prize: picked, freeSpin, status,
        tokens: fresh?.tokens ?? 0, resultId: result.id,
        message:
          picked.prizeType === "nothing" ? tr(req, { en: "So close! Better luck next spin.", zh: "差一点！祝你下次好运。", id: "Hampir saja! Semoga beruntung di putaran berikutnya." }) :
          freeSpin ? tr(req, { en: "Free spin! Go again — this one's on us.", zh: "免费再转一次！这次算我们的。", id: "Putaran gratis! Putar lagi — yang ini gratis dari kami." }) :
          picked.prizeType === "pill" ? tr(req, { en: "You won a revival pill! Use it to revive or extend a pet.", zh: "你赢得了复活药丸！可用来复活宠物或延长寿命。", id: "Kamu memenangkan pil kebangkitan! Gunakan untuk membangkitkan atau memperpanjang umur peliharaan." }) :
          picked.prizeType === "egg" ? tr(req, { en: "You won a Doluruu egg! It will hatch in 15 days.", zh: "你赢得了一颗 Doluruu 蛋！它将在 15 天后孵化。", id: "Kamu memenangkan telur Doluruu! Telur akan menetas dalam 15 hari." }) :
          tr(req, { en: "You won {prize}! Show it to staff to redeem.", zh: "你赢得了 {prize}！出示给员工即可兑换。", id: "Kamu memenangkan {prize}! Tunjukkan ke staf untuk menukarkannya." }, { prize: picked.label }),
      });
    } catch (e) { console.error("spin", e); res.status(500).json({ message: tr(req, { en: "Spin failed", zh: "转盘失败", id: "Gagal memutar roda" }) }); }
  });

  app.get("/api/reborn/spin/history", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const cid = await rebornCompanyId(req);
      const rows = await db.select().from(spinResults).where(and(eq(spinResults.companyId, cid), eq(spinResults.userId, userId))).orderBy(desc(spinResults.createdAt)).limit(50);
      res.json(rows);
    } catch { res.json([]); }
  });

  // My redeemable prizes + whether the once-per-24h "use" is available
  app.get("/api/reborn/prizes", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const cid = await rebornCompanyId(req);
      const rows = await db.select().from(spinResults)
        .where(and(eq(spinResults.companyId, cid), eq(spinResults.userId, userId), sql`${spinResults.status} in ('unused','redeeming','redeemed')`))
        .orderBy(desc(spinResults.createdAt));
      const last = rows.filter((r) => r.redeemedAt).sort((a, b) => new Date(b.redeemedAt!).getTime() - new Date(a.redeemedAt!).getTime())[0];
      const lastUsedMs = last?.redeemedAt ? new Date(last.redeemedAt).getTime() : 0;
      const cooldownLeftMs = Math.max(0, lastUsedMs + DAY_MS - Date.now());
      res.json({ prizes: rows, canUseNow: cooldownLeftMs === 0, cooldownHoursLeft: Math.ceil(cooldownLeftMs / (60 * 60 * 1000)) });
    } catch { res.json({ prizes: [], canUseNow: true, cooldownHoursLeft: 0 }); }
  });

  // Use a prize (max 1 per 24 hours) → goes to staff for confirmation
  app.post("/api/reborn/prizes/:id/use", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const id = Number(req.params.id);
      const [prize] = await db.select().from(spinResults).where(and(eq(spinResults.id, id), eq(spinResults.userId, userId)));
      if (!prize) return res.status(404).json({ message: tr(req, { en: "Prize not found", zh: "找不到该奖品", id: "Hadiah tidak ditemukan" }) });
      if (prize.status !== "unused") return res.status(400).json({ message: tr(req, { en: "This prize can't be used.", zh: "此奖品无法使用。", id: "Hadiah ini tidak bisa digunakan." }) });
      const recent = await db.select().from(spinResults).where(and(eq(spinResults.userId, userId), sql`${spinResults.status} in ('redeeming','redeemed')`, sql`${spinResults.redeemedAt} > ${new Date(Date.now() - DAY_MS)}`));
      if (recent.length > 0) {
        const last = recent.sort((a, b) => new Date(b.redeemedAt!).getTime() - new Date(a.redeemedAt!).getTime())[0];
        const hrs = Math.ceil((new Date(last.redeemedAt!).getTime() + DAY_MS - Date.now()) / (60 * 60 * 1000));
        return res.status(400).json({ message: tr(req, { en: "You can only use 1 prize per day. Try again in ~{h}h.", zh: "每天只能使用 1 个奖品。请约 {h} 小时后再试。", id: "Kamu hanya bisa memakai 1 hadiah per hari. Coba lagi dalam ~{h} jam." }, { h: hrs }) });
      }
      const [row] = await db.update(spinResults).set({ status: "redeeming", redeemedAt: new Date() }).where(eq(spinResults.id, id)).returning();
      res.json({ message: tr(req, { en: "Prize activated! Show it to staff to receive it.", zh: "奖品已激活！出示给员工即可领取。", id: "Hadiah diaktifkan! Tunjukkan ke staf untuk menerimanya." }), prize: row });
    } catch (e) { console.error("use prize", e); res.status(500).json({ message: tr(req, { en: "Failed", zh: "操作失败", id: "Gagal" }) }); }
  });

  // ── Support + FAQ ────────────────────────────────────────────────────────
  app.get("/api/reborn/faq", async (req, res) => {
    try {
      await seedFaqIfEmpty();
      const rows = await db.select().from(faqItems).where(eq(faqItems.active, true)).orderBy(faqItems.sortOrder);
      const lang = reqLang(req);
      res.json((await withFileViews(rows)).map((r) => faqIn(r as any, lang)));
    } catch (e) { console.error("faq", e); res.status(500).json({ message: tr(req, { en: "Failed to load FAQ", zh: "常见问题加载失败", id: "Gagal memuat FAQ" }) }); }
  });

  async function getOrCreateTicket(userId: string) {
    const [open] = await db.select().from(supportTickets)
      .where(and(eq(supportTickets.userId, userId), sql`${supportTickets.status} != 'closed'`))
      .orderBy(desc(supportTickets.createdAt)).limit(1);
    if (open) return open;
    const [created] = await db.insert(supportTickets).values({
      userId, subject: "Chat with admin", category: "general", status: "open", priority: "normal",
    }).returning();
    return created;
  }

  // Rate staff (Support > Rate staff): a member picks a person of the team and gives 1-5 stars + a comment. One rating per member per person
  // (rating again replaces it); it counts in the staff leaderboard (`bridge_staff_reviews`) and shows in Admin > Feedback.
  const RATE_COMMENT_MAX = 500;
  // People the main admin took off the list (e.g. shareholders): members can't see or rate them. Stored as user ids in app settings.
  const RATING_HIDDEN_KEY = "ratingHidden";
  const readRatingHidden = async (): Promise<string[]> => {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, RATING_HIDDEN_KEY));
    try { const parsed = JSON.parse(row?.value || "[]"); return Array.isArray(parsed) ? parsed.map(String) : []; } catch { return []; }
  };
  app.get("/api/reborn/admin/rating-hidden", requireAdmin(async (_req, res) => { res.json(await readRatingHidden()); }));
  app.put("/api/reborn/admin/rating-hidden/:userId", requireAdmin(async (req, res) => {
    const userId = String(req.params.userId);
    const hidden = new Set(await readRatingHidden());
    if (req.body?.hidden) hidden.add(userId); else hidden.delete(userId);
    await db.insert(appSettings).values({ key: RATING_HIDDEN_KEY, value: JSON.stringify(Array.from(hidden)), updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value: JSON.stringify(Array.from(hidden)), updatedAt: new Date() } });
    await logAdmin(req, { targetUserId: userId, targetType: "user", action: "rating_visibility", entityType: "profile", description: req.body?.hidden ? "Taken off the Support › Rate staff list" : "Put on the Support › Rate staff list" });
    res.json({ hidden: Array.from(hidden) });
  }));
  app.get("/api/reborn/support/staff", requireAuth, async (req, res) => {
    const me = getUserId(req)!;
    const cid = await rebornCompanyId(req);
    const result = await db.execute(sql`SELECT m.user_id AS id, COALESCE(NULLIF(trim(sp.real_name),''),NULLIF(trim(concat(u.first_name,' ',u.last_name)),''),u.username,'Staff') AS name, u.profile_image_url AS photo, p.name AS position,
        COALESCE(avg(r.rating),0)::numeric(3,2) AS rating, count(r.id) AS reviews,
        (SELECT r2.rating FROM bridge_staff_reviews r2 WHERE r2.company_id=m.company_id AND r2.staff_user_id=m.user_id AND r2.customer_user_id=${me} ORDER BY r2.id DESC LIMIT 1) AS my_rating
      FROM bridge_company_members m JOIN users u ON u.id=m.user_id LEFT JOIN bridge_positions p ON p.id=m.position_id
      LEFT JOIN bridge_staff_profiles sp ON sp.company_id=m.company_id AND sp.user_id=m.user_id
      LEFT JOIN bridge_staff_reviews r ON r.company_id=m.company_id AND r.staff_user_id=m.user_id AND r.visible=true
      WHERE m.company_id=${cid} AND m.role IN ('owner','admin','manager','staff') AND u.role IN ('admin','staff') AND m.user_id<>${me}
      GROUP BY m.company_id, m.user_id, u.first_name, u.last_name, u.username, u.profile_image_url, p.name, sp.real_name ORDER BY name`);
    const hidden = new Set(await readRatingHidden());
    res.json(((result.rows || result) as any[]).filter((x) => !hidden.has(x.id)).map((x) => ({ ...x, rating: Number(x.rating), reviews: Number(x.reviews), myRating: x.my_rating == null ? null : Number(x.my_rating) })));
  });
  app.post("/api/reborn/support/rate-staff", requireAuth, async (req, res) => {
    const me = getUserId(req)!;
    const cid = await rebornCompanyId(req);
    const staffId = String(req.body?.staffUserId || "");
    const rating = Math.round(Number(req.body?.rating));
    const comment = String(req.body?.comment || "").trim().slice(0, RATE_COMMENT_MAX);
    if (!(rating >= 1 && rating <= 5)) return res.status(400).json({ message: tr(req, { en: "Choose 1 to 5 stars", zh: "请选择 1 到 5 颗星", id: "Pilih 1 sampai 5 bintang" }) });
    if ((await readRatingHidden()).includes(staffId)) return res.status(404).json({ message: tr(req, { en: "Staff member not found", zh: "找不到该员工", id: "Staf tidak ditemukan" }) });
    if (staffId === me) return res.status(400).json({ message: tr(req, { en: "You can't rate yourself", zh: "不能给自己评分", id: "Kamu tidak bisa menilai dirimu sendiri" }) });
    const [member] = await db.select({ userId: bridgeCompanyMembers.userId }).from(bridgeCompanyMembers)
      .innerJoin(users, eq(users.id, bridgeCompanyMembers.userId))
      .where(and(eq(bridgeCompanyMembers.companyId, cid), eq(bridgeCompanyMembers.userId, staffId), inArray(bridgeCompanyMembers.role, ["owner", "admin", "manager", "staff"]), inArray(users.role, ["admin", "staff"]))).limit(1);
    if (!member) return res.status(404).json({ message: tr(req, { en: "Staff member not found", zh: "找不到该员工", id: "Staf tidak ditemukan" }) });
    await db.execute(sql`DELETE FROM bridge_staff_reviews WHERE company_id=${cid} AND staff_user_id=${staffId} AND customer_user_id=${me}`);
    await db.insert(bridgeStaffReviews).values({ companyId: cid, staffUserId: staffId, customerUserId: me, rating, note: comment || null, sentiment: rating >= 4 ? "positive" : rating <= 2 ? "negative" : "neutral" });
    await db.execute(sql`INSERT INTO bridge_feedback (company_id, user_id, category, staff_user_id, rating, subject, message) VALUES (${cid}, ${me}, 'staff', ${staffId}, ${rating}, 'Staff rating', ${comment || `${rating} stars`})`);
    res.json({ ok: true, message: tr(req, { en: "Thank you for your rating", zh: "谢谢你的评分", id: "Terima kasih atas penilaianmu" }) });
  });

  app.get("/api/reborn/support/messages", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const ticket = await getOrCreateTicket(userId);
      const msgs = await db.select().from(supportMessages).where(eq(supportMessages.ticketId, ticket.id)).orderBy(supportMessages.createdAt);
      res.json({ ticketId: ticket.id, messages: await withBroadcastImages(msgs) });
    } catch (e) { console.error("support msgs", e); res.status(500).json({ message: tr(req, { en: "Failed to load chat", zh: "聊天加载失败", id: "Gagal memuat obrolan" }) }); }
  });


  // Broadcast images are stored once in app_settings; in-app messages carry a
  // marker naming the key (shared/broadcastImage.ts). Resolve + strip it.
  const withBroadcastImages = async <T extends { content: string }>(rows: T[]) => {
    const keys = Array.from(new Set(rows.map((r) => splitBroadcastImage(r.content).imageKey).filter(Boolean))) as string[];
    const images = new Map<string, string>();
    if (keys.length) {
      const stored = await db.select().from(appSettings).where(inArray(appSettings.key, keys)).catch(() => []);
      for (const row of stored) if (row.value) images.set(row.key, row.value);
    }
    return rows.map((r) => {
      const { text, imageKey } = splitBroadcastImage(r.content);
      return { ...r, content: text, image: imageKey ? images.get(imageKey) || null : null };
    });
  };

  // Admin broadcasts this member received (shown pinned in the Chat tab).
  app.get("/api/reborn/announcements", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const rows = await db.select({ id: supportMessages.id, content: supportMessages.content, createdAt: supportMessages.createdAt })
        .from(supportMessages).innerJoin(supportTickets, eq(supportTickets.id, supportMessages.ticketId))
        .where(and(eq(supportTickets.userId, userId), eq(supportMessages.senderType, "staff"), sql`${supportMessages.content} LIKE '📢 %'`))
        .orderBy(desc(supportMessages.createdAt)).limit(30);
      const resolved = await withBroadcastImages(rows);
      res.json(resolved.map((r) => {
        const text = String(r.content || "").replace(/^📢\s*/, "");
        const cut = text.indexOf("\n\n");
        return { id: r.id, title: cut >= 0 ? text.slice(0, cut) : text, body: cut >= 0 ? text.slice(cut + 2) : "", image: r.image, createdAt: r.createdAt };
      }));
    } catch (e) { console.error("announcements", e); res.status(500).json({ message: tr(req, { en: "Failed to load announcements", zh: "公告加载失败", id: "Gagal memuat pengumuman" }) }); }
  });

  app.post("/api/reborn/support/ask", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const content = String(req.body?.message || "").trim();
      if (!content) return res.status(400).json({ message: tr(req, { en: "Type a message first", zh: "请先输入消息", id: "Ketik pesan dulu" }) });
      const ticket = await getOrCreateTicket(userId);
      await db.insert(supportMessages).values({ ticketId: ticket.id, senderType: "user", senderId: userId, content });

      // Give Laya the approved FAQ catalogue as grounded support knowledge.
      // If Laya is disabled or unavailable, preserve the existing deterministic
      // FAQ matcher so support chat continues to work.
      await seedFaqIfEmpty();
      const faqs = await db.select().from(faqItems).where(eq(faqItems.active, true));
      const lc = content.toLowerCase();
      let best: any = null; let bestScore = 0;
      for (const f of faqs) {
        const kws = (f.keywords || "").toLowerCase().split(",").map((k) => k.trim()).filter(Boolean);
        let score = 0;
        for (const k of kws) if (k && lc.includes(k)) score += 2;
        if (f.question && lc.includes(f.question.toLowerCase().slice(0, 12))) score += 1;
        if (score > bestScore) { bestScore = score; best = f; }
      }
      const sLang = reqLang(req);
      const faqContext = faqs
        .map((f) => faqIn(f as any, sLang))
        .map((f) => `Q: ${f.question}\nA: ${f.answer}`)
        .join("\n\n");
      let autoReply = await generateLayaSupportReply({
        ticketId: ticket.id,
        message: content,
        category: ticket.category,
        faqContext,
        language: sLang,
      });
      if (!autoReply && best && bestScore > 0) autoReply = faqIn(best as any, sLang).answer;
      if (autoReply) {
        await db.insert(supportMessages).values({ ticketId: ticket.id, senderType: "ai", content: autoReply });
        await db.update(supportTickets).set({ status: "ai_replied", updatedAt: new Date() }).where(eq(supportTickets.id, ticket.id));
      }
      const msgs = await db.select().from(supportMessages).where(eq(supportMessages.ticketId, ticket.id)).orderBy(supportMessages.createdAt);
      res.json({ ticketId: ticket.id, autoReply, messages: msgs });
    } catch (e) { console.error("support ask", e); res.status(500).json({ message: tr(req, { en: "Send failed", zh: "发送失败", id: "Gagal mengirim" }) }); }
  });

  // ── KOS (Kings of Singers) — KGOLD gifting + leaderboard ─────────────────
  // KOS ranking: "tonight" (checked-in members, KGOLD received since check-in) or
  // "month" (everyone, KGOLD received this month). Each row carries the member's
  // top 3 gifters for that period and their Gifter / Star levels.
  const KOS_RANKING_SINCE_KEY = "kosRankingSince";
  async function kosRankingSince(): Promise<Date | null> {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, KOS_RANKING_SINCE_KEY));
    const at = row?.value ? new Date(row.value) : null;
    return at && !Number.isNaN(at.getTime()) ? at : null;
  }
  // Kings of Singers starts again: every member's KGOLD to 0 (the old balances are kept in `kosResetBackup` so the reset can be undone), the Gifter / Star levels and the
  // Tonight / This month ranking count only gifts from now on. The gift history itself stays.
  app.post("/api/reborn/admin/kos/reset", requireAdmin(async (req, res) => {
    const s = await getSettings();
    if (!s.mainAdminPassword) return res.status(400).json({ message: tr(req, { en: "Set a main-admin password in Settings first.", zh: "请先在设置中设定主管理员密码。", id: "Atur kata sandi admin utama di Pengaturan dulu." }) });
    if (!(await verifyMainAdminPassword(String(req.body?.password || ""), s.mainAdminPassword))) return res.status(403).json({ message: tr(req, { en: "Wrong main-admin password.", zh: "主管理员密码错误。", id: "Kata sandi admin utama salah." }) });
    const now = new Date();
    const result = await resetKingsOfSingers(now);
    emitLiveUpdate("kos", { type: "reset" });
    await logAdmin(req, { targetType: "system", action: "kos_reset", entityType: "system", description: `Kings of Singers reset: ${result.members} member balance(s) set to 0 (${result.totalKgold} KGOLD), levels and ranking restarted` });
    res.json({ ...result, message: tr(req, { en: "Kings of Singers was reset: KGOLD balances, levels and the ranking start again from zero.", zh: "Kings of Singers 已重置：KGOLD 余额、等级和排行榜从零重新开始。", id: "Kings of Singers direset: saldo KGOLD, level, dan peringkat mulai lagi dari nol." }) });
  }));
  // "Free start": every account gets FREE_START_KGOLD once (a flag makes a second press do nothing) and
  // the five small try-out gifts are added to the gift list (a gift with the same name is left alone).
  const FREE_START_KGOLD = 10000;
  const FREE_START_FLAG = "kgoldFreeStartGiven";
  const FREE_START_GIFTS = [
    { name: "Candy", emoji: "🍬", animation: "pop", kgoldCost: 10, sortOrder: 18 },
    { name: "Cookie", emoji: "🍪", animation: "float", kgoldCost: 50, sortOrder: 19 },
    { name: "Lollipop", emoji: "🍭", animation: "pop", kgoldCost: 100, sortOrder: 20 },
    { name: "Teddy Bear", emoji: "🧸", animation: "float", kgoldCost: 500, sortOrder: 21 },
    { name: "Balloon", emoji: "🎈", animation: "float", kgoldCost: 1000, sortOrder: 22 },
    { name: "Cake", emoji: "🍰", animation: "zoom", kgoldCost: 2500, sortOrder: 23 },
    { name: "Shooting Star", emoji: "🌟", animation: "rain", kgoldCost: 5000, sortOrder: 24 },
  ];
  app.post("/api/reborn/admin/kos/free-start", requireAdmin(async (req, res) => {
    const given = String(req.body?.password || "");
    const s = await getSettings();
    // The main admin (role admin) can confirm with their own login password; the separate main-admin password works too.
    const me = await storage.getUser(getUserId(req)!);
    const isLoginPassword = me?.role === "admin" && !!me.password && (await bcrypt.compare(given, me.password));
    const isMainAdminPassword = !isLoginPassword && !!s.mainAdminPassword && (await verifyMainAdminPassword(given, s.mainAdminPassword));
    if (!isLoginPassword && !isMainAdminPassword) return res.status(403).json({ message: tr(req, { en: "Wrong password. Use the main admin's login password.", zh: "密码错误。请使用主管理员的登录密码。", id: "Kata sandi salah. Gunakan kata sandi login admin utama." }) });
    if (!(await claimFlag(FREE_START_FLAG))) return res.status(409).json({ message: tr(req, { en: "The free KGOLD was already given to everyone.", zh: "免费 KGOLD 已经发给所有人了。", id: "KGOLD gratis sudah diberikan ke semua orang." }) });
    try {
      const cid = await rebornCompanyId(req);
      const description = freeStartDescription(FREE_START_KGOLD);
      const accounts = await db.transaction(async (tx) => {
        // New sign-ups from now on get it at creation; every older account that has no free-start row yet gets it here.
        await tx.insert(appSettings).values({ key: SIGNUP_KGOLD_KEY, value: String(FREE_START_KGOLD), updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value: String(FREE_START_KGOLD), updatedAt: new Date() } });
        const granted: any = await tx.execute(sql`WITH given AS (
            INSERT INTO member_wallet_transactions (user_id, type, rp_amount, kgold_amount, description)
            SELECT u.id, ${FREE_START_TX_TYPE}, 0, ${FREE_START_KGOLD}, ${description} FROM users u
            WHERE NOT EXISTS (SELECT 1 FROM member_wallet_transactions w WHERE w.user_id = u.id AND w.type = ${FREE_START_TX_TYPE})
            RETURNING user_id)
          UPDATE users SET kgold = kgold + ${FREE_START_KGOLD}, updated_at = now() WHERE id IN (SELECT user_id FROM given)`);
        const have = new Set((await tx.select({ name: kosGiftTypes.name }).from(kosGiftTypes).where(eq(kosGiftTypes.companyId, cid))).map((r) => r.name));
        const add = FREE_START_GIFTS.filter((g) => !have.has(g.name));
        if (add.length) await tx.insert(kosGiftTypes).values(add.map((g) => ({ ...g, companyId: cid })));
        return Number(granted.rowCount ?? 0);
      });
      emitLiveUpdate("kos", { type: "free_start" });
      await logAdmin(req, { targetType: "system", action: "kgold_free_start", entityType: "system", description: `Free start: ${FREE_START_KGOLD} KGOLD to ${accounts} account(s) + ${FREE_START_GIFTS.length} small gifts` });
      res.json({ accounts, kgold: FREE_START_KGOLD, message: tr(req, { en: "Gave {n} KGOLD to {a} accounts and added 7 small gifts.", zh: "已给 {a} 个账户各发 {n} KGOLD，并添加了 7 个小礼物。", id: "Memberi {n} KGOLD ke {a} akun dan menambah 7 hadiah kecil." }, { n: fmtN(FREE_START_KGOLD, reqLang(req)), a: fmtN(accounts, reqLang(req)) }), accountsCount: accounts });
    } catch (e) {
      await db.delete(appSettings).where(eq(appSettings.key, FREE_START_FLAG)); // nothing was committed, so let it be tried again
      console.error("kos free start", e);
      res.status(500).json({ message: tr(req, { en: "Failed", zh: "操作失败", id: "Gagal" }) });
    }
  }));
  async function resetKingsOfSingers(now: Date) {
    const holders = await db.select({ id: users.id, kgold: users.kgold }).from(users).where(sql`${users.kgold} <> 0`);
    const backup = JSON.stringify({ at: now.toISOString(), balances: Object.fromEntries(holders.map((u) => [u.id, u.kgold])) });
    const put = (key: string, value: string) => db.insert(appSettings).values({ key, value, updatedAt: now }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: now } });
    await db.transaction(async (tx) => {
      await tx.insert(appSettings).values({ key: "kosResetBackup", value: backup, updatedAt: now }).onConflictDoUpdate({ target: appSettings.key, set: { value: backup, updatedAt: now } });
      await tx.update(users).set({ kgold: 0, updatedAt: now }).where(sql`${users.kgold} <> 0`);
    });
    await put(KOS_RANKING_SINCE_KEY, now.toISOString());
    await put(GIFT_LEVELS_SINCE_KEY, now.toISOString());
    return { members: holders.length, totalKgold: holders.reduce((sum, u) => sum + (Number(u.kgold) || 0), 0) };
  }
  app.get("/api/reborn/kos/leaderboard", requireAuth, async (req, res) => {
    try {
      const session = await ensureVenueSession();
      const cid = await rebornCompanyId(req);
      const period = req.query.period === "month" ? "month" : "tonight";
      const monthStart = new Date(`${session.day.slice(0, 7)}-01T${String(VENUE_DAY_START_HOUR - 7).padStart(2, "0")}:00:00Z`);
      const periodStart = period === "month" ? monthStart : venueDayStart(session.day);
      const resetAt = await kosRankingSince();
      const since = resetAt && resetAt > periodStart ? resetAt : periodStart; // a reset starts the ranking again: earlier gifts no longer count
      // kind=sent: the ranking of who SENT the most KGOLD in the period (everyone who gifted, most first); otherwise who received the most.
      if (req.query.kind === "sent") {
        const sentResult: any = await db.execute(sql`SELECT u.id,u.first_name AS "firstName",(CASE WHEN u.username LIKE '%@%' THEN NULL ELSE u.username END) AS username,u.profile_image_url AS photo,SUM(g.kgold_cost)::bigint AS amount,COUNT(*)::int AS gifts,
              EXISTS(SELECT 1 FROM venue_checkins v WHERE v.user_id=u.id AND v.venue_day=${session.day} AND v.session_code=${session.code} AND v.checked_out_at IS NULL) AS "checkedIn"
            FROM kos_gifts g JOIN users u ON u.id=g.from_user_id
            WHERE g.company_id=${cid} AND g.created_at>=${since}
            GROUP BY u.id,u.first_name,u.username,u.profile_image_url ORDER BY amount DESC, MIN(g.created_at) ASC LIMIT 100`);
        const sentRows = ((sentResult.rows || sentResult) as any[]).map((r) => ({ ...r, amount: Number(r.amount || 0), gifts: Number(r.gifts || 0), stars: 0 }));
        const sentLevels = await giftLevels(cid, sentRows.map((r) => r.id), await getSettings());
        return res.json(sentRows.map((r) => ({ ...r, senderLevel: sentLevels.get(r.id)?.sender.level || 1, receiverLevel: sentLevels.get(r.id)?.receiver.level || 1, topGifters: [] })));
      }
      const result = period === "month"
        ? await db.execute(sql`SELECT u.id,u.first_name AS "firstName",(CASE WHEN u.username LIKE '%@%' THEN NULL ELSE u.username END) AS username,u.profile_image_url AS photo,SUM(g.recipient_kgold)::bigint AS stars,
              EXISTS(SELECT 1 FROM venue_checkins v WHERE v.user_id=u.id AND v.venue_day=${session.day} AND v.session_code=${session.code} AND v.checked_out_at IS NULL) AS "checkedIn"
            FROM kos_gifts g JOIN users u ON u.id=g.to_user_id
            WHERE g.company_id=${cid} AND g.created_at>=${since}
            GROUP BY u.id,u.first_name,u.username,u.profile_image_url ORDER BY stars DESC LIMIT 100`)
        : await db.execute(sql`SELECT u.id,u.first_name AS "firstName",(CASE WHEN u.username LIKE '%@%' THEN NULL ELSE u.username END) AS username,u.profile_image_url AS photo,COALESCE(SUM(g.recipient_kgold),0)::bigint AS stars, true AS "checkedIn"
            FROM venue_checkins v JOIN users u ON u.id=v.user_id
            LEFT JOIN kos_gifts g ON g.to_user_id=u.id AND g.created_at>=v.checked_in_at AND g.created_at>=${since} AND g.company_id=${cid}
            WHERE v.venue_day=${session.day} AND v.session_code=${session.code} AND v.checked_out_at IS NULL
            GROUP BY u.id,u.first_name,u.username,u.profile_image_url,v.checked_in_at ORDER BY stars DESC,v.checked_in_at ASC LIMIT 100`);
      const rows = ((result.rows || result) as any[]).map((r) => ({ ...r, stars: Number(r.stars || 0) }));
      // Top 3 gifters of each member in this period.
      const ids = rows.map((r) => r.id);
      const tops = new Map<string, any[]>();
      if (ids.length) {
        const t: any = await db.execute(sql`SELECT g.to_user_id AS "to", g.from_user_id AS id, u.first_name AS "firstName", (CASE WHEN u.username LIKE '%@%' THEN NULL ELSE u.username END) AS username, u.profile_image_url AS photo, SUM(g.kgold_cost)::bigint AS sent
          FROM kos_gifts g JOIN users u ON u.id=g.from_user_id
          WHERE g.company_id=${cid} AND g.created_at>=${since} AND g.to_user_id IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})
          GROUP BY g.to_user_id, g.from_user_id, u.first_name, u.username, u.profile_image_url ORDER BY sent DESC`);
        for (const r of (t.rows || t) as any[]) { const list = tops.get(r.to) || []; if (list.length < 3) list.push({ id: r.id, firstName: r.firstName, username: r.username, photo: r.photo, sent: Number(r.sent) || 0 }); tops.set(r.to, list); }
      }
      const s = await getSettings();
      const lv = await giftLevels(cid, [...ids, ...Array.from(tops.values()).flat().map((x) => x.id)], s);
      const lvOf = (id: string) => ({ senderLevel: lv.get(id)?.sender.level || 1, receiverLevel: lv.get(id)?.receiver.level || 1 });
      res.json(rows.map((r) => ({ ...r, ...lvOf(r.id), topGifters: (tops.get(r.id) || []).map((g) => ({ ...g, ...lvOf(g.id) })) })));
    } catch (e) { console.error("kos leaderboard", e); res.status(500).json({ message: tr(req, { en: "Failed to load leaderboard", zh: "排行榜加载失败", id: "Gagal memuat papan peringkat" }) }); }
  });
  // My Gifter + Star levels (profile page, level-up animation).
  app.get("/api/reborn/kos/levels/me", requireAuth, async (req, res) => {
    const uid = getUserId(req)!;
    const lv = (await giftLevels(await rebornCompanyId(req), [uid], await getSettings())).get(uid);
    res.json({ maxLevel: MAX_LEVEL, sender: lv?.sender, receiver: lv?.receiver });
  });
  // Admin preview: KGOLD needed for every level with the current settings.
  app.get("/api/reborn/admin/gift-levels", requireAdmin(async (_req, res) => {
    const c = levelConfigs(await getSettings());
    res.json({ sender: levelCurve(c.sender).slice(1), receiver: levelCurve(c.receiver).slice(1) });
  }));

  app.get("/api/reborn/kos/search", requireAuth, async (req, res) => {
    try {
      const q = String(req.query.q || "").trim();
      const me = getUserId(req)!;
      if (q.length < 2) return res.json([]);
      const session = await ensureVenueSession();
      const result = await db.execute(sql`SELECT u.id,u.first_name AS "firstName",(CASE WHEN u.username LIKE '%@%' THEN NULL ELSE u.username END) AS username,u.profile_image_url AS photo FROM venue_checkins v JOIN users u ON u.id=v.user_id
        WHERE v.venue_day=${session.day} AND v.session_code=${session.code} AND v.checked_out_at IS NULL AND u.id<>${me}
        AND ((u.username NOT LIKE '%@%' AND u.username ILIKE ${`%${q}%`}) OR u.first_name ILIKE ${`%${q}%`}) LIMIT 20`);
      res.json(result.rows || result);
    } catch { res.json([]); }
  });

  app.get("/api/reborn/kos/gifttypes", async (req, res) => {
    try {
      const cid = await rebornCompanyId(req);
      await seedGiftTypesIfEmpty(cid);
      const rows = await db.select().from(kosGiftTypes).where(and(eq(kosGiftTypes.companyId, cid), eq(kosGiftTypes.active, true))).orderBy(kosGiftTypes.kgoldCost, kosGiftTypes.sortOrder, kosGiftTypes.id); // cheapest first
      res.json(rows);
    } catch (e) { console.error("gifttypes", e); res.status(500).json({ message: tr(req, { en: "Failed", zh: "操作失败", id: "Gagal" }) }); }
  });

  app.get("/api/reborn/kos/wallet", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const u = await storage.getUser(userId);
      const s = await getSettings();
      const cid = await rebornCompanyId(req);
      const [got] = await db.select({ stars: sql<number>`coalesce(sum(${kosGifts.recipientKgold}),0)` }).from(kosGifts).where(and(eq(kosGifts.companyId, cid), eq(kosGifts.toUserId, userId)));
      res.json({
        kgold: Number(u?.kgold ?? 0), credits: Number(u?.credits || 0), starsReceived: Number(got?.stars || 0),
        kgoldPerRp: s.kgoldPerRp, minBuyKgold: s.minBuyKgold, minCashoutRp: s.minCashoutRp, feePercent: s.giftFeePercent,
      });
    } catch (e) { console.error("kos wallet", e); res.status(500).json({ message: tr(req, { en: "Failed", zh: "操作失败", id: "Gagal" }) }); }
  });

  app.post("/api/reborn/kos/buy", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const kgold = Math.floor(Number(req.body?.kgold) || 0);
      const s = await getSettings();
      if (kgold < s.minBuyKgold) return res.status(400).json({ message: tr(req, { en: "Minimum purchase is {n} KGOLD.", zh: "最低购买 {n} KGOLD。", id: "Pembelian minimum {n} KGOLD." }, { n: fmtN(s.minBuyKgold, reqLang(req)) }) });
      const rpCost = kgold / s.kgoldPerRp;
      const u = await storage.getUser(userId);
      if (!u || Number(u.credits || 0) < rpCost) return res.status(400).json({ message: tr(req, { en: "Not enough credits. This costs RP {n}.", zh: "余额不足，需要 RP {n}。", id: "Saldo tidak cukup. Biayanya RP {n}." }, { n: fmtN(rpCost, reqLang(req)) }) });
      const now = new Date();
      await db.update(users).set({ credits: sql`${users.credits} - ${rpCost}`, kgold: sql`${users.kgold} + ${kgold}`, updatedAt: now }).where(eq(users.id, userId));
      await db.insert(memberWalletTransactions).values({ userId, type: "kgold_purchase", rpAmount: String(-rpCost), kgoldAmount: kgold, description: `Bought ${kgold.toLocaleString()} KGOLD` });
      const fresh = await storage.getUser(userId);
      res.json({ message: tr(req, { en: "Bought {n} KGOLD.", zh: "已购买 {n} KGOLD。", id: "Berhasil membeli {n} KGOLD." }, { n: fmtN(kgold, reqLang(req)) }), kgold: fresh?.kgold ?? 0, credits: Number(fresh?.credits || 0) });
    } catch (e) { console.error("kos buy", e); res.status(500).json({ message: tr(req, { en: "Purchase failed", zh: "购买失败", id: "Pembelian gagal" }) }); }
  });

  app.post("/api/reborn/kos/cashout", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const s = await getSettings();
      const u = await storage.getUser(userId);
      const kgoldBal = u?.kgold ?? 0;
      const kgold = Math.floor(Number(req.body?.kgold) || kgoldBal);
      const rp = kgold / s.kgoldPerRp;
      if (rp < s.minCashoutRp) return res.status(400).json({ message: tr(req, { en: "You need at least {k} KGOLD (RP {rp}) to cash out.", zh: "至少需要 {k} KGOLD（RP {rp}）才能兑现。", id: "Kamu butuh minimal {k} KGOLD (RP {rp}) untuk mencairkan." }, { k: fmtN(s.minCashoutRp * s.kgoldPerRp, reqLang(req)), rp: fmtN(s.minCashoutRp, reqLang(req)) }) });
      if (kgold > kgoldBal) return res.status(400).json({ message: tr(req, { en: "Not enough KGOLD.", zh: "KGOLD 不足。", id: "KGOLD tidak cukup." }) });
      const now = new Date();
      await db.update(users).set({ kgold: sql`${users.kgold} - ${kgold}`, credits: sql`${users.credits} + ${rp}`, updatedAt: now }).where(eq(users.id, userId));
      await db.insert(memberWalletTransactions).values({ userId, type: "kgold_cashout", rpAmount: String(rp), kgoldAmount: -kgold, description: `Cashed out ${kgold.toLocaleString()} KGOLD` });
      const fresh = await storage.getUser(userId);
      res.json({ message: tr(req, { en: "Cashed out {k} KGOLD → RP {rp} credits.", zh: "已兑现 {k} KGOLD → 余额 RP {rp}。", id: "Berhasil mencairkan {k} KGOLD → saldo RP {rp}." }, { k: fmtN(kgold, reqLang(req)), rp: fmtN(rp, reqLang(req)) }), kgold: fresh?.kgold ?? 0, credits: Number(fresh?.credits || 0) });
    } catch (e) { console.error("kos cashout", e); res.status(500).json({ message: tr(req, { en: "Cash out failed", zh: "兑现失败", id: "Pencairan gagal" }) }); }
  });

  app.post("/api/reborn/kos/gift", requireAuth, async (req, res) => {
    try {
      const fromUserId = getUserId(req)!;
      const toUserId = String(req.body?.toUserId || "");
      const giftTypeId = Number(req.body?.giftTypeId);
      if (!toUserId) return res.status(400).json({ message: tr(req, { en: "Choose someone to gift", zh: "请选择要送礼的对象", id: "Pilih orang yang ingin diberi hadiah" }) });
      if (toUserId === fromUserId) return res.status(400).json({ message: tr(req, { en: "You can't gift yourself", zh: "不能给自己送礼", id: "Kamu tidak bisa memberi hadiah ke diri sendiri" }) });
      const session = await ensureVenueSession();
      const [present] = await db.select({ id: venueCheckins.id }).from(venueCheckins).where(and(eq(venueCheckins.userId, toUserId), eq(venueCheckins.venueDay, session.day), eq(venueCheckins.sessionCode, session.code), sql`${venueCheckins.checkedOutAt} IS NULL`)).limit(1);
      if (!present) return res.status(400).json({ message: tr(req, { en: "This member is not checked in at the venue.", zh: "该会员尚未在店内签到。", id: "Member ini belum check-in di tempat." }) });
      const cid = await rebornCompanyId(req);
      const [gt] = await db.select().from(kosGiftTypes).where(and(eq(kosGiftTypes.id, giftTypeId), eq(kosGiftTypes.companyId, cid)));
      if (!gt || !gt.active) return res.status(404).json({ message: tr(req, { en: "Gift not found", zh: "找不到该礼物", id: "Hadiah tidak ditemukan" }) });
      const giver = await storage.getUser(fromUserId);
      const cost = gt.kgoldCost || 0;
      if (!giver || (giver.kgold || 0) < cost) return res.status(400).json({ message: tr(req, { en: "Need {n} KGOLD for a {gift}. Buy more KGOLD first.", zh: "送出 {gift} 需要 {n} KGOLD，请先购买更多 KGOLD。", id: "Butuh {n} KGOLD untuk {gift}. Beli KGOLD dulu." }, { n: fmtN(cost, reqLang(req)), gift: gt.name }) });
      const s = await getSettings();
      const recipientKgold = Math.floor(cost * (100 - s.giftFeePercent) / 100);
      const before = await giftLevels(cid, [fromUserId, toUserId], s);
      const now = new Date();
      await db.update(users).set({ kgold: sql`${users.kgold} - ${cost}`, updatedAt: now }).where(eq(users.id, fromUserId));
      await db.update(users).set({ kgold: sql`${users.kgold} + ${recipientKgold}`, updatedAt: now }).where(eq(users.id, toUserId));
      const [giftRow] = await db.insert(kosGifts).values({ companyId: cid, fromUserId, toUserId, giftTypeId, giftName: gt.name, kgoldCost: cost, recipientKgold, seen: false }).returning();
      await db.insert(memberWalletTransactions).values([
        { userId: fromUserId, type: "kgold_gift_sent", kgoldAmount: -cost, description: `Sent ${gt.name}`, referenceType: "kos_gift", referenceId: String(giftRow.id) },
        { userId: toUserId, type: "kgold_gift_received", kgoldAmount: recipientKgold, description: `Received ${gt.name}`, referenceType: "kos_gift", referenceId: String(giftRow.id) },
      ]);
      const giverName = (lang: Lang) => giver.firstName || giver.username || pick(lang, { en: "Someone", zh: "有人", id: "Seseorang" });
      await notifyUserI18n(toUserId, "kos_gift", (lang) => ({
        title: pick(lang, { en: "{name} sent you {gift}", zh: "{name} 送了你 {gift}", id: "{name} mengirimimu {gift}" }, { name: giverName(lang), gift: gt.name }),
        body: pick(lang, { en: "You received {n} KGOLD", zh: "你收到了 {n} KGOLD", id: "Kamu menerima {n} KGOLD" }, { n: fmtN(recipientKgold, lang) }),
      }), { path: "/kos" });
      pushUserI18n(toUserId, (lang) => ({ title: pick(lang, { en: "🎁 You received a gift!", zh: "🎁 你收到了一份礼物！", id: "🎁 Kamu menerima hadiah!" }), body: pick(lang, { en: "{name} sent you a {gift} · +{n} KGOLD", zh: "{name} 送了你 {gift} · +{n} KGOLD", id: "{name} mengirimimu {gift} · +{n} KGOLD" }, { name: giverName(lang), gift: gt.name, n: fmtN(recipientKgold, lang) }), url: "/reborn-kos", tag: "gift" })).catch(() => {});
      // Level ups: the sender's Gifter level, the recipient's Star level.
      const after = await giftLevels(cid, [fromUserId, toUserId], s);
      const senderUp = (after.get(fromUserId)?.sender.level || 1) > (before.get(fromUserId)?.sender.level || 1) ? after.get(fromUserId)!.sender.level : null;
      const starUp = (after.get(toUserId)?.receiver.level || 1) > (before.get(toUserId)?.receiver.level || 1) ? after.get(toUserId)!.receiver.level : null;
      if (starUp) notifyUserI18n(toUserId, "kos_level", (lang) => ({
        title: pick(lang, { en: "⭐ Star level up — Lv.{n}!", zh: "⭐ 明星等级提升——Lv.{n}！", id: "⭐ Level Bintang naik — Lv.{n}!" }, { n: starUp }),
        body: pick(lang, { en: "Your gifts received took you to Star Lv.{n}. New ring unlocked when you hit a new tier!", zh: "你收到的礼物让你升到明星 Lv.{n}。达到新段位会解锁新头像框！", id: "Hadiah yang kamu terima membawamu ke Bintang Lv.{n}. Bingkai baru terbuka di tingkat baru!" }, { n: starUp }),
      }), { path: "/profile" }).catch(() => {});
      const fresh = await storage.getUser(fromUserId);
      // The TVs play the gift too (on the screens that follow the sender's or receiver's table). Never allowed to hold up or break the gift itself.
      void (async () => {
        const [fromSeat, toSeat, receiver] = await Promise.all([activeCheckin(fromUserId).catch(() => null), activeCheckin(toUserId).catch(() => null), storage.getUser(toUserId)]);
        const session = await ensureVenueSession();
        const topRows: any = await db.execute(sql`SELECT u.first_name AS "firstName", (CASE WHEN u.username LIKE '%@%' THEN NULL ELSE u.username END) AS username, u.profile_image_url AS photo, SUM(g.kgold_cost)::bigint AS sent
          FROM kos_gifts g JOIN users u ON u.id=g.from_user_id
          WHERE g.company_id=${cid} AND g.to_user_id=${toUserId} AND g.created_at>=${venueDayStart(session.day)}
          GROUP BY u.id, u.first_name, u.username, u.profile_image_url ORDER BY sent DESC LIMIT 3`);
        const topGifters = ((topRows.rows || topRows) as any[]).map((row) => ({ name: row.firstName || row.username || "", photo: tvPhoto(row.photo), sent: Number(row.sent) || 0 }));
        await publishTvGift(cid, {
          id: String(giftRow.id), giftName: gt.name, emoji: gt.emoji || "", imageUrl: gt.imageUrl || "", animation: gt.animation || "",
          fromName: giver.firstName || giver.username || "", fromTable: fromSeat?.tableLabel || "",
          toName: receiver?.firstName || receiver?.username || "", toTable: toSeat?.tableLabel || "", kgold: cost,
          fromPhoto: tvPhoto(giver.profileImageUrl), toPhoto: tvPhoto(receiver?.profileImageUrl), topGifters,
        });
      })().catch((error) => console.error("tv gift", error));
      res.json({ message: tr(req, { en: "Sent a {gift}!", zh: "已送出 {gift}！", id: "{gift} terkirim!" }, { gift: gt.name }), kgold: fresh?.kgold ?? 0, levelUp: senderUp ? { kind: "sender", level: senderUp } : null });
    } catch (e) { console.error("kos gift", e); res.status(500).json({ message: tr(req, { en: "Gift failed", zh: "送礼失败", id: "Gagal mengirim hadiah" }) }); }
  });

  // Notifications: unseen gifts received (with gift image/animation + sender)
  app.get("/api/reborn/kos/notifications", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const rows = await db.select({
        id: kosGifts.id, giftName: kosGifts.giftName, recipientKgold: kosGifts.recipientKgold, createdAt: kosGifts.createdAt,
        fromName: users.firstName, fromUsername: sql<string | null>`CASE WHEN ${users.username} LIKE '%@%' THEN NULL ELSE ${users.username} END`,
        emoji: kosGiftTypes.emoji, imageUrl: kosGiftTypes.imageUrl, animation: kosGiftTypes.animation,
      }).from(kosGifts)
        .leftJoin(users, eq(users.id, kosGifts.fromUserId))
        .leftJoin(kosGiftTypes, eq(kosGiftTypes.id, kosGifts.giftTypeId))
        .where(and(eq(kosGifts.companyId, await rebornCompanyId(req)), eq(kosGifts.toUserId, userId), eq(kosGifts.seen, false)))
        .orderBy(desc(kosGifts.createdAt)).limit(20);
      res.json(rows);
    } catch { res.json([]); }
  });
  app.post("/api/reborn/kos/notifications/seen", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      await db.update(kosGifts).set({ seen: true }).where(and(eq(kosGifts.companyId, await rebornCompanyId(req)), eq(kosGifts.toUserId, userId), eq(kosGifts.seen, false)));
      res.json({ ok: true });
    } catch { res.json({ ok: false }); }
  });

  // Daily venue attendance controls who appears in Kings of Singers.
  app.get("/api/reborn/venue/status", requireAuth, async (req, res) => {
    const userId = getUserId(req)!;
    const session = await ensureVenueSession();
    const row = await activeCheckin(userId);
    res.json({ checkedIn: !!row, day: session.day, checkedInAt: row?.checkedInAt || null, table: row?.tableLabel || null });
  });
  // "Call service": only for a member who scanned in at a table; staff are told which table.
  app.post("/api/reborn/venue/call-service", requireAuth, async (req, res) => {
    const userId = getUserId(req)!;
    const table = (await activeCheckin(userId))?.tableLabel;
    if (!table) return res.status(400).json({ message: tr(req, { en: "Scan your table's QR code first, then call service.", zh: "请先扫描桌上的二维码，再呼叫服务。", id: "Pindai dulu kode QR meja Anda, lalu panggil layanan." }) });
    const calls = await openServiceCalls();
    const alreadyCalling = calls.some((call) => call.userId === userId && Date.now() - call.at < SERVICE_CALL_COOLDOWN_MS);
    if (alreadyCalling) return res.status(429).json({ message: tr(req, { en: "Staff have been told. Please give them a moment.", zh: "已通知服务员，请稍等片刻。", id: "Staf sudah diberi tahu. Mohon tunggu sebentar." }) });
    const [member] = await db.select().from(users).where(eq(users.id, userId));
    const name = [member?.firstName, member?.lastName].filter(Boolean).join(" ") || member?.username || "Member";
    const call: ServiceCall = { id: randomUUID(), table, userId, name, at: Date.now(), alertedAt: Date.now(), alerts: 1 };
    await saveServiceCalls([...calls.filter((c) => c.userId !== userId), call]);
    const notice = (lang: Lang) => ({
      title: pick(lang, { en: "🔔 Table {t} is calling", zh: "🔔 {t} 桌呼叫服务", id: "🔔 Meja {t} memanggil" }, { t: table }),
      body: pick(lang, { en: "{name} asks for service.", zh: "{name} 需要服务。", id: "{name} meminta layanan." }, { name }),
    });
    void notifyStaffI18n("service_call", notice, { path: "/pos", table }).catch((error) => console.error("[service call] notice", error));
    alertServiceCall(call).catch((error) => console.error("[service call] push", error));
    void notifyAdmins(`🔔 Table ${table}: ${name} is calling for service.`).catch(() => {});
    res.json({ message: tr(req, { en: "Staff have been called to table {t}.", zh: "已呼叫服务员前往 {t} 桌。", id: "Staf sudah dipanggil ke meja {t}." }, { t: table }) });
  });
  app.get("/api/reborn/venue/service-calls", requireStaff(async (req, res) => {
    const me = getUserId(req)!;
    const role = await adminRole(me);
    res.json({ calls: await openServiceCalls(), me: { id: me, canManage: role === "admin" || role === "manager" } });
  }));
  // The people a manager can send to a table.
  app.get("/api/reborn/venue/service-calls/staff", requireManager(async (_req, res) => {
    const rows = await db.select().from(users).where(inArray(users.role, ["staff", "admin"]));
    res.json(rows.map((u) => ({ id: u.id, name: [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username || u.email || "Staff" })));
  }));
  // Accept: this person will attend the table. The alerts stop for everyone.
  app.post("/api/reborn/venue/service-calls/:id/accept", requireStaff(async (req, res) => {
    const me = getUserId(req)!;
    const role = await adminRole(me);
    const canManage = role === "admin" || role === "manager";
    const name = await personName(me);
    const outcome = await changeServiceCalls<{ result: "ok" | "gone" | "taken" | "assigned"; by?: string }>((calls) => {
      const call = calls.find((c) => c.id === req.params.id);
      if (!call) return { calls, result: { result: "gone" } };
      if (call.acceptedBy) return { calls, result: call.acceptedBy.id === me ? { result: "ok" } : { result: "taken", by: call.acceptedBy.name } };
      if (call.assignedTo && call.assignedTo.id !== me && !canManage) return { calls, result: { result: "assigned", by: call.assignedTo.name } };
      return { calls: calls.map((c) => c.id === call.id ? { ...c, acceptedBy: { id: me, name }, acceptedAt: Date.now() } : c), result: { result: "ok" } };
    });
    if (outcome.result === "gone") return res.status(404).json({ message: tr(req, { en: "This call is already finished.", zh: "此呼叫已处理完毕。", id: "Panggilan ini sudah selesai." }) });
    if (outcome.result === "taken") return res.status(409).json({ message: tr(req, { en: "{n} is already attending this table.", zh: "{n} 已在处理此桌。", id: "{n} sudah melayani meja ini." }, { n: outcome.by || "" }) });
    if (outcome.result === "assigned") return res.status(403).json({ message: tr(req, { en: "This table was given to {n}.", zh: "此桌已指派给 {n}。", id: "Meja ini ditugaskan ke {n}." }, { n: outcome.by || "" }) });
    res.json({ ok: true });
  }));
  // A manager or the main admin picks who goes to the table (empty userId = back to everyone).
  app.post("/api/reborn/venue/service-calls/:id/assign", requireManager(async (req, res) => {
    const userId = String(req.body?.userId || "");
    const person: ServiceCallPerson | undefined = userId ? { id: userId, name: await personName(userId) } : undefined;
    if (userId && !(await isStaff(userId))) return res.status(400).json({ message: tr(req, { en: "Pick a staff member.", zh: "请选择一位员工。", id: "Pilih seorang staf." }) });
    const outcome = await changeServiceCalls<{ result: "ok" | "gone" | "attended"; call?: ServiceCall }>((calls) => {
      const call = calls.find((c) => c.id === req.params.id);
      if (!call) return { calls, result: { result: "gone" } };
      if (call.acceptedBy) return { calls, result: { result: "attended" } };
      const changed = { ...call, assignedTo: person, alertedAt: Date.now(), alerts: 1 };
      return { calls: calls.map((c) => c.id === call.id ? changed : c), result: { result: "ok", call: changed } };
    });
    if (outcome.result === "gone") return res.status(404).json({ message: tr(req, { en: "This call is already finished.", zh: "此呼叫已处理完毕。", id: "Panggilan ini sudah selesai." }) });
    if (outcome.result === "attended") return res.status(409).json({ message: tr(req, { en: "Someone is already attending this table.", zh: "已有人在处理此桌。", id: "Sudah ada yang melayani meja ini." }) });
    await logAdmin(req, { targetType: "service_call", action: "assign", entityType: "venue", description: `Table ${outcome.call!.table} service call ${person ? `given to ${person.name}` : "opened to all staff"}` });
    alertServiceCall(outcome.call!).catch((error) => console.error("[service call] assign push", error));
    res.json({ ok: true });
  }));
  app.post("/api/reborn/venue/service-calls/:id/done", requireStaff(async (req, res) => {
    await changeServiceCalls((calls) => ({ calls: calls.filter((call) => call.id !== req.params.id), result: null }));
    res.json({ ok: true });
  }));
  // ── Open orders: anyone who scanned a table QR can order with no account and no sign-in ──
  // The order lands on the table's bill like any app order but waits for the counter to accept it (an anonymous order is never auto-accepted). The phone keeps a signed
  // token per order: signing up or logging in afterwards moves that order to the account (`claim`), and its points go there too (paid later = at payment, already paid = at once).
  const OPEN_ORDER_USER = "open-order";
  const orderClaimToken = async (orderNo: string) => (await import("crypto")).createHmac("sha256", await tableQrSecret()).update(`order:${orderNo}`).digest("base64url").slice(0, 24);
  const openTableOk = async (req: Request) => {
    const table = String(req.query.table ?? req.body?.table ?? "").trim().slice(0, MAX_TABLE_LABEL_LENGTH);
    const k = String(req.query.k ?? req.body?.k ?? "");
    return table && k === await tableSig(table) ? table : "";
  };
  app.get("/api/open/menu", async (req, res) => {
    const table = await openTableOk(req);
    if (!table) return res.status(400).json({ message: tr(req, { en: "This table QR isn't valid. Ask staff for help.", zh: "此桌位二维码无效，请联系员工。", id: "QR meja ini tidak valid. Minta bantuan staf." }) });
    res.set("Cache-Control", "no-store").json({ table, products: await shopMenu(req) });
  });
  app.post("/api/open/order", async (req, res) => {
    try {
      const table = await openTableOk(req);
      if (!table) return res.status(400).json({ message: tr(req, { en: "This table QR isn't valid. Ask staff for help.", zh: "此桌位二维码无效，请联系员工。", id: "QR meja ini tidak valid. Minta bantuan staf." }) });
      const cid = await rebornCompanyId(req);
      let [order] = await db.select().from(posTickets).where(and(eq(posTickets.companyId, cid), eq(posTickets.status, "open"), eq(posTickets.onAccount, false), eq(posTickets.tableNumber, table))).limit(1);
      const { clean, error } = await resolveItems(Array.isArray(req.body?.items) ? req.body.items : [], reqLang(req), false, await unitsOnBill(order?.id));
      if (error) return res.status(400).json({ message: error });
      if (!clean!.length) return res.status(400).json({ message: tr(req, { en: "Your order is empty", zh: "你的订单是空的", id: "Pesananmu kosong" }) });
      if (!order) {
        [order] = await db.insert(posTickets).values({ companyId: cid, orderNo: "A" + Date.now().toString(36).toUpperCase(), source: "app", status: "open", ...(await ticketRates()), memberName: "Guest", tableNumber: table, orderMode: req.body?.orderMode === "take_away" ? "take_away" : "dine_in", subtotal: "0", total: "0" }).returning();
      }
      await appendItems(order.id, order.orderNo, clean!, OPEN_ORDER_USER, "pending", "app");
      emitLiveUpdate("/api/reborn/pos/orders", { action: "NEW_ORDER", resource: String(order.id) });
      const itemCount = clean!.length;
      notifyStaffI18n("new_order", (lang) => ({
        title: pick(lang, { en: "New order {no}", zh: "新订单 {no}", id: "Pesanan baru {no}" }, { no: order.orderNo }),
        body: pick(lang, { en: "Guest · Table {t} · {n} item(s)", zh: "访客 · {t} 号桌 · {n} 件商品", id: "Tamu · Meja {t} · {n} item" }, { t: table, n: itemCount }),
      }), { path: "/reborn-pos", ticketId: order.id }).catch((e) => console.warn("new_order open push failed", e));
      pushAdminsI18n((lang) => ({ title: pick(lang, { en: "🛎️ New order", zh: "🛎️ 新订单", id: "🛎️ Pesanan baru" }), body: pick(lang, { en: "Table {t} · Guest — needs Accept/Reject", zh: "{t} 号桌 · 访客 — 需要接单/拒单", id: "Meja {t} · Tamu — perlu Terima/Tolak" }, { t: table }) })).catch(() => {});
      res.json({ message: tr(req, { en: "Order sent — waiting for the counter to accept.", zh: "订单已发送——等待柜台接单。", id: "Pesanan terkirim — menunggu kasir menerima." }), orderNo: order.orderNo, token: await orderClaimToken(order.orderNo), total: Number(order.total) });
    } catch (e) { console.error("open order", e); res.status(500).json({ message: tr(req, { en: "Could not send the order. Please try again.", zh: "无法发送订单，请重试。", id: "Pesanan gagal dikirim. Coba lagi." }) }); }
  });
  // After sign-up or log-in: the orders this phone made without an account become the member's; their points follow.
  app.post("/api/reborn/orders/claim", requireAuth, async (req, res) => {
    try {
      const me = getUserId(req)!;
      const [owner] = await db.select().from(users).where(eq(users.id, me)).limit(1);
      if (!owner) return res.status(400).json({ message: tr(req, { en: "Nothing to move.", zh: "没有可转移的内容。", id: "Tidak ada yang dipindahkan." }) });
      const name = [owner.firstName, owner.lastName].filter(Boolean).join(" ") || owner.username || null;
      const cid = await rebornCompanyId(req);
      const perPoint = await pointsSpendRp();
      let bills = 0, points = 0;
      for (const asked of (Array.isArray(req.body?.orders) ? req.body.orders : []).slice(0, 20)) {
        const orderNo = String(asked?.orderNo || "");
        if (!orderNo || String(asked?.token || "") !== await orderClaimToken(orderNo)) continue;
        const [ticket] = await db.select().from(posTickets).where(and(eq(posTickets.companyId, cid), eq(posTickets.orderNo, orderNo))).limit(1);
        if (!ticket || ticket.memberId) continue; // already someone's: never taken over
        await db.update(posTickets).set({ memberId: me, memberCode: owner.referralCode || null, memberName: name }).where(and(eq(posTickets.id, ticket.id), isNull(posTickets.memberId)));
        bills += 1;
        const earned = ticket.status === "paid" && !Number(ticket.pointsEarned) ? Math.floor(Number(ticket.total) / perPoint) : 0; // paid before the claim: the points are given now; an open bill earns them when it is paid
        if (earned > 0) {
          await db.update(users).set({ loyaltyPoints: sql`${users.loyaltyPoints} + ${earned}`, lifetimePoints: sql`${users.lifetimePoints} + ${earned}`, updatedAt: new Date() }).where(eq(users.id, me));
          await db.update(posTickets).set({ pointsEarned: earned }).where(eq(posTickets.id, ticket.id));
          points += earned;
        }
      }
      res.json({ bills, points, message: bills ? tr(req, { en: "Your orders are now on your account.", zh: "你的订单已转入你的账户。", id: "Pesananmu sekarang ada di akunmu." }) : "" });
    } catch (e) { console.error("order claim", e); res.status(500).json({ message: tr(req, { en: "Could not move your orders.", zh: "无法转移你的订单。", id: "Tidak bisa memindahkan pesananmu." }) }); }
  });
  app.post("/api/reborn/venue/checkin", requireAuth, async (req, res) => {
    const userId = getUserId(req)!;
    // Table QR (fixed, printed on each table): checks in and seats you at that table.
    const table = String(req.body?.table || "").trim();
    if (table) {
      if (String(req.body?.k || "") !== await tableSig(table)) return res.status(400).json({ message: tr(req, { en: "This table QR isn't valid. Ask staff for help.", zh: "此桌位二维码无效，请联系员工。", id: "QR meja ini tidak valid. Minta bantuan staf." }) });
      const row = await venueCheckIn(userId, table);
      await markArrivedFromScan(userId, table).catch((e) => console.warn("arrived from scan", e));
      return res.json({ message: tr(req, { en: "Checked in at table {t}. You now appear in Kings of Singers.", zh: "已在 {t} 号桌签到！你已出现在歌王之王中。", id: "Berhasil check-in di meja {t}. Kamu sekarang tampil di Raja Penyanyi." }, { t: table }), checkin: row, table });
    }
    const session = await ensureVenueSession();
    if (String(req.body?.code || "").trim().toUpperCase() !== session.code) return res.status(400).json({ message: tr(req, { en: "This venue QR has expired. Scan today's QR.", zh: "此场地二维码已过期，请扫描今天的二维码。", id: "QR tempat ini sudah kedaluwarsa. Pindai QR hari ini." }) });
    const row = await venueCheckIn(userId, null);
    res.json({ message: tr(req, { en: "Checked in. You now appear in Kings of Singers.", zh: "签到成功！你已出现在歌王之王中。", id: "Berhasil check-in. Kamu sekarang tampil di Raja Penyanyi." }), checkin: row, table: row?.tableLabel || null });
  });
  // Admin: the fixed QR for every table (print once, stick on the table).
  // Add more table QR codes by number: "21-30", or "A1, A2, A3".
  app.post("/api/reborn/admin/venue/tables", requireManager(async (req, res) => {
    const wanted = tableLabelsFrom(req.body?.labels);
    if (!wanted.length) return res.status(400).json({ message: tr(req, { en: "Enter table numbers, for example 21-30 or A1, A2.", zh: "请输入桌号，例如 21-30 或 A1, A2。", id: "Isi nomor meja, contoh 21-30 atau A1, A2." }) });
    const existing = new Set((await venueTables()).map((t) => t.label));
    const extras = await extraTables();
    const added = wanted.filter((label, i) => !existing.has(label) && wanted.indexOf(label) === i);
    if (extras.length + added.length > MAX_EXTRA_TABLES) return res.status(400).json({ message: tr(req, { en: "That is too many tables.", zh: "桌位数量过多。", id: "Terlalu banyak meja." }) });
    await saveExtraTables([...extras, ...added]);
    await logAdmin(req, { targetType: "venue", action: "add_tables", entityType: "venue", description: `Added table QR codes: ${added.join(", ") || "none new"}` });
    res.json({ added, skipped: wanted.length - added.length });
  }));
  // Remove a table added here (tables from the booking areas are managed in Settings).
  app.delete("/api/reborn/admin/venue/tables/:label", requireManager(async (req, res) => {
    const label = String(req.params.label);
    const extras = await extraTables();
    if (!extras.includes(label)) return res.status(404).json({ message: tr(req, { en: "Only tables added here can be removed.", zh: "只能删除在此添加的桌位。", id: "Hanya meja yang ditambahkan di sini yang bisa dihapus." }) });
    await saveExtraTables(extras.filter((x) => x !== label));
    await logAdmin(req, { targetType: "venue", action: "remove_table", entityType: "venue", description: `Removed table QR ${label}` });
    res.json({ ok: true });
  }));
  app.get("/api/reborn/admin/venue/tables/:label/qr.png", requireManager(async (req, res) => {
    const table = (await venueTables()).find((x) => x.label === String(req.params.label));
    if (!table) return res.status(404).json({ message: tr(req, { en: "Table not found.", zh: "找不到该桌位。", id: "Meja tidak ditemukan." }) });
    const link = `${publicBase(req)}/kos?table=${encodeURIComponent(table.label)}&k=${await tableSig(table.label)}`;
    const png = await tableQrPng(link, tr(req, { en: "Table {t}", zh: "{t} 号桌", id: "Meja {t}" }, { t: table.label }));
    res.attachment(`Table-${table.label.replace(/[^\p{L}\p{N}_-]+/gu, "-")}.png`).type("png").send(png);
  }));
  app.get("/api/reborn/admin/venue/tables", requireManager(async (req, res) => {
    const host = `${req.protocol}://${req.get("host")}`;
    const session = await ensureVenueSession();
    const seated = await db.select({ table: venueCheckins.tableLabel, n: sql<number>`count(*)::int` }).from(venueCheckins)
      .where(and(eq(venueCheckins.venueDay, session.day), eq(venueCheckins.sessionCode, session.code), sql`${venueCheckins.checkedOutAt} IS NULL`, isNotNull(venueCheckins.tableLabel))).groupBy(venueCheckins.tableLabel);
    const count = new Map(seated.map((x) => [x.table, Number(x.n) || 0]));
    const out = [];
    for (const t of await venueTables()) {
      const link = `${host}/kos?table=${encodeURIComponent(t.label)}&k=${await tableSig(t.label)}`;
      const svg = await QRCode.toString(link, { type: "svg", width: 360, margin: 1, color: { dark: "#120b20", light: "#ffffff" } });
      out.push({ ...t, link, svg, checkedIn: count.get(t.label) || 0 });
    }
    res.json(out);
  }));
  app.get("/api/reborn/admin/venue/session", requireAdmin(async (req, res) => {
    const session = await ensureVenueSession();
    const [count] = await db.select({ count: sql<number>`count(*)` }).from(venueCheckins).where(and(eq(venueCheckins.venueDay, session.day), eq(venueCheckins.sessionCode, session.code), sql`${venueCheckins.checkedOutAt} IS NULL`));
    const host = `${req.protocol}://${req.get("host")}`;
    res.json({ ...session, count: Number(count?.count) || 0, link: `${host}/kos?venue=${encodeURIComponent(session.code)}` });
  }));
  app.get("/api/reborn/admin/venue/qr", requireAdmin(async (req, res) => {
    const session = await ensureVenueSession();
    const host = `${req.protocol}://${req.get("host")}`;
    const svg = await QRCode.toString(`${host}/kos?venue=${encodeURIComponent(session.code)}`, { type: "svg", width: 720, margin: 2, color: { dark: "#120b20", light: "#ffffff" } });
    res.type("image/svg+xml").send(svg);
  }));
  app.post("/api/reborn/admin/venue/close", requireManager(async (req, res) => {
    const current = await ensureVenueSession();
    const report = await buildDailyClosingReport(current.day);
    const reportNote = JSON.stringify(report);
    const [saved] = await db.select().from(ledgerEntries).where(and(eq(ledgerEntries.refType, "pos_closing"), eq(ledgerEntries.refId, current.day))).limit(1);
    if (saved) await db.update(ledgerEntries).set({ note: reportNote, userId: getUserId(req)! }).where(eq(ledgerEntries.id, saved.id));
    else await db.insert(ledgerEntries).values({ kind: "income", category: "daily_closing", amount: "0", note: reportNote, refType: "pos_closing", refId: current.day, userId: getUserId(req)! });
    await db.update(venueCheckins).set({ checkedOutAt: new Date() }).where(and(eq(venueCheckins.venueDay, current.day), eq(venueCheckins.sessionCode, current.code), sql`${venueCheckins.checkedOutAt} IS NULL`));
    // Day closed: the song on now counts as sung, waiting songs are cleared.
    await db.update(songRequests).set({ status: "confirmed" }).where(eq(songRequests.status, "playing"));
    await db.update(songRequests).set({ status: "cancelled", adminNote: "Day closed" }).where(eq(songRequests.status, "pending"));
    await setSongQueuePaused(false); // a new night starts unpaused
    emitLiveUpdate("/api/reborn/song-queue", { action: "DAY_CLOSED" });
    const next = await ensureVenueSession(true);
    emitLiveUpdate("kos", { type: "venue_closed" });
    await logAdmin(req, { targetType: "pos_closing", targetId: current.day, action: "close_pos_day", entityType: "accounting", description: `Closed POS day ${current.day}: RP ${report.totals.revenue.toLocaleString()} revenue, RP ${report.totals.profit.toLocaleString()} profit` });
    res.json({ message: tr(req, { en: "POS day closed. The daily report was saved in Accounting, guests were cleared and a new QR is ready.", zh: "POS 营业日已结束。日报已保存到会计，顾客已清空，新的二维码已生成。", id: "Hari POS ditutup. Laporan harian disimpan di Akuntansi, tamu sudah dikosongkan, dan QR baru sudah siap." }), report, ...next });
  }));

  app.get("/api/reborn/history", requireAuth, async (req, res) => {
    const userId = getUserId(req)!;
    const cid = await rebornCompanyId(req);
    const [wallet, topups, tickets, prizes, gifts] = await Promise.all([
      // wallet + top-ups are the user's overall money wallet (user-level, global)
      db.select().from(memberWalletTransactions).where(eq(memberWalletTransactions.userId, userId)).orderBy(desc(memberWalletTransactions.createdAt)).limit(300),
      db.select().from(topUpRequests).where(eq(topUpRequests.userId, userId)).orderBy(desc(topUpRequests.createdAt)).limit(100),
      // tickets / prizes / gifts are this-business activity → scoped to the company
      db.select().from(posTickets).where(and(eq(posTickets.companyId, cid), eq(posTickets.memberId, userId))).orderBy(desc(posTickets.createdAt)).limit(100),
      db.select().from(spinResults).where(and(eq(spinResults.companyId, cid), eq(spinResults.userId, userId))).orderBy(desc(spinResults.createdAt)).limit(100),
      db.select().from(kosGifts).where(and(eq(kosGifts.companyId, cid), or(eq(kosGifts.fromUserId, userId), eq(kosGifts.toUserId, userId)))).orderBy(desc(kosGifts.createdAt)).limit(200),
    ]);
    const ticketIds = tickets.map((ticket) => ticket.id);
    const items = ticketIds.length ? await db.select().from(posTicketItems).where(inArray(posTicketItems.orderId, ticketIds)) : [];
    res.json({ wallet, topups, tickets: tickets.map((ticket) => ({ ...ticket, items: items.filter((item) => item.orderId === ticket.id) })), prizes, gifts: gifts.map((gift) => ({ ...gift, direction: gift.toUserId === userId ? "received" : "sent" })) });
  });

  // ── Chat: friend requests + member-to-member messaging ───────────────────
  app.post("/api/reborn/chat/request", requireAuth, async (req, res) => {
    try {
      const me = getUserId(req)!;
      const toUserId = String(req.body?.toUserId || "");
      if (!toUserId || toUserId === me) return res.status(400).json({ message: tr(req, { en: "Pick a member to add", zh: "请选择要添加的会员", id: "Pilih member yang ingin ditambahkan" }) });
      const existing = await db.select().from(friendships).where(or(
        and(eq(friendships.requesterId, me), eq(friendships.addresseeId, toUserId)),
        and(eq(friendships.requesterId, toUserId), eq(friendships.addresseeId, me)),
      ));
      if (existing.length) return res.json({ message: existing[0].status === "accepted" ? tr(req, { en: "You're already friends", zh: "你们已经是好友了", id: "Kalian sudah berteman" }) : tr(req, { en: "Request already pending", zh: "好友请求正在等待回应", id: "Permintaan masih menunggu" }) });
      await db.insert(friendships).values({ requesterId: me, addresseeId: toUserId, status: "pending" });
      const sender = await storage.getUser(me);
      await notifyUserI18n(toUserId, "friend_request", (lang) => ({ title: pick(lang, { en: "New friend request", zh: "新的好友请求", id: "Permintaan pertemanan baru" }), body: pick(lang, { en: "{name} wants to connect", zh: "{name} 想加你为好友", id: "{name} ingin berteman denganmu" }, { name: sender?.firstName || sender?.username || pick(lang, { en: "A member", zh: "一位会员", id: "Seorang member" }) }) }), { path: "/chat" });
      res.json({ message: tr(req, { en: "Friend request sent!", zh: "好友请求已发送！", id: "Permintaan pertemanan terkirim!" }) });
    } catch (e) { console.error("chat req", e); res.status(500).json({ message: tr(req, { en: "Request failed", zh: "请求失败", id: "Permintaan gagal" }) }); }
  });

  app.post("/api/reborn/chat/respond", requireAuth, async (req, res) => {
    try {
      const me = getUserId(req)!;
      const id = Number(req.body?.id);
      const accept = req.body?.accept !== false;
      const [f] = await db.select().from(friendships).where(eq(friendships.id, id));
      if (!f || f.addresseeId !== me) return res.status(404).json({ message: tr(req, { en: "Request not found", zh: "找不到该请求", id: "Permintaan tidak ditemukan" }) });
      if (accept) await db.update(friendships).set({ status: "accepted", updatedAt: new Date() }).where(eq(friendships.id, id));
      else await db.delete(friendships).where(eq(friendships.id, id));
      res.json({ message: accept ? tr(req, { en: "You're now friends!", zh: "你们现在是好友了！", id: "Kalian sekarang berteman!" }) : tr(req, { en: "Request declined", zh: "已拒绝请求", id: "Permintaan ditolak" }) });
    } catch (e) { console.error("chat respond", e); res.status(500).json({ message: tr(req, { en: "Failed", zh: "操作失败", id: "Gagal" }) }); }
  });

  app.get("/api/reborn/chat/friends", requireAuth, async (req, res) => {
    try {
      const me = getUserId(req)!;
      const all = await db.select().from(friendships).where(or(eq(friendships.requesterId, me), eq(friendships.addresseeId, me)));
      const otherIds = Array.from(new Set(all.map((f) => (f.requesterId === me ? f.addresseeId : f.requesterId))));
      const userRows = otherIds.length ? await db.select({ id: users.id, firstName: users.firstName, username: users.username, photo: users.profileImageUrl }).from(users).where(sql`${users.id} in (${sql.join(otherIds.map((i) => sql`${i}`), sql`, `)})`) : [];
      const umap = Object.fromEntries(userRows.map((u) => [u.id, { ...u, username: u.username?.includes("@") ? null : u.username }]));
      const messages = otherIds.length ? (await db.select(CHAT_COLS).from(chatMessages).where(or(and(eq(chatMessages.senderId, me), inArray(chatMessages.receiverId, otherIds)), and(eq(chatMessages.receiverId, me), inArray(chatMessages.senderId, otherIds)))).orderBy(desc(chatMessages.createdAt))).filter((m) => !hiddenFrom(m, me)).map(chatView) : [];
      const latest = new Map<string, any>();
      const unread = new Map<string, number>();
      for (const message of messages) {
        const oid = message.senderId === me ? message.receiverId : message.senderId; if (!latest.has(oid)) latest.set(oid, message);
        if (message.receiverId === me && !message.isRead) unread.set(oid, (unread.get(oid) || 0) + 1);
      }
      const friends = all.filter((f) => f.status === "accepted").map((f) => { const oid = f.requesterId === me ? f.addresseeId : f.requesterId; return { friendshipId: f.id, user: umap[oid] || { id: oid }, lastMessage: latest.get(oid) || null, unread: unread.get(oid) || 0 }; }).sort((a, b) => new Date(b.lastMessage?.createdAt || 0).getTime() - new Date(a.lastMessage?.createdAt || 0).getTime());
      const incoming = all.filter((f) => f.status === "pending" && f.addresseeId === me).map((f) => ({ friendshipId: f.id, user: umap[f.requesterId] || { id: f.requesterId } }));
      const outgoing = all.filter((f) => f.status === "pending" && f.requesterId === me).map((f) => ({ friendshipId: f.id, user: umap[f.addresseeId] || { id: f.addresseeId } }));
      res.json({ friends, incoming, outgoing });
    } catch (e) { console.error("chat friends", e); res.status(500).json({ message: tr(req, { en: "Failed", zh: "操作失败", id: "Gagal" }) }); }
  });

  // Counts for the badges on the bottom menu: unread chats (+ friend requests),
  // gifts not yet opened on KOS, and things the member's pets need right now.
  app.get("/api/reborn/badges", requireAuth, async (req, res) => {
    try {
      const me = getUserId(req)!;
      const friendRows = await db.select().from(friendships).where(and(eq(friendships.status, "accepted"), or(eq(friendships.requesterId, me), eq(friendships.addresseeId, me))));
      const friendIds = friendRows.map((f) => (f.requesterId === me ? f.addresseeId : f.requesterId));
      const [{ n: msgs }] = friendIds.length
        ? await db.select({ n: sql<number>`count(*)::int` }).from(chatMessages).where(and(eq(chatMessages.receiverId, me), eq(chatMessages.isRead, false), inArray(chatMessages.senderId, friendIds)))
        : [{ n: 0 }];
      const [{ n: requests }] = await db.select({ n: sql<number>`count(*)::int` }).from(friendships).where(and(eq(friendships.addresseeId, me), eq(friendships.status, "pending")));
      const [{ n: gifts }] = await db.select({ n: sql<number>`count(*)::int` }).from(kosGifts).where(and(eq(kosGifts.companyId, await rebornCompanyId(req)), eq(kosGifts.toUserId, me), eq(kosGifts.seen, false)));
      let pet = 0;
      for (const p of await db.select().from(pets).where(and(eq(pets.userId, me), eq(pets.isActive, true)))) {
        const v: any = petView(await refreshPet(p));
        if (v.isEgg || v.lifeStatus === "dead") continue;
        if (v.lifeStatus === "sick") { pet++; continue; }
        const low = (k: string, at: number) => Number(v[k] ?? 100) < at;
        pet += [low("hunger", 40), low("happiness", 40), low("cleanliness", 40), !v.isSleeping && low("energy", 20)].filter(Boolean).length;
      }
      res.json({ chat: Number(msgs) + Number(requests), kos: Number(gifts), pet });
    } catch (e) { console.error("badges", e); res.json({ chat: 0, kos: 0, pet: 0 }); }
  });

  // Chat messages without the photo bytes; photos load separately from /chat/image/:id.
  const CHAT_COLS = { id: chatMessages.id, senderId: chatMessages.senderId, receiverId: chatMessages.receiverId, content: chatMessages.content, isRead: chatMessages.isRead, createdAt: chatMessages.createdAt, hiddenFor: chatMessages.hiddenFor, hasImage: sql<boolean>`${chatMessages.imageData} is not null` };
  const hiddenFrom = (m: { hiddenFor: string[] | null }, me: string) => Array.isArray(m.hiddenFor) && m.hiddenFor.includes(me);
  const chatView = ({ hiddenFor, ...m }: any) => ({ ...m, imageUrl: m.hasImage ? `/api/reborn/chat/image/${m.id}` : null });
  const MAX_CHAT_IMAGE = 3_000_000; // ~2 MB photo as a data URL (the app shrinks photos before sending)

  async function areFriends(a: string, b: string) {
    const rows = await db.select().from(friendships).where(and(eq(friendships.status, "accepted"), or(
      and(eq(friendships.requesterId, a), eq(friendships.addresseeId, b)),
      and(eq(friendships.requesterId, b), eq(friendships.addresseeId, a)),
    )));
    return rows.length > 0;
  }

  app.get("/api/reborn/chat/messages/:otherId", requireAuth, async (req, res) => {
    try {
      const me = getUserId(req)!;
      const other = req.params.otherId;
      if (!(await areFriends(me, other))) return res.status(403).json({ message: tr(req, { en: "You're not friends yet", zh: "你们还不是好友", id: "Kalian belum berteman" }) });
      const msgs = (await db.select(CHAT_COLS).from(chatMessages).where(or(
        and(eq(chatMessages.senderId, me), eq(chatMessages.receiverId, other)),
        and(eq(chatMessages.senderId, other), eq(chatMessages.receiverId, me)),
      )).orderBy(desc(chatMessages.createdAt)).limit(300)).filter((m) => !hiddenFrom(m, me)).reverse().map(chatView);
      await db.update(chatMessages).set({ isRead: true }).where(and(eq(chatMessages.senderId, other), eq(chatMessages.receiverId, me), eq(chatMessages.isRead, false)));
      res.json(msgs);
    } catch (e) { console.error("chat msgs", e); res.status(500).json({ message: tr(req, { en: "Failed", zh: "操作失败", id: "Gagal" }) }); }
  });

  app.post("/api/reborn/chat/send", requireAuth, async (req, res) => {
    try {
      const me = getUserId(req)!;
      const toUserId = String(req.body?.toUserId || "");
      const content = String(req.body?.content || "").trim().slice(0, 4000);
      const image = typeof req.body?.image === "string" ? req.body.image : "";
      if (image && (!/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(image) || image.length > MAX_CHAT_IMAGE))
        return res.status(400).json({ message: tr(req, { en: "That photo can't be sent — try a smaller one.", zh: "无法发送该图片，请换一张较小的图片。", id: "Foto itu tidak bisa dikirim — coba yang lebih kecil." }) });
      if (!content && !image) return res.status(400).json({ message: tr(req, { en: "Empty message", zh: "消息不能为空", id: "Pesan kosong" }) });
      if (!(await areFriends(me, toUserId))) return res.status(403).json({ message: tr(req, { en: "You're not friends yet", zh: "你们还不是好友", id: "Kalian belum berteman" }) });
      await db.insert(chatMessages).values({ senderId: me, receiverId: toUserId, content, imageData: image || null });
      const sender = await storage.getUser(me);
      await notifyUserI18n(toUserId, "chat_message", (lang) => ({ title: sender?.firstName || sender?.username || pick(lang, { en: "New message", zh: "新消息", id: "Pesan baru" }), body: content ? content.slice(0, 140) : pick(lang, { en: "📷 Photo", zh: "📷 图片", id: "📷 Foto" }) }), { path: "/chat", fromUserId: me });
      res.json({ message: tr(req, { en: "sent", zh: "已发送", id: "Terkirim" }) });
    } catch (e) { console.error("chat send", e); res.status(500).json({ message: tr(req, { en: "Send failed", zh: "发送失败", id: "Gagal mengirim" }) }); }
  });

  // A chat photo (only the two people in the conversation can open it).
  app.get("/api/reborn/chat/image/:id", requireAuth, async (req, res) => {
    const me = getUserId(req)!;
    const [m] = await db.select().from(chatMessages).where(eq(chatMessages.id, Number(req.params.id)));
    const ok = m && (m.senderId === me || m.receiverId === me) && !hiddenFrom(m, me);
    const d = ok && m.imageData && /^data:([^;]+);base64,(.+)$/.exec(m.imageData);
    if (!d) return res.status(404).end();
    res.set("Content-Type", d[1]).set("Cache-Control", "private, max-age=31536000, immutable").send(Buffer.from(d[2], "base64"));
  });

  // Delete one message. Your own message is removed for both of you; a message
  // you received is removed only from your side.
  app.delete("/api/reborn/chat/messages/:id", requireAuth, async (req, res) => {
    try {
      const me = getUserId(req)!;
      const [m] = await db.select({ id: chatMessages.id, senderId: chatMessages.senderId, receiverId: chatMessages.receiverId, hiddenFor: chatMessages.hiddenFor }).from(chatMessages).where(eq(chatMessages.id, Number(req.params.id)));
      if (!m || (m.senderId !== me && m.receiverId !== me)) return res.status(404).json({ message: tr(req, { en: "Message not found", zh: "找不到该消息", id: "Pesan tidak ditemukan" }) });
      if (m.senderId === me) await db.delete(chatMessages).where(eq(chatMessages.id, m.id));
      else await db.update(chatMessages).set({ hiddenFor: Array.from(new Set([...(m.hiddenFor || []), me])) }).where(eq(chatMessages.id, m.id));
      res.json({ message: tr(req, { en: "Message deleted", zh: "消息已删除", id: "Pesan dihapus" }) });
    } catch (e) { console.error("chat delete", e); res.status(500).json({ message: tr(req, { en: "Failed", zh: "操作失败", id: "Gagal" }) }); }
  });

  // Clear a whole conversation from your side (the friend still sees their copy).
  app.delete("/api/reborn/chat/conversation/:otherId", requireAuth, async (req, res) => {
    try {
      const me = getUserId(req)!, other = String(req.params.otherId);
      await db.execute(sql`UPDATE chat_messages SET hidden_for = hidden_for || ${JSON.stringify([me])}::jsonb, is_read = CASE WHEN receiver_id = ${me} THEN true ELSE is_read END
        WHERE ((sender_id = ${me} AND receiver_id = ${other}) OR (sender_id = ${other} AND receiver_id = ${me})) AND NOT (hidden_for ? ${me})`);
      res.json({ message: tr(req, { en: "Chat cleared", zh: "聊天记录已清空", id: "Obrolan dihapus" }) });
    } catch (e) { console.error("chat clear", e); res.status(500).json({ message: tr(req, { en: "Failed", zh: "操作失败", id: "Gagal" }) }); }
  });

  // ── Song requests + Top 500 library ──────────────────────────────────────
  app.get("/api/reborn/songs", async (req, res) => {
    try {
      await seedSongsIfEmpty();
      const rows = await db.select().from(songs).orderBy(desc(songs.isHit), desc(songs.requestCount), songs.title); // the whole library
      // With the karaoke box connected, members only see songs the box has (linked by the bridge); admin screens ask for everything with ?all=1.
      const linked = rows.filter((x) => x.karaokeCode);
      const onlyBox = !req.query.all && isBoxOnline(String(await rebornCompanyId(req))) && linked.length > 0;
      res.json(onlyBox ? linked : rows);
    } catch (e) { console.error("songs", e); res.status(500).json({ message: tr(req, { en: "Failed to load songs", zh: "歌曲加载失败", id: "Gagal memuat lagu" }) }); }
  });

  app.get("/api/reborn/songs/search", requireAuth, async (req, res) => {
    try {
      const query = String(req.query.q || "").trim();
      const companyKey = String(await rebornCompanyId(req));
      // The member chose YouTube: only YouTube karaoke videos, whether or not the song system is connected.
      if (req.query.source === "youtube") {
        const youtubeOn = isYoutubeConfigured();
        const fromYoutube = query ? await searchYoutubeKaraoke(query) : [];
        return res.json({ songs: fromYoutube, spotifyConnected: false, freeCatalogConnected: false, youtubeOn });
      }
      // With the song system connected only its own songs are shown, so the library, Spotify, MusicBrainz and iTunes are not asked at all: they could take up to 28 s one after another and the answer was thrown away.
      if (query && isBoxOnline(companyKey)) {
        // The Song system tab shows the system's songs only (YouTube has its own tab). No answer from the box = "slow, try again", never YouTube songs in its place.
        const found = await searchKaraokeBox(companyKey, query);
        const onBox = (found || []).map((x) => ({ source: "karaoke", title: x.title, titlePinyin: "", artist: x.artist, artistPinyin: "", karaokeCode: x.code, photo: x.photo }));
        // The version members ask for most goes first (our library counts the requests).
        const titles = Array.from(new Set(onBox.map((x) => titleKey(x.title))));
        const counted = titles.length ? await db.select({ title: songs.title, artist: songs.artist, karaokeCode: songs.karaokeCode, requestCount: songs.requestCount }).from(songs)
          .where(inArray(sql`lower(trim(regexp_replace(${songs.title}, '[(（].*$', '')))`, titles)) : [];
        const ordered = popularFirst(onBox, counted, (row) => ({ source: "karaoke", title: row.title || "", titlePinyin: "", artist: row.artist || "", artistPinyin: "", karaokeCode: row.karaokeCode || "", photo: "" }));
        return res.json({ songs: ordered, spotifyConnected: false, freeCatalogConnected: false, boxConnected: true, ...(found ? {} : { slow: true }) });
      }
      await seedSongsIfEmpty();
      const [catalog, box] = await Promise.all([searchSongCatalog(req.query.q, 10, 100), query ? searchKaraokeBox(String(await rebornCompanyId(req)), query) : Promise.resolve(null)]);
      // The song system is connected but did not answer in time: show nothing from the library (those songs cannot be played) and let the member try again.
      if (!box && isBoxOnline(String(await rebornCompanyId(req)))) return res.json({ ...catalog, songs: [], boxConnected: true, slow: true });
      if (!box) return res.json({ ...catalog, boxConnected: false });
      const fromBox = box.map((x) => ({ source: "karaoke", title: x.title, titlePinyin: "", artist: x.artist, artistPinyin: "", karaokeCode: x.code, photo: x.photo }));
      res.json({ ...catalog, songs: fromBox, boxConnected: true }); // only what the box can play
    } catch (e) {
      console.error("song search", e);
      res.status(500).json({ message: tr(req, { en: "Song search failed", zh: "歌曲搜索失败", id: "Pencarian lagu gagal" }) });
    }
  });

  app.post("/api/reborn/songs/request", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      if (!(await songSwitches()).tablesOn) return res.status(400).json({ message: tr(req, { en: "Table song requests are switched off right now. You can still sing songs from the song system on the box.", zh: "点歌暂时关闭。你仍然可以在包厢的点歌系统上点歌。", id: "Permintaan lagu dari meja sedang dimatikan. Kamu tetap bisa memilih lagu di sistem lagu di box." }) });
      if (await songNeedsTableScan(userId)) return res.status(400).json({ needTable: true, message: tr(req, { en: "Song requests go by table. Scan the QR code on your table first (KOS → camera), then request your song.", zh: "点歌按桌排队。请先扫描桌上的二维码（歌王之王 → 相机），再点歌。", id: "Permintaan lagu berdasarkan meja. Pindai dulu QR di mejamu (KOS → kamera), lalu minta lagumu." }) });
      let { songId, title, titlePinyin, artist, artistPinyin, spotifyUrl, artistPhoto, performanceMode } = req.body || {};
      const boxCode = String(req.body?.karaokeCode || "").trim().slice(0, 40); // the song's number in the karaoke box (picked from the box's own search)
      // With the box connected a song must be one the box has: picked from its search (karaokeCode) or a library song the bridge linked to a box number.
      if (isBoxOnline(String(await rebornCompanyId(req)))) {
        const known = songId ? (await db.select({ code: songs.karaokeCode }).from(songs).where(eq(songs.id, Number(songId))).limit(1))[0]?.code : null;
        if (!boxCode && !known) return res.status(400).json({ message: tr(req, { en: "This song is not in our karaoke system. Search and pick a song with the 🎤 sign.", zh: "这首歌不在我们的点歌系统里。请搜索并选择带 🎤 的歌曲。", id: "Lagu ini tidak ada di sistem karaoke kami. Cari dan pilih lagu dengan tanda 🎤." }) });
      }
      const songSettings = await getSettings();
      performanceMode = songSettings.songRequestModeEnabled && performanceMode === "singer" ? "singer" : "self";
      let song: any = null;
      if (songId) {
        [song] = await db.select().from(songs).where(eq(songs.id, Number(songId)));
        if (!song) return res.status(404).json({ message: tr(req, { en: "Song not found", zh: "找不到该歌曲", id: "Lagu tidak ditemukan" }) });
        await db.update(songs).set({ requestCount: (song.requestCount || 0) + 1 }).where(eq(songs.id, song.id));
        title = song.title; artist = song.artist;
      } else {
        title = String(title || "").trim();
        if (boxCode) {
          [song] = await db.select().from(songs).where(eq(songs.karaokeCode, boxCode)).limit(1);
          if (song) { await db.update(songs).set({ requestCount: (song.requestCount || 0) + 1 }).where(eq(songs.id, song.id)); songId = song.id; title = song.title; artist = song.artist; }
        }
        if (!song) {
        if (!title && titlePinyin) title = String(titlePinyin).trim();
        if (!title) return res.status(400).json({ message: tr(req, { en: "Enter the song name", zh: "请输入歌名", id: "Masukkan judul lagu" }) });
        // Don't duplicate: reuse only the same title + singer. Different covers remain selectable.
        const cleanArtist = String(artist || "").trim();
        const tp = String(titlePinyin || "").trim() || textPinyin(title);
        const ap = String(artistPinyin || "").trim() || textPinyin(cleanArtist);
        const existing = await db.select().from(songs).where(
          and(
            or(ilike(songs.title, title), tp ? ilike(songs.titlePinyin, tp) : ilike(songs.title, title)),
            cleanArtist ? ilike(songs.artist, cleanArtist) : ilike(songs.artist, ""),
          )
        ).limit(1);
        if (existing[0]) {
          song = existing[0];
          await db.update(songs).set({ requestCount: (song.requestCount || 0) + 1, ...(boxCode && !song.karaokeCode ? { karaokeCode: boxCode } : {}) }).where(eq(songs.id, song.id));
        } else {
          [song] = await db.insert(songs).values({
            title, titlePinyin: tp, artist: cleanArtist, artistPinyin: ap, karaokeCode: boxCode || null,
            spotifyUrl: spotifyUrl || null, artistPhoto: artistPhoto || null, isHit: false, requestCount: 1, createdBy: userId,
          }).returning();
        }
        songId = song.id;
        }
      }
      const seat = await activeCheckin(userId).catch(() => null);
      const { request: reqRow, isRepeat } = await queueSongOnce({ companyId: await rebornCompanyId(req), userId, songId: Number(songId), title: song.title, artist: song.artist || "", performanceMode, tableLabel: seat?.tableLabel || null, vocal: req.body?.vocal === "original" ? "original" : "karaoke", status: "pending" });
      // No staff approval: the song joins the fair queue straight away.
      emitLiveUpdate("/api/reborn/song-queue", { action: "QUEUED" });
      emitLiveUpdate("/api/reborn/admin/song-requests", { action: "QUEUED" });
      const position = (await fairSongQueue(reqRow.companyId)).find((r) => r.id === reqRow.id)?.position || null;
      if (isRepeat) return res.json({ message: tr(req, { en: "You already chose this song. It is in the queue once.", zh: "你已经点过这首歌了，队列里只保留一次。", id: "Kamu sudah memilih lagu ini. Lagunya hanya sekali di antrean." }), request: reqRow, position });
      res.json({ message: position ? tr(req, { en: "Added to the queue — you're #{n}. Watch the Queue tab for your turn.", zh: "已加入队列——你排第 {n} 位。请在「队列」页查看何时轮到你。", id: "Masuk antrean — kamu nomor {n}. Pantau tab Antrean untuk giliranmu." }, { n: position }) : tr(req, { en: "Added to the queue!", zh: "已加入队列！", id: "Masuk antrean!" }), request: reqRow, position });
    } catch (e) { console.error("song request", e); res.status(500).json({ message: tr(req, { en: "Request failed", zh: "请求失败", id: "Permintaan gagal" }) }); }
  });

  app.get("/api/reborn/songs/my-requests", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const cid = await rebornCompanyId(req);
      const rows = await db.select().from(songRequests).where(and(eq(songRequests.companyId, cid), eq(songRequests.userId, userId))).orderBy(desc(songRequests.createdAt)).limit(100);
      const queue = await fairSongQueue(cid);
      const pos = new Map(queue.map((r) => [r.id, r.position]));
      // No history: only the songs still waiting or on now.
      res.json(rows.filter((r) => r.status === "pending" || r.status === "playing").map((r) => (r.status === "pending" && pos.has(r.id) ? { ...r, position: pos.get(r.id), queueSize: queue.length } : r)));
    } catch { res.json([]); }
  });
  app.get("/api/reborn/song-settings", requireAuth, async (_req, res) => {
    const settings = await getSettings();
    res.json({ performanceModeEnabled: settings.songRequestModeEnabled });
  });

  // ── Admin ────────────────────────────────────────────────────────────────
  app.post("/api/reborn/admin/codes", requireStaff(async (req, res) => {
    const adminId = getUserId(req)!;
    const count = Math.min(200, Math.max(1, Number(req.body?.count) || 1));
    const gender = req.body?.gender === "female" ? "female" : "male";
    const made: string[] = [];
    for (let i = 0; i < count; i++) {
      const code = "RW-" + Math.random().toString(36).slice(2, 8).toUpperCase();
      await db.insert(activationCodes).values({ code, petGender: gender, createdBy: adminId });
      made.push(code);
    }
    await logAdmin(req, { targetType: "activation_code", action: "create", entityType: "activation_code", description: `Generated ${count} ${gender} pet code(s)` });
    res.json({ codes: made });
  }));

  app.get("/api/reborn/admin/codes", requireStaff(async (_req, res) => {
    const rows = await db.select().from(activationCodes).orderBy(desc(activationCodes.createdAt)).limit(300);
    res.json(rows);
  }));

  app.post("/api/reborn/admin/grant-pill", requireStaff(async (req, res) => {
    const adminId = getUserId(req)!;
    const targetUserId = String(req.body?.userId || "");
    if (!targetUserId) return res.status(400).json({ message: tr(req, { en: "userId required", zh: "缺少用户 ID", id: "ID pengguna wajib diisi" }) });
    await db.insert(petPills).values({ userId: targetUserId, grantedBy: adminId, note: req.body?.note || "300,000 RP visit reward" });
    await logAdmin(req, { targetUserId, targetType: "user", action: "create", entityType: "pill", description: `Granted a revival pill to ${targetUserId}` });
    res.json({ message: tr(req, { en: "Pill granted", zh: "已发放复活药丸", id: "Pil kebangkitan diberikan" }) });
  }));

  app.get("/api/reborn/admin/prizes", requireAdmin(async (req, res) => {
    const cid = await rebornCompanyId(req);
    await seedPrizesIfEmpty(cid);
    const rows = await db.select().from(spinPrizes).where(eq(spinPrizes.companyId, cid)).orderBy(spinPrizes.sortOrder);
    res.json(rows);
  }));
  app.post("/api/reborn/admin/prizes", requireAdmin(async (req, res) => {
    const b = req.body || {};
    const [row] = await db.insert(spinPrizes).values({
      companyId: await rebornCompanyId(req),
      label: b.label || "New prize", description: b.description || "", prizeType: b.prizeType || "item",
      value: Number(b.value) || 0, costRp: Number(b.costRp) || 0, weight: Number(b.weight) || 10, colorHex: b.colorHex || "#c9a84c",
      active: b.active !== false, sortOrder: Number(b.sortOrder) || 0,
    }).returning();
    res.json(row);
  }));
  app.put("/api/reborn/admin/prizes/:id", requireAdmin(async (req, res) => {
    const id = Number(req.params.id); const b = req.body || {};
    const cid = await rebornCompanyId(req);
    const patch: any = { updatedAt: new Date() };
    for (const k of ["label", "description", "prizeType", "colorHex"]) if (b[k] !== undefined) patch[k] = b[k];
    for (const k of ["value", "costRp", "weight", "sortOrder"]) if (b[k] !== undefined) patch[k] = Number(b[k]);
    if (b.active !== undefined) patch.active = !!b.active;
    const [row] = await db.update(spinPrizes).set(patch).where(and(eq(spinPrizes.id, id), eq(spinPrizes.companyId, cid))).returning();
    res.json(row);
  }));
  app.delete("/api/reborn/admin/prizes/:id", requireAdmin(async (req, res) => {
    const cid = await rebornCompanyId(req);
    await db.delete(spinPrizes).where(and(eq(spinPrizes.id, Number(req.params.id)), eq(spinPrizes.companyId, cid)));
    res.json({ message: tr(req, { en: "Deleted", zh: "已删除", id: "Dihapus" }) });
  }));
  // Give a member one of the Prizes (admin award, daily check-in): eggs / pills arrive at
  // once, other prizes wait in Spin › My prizes for staff to redeem. Notifies the member.
  async function awardPrizeToUser(userId: string, prize: typeof spinPrizes.$inferSelect, cid: number, note: string) {
    const now = new Date();
    if (prize.prizeType === "pill") await db.insert(petPills).values({ userId, grantedBy: "admin", note });
    else if (prize.prizeType === "egg") await db.insert(pets).values({ userId, toyId: 0, name: "Doluruu Egg", type: "virtual", gender: Math.random() < 0.5 ? "male" : "female", isActive: true, isEgg: true, hatchAt: addDays(EGG_HATCH_DAYS, now), lifeStatus: "active" });
    const status = ["nothing", "free_spin", "pill", "egg"].includes(prize.prizeType || "") ? "won" : "unused";
    const [result] = await db.insert(spinResults).values({ userId, companyId: cid, prizeId: prize.id, prizeLabel: prize.label, prizeType: prize.prizeType, tokensSpent: 0, status }).returning();
    const club = (await getSettings()).clubName;
    await notifyUserI18n(userId, "prize", (lang) => ({ title: pick(lang, { en: "🎉 You won a prize!", zh: "🎉 你赢得了奖品！", id: "🎉 Kamu memenangkan hadiah!" }), body: pick(lang, { en: "{prize} — from {club}", zh: "{prize} — 来自 {club}", id: "{prize} — dari {club}" }, { prize: prize.label, club }) }), { path: "/spin" });
    pushUserI18n(userId, (lang) => ({ title: pick(lang, { en: "🎉 You won a prize!", zh: "🎉 你赢得了奖品！", id: "🎉 Kamu memenangkan hadiah!" }), body: pick(lang, { en: "{prize} — show it to staff to redeem", zh: "{prize} — 出示给员工即可兑换", id: "{prize} — tunjukkan ke staf untuk menukarkannya" }, { prize: prize.label }), url: "/spin", tag: `award-${result.id}` })).catch(() => {});
    return result;
  }

  // ── Daily check-in (server/dailyCheckin.ts) ──
  // Rewards as the app shows them (a prize carries its label).
  async function checkinRewardsView(cid: number) {
    const cfg = await getCheckinConfig();
    const ids = Array.from(new Set(cfg.days.map((r) => r.prizeId).filter(Boolean))) as number[];
    const prizes = ids.length ? await db.select().from(spinPrizes).where(and(inArray(spinPrizes.id, ids), eq(spinPrizes.companyId, cid))) : [];
    const view = (r: any) => ({ type: r.type, amount: r.amount, prizeId: r.prizeId || null, label: r.type === "prize" ? prizes.find((p) => p.id === r.prizeId)?.label || null : null });
    return { cfg, days: cfg.days.map(view) }; // days[0] = day 1
  }
  app.get("/api/reborn/daily-checkin", requireAuth, async (req, res) => {
    const { cfg, days } = await checkinRewardsView(await rebornCompanyId(req));
    if (!cfg.enabled) return res.json({ enabled: false });
    res.json({ enabled: true, cycleDays: CYCLE_DAYS, weekDays: WEEK_DAYS, resetOnMiss: cfg.resetOnMiss, autoClaim: cfg.autoClaim, days, ...(await checkinState(getUserId(req)!, cfg)) });
  });
  app.post("/api/reborn/daily-checkin", requireAuth, async (req, res) => {
    const cid = await rebornCompanyId(req);
    const cfg = await getCheckinConfig();
    if (!cfg.enabled) return res.status(400).json({ message: tr(req, { en: "The daily login reward is turned off", zh: "每日登录奖励已关闭", id: "Hadiah login harian sedang dimatikan" }) });
    const userId = getUserId(req)!;
    const out = await doCheckin(userId, cfg, async (uid, prizeId) => {
      const [prize] = await db.select().from(spinPrizes).where(and(eq(spinPrizes.id, prizeId), eq(spinPrizes.companyId, cid)));
      if (!prize) return null;
      await awardPrizeToUser(uid, prize, cid, "Daily check-in reward");
      return prize.label;
    });
    if (out.already) return res.status(409).json({ message: tr(req, { en: "You already collected today's reward — come back tomorrow!", zh: "你今天已经领取过奖励了——明天再来吧！", id: "Kamu sudah mengambil hadiah hari ini — datang lagi besok!" }), ...out });
    res.json(out);
  });
  app.get("/api/reborn/admin/daily-checkin", requireAdmin(async (req, res) => {
    const { cfg } = await checkinRewardsView(await rebornCompanyId(req));
    res.json({ config: cfg, stats: await checkinStats() });
  }));
  app.post("/api/reborn/admin/daily-checkin", requireAdmin(async (req, res) => {
    const cfg = await saveCheckinConfig(req.body || {});
    await logAdmin(req, { targetType: "settings", action: "daily_checkin", entityType: "settings", description: `Daily login reward ${cfg.enabled ? "on" : "off"} (${cfg.autoClaim ? "auto" : "tap"}): ${cfg.days.map((r, i) => `D${i + 1} ${r.type === "prize" ? `prize#${r.prizeId}` : r.type === "none" ? "-" : `${r.type} ${r.amount}`}`).join(", ")}` });
    res.json({ message: tr(req, { en: "Daily login reward saved", zh: "每日登录奖励已保存", id: "Hadiah login harian disimpan" }), config: cfg });
  }));

  // Admin hands a specific prize to a member by username/code — no spin needed.
  app.post("/api/reborn/admin/prizes/award", requireAdmin(async (req, res) => {
    const prizeId = Number(req.body?.prizeId);
    const cid = await rebornCompanyId(req);
    const u = await findMemberByCode(String(req.body?.username || ""));
    if (!u) return res.status(404).json({ message: tr(req, { en: "Member not found (username / code / email)", zh: "找不到该会员（用户名 / 会员码 / 邮箱）", id: "Member tidak ditemukan (nama pengguna / kode / email)" }) });
    const [prize] = await db.select().from(spinPrizes).where(and(eq(spinPrizes.id, prizeId), eq(spinPrizes.companyId, cid)));
    if (!prize) return res.status(404).json({ message: tr(req, { en: "Prize not found", zh: "找不到该奖品", id: "Hadiah tidak ditemukan" }) });
    const result = await awardPrizeToUser(u.id, prize, cid, "Awarded by admin");
    await logAdmin(req, { targetUserId: u.id, targetType: "spin_result", targetId: result.id, action: "award_prize", entityType: "prize", description: `Awarded "${prize.label}" to ${u.username || u.email}` });
    res.json({ message: tr(req, { en: "Awarded {prize} to {who}", zh: "已将 {prize} 颁发给 {who}", id: "{prize} diberikan kepada {who}" }, { prize: prize.label, who: u.username || u.email || u.id }) });
  }));

  // ── Lucky wheel: a second wheel; the admin gives the spins (no pet tokens) and sets the prizes (nothing, 5–20% off, a free beer, a free bucket ...). ──
  // A won prize lands in Spin › My prizes like any other and staff redeem it. It pays from the same prize pool as the pet-token wheel (same minimum, cost booked as a spin_prize expense).
  const LUCKY_DEFAULT_PRIZES = [
    { label: "Nothing", type: "nothing", value: 0, weight: 30, color: "#6b7280" },
    { label: "5% off", type: "voucher_percent", value: 5, weight: 20, color: "#45b7d1" },
    { label: "10% off", type: "voucher_percent", value: 10, weight: 15, color: "#96ceb4" },
    { label: "15% off", type: "voucher_percent", value: 15, weight: 10, color: "#f7b731" },
    { label: "20% off", type: "voucher_percent", value: 20, weight: 5, color: "#fd9644" },
    { label: "1 free beer", type: "item", value: 0, weight: 8, color: "#eb3b5a", costRp: 55000 },
    { label: "1 free bucket", type: "item", value: 0, weight: 4, color: "#a55eea", costRp: 300000 },
  ];
  const LUCKY_PRIZE_COLUMNS = `id, label, prize_type AS "prizeType", value, cost_rp AS "costRp", weight, color_hex AS "colorHex", active, sort_order AS "sortOrder"`;
  const MAX_LUCKY_SPINS_PER_GIVE = 100;
  const luckyPrizesOf = async (cid: number, onlyActive: boolean) => {
    const seeded = await db.execute(sql`SELECT 1 FROM lucky_spin_prizes WHERE company_id = ${cid} LIMIT 1`);
    if (seeded.rows.length === 0) {
      for (let i = 0; i < LUCKY_DEFAULT_PRIZES.length; i++) { const p = LUCKY_DEFAULT_PRIZES[i]; await db.execute(sql`INSERT INTO lucky_spin_prizes (company_id, label, prize_type, value, cost_rp, weight, color_hex, sort_order) VALUES (${cid}, ${p.label}, ${p.type}, ${p.value}, ${"costRp" in p ? p.costRp : 0}, ${p.weight}, ${p.color}, ${i})`); }
    }
    return (await db.execute(sql`SELECT ${sql.raw(LUCKY_PRIZE_COLUMNS)} FROM lucky_spin_prizes WHERE company_id = ${cid} ${onlyActive ? sql`AND active = true` : sql``} ORDER BY sort_order, id`)).rows as any[];
  };
  const luckySpinsOf = async (userId: string) => Number((await db.execute(sql`SELECT spins FROM lucky_spin_tokens WHERE user_id = ${userId}`)).rows[0]?.spins) || 0;
  app.get("/api/reborn/lucky-spin", requireAuth, async (req, res) => {
    const cid = await rebornCompanyId(req);
    res.set("Cache-Control", "no-store").json({ spins: await luckySpinsOf(getUserId(req)!), prizes: await luckyPrizesOf(cid, true) });
  });
  app.post("/api/reborn/lucky-spin", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const cid = await rebornCompanyId(req);
      const prizes = await luckyPrizesOf(cid, true);
      if (prizes.length === 0) return res.status(400).json({ message: tr(req, { en: "The lucky wheel isn't set up yet.", zh: "幸运转盘尚未设置。", id: "Roda keberuntungan belum disiapkan." }) });
      // The same prize pool as the pet wheel: a real prize can only come up while the pool is funded (at/above its minimum) and can pay it; the cost is drawn from the pool and booked.
      const luckySettings = await getSettings();
      const pool = await getSpinPool();
      const isGated = pool >= luckySettings.spinPoolMin;
      const prizeCost = (p: any) => (p.prizeType === "voucher_percent" ? Math.round((Number(p.value) || 0) / 100 * luckySettings.spinAssumedBill) : Number(p.costRp) || 0);
      let candidates = prizes.filter((p) => p.prizeType === "nothing" || (isGated && prizeCost(p) <= pool));
      if (candidates.length === 0) candidates = prizes.filter((p) => p.prizeType === "nothing");
      if (candidates.length === 0) return res.status(400).json({ message: tr(req, { en: "The prize pool can't pay a prize right now. Please try later.", zh: "奖池暂时无法支付奖品，请稍后再试。", id: "Dana hadiah belum cukup untuk membayar hadiah. Coba lagi nanti." }) });
      const taken = await db.execute(sql`UPDATE lucky_spin_tokens SET spins = spins - 1, updated_at = now() WHERE user_id = ${userId} AND spins > 0 RETURNING spins`);
      if (taken.rows.length === 0) return res.status(400).json({ message: tr(req, { en: "You have no lucky spins. Ask our staff for one.", zh: "你没有幸运转盘次数，请向员工索取。", id: "Kamu tidak punya putaran keberuntungan. Minta ke staf." }) });
      const total = candidates.reduce((sum, p) => sum + Math.max(0, Number(p.weight) || 0), 0) || 1;
      let roll = Math.random() * total;
      let picked = candidates[candidates.length - 1];
      for (const p of candidates) { roll -= Math.max(0, Number(p.weight) || 0); if (roll <= 0) { picked = p; break; } }
      const status = picked.prizeType === "nothing" ? "won" : "unused";
      const [result] = await db.insert(spinResults).values({ userId, companyId: cid, prizeId: null, prizeLabel: picked.label, prizeType: picked.prizeType, tokensSpent: 0, status }).returning();
      const cost = prizeCost(picked);
      if (cost > 0) {
        await adjustSpinPool(-cost);
        await db.insert(ledgerEntries).values({ kind: "expense", category: "spin_prize", amount: String(cost), note: `Lucky wheel prize: ${picked.label}`, refType: "spin_result", refId: String(result.id), userId });
      }
      res.json({
        prizeIndex: prizes.findIndex((p) => p.id === picked.id), prize: picked, status, spins: Number(taken.rows[0].spins), resultId: result.id,
        message: picked.prizeType === "nothing"
          ? tr(req, { en: "So close! Better luck next time.", zh: "差一点！祝你下次好运。", id: "Hampir saja! Semoga beruntung lain kali." })
          : tr(req, { en: "You won {prize}! Show it to staff to redeem.", zh: "你赢得了 {prize}！出示给员工即可兑换。", id: "Kamu memenangkan {prize}! Tunjukkan ke staf untuk menukarkannya." }, { prize: picked.label }),
      });
    } catch (e) { console.error("lucky spin", e); res.status(500).json({ message: tr(req, { en: "Spin failed", zh: "转盘失败", id: "Gagal memutar roda" }) }); }
  });
  app.get("/api/reborn/admin/lucky-prizes", requireAdmin(async (req, res) => { res.json(await luckyPrizesOf(await rebornCompanyId(req), false)); }));
  app.post("/api/reborn/admin/lucky-prizes", requireAdmin(async (req, res) => {
    const b = req.body || {};
    const cid = await rebornCompanyId(req);
    await luckyPrizesOf(cid, false);
    const row = (await db.execute(sql`INSERT INTO lucky_spin_prizes (company_id, label, prize_type, value, cost_rp, weight, color_hex, sort_order) VALUES (${cid}, ${String(b.label || "New prize").slice(0, 60)}, ${String(b.prizeType || "item")}, ${Number(b.value) || 0}, ${Math.max(0, Number(b.costRp) || 0)}, ${Math.max(0, Number(b.weight) || 10)}, ${String(b.colorHex || "#c9a84c")}, ${Number(b.sortOrder) || 99}) RETURNING ${sql.raw(LUCKY_PRIZE_COLUMNS)}`)).rows[0];
    res.json(row);
  }));
  app.put("/api/reborn/admin/lucky-prizes/:id", requireAdmin(async (req, res) => {
    const b = req.body || {};
    const row = (await db.execute(sql`UPDATE lucky_spin_prizes SET label = ${String(b.label || "Prize").slice(0, 60)}, prize_type = ${String(b.prizeType || "item")}, value = ${Number(b.value) || 0}, cost_rp = ${Math.max(0, Number(b.costRp) || 0)}, weight = ${Math.max(0, Number(b.weight) || 0)}, color_hex = ${String(b.colorHex || "#c9a84c")}, active = ${b.active !== false}, sort_order = ${Number(b.sortOrder) || 0} WHERE id = ${Number(req.params.id)} AND company_id = ${await rebornCompanyId(req)} RETURNING ${sql.raw(LUCKY_PRIZE_COLUMNS)}`)).rows[0];
    res.json(row);
  }));
  app.delete("/api/reborn/admin/lucky-prizes/:id", requireAdmin(async (req, res) => {
    await db.execute(sql`DELETE FROM lucky_spin_prizes WHERE id = ${Number(req.params.id)} AND company_id = ${await rebornCompanyId(req)}`);
    res.json({ message: tr(req, { en: "Deleted", zh: "已删除", id: "Dihapus" }) });
  }));
  // The admin gives a member lucky spins by username / code / email.
  app.post("/api/reborn/admin/lucky-spin/give", requireAdmin(async (req, res) => {
    const count = Math.floor(Number(req.body?.spins) || 0);
    if (count < 1 || count > MAX_LUCKY_SPINS_PER_GIVE) return res.status(400).json({ message: tr(req, { en: "Give between 1 and {max} spins", zh: "请给予 1 到 {max} 次", id: "Berikan 1 sampai {max} putaran" }, { max: String(MAX_LUCKY_SPINS_PER_GIVE) }) });
    const u = await findMemberByCode(String(req.body?.username || ""));
    if (!u) return res.status(404).json({ message: tr(req, { en: "Member not found (username / code / email)", zh: "找不到该会员（用户名 / 会员码 / 邮箱）", id: "Member tidak ditemukan (nama pengguna / kode / email)" }) });
    const row = (await db.execute(sql`INSERT INTO lucky_spin_tokens (user_id, spins) VALUES (${u.id}, ${count}) ON CONFLICT (user_id) DO UPDATE SET spins = lucky_spin_tokens.spins + ${count}, updated_at = now() RETURNING spins`)).rows[0];
    await logAdmin(req, { targetUserId: u.id, targetType: "lucky_spin", action: "give_spins", entityType: "prize", description: `Gave ${count} lucky spin(s) to ${u.username || u.email}` });
    await notifyUserI18n(u.id, "prize", (lang) => ({ title: pick(lang, { en: "🎡 You got lucky spins!", zh: "🎡 你获得了幸运转盘次数！", id: "🎡 Kamu dapat putaran keberuntungan!" }), body: pick(lang, { en: "{n} spin(s) on the Lucky wheel — go and spin!", zh: "幸运转盘 {n} 次——快去转吧！", id: "{n} putaran di Roda Keberuntungan — ayo putar!" }, { n: count }) }), { path: "/spin" });
    res.json({ spins: Number(row.spins), message: tr(req, { en: "Gave {n} lucky spin(s) to {who}", zh: "已给 {who} {n} 次幸运转盘", id: "Memberi {n} putaran ke {who}" }, { n: String(count), who: u.username || u.email || u.id }) });
  }));

  // One queue for every prize waiting to be handed over: Lucky Spin "Use" requests AND
  // Puzzle & Telur event wins (pending from the moment they are won, so wins from before
  // this queue existed — e.g. a Heineken won yesterday — appear here with no backfill).
  app.get("/api/reborn/admin/redemptions", requireStaff(async (req, res) => {
    const [spin, puzzle] = await Promise.all([
      db.select().from(spinResults).where(eq(spinResults.status, "redeeming")).orderBy(desc(spinResults.createdAt)).limit(200),
      db.select().from(puzzleWins).where(eq(puzzleWins.status, "pending")).orderBy(desc(puzzleWins.createdAt)).limit(200),
    ]);
    const ids = Array.from(new Set([...spin, ...puzzle].map((r) => r.userId).filter(Boolean))) as string[];
    const us = ids.length ? await db.select().from(users).where(inArray(users.id, ids)) : [];
    const nameOf = new Map(us.map((u: any) => [u.id, [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username || u.email || u.id]));
    res.json(mergeRedemptionQueue(spin, puzzle, (id) => nameOf.get(id) || tr(req, { en: "Member", zh: "会员", id: "Member" })));
  }));
  app.post("/api/reborn/admin/redemptions/:id", requireStaff(async (req, res) => {
    const adminId = getUserId(req)!;
    const id = Number(req.params.id);
    const approve = req.body?.approve !== false;
    if (redemptionSourceOf(req.body?.source) === "puzzle") {
      // Event win: pending-only update is the double-redeem guard. Approving hands the prize
      // over (stock -1 + cost booked, same as the puzzle redeem endpoint); rejecting closes it.
      const [win] = await db.update(puzzleWins).set({
        status: approve ? "redeemed" : "rejected", redeemedAt: new Date(), adminId,
      }).where(and(eq(puzzleWins.id, id), eq(puzzleWins.status, "pending"))).returning();
      if (!win) return res.status(400).json({ message: tr(req, { en: "This prize was already handed over.", zh: "这个奖品已经兑换过了。", id: "Hadiah ini sudah diserahkan." }) });
      if (approve) {
        const [prize] = await db.select().from(puzzlePrizes).where(eq(puzzlePrizes.id, win.prizeId));
        if (prize?.productId) {
          const moved = await moveStock(prize.productId, -1, "adjustment", `Puzzle prize: ${prize.name}`, adminId);
          const [product] = await db.select({ cost: posProducts.cost }).from(posProducts).where(eq(posProducts.id, prize.productId));
          const cost = Number(product?.cost) || 0;
          if (moved && cost > 0) await db.insert(ledgerEntries).values({ kind: "expense", category: "loss", amount: String(cost), note: `Puzzle prize handed over: ${prize.name}`, refType: "puzzle_prize", refId: String(win.id), userId: adminId });
        }
      }
      await logAdmin(req, { targetUserId: win.userId, targetType: "puzzle_win", targetId: String(win.id), action: approve ? "approve" : "reject", entityType: "redemption", description: `${approve ? "Approved" : "Rejected"} event prize "${win.prizeName}"` });
      return res.json({ ...win, source: "puzzle", prizeLabel: win.prizeName });
    }
    const [row] = await db.update(spinResults).set({
      status: approve ? "redeemed" : "rejected", redeemedAt: new Date(), adminId,
    }).where(and(eq(spinResults.id, id), eq(spinResults.status, "redeeming"))).returning();
    if (!row) return res.status(400).json({ message: tr(req, { en: "This prize was already handed over.", zh: "这个奖品已经兑换过了。", id: "Hadiah ini sudah diserahkan." }) });
    await logAdmin(req, { targetUserId: row?.userId, targetType: "prize", targetId: id, action: approve ? "approve" : "reject", entityType: "redemption", description: `${approve ? "Approved" : "Rejected"} prize "${row?.prizeLabel}"` });
    res.json(row);
  }));

  app.get("/api/reborn/admin/faq", requireAdmin(async (_req, res) => {
    await seedFaqIfEmpty();
    const rows = await db.select().from(faqItems).orderBy(faqItems.sortOrder);
    res.json(await withFileViews(rows));
  }));
  app.post("/api/reborn/admin/faq", requireAdmin(async (req, res) => {
    const b = req.body || {};
    const [row] = await db.insert(faqItems).values({
      question: b.question || "", answer: b.answer || "", keywords: b.keywords || "",
      i18n: b.i18n && typeof b.i18n === "object" ? b.i18n : null,
      sortOrder: Number(b.sortOrder) || 0, active: b.active !== false,
    }).returning();
    if (row.active) await notifyAllI18n("new_faq", (lang) => ({ title: pick(lang, { en: "New help answer", zh: "新的帮助解答", id: "Jawaban bantuan baru" }), body: faqIn(row as any, lang).question }), { path: "/support", faqId: row.id });
    res.json(row);
  }));
  app.put("/api/reborn/admin/faq/:id", requireAdmin(async (req, res) => {
    const id = Number(req.params.id); const b = req.body || {};
    const patch: any = { updatedAt: new Date() };
    for (const k of ["question", "answer", "keywords"]) if (b[k] !== undefined) patch[k] = b[k];
    // A question members asked that had no answer yet: typing the answer and saving turns it on,
    // so the bot starts replying with it when anyone asks the same question.
    const [before] = await db.select().from(faqItems).where(eq(faqItems.id, id));
    const hasFiles = ((await faqFilesOf([id])).get(id) || []).length > 0;
    if (before && !String(before.answer || "").trim() && (String(b.answer || "").trim() || hasFiles) && b.active === undefined) patch.active = true;
    if (b.i18n !== undefined) patch.i18n = b.i18n && typeof b.i18n === "object" ? b.i18n : null;
    if (b.sortOrder !== undefined) patch.sortOrder = Number(b.sortOrder);
    if (b.active !== undefined) patch.active = !!b.active;
    const [row] = await db.update(faqItems).set(patch).where(eq(faqItems.id, id)).returning();
    res.json(row);
  }));
  app.delete("/api/reborn/admin/faq/:id", requireAdmin(async (req, res) => {
    await removeFilesOf(Number(req.params.id));
    await db.delete(faqItems).where(eq(faqItems.id, Number(req.params.id)));
    res.json({ message: tr(req, { en: "Deleted", zh: "已删除", id: "Dihapus" }) });
  }));
  registerFaqFiles(app, requireAdmin as any);

  // Admin: song requests + song library
  app.get("/api/reborn/admin/song-requests", requireStaff(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const now = await songNowPlaying(cid);
    const queue = [...(now ? [{ ...now, position: 0, round: 0, table: now.tableLabel, group: "", playing: true } as any] : []), ...(await fairSongQueue(cid))];
    const ids = Array.from(new Set(queue.map((r) => r.userId)));
    const people = ids.length ? await db.select({ id: users.id, username: users.username, firstName: users.firstName, lastName: users.lastName, phone: users.phoneNumber }).from(users).where(inArray(users.id, ids)) : [];
    const byId = new Map(people.map((u) => [u.id, u]));
    res.json(queue.map((r) => {
      const u = byId.get(r.userId);
      const name = u ? [u.firstName, u.lastName].filter(Boolean).join(" ").trim() : "";
      return { ...r, requester: { id: r.userId, username: u?.username || "", name, phone: u?.phone || "" } };
    }));
  }));
  app.get("/api/reborn/song-queue-info", requireAuth, async (req, res) => {
    const s = await getSettings();
    const seat = s.songQueueMode === "table" ? await activeCheckin(getUserId(req)!).catch(() => null) : null;
    res.set("Cache-Control", "no-store").json({ mode: s.songQueueMode, perTurn: s.songsPerTurn, table: seat?.tableLabel || null, needTable: s.songQueueMode === "table" && !seat?.tableLabel, paused: await songQueuePaused() });
  });
  // ── Karaoke bridge API (token, no login) ──
  app.get("/api/karaoke/queue", async (req, res) => {
    if (!(await karaokeAuth(req))) return res.status(401).json({ message: "Bad karaoke token" });
    res.json(boardForBridge(await songQueueBoard(await rebornCompanyId(req)), req.header(BRIDGE_VERSION_HEADER)));
  });
  // The song on now ended (or { skip: true } cut it short) → start the next one; returns it.
  app.post("/api/karaoke/next", async (req, res) => {
    if (!(await karaokeAuth(req))) return res.status(401).json({ message: "Bad karaoke token" });
    const cid = await rebornCompanyId(req);
    // Optional guard: only finish the song the bridge thinks is playing.
    const cur = await songNowPlaying(cid);
    if (req.body?.finishedId && cur && Number(req.body.finishedId) !== cur.id) return res.json({ nowPlaying: (await songQueueBoard(cid)).nowPlaying, stale: true });
    // A bare "next" (start the first waiting song) must never finish a song that is playing: the bridge only sends it when nothing is on, so one arriving while a song plays is a retry or a stale board, and advancing would skip that song.
    if (!req.body?.finishedId && !req.body?.startId && req.body?.hold !== true && req.body?.defer !== true && req.body?.skip !== true && cur) return res.json({ nowPlaying: (await songQueueBoard(cid)).nowPlaying, stale: true });
    // { defer: true }: the song on now is not stored on the box (it would have to be downloaded), so it goes to the back of tonight's queue and a song that can play starts first.
    if (req.body?.defer === true && cur) await db.update(songRequests).set({ status: "pending", createdAt: new Date(), confirmedAt: null }).where(eq(songRequests.id, cur.id));
    await advanceSongQueue(cid, req.body?.skip === true ? "skip" : "done", null, { hold: req.body?.hold === true, startId: Number(req.body?.startId) || undefined });
    res.json({ nowPlaying: (await songQueueBoard(cid)).nowPlaying });
  });
  // The bridge asks for searches to run on the box (held open up to 20 s so a member's search is picked up at once) and sends the answers back.
  app.get("/api/karaoke/jobs", async (req, res) => {
    if (!(await karaokeAuth(req))) return res.status(401).json({ message: "Bad karaoke token" });
    const key = String(await rebornCompanyId(req));
    boxBridgeSeen.set(key, Date.now());
    const takeJobs = () => {
      const jobs = boxJobsWaiting.get(key) || [];
      boxJobsWaiting.set(key, []);
      for (const job of jobs) boxJobsTaken.set(job.id, job);
      return jobs.map((job) => ({ id: job.id, ...job.payload }));
    };
    if ((boxJobsWaiting.get(key) || []).length) return res.json({ jobs: takeJobs() });
    let isDone = false;
    const finish = () => { if (isDone) return; isDone = true; clearTimeout(hold); boxBridgeSeen.set(key, Date.now()); if (!res.writableEnded) res.json({ jobs: takeJobs() }); };
    const hold = setTimeout(finish, BRIDGE_HOLD_MS);
    boxBridgeWaiters.set(key, [...(boxBridgeWaiters.get(key) || []), finish]);
    req.on("close", () => { isDone = true; clearTimeout(hold); boxBridgeWaiters.set(key, (boxBridgeWaiters.get(key) || []).filter((w) => w !== finish)); });
  });
  app.post("/api/karaoke/jobs/:id", async (req, res) => {
    if (!(await karaokeAuth(req))) return res.status(401).json({ message: "Bad karaoke token" });
    const job = boxJobsTaken.get(String(req.params.id));
    if (job) {
      boxJobsTaken.delete(job.id);
      job.resolve(cleanBoxAnswer(job.payload.kind, req.body));
    }
    res.json({ ok: !!job });
  });
  // Pinyin letters: the singers come from the box's song list, then what the box itself finds by those letters (English names). Photos are asked from the box.
  const searchSingersByPinyin = async (key: string, q: string, page: number) => {
    const ask = (query: string) => askKaraokeBox(key, { kind: "singers", q: query, gender: "", page: 1 }, SINGER_PHOTO_WAIT_MS);
    const matches = singersByPinyin(q).filter((singer) => !isGenericSinger(singer.name));
    const shown = matches.slice((page - 1) * SINGER_PINYIN_SIZE, page * SINGER_PINYIN_SIZE);
    const [own, ...boxFound] = await Promise.all([page === 1 ? ask(q) : null, ...shown.map((singer) => ask(singer.name))]);
    const photoOf = (name: string, i: number) => boxFound[i]?.singers?.find((x: any) => x.name === name)?.photo || "";
    const singers = shown.map((singer, i) => ({ name: singer.name, pinyin: "", photo: photoOf(singer.name, i), songs: singer.songs }));
    const names = new Set(matches.map((singer) => singer.name));
    const others = (own?.singers || []).filter((singer: any) => !names.has(singer.name));
    return { singers: [...singers, ...others], maxPage: Math.max(1, Math.ceil(matches.length / SINGER_PINYIN_SIZE)) };
  };
  // Members browse the song system: is it online, its singers (most songs first, photo + name), one singer's songs, and the photos (kept in memory after the first ask).
  const boxPhotos = new Map<string, { type: string; buf: Buffer }>();
  const BOX_PHOTO_CACHE = 600;
  app.get("/api/reborn/karaoke/status", requireAuth, async (req, res) => { res.set("Cache-Control", "no-store").json({ online: isBoxOnline(String(await rebornCompanyId(req))) }); });
  app.get("/api/reborn/karaoke/singers", requireAuth, async (req, res) => {
    const key = String(await rebornCompanyId(req));
    const q = clean(req.query.q, 60);
    // A typed name searches every singer: the box files many (李圣杰) under neither male nor female.
    const gender = q ? "" : toBoxGender(req.query.gender);
    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    const lang = SONG_LANGS.find((l) => l === req.query.lang) || ""; // only the singers whose songs are mostly in this language
    const answer = isPinyinQuery(q) ? await searchSingersByPinyin(key, q, page) : await askKaraokeBox(key, { kind: "singers", q, gender, page, ...(lang ? { lang } : {}) });
    res.set("Cache-Control", "no-store").json(answer ? { ...answer, boxConnected: true } : { singers: [], maxPage: 1, boxConnected: isBoxOnline(key), slow: isBoxOnline(key) });
  });
  // Songs picked by language and / or number of words in the title: the member sets the filter first, then chooses the song.
  app.get("/api/reborn/karaoke/browse", requireAuth, async (req, res) => {
    const key = String(await rebornCompanyId(req));
    const lang = SONG_LANGS.find((l) => l === req.query.lang) || "";
    const words = Math.max(0, Math.min(9, Math.floor(Number(req.query.words) || 0)));
    if (!lang && !words) return res.json({ songs: [], maxPage: 1, boxConnected: isBoxOnline(key) });
    const answer = await askKaraokeBox(key, { kind: "browse", lang, words, page: Math.max(1, Math.floor(Number(req.query.page) || 1)) });
    res.set("Cache-Control", "no-store").json(answer ? { ...answer, boxConnected: true } : { songs: [], maxPage: 1, boxConnected: isBoxOnline(key), slow: isBoxOnline(key) });
  });
  // "New songs" (the end of the box's own list) and "Top songs" (what members request most, only songs with a box number).
  app.get("/api/reborn/karaoke/new-songs", requireAuth, async (req, res) => {
    const key = String(await rebornCompanyId(req));
    const answer = await askKaraokeBox(key, { kind: "new", page: Math.max(1, Math.floor(Number(req.query.page) || 1)) });
    res.set("Cache-Control", "no-store").json(answer ? { ...answer, boxConnected: true } : { songs: [], maxPage: 1, boxConnected: isBoxOnline(key), slow: isBoxOnline(key) });
  });
  app.get("/api/reborn/karaoke/top-songs", requireAuth, async (req, res) => {
    const page = Math.max(1, Math.min(10, Math.floor(Number(req.query.page) || 1)));
    // The Song system tab lists the system's songs only: a YouTube song someone requested before (number yt:...) belongs to the YouTube tab.
    const rows = await db.select({ code: songs.karaokeCode, title: songs.title, artist: songs.artist }).from(songs).where(and(isNotNull(songs.karaokeCode), notLike(songs.karaokeCode, "yt:%"))).orderBy(desc(songs.requestCount), desc(songs.id)).limit(BOX_PAGE_LIMIT).offset((page - 1) * BOX_PAGE_LIMIT);
    res.set("Cache-Control", "no-store").json({ songs: rows.filter((r) => r.code).map((r) => ({ code: r.code, title: r.title, artist: r.artist || "", photo: "" })), maxPage: rows.length < BOX_PAGE_LIMIT ? page : page + 1 });
  });
  app.get("/api/reborn/karaoke/singer-songs", requireAuth, async (req, res) => {
    const key = String(await rebornCompanyId(req));
    const answer = await askKaraokeBox(key, { kind: "singer", name: clean(req.query.name, 80), page: Math.max(1, Math.floor(Number(req.query.page) || 1)) });
    res.set("Cache-Control", "no-store").json(answer ? { ...answer, boxConnected: true } : { songs: [], maxPage: 1, boxConnected: isBoxOnline(key), slow: isBoxOnline(key) });
  });
  app.get("/api/reborn/karaoke/photo/:file", requireAuth, async (req, res) => {
    const file = String(req.params.file);
    if (!BOX_PHOTO_FILE.test(file)) return res.status(400).end();
    const key = String(await rebornCompanyId(req));
    const cacheKey = `${key}:${file}`;
    let photo = boxPhotos.get(cacheKey);
    if (!photo) {
      const answer = await askKaraokeBox(key, { kind: "photo", file }, 8000);
      if (!answer?.data) return res.status(404).end();
      photo = { type: answer.type, buf: Buffer.from(answer.data, "base64") };
      if (boxPhotos.size >= BOX_PHOTO_CACHE) boxPhotos.delete(boxPhotos.keys().next().value!);
      boxPhotos.set(cacheKey, photo);
    }
    res.set("Cache-Control", "public, max-age=86400").type(photo.type).send(photo.buf);
  });
  // The bridge reports what is on the song system itself (songs ordered there by hand are not in our queue): admin and members see it next to the queue.
  const boxStates = new Map<string, { at: number; hidden?: boolean; songs: Array<{ id: string; title: string; artist: string; app?: boolean }> }>();
  const bridgeRegistry = new BridgeRegistry(); // every bridge copy that calls in, so Admin can show "2 bridges" instead of guessing
  const noteBridge = (req: any, key: string) => bridgeRegistry.note(key, req.get("x-bridge-id"), req.get("x-bridge-host"), req.get("x-bridge-version"));
  const BOX_STATE_FRESH_MS = 30_000;
  const boxHiddenOf = (key: string) => { const st = boxStates.get(key); return !!st && Date.now() - st.at < BOX_STATE_FRESH_MS && st.hidden === true; }; // the song playing on the system is not in its list
  const boxStateOf = (key: string) => { const st = boxStates.get(key); return st && Date.now() - st.at < BOX_STATE_FRESH_MS ? st.songs : []; };
  app.post("/api/karaoke/box-state", async (req, res) => {
    if (!(await karaokeAuth(req))) return res.status(401).json({ message: "Bad karaoke token" });
    const songsOnBox = (Array.isArray(req.body?.songs) ? req.body.songs : []).slice(0, 50).map((x: any) => ({ id: isBoxSongId(String(x?.id ?? "")) ? String(x.id) : "", title: clean(x?.title), artist: clean(x?.artist), app: x?.app === true })).filter((x: any) => x.title);
    const key = String(await rebornCompanyId(req));
    noteBridge(req, key);
    boxStates.set(key, { at: Date.now(), hidden: req.body?.playingHidden === true, songs: songsOnBox });
    // The same song chosen again (on the box's screen or a phone): the bridge takes the extra copies off.
    for (const id of extraCopies(songsOnBox)) boxControls.pushSong(key, "remove", id);
    res.json({ ok: true });
  });
  // Remote buttons for the box: staff press one, the bridge takes it on its next round and presses the same button on the box.
  const boxControls = new BoxControlQueue();
  const pressDedupe = new PressDedupe(); // one tap = one press, even when the request is retried / double-sent
  const vocalPressClaim = new VocalPressClaim(); // two bridges must not both press the voice button for one change
  const vocalFlipGuard = new VocalFlipGuard(); // a blind Analog flip double-sent must not flip back
  app.post("/api/reborn/admin/karaoke/control", requireStaff(async (req, res) => {
    const control = req.body?.action;
    if (!isBoxControl(control)) return res.status(400).json({ message: tr(req, { en: "Unknown button", zh: "未知按钮", id: "Tombol tidak dikenal" }) });
    const cid = await rebornCompanyId(req);
    const key = String(cid);
    if (!isBoxOnline(key)) return res.status(503).json({ message: tr(req, { en: "The song system is offline: the program at the venue is not running.", zh: "点歌系统离线：场地的程序没有运行。", id: "Sistem lagu offline: program di venue tidak berjalan." }) });
    // The singer's voice of the song on now is kept in the app (the bridge follows it); only with no app song on is the box button pressed directly.
    const current = control === "voice" || control === "repeat" || control === "skip" ? await songNowPlaying(cid) : null;
    if (current && control === "skip") await advanceSongQueue(cid, "skip", getUserId(req)); // an app song is on: skip it in the queue (the bridge then cuts it on the box)
    else if (current && control === "repeat") await db.update(songRequests).set({ repeatCount: sql`${songRequests.repeatCount} + 1` }).where(eq(songRequests.id, current.id)); // the bridge replays it on the box
    else if (current && control === "voice") { const blind = req.body?.vocal !== "original" && req.body?.vocal !== "karaoke"; if (pressDedupe.claim(`${key}:admin`, req.body?.commandId) && (!blind || vocalFlipGuard.claim(key, current.id))) await db.update(songRequests).set({ vocal: desiredVocal(current.vocal, req.body?.vocal) }).where(eq(songRequests.id, current.id)); }
    else if (current) await db.update(songRequests).set({ vocal: current.vocal === "original" ? "karaoke" : "original" }).where(eq(songRequests.id, current.id));
    else if (!boxControls.push(key, control)) return res.status(429).json({ message: tr(req, { en: "Too many presses are waiting: the venue program is not taking them.", zh: "等待的按键过多：场地程序没有在处理。", id: "Terlalu banyak tekanan menunggu: program venue tidak mengambilnya." }) });
    await logAdmin(req, { targetType: "system", action: "karaoke_control", entityType: "settings", description: `Song system button: ${control}` });
    emitLiveUpdate("/api/reborn/song-queue", { action: "CONTROL" });
    res.json({ ok: true });
  }));
  // Buttons for the member whose own app song is playing: pause / play, mute, volume of the music and the microphone, tone and analog (the singer's own voice). Skip and repeat stay with the person whose song it is (and staff).
  const MEMBER_BOX_CONTROLS = new Set(["voice", "pause", "mute", "musicUp", "musicDown", "micUp", "micDown", "toneDown", "toneNormal", "toneUp"]);
  const MEMBER_PRESS_GAP_MS = 1200;
  const lastMemberPress = new Map<string, number>();
  app.post("/api/reborn/songs/box-control", requireAuth, async (req, res) => {
    const userId = getUserId(req)!;
    const control = req.body?.action;
    if (!isBoxControl(control) || !MEMBER_BOX_CONTROLS.has(control)) return res.status(400).json({ message: tr(req, { en: "Unknown button", zh: "未知按钮", id: "Tombol tidak dikenal" }) });
    if (!(await activeCheckin(userId).catch(() => null))) return res.status(403).json({ needTable: true, message: tr(req, { en: "Scan the QR code on your table first to use the controls.", zh: "请先扫描桌上的二维码再使用控制。", id: "Pindai kode QR di mejamu dulu untuk memakai kontrol." }) });
    const key = String(await rebornCompanyId(req));
    if (!isBoxOnline(key)) return res.status(503).json({ message: tr(req, { en: "The song system is offline.", zh: "点歌系统离线。", id: "Sistem lagu offline." }) });
    // A member controls only the song they chose in the app, while it is playing; songs ordered on the song system itself and other people's songs are for staff and admins (Admin › Requests).
    const playingNow = await songNowPlaying(await rebornCompanyId(req));
    if (!playingNow || playingNow.userId !== userId) return res.status(403).json({ message: tr(req, { en: "The controls work only while the song you chose in the app is playing.", zh: "只有在你在应用里点的歌正在播放时才能使用控制。", id: "Kontrol hanya berfungsi saat lagu yang kamu pilih di aplikasi sedang diputar." }) });
    // A retried / double-sent tap carries the same command id: it already happened, answer ok and press nothing again.
    if (!pressDedupe.claim(`${key}:${userId}`, req.body?.commandId)) return res.json({ ok: true, deduped: true });
    const last = lastMemberPress.get(userId) || 0;
    if (Date.now() - last < MEMBER_PRESS_GAP_MS) return res.status(429).json({ message: tr(req, { en: "One moment, then press again.", zh: "请稍等片刻再按。", id: "Tunggu sebentar lalu tekan lagi." }) });
    lastMemberPress.set(userId, Date.now());
    // Analog on an app song is kept with the song (the bridge follows it); otherwise the box button is pressed directly.
    // The client sends the voice it wants (set-state), so a second tap that arrives late asks for the same state
    // instead of flipping it back — that flip-back was the "double click".
    const current = control === "voice" ? playingNow : null;
    if (current) await db.update(songRequests).set({ vocal: desiredVocal(current.vocal, req.body?.vocal) }).where(eq(songRequests.id, current.id));
    else if (!boxControls.push(key, control)) return res.status(429).json({ message: tr(req, { en: "Too many presses are waiting.", zh: "等待的按键过多。", id: "Terlalu banyak tombol menunggu." }) });
    emitLiveUpdate("/api/reborn/song-queue", { action: "CONTROL" });
    res.json({ ok: true });
  });
  // Staff re-order the waiting songs (Admin > Requests > the song system's table): the bridge moves the box's list to match.
  const MAX_ORDERED_SONGS = 100;
  app.post("/api/reborn/admin/karaoke/box-order", requireStaff(async (req, res) => {
    const ids = req.body?.ids;
    if (!Array.isArray(ids) || !ids.length || ids.length > MAX_ORDERED_SONGS || !ids.every(isBoxSongId)) return res.status(400).json({ message: tr(req, { en: "Unknown song", zh: "未知歌曲", id: "Lagu tidak dikenal" }) });
    const key = String(await rebornCompanyId(req));
    if (!isBoxOnline(key)) return res.status(503).json({ message: tr(req, { en: "The song system is offline: the program at the venue is not running.", zh: "点歌系统离线：场地的程序没有运行。", id: "Sistem lagu offline: program di venue tidak berjalan." }) });
    if (!boxControls.pushOrder(key, ids)) return res.status(429).json({ message: tr(req, { en: "Too many presses are waiting: the venue program is not taking them.", zh: "等待的按键过多：场地程序没有处理。", id: "Terlalu banyak tombol menunggu: program tidak mengambilnya." }) });
    await logAdmin(req, { targetType: "system", action: "karaoke_box_order", entityType: "settings", description: "Changed the order of the songs on the system" });
    emitLiveUpdate("/api/reborn/song-queue", { action: "CONTROL" });
    res.json({ ok: true });
  }));
  // Remove or move up one song that was ordered on the box itself (admin / staff): the bridge presses Del1 / Pro2 with the box's own number for it.
  app.post("/api/reborn/admin/karaoke/box-song", requireStaff(async (req, res) => {
    const { action, id } = req.body || {};
    if (!isBoxSongAction(action) || !isBoxSongId(id)) return res.status(400).json({ message: tr(req, { en: "Unknown song", zh: "未知歌曲", id: "Lagu tidak dikenal" }) });
    const key = String(await rebornCompanyId(req));
    if (!isBoxOnline(key)) return res.status(503).json({ message: tr(req, { en: "The song system is offline: the program at the venue is not running.", zh: "点歌系统离线：场地的程序没有运行。", id: "Sistem lagu offline: program di tempat tidak berjalan." }) });
    if (!boxControls.pushSong(key, action, id)) return res.status(429).json({ message: tr(req, { en: "Too many presses are waiting: the venue program is not taking them.", zh: "等待的按键过多：场地程序没有处理。", id: "Terlalu banyak tombol menunggu: program tidak mengambilnya." }) });
    await logAdmin(req, { targetType: "system", action: "karaoke_box_song", entityType: "settings", description: `Song on the system: ${action} ${id}` });
    emitLiveUpdate("/api/reborn/song-queue", { action: "CONTROL" });
    res.json({ ok: true });
  }));
  // The box's own touch screen (built-in player): the tables to show (the ones the admin set up: booking-area tables + the extra tables of Admin › QR codes),
  // the most requested songs, and a request made at the box for a table.
  app.get("/api/karaoke/tables", async (req, res) => {
    if (!(await karaokeAuth(req))) return res.status(401).json({ message: "Bad karaoke token" });
    res.set("Cache-Control", "no-store").json({ tables: (await venueTables()).map((t) => t.label) });
  });
  app.get("/api/karaoke/top-songs", async (req, res) => {
    if (!(await karaokeAuth(req))) return res.status(401).json({ message: "Bad karaoke token" });
    const rows = await db.select({ code: songs.karaokeCode, title: songs.title, artist: songs.artist }).from(songs).where(isNotNull(songs.karaokeCode)).orderBy(desc(songs.requestCount), desc(songs.id)).limit(BOX_TOP_SONGS);
    res.set("Cache-Control", "no-store").json({ songs: rows.filter((r) => r.code).map((r) => ({ code: r.code, title: r.title, artist: r.artist || "" })) });
  });
  app.get("/api/karaoke/youtube", async (req, res) => {
    if (!(await karaokeAuth(req))) return res.status(401).json({ message: "Bad karaoke token" });
    res.set("Cache-Control", "no-store").json({ songs: (await searchYoutubeKaraoke(clean(req.query.q, 80))).map((x) => ({ code: x.karaokeCode, title: x.title, artist: x.artist })) });
  });
  app.post("/api/karaoke/request", async (req, res) => {
    if (!(await karaokeAuth(req))) return res.status(401).json({ message: "Bad karaoke token" });
    const cid = await rebornCompanyId(req);
    const table = clean(req.body?.table, MAX_TABLE_LABEL_LENGTH);
    const code = clean(req.body?.code, 40);
    const title = clean(req.body?.title);
    const artist = clean(req.body?.artist);
    if (!table || !code || !title) return res.status(400).json({ message: "Table, song number and title are needed" });
    let [song] = await db.select().from(songs).where(eq(songs.karaokeCode, code)).limit(1);
    if (song) await db.update(songs).set({ requestCount: (song.requestCount || 0) + 1 }).where(eq(songs.id, song.id));
    else [song] = await db.insert(songs).values({ title, titlePinyin: textPinyin(title), artist, artistPinyin: textPinyin(artist), karaokeCode: code, isHit: false, requestCount: 1, createdBy: BOX_REQUESTER }).returning();
    // Same dedupe as app/WhatsApp: this table already has this song waiting (picked on a phone first, or a double-tap
    // on the box screen) → the one already queued is the answer, no second copy joins the queue.
    const { request, isRepeat } = await queueSongOnce({ companyId: cid, userId: BOX_REQUESTER, songId: song.id, title: song.title, artist: song.artist || "", performanceMode: "self", tableLabel: table, vocal: "karaoke", status: "pending" });
    emitLiveUpdate("/api/reborn/song-queue", { action: "QUEUED" });
    emitLiveUpdate("/api/reborn/admin/song-requests", { action: "QUEUED" });
    res.json({ id: request.id, repeat: isRepeat, position: await songQueuePosition(cid, request.id) });
  });
  // Before a bridge presses the box's voice button it claims the change: if a second bridge is also running
  // (POS PC + the box's own app), only the first presses — two presses flip the voice twice, back to where it was.
  app.post("/api/karaoke/vocal-claim", async (req, res) => {
    if (!(await karaokeAuth(req))) return res.status(401).json({ message: "Bad karaoke token" });
    res.set("Cache-Control", "no-store").json({ granted: vocalPressClaim.claim(String(await rebornCompanyId(req)), req.body?.songId, req.body?.vocal, req.body?.claimId) });
  });
  app.get("/api/karaoke/controls", async (req, res) => {
    if (!(await karaokeAuth(req))) return res.status(401).json({ message: "Bad karaoke token" });
    const key = String(await rebornCompanyId(req));
    noteBridge(req, key);
    res.set("Cache-Control", "no-store").json({ commands: boxControls.take(key) });
  });
  app.get("/api/reborn/admin/karaoke/box-playlist", requireStaff(async (req, res) => {
    const key = String(await rebornCompanyId(req));
    const bridges = bridgeRegistry.list(key);
    res.set("Cache-Control", "no-store").json({ online: isBoxOnline(key) || bridges.length > 0, songs: boxStateOf(key), bridges, bridgeCount: bridges.length });
  }));
  // The bridge matches the app's library against the box's whole list and links the songs the box has (library song -> its number on the box).
  app.get("/api/karaoke/library", async (req, res) => {
    if (!(await karaokeAuth(req))) return res.status(401).json({ message: "Bad karaoke token" });
    res.json((await db.select({ id: songs.id, title: songs.title, artist: songs.artist, code: songs.karaokeCode }).from(songs)).slice(0, 20000));
  });
  app.post("/api/karaoke/link", async (req, res) => {
    if (!(await karaokeAuth(req))) return res.status(401).json({ message: "Bad karaoke token" });
    const links = (Array.isArray(req.body?.links) ? req.body.links : []).slice(0, 5000).map((x: any) => ({ id: Number(x?.id), code: x?.code === null ? null : String(x?.code ?? "").trim() })).filter((x: any) => x.id && (x.code === null || x.code));
    for (const link of links) await db.update(songs).set({ karaokeCode: link.code }).where(eq(songs.id, link.id)); // code null = take the link off
    res.json({ linked: links.length });
  });
  app.post("/api/karaoke/songs", async (req, res) => {
    if (!(await karaokeAuth(req))) return res.status(401).json({ message: "Bad karaoke token" });
    res.json(await importKaraokeCatalog(Array.isArray(req.body) ? req.body : req.body?.songs || []));
  });
  // Admin › Requests › Karaoke system: bridge token, online status, song-list import.
  app.get("/api/reborn/admin/karaoke", requireAdmin(async (_req, res) => {
    const rows = await db.select().from(appSettings).where(inArray(appSettings.key, ["karaokeToken", "karaokeLastSeen"]));
    const m = Object.fromEntries(rows.map((r) => [r.key, r.value || ""]));
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(songs).where(isNotNull(songs.karaokeCode));
    res.json({ hasToken: !!m.karaokeToken, lastSeen: m.karaokeLastSeen || null, online: !!m.karaokeLastSeen && Date.now() - new Date(m.karaokeLastSeen).getTime() < 3 * 60_000, linkedSongs: Number(n) || 0 });
  }));
  // One-click setup of the bridge on a venue PC: the program itself (no secrets in it) and a setup file holding this company's address + token.
  // A short address to type on a box or TV: rebornwave.group/overlay downloads the gift overlay app (built by GitHub from tv-overlay/).
  // rebornwave.group/reset: tells the browser to forget the saved copy of the site (cache, service worker, stored data) and opens it again. For a browser that keeps loading.
  app.get("/reset", (_req, res) => {
    res.set({ "Clear-Site-Data": '"cache", "storage"', "Cache-Control": "no-store" }).type("html").send('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="2;url=/"><body style="font-family:sans-serif;background:#0a0714;color:#fff;text-align:center;padding:3rem 1rem"><h2>Cleaned.</h2><p>Opening Reborn Wave again…</p><p><a style="color:#fcd34d" href="/">Open now</a></p></body>');
  });
  // <site>/venue-pc: the offline version of the app for a venue PC (Admin > Settings > Venue server, POS page).
  // <site>/pos-app: the Windows POS app (works on Windows 7 and newer).
  app.get("/pos-app", (_req, res) => res.redirect(302, POS_APP_URL));
  app.get("/venue-pc", (_req, res) => res.redirect(302, VENUE_PACK_URL));
  // The box app is handed over by this server itself (not a redirect to GitHub): an old Android browser on a karaoke box often cannot open GitHub's download address ("download error").
  let overlayApk: { bytes: Buffer; at: number } | null = null;
  const OVERLAY_APK_KEPT_MS = 5 * 60_000;
  app.get(["/overlay", "/overlay.apk"], async (_req, res) => {
    try {
      if (!overlayApk || Date.now() - overlayApk.at > OVERLAY_APK_KEPT_MS) {
        const answer = await fetch(OVERLAY_APK_URL, { signal: AbortSignal.timeout(30_000) });
        if (!answer.ok) throw new Error(`GitHub answered ${answer.status}`);
        overlayApk = { bytes: Buffer.from(await answer.arrayBuffer()), at: Date.now() };
      }
      res.set({ "Content-Type": "application/vnd.android.package-archive", "Content-Disposition": "attachment; filename=reborn-tv-overlay.apk", "Content-Length": String(overlayApk.bytes.length), "Cache-Control": "no-store" }).send(overlayApk.bytes);
    } catch (error) {
      console.error("overlay apk", error);
      res.redirect(302, OVERLAY_APK_URL); // the old way, if our copy could not be made
    }
  });
  app.get("/api/karaoke/bridge.mjs", async (_req, res) => {
    try {
      const fs = await import("node:fs/promises");
      const path = await import("node:path");
      res.type("text/javascript").set("Cache-Control", "no-store").send(await fs.readFile(path.join(process.cwd(), "venue", "karaoke-bridge.mjs"), "utf8"));
    } catch { res.status(404).send("Not found"); }
  });
  // The bridge rewritten for Node.js 12 (Windows 7): built by venue/build-legacy.mjs.
  app.get("/api/karaoke/bridge-legacy.cjs", async (_req, res) => {
    try {
      const fs = await import("node:fs/promises");
      const path = await import("node:path");
      res.type("text/javascript").set("Cache-Control", "no-store").send(await fs.readFile(path.join(process.cwd(), "venue", "legacy", "karaoke-bridge-legacy.cjs"), "utf8"));
    } catch { res.status(404).send("Not found"); }
  });
  // Setup script for an Android TV running the karaoke bridge inside Termux: curl -fsSL <site>/api/karaoke/android-setup.sh | bash (no token inside; it asks for it).
  app.get("/api/karaoke/android-setup.sh", async (_req, res) => {
    try {
      const fs = await import("node:fs/promises");
      const path = await import("node:path");
      res.type("text/plain").set("Cache-Control", "no-store").send(await fs.readFile(path.join(process.cwd(), "venue", "android-tv-setup.sh"), "utf8"));
    } catch { res.status(404).send("Not found"); }
  });
  // The venue bridge token (shared by the karaoke and camera bridges): the saved one, or a new one made now.
  const venueBridgeToken = async () => {
    const [saved] = await db.select().from(appSettings).where(eq(appSettings.key, "karaokeToken"));
    if (saved?.value) return saved.value;
    const token = randomVenueCode() + randomVenueCode() + randomVenueCode() + randomVenueCode();
    await db.insert(appSettings).values({ key: "karaokeToken", value: token, updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value: token, updatedAt: new Date() } });
    return token;
  };
  app.get("/api/camera/bridge.mjs", async (_req, res) => {
    try {
      const fs = await import("node:fs/promises");
      const path = await import("node:path");
      res.type("text/javascript").set("Cache-Control", "no-store").send(await fs.readFile(path.join(process.cwd(), "venue", "camera-bridge.mjs"), "utf8"));
    } catch { res.status(404).send("Not found"); }
  });
  // POST because it carries the camera passwords; they are put into the file and not kept.
  app.post("/api/reborn/admin/security/camera-setup-file", requireAdmin(async (req, res) => {
    const cameras = cleanSetupCameras(req.body?.cameras);
    if (!cameras) return res.status(400).json({ message: tr(req, { en: "Add at least one camera with its address, user name and password", zh: "请至少添加一个摄像头，并填写地址、用户名和密码", id: "Tambahkan minimal satu kamera dengan alamat, nama pengguna dan kata sandi" }) });
    const bat = cameraSetupBat({ cloudUrl: publicBase(req), token: await venueBridgeToken(), tenantSlug: currentTenant()?.slug || "", cameras });
    await logAdmin(req, { targetType: "system", action: "camera_setup_file", entityType: "settings", description: `Downloaded the camera bridge setup file (${cameras.length} camera(s))` });
    res.set({ "Content-Type": "application/octet-stream", "Content-Disposition": 'attachment; filename="Start-Camera-Bridge.bat"', "Cache-Control": "no-store" }).send(bat);
  }));
  app.get("/api/reborn/admin/karaoke/setup-file", requireAdmin(async (req, res) => {
    const token = await venueBridgeToken();
    const isLegacy = req.query.legacy === "1";
    const setup = { cloudUrl: publicBase(req), token, tenantSlug: currentTenant()?.slug || "" };
    await logAdmin(req, { targetType: "system", action: "karaoke_setup_file", entityType: "settings", description: `Downloaded the karaoke bridge setup file${isLegacy ? " (Windows 7)" : ""}` });
    res.set({ "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${isLegacy ? "Start-Karaoke-Bridge-Win7.bat" : "Start-Karaoke-Bridge.bat"}"`, "Cache-Control": "no-store" }).send(isLegacy ? karaokeSetupLegacyBat(setup) : karaokeSetupBat(setup));
  }));
  // The POS Windows app runs the song program itself (POS > Song system on this PC): it asks for the link instead of a setup file. POST: it carries the key.
  app.post("/api/reborn/admin/karaoke/pos-link", requireAdmin(async (req, res) => {
    const token = await venueBridgeToken();
    await logAdmin(req, { targetType: "system", action: "karaoke_pos_link", entityType: "settings", description: "Linked the POS app to the song system" });
    res.set("Cache-Control", "no-store").json({ token, tenantSlug: currentTenant()?.slug || "" });
  }));
  // The song-system box (the Android app on it) shows a 6-digit code; the admin types it here and the box receives this company's address and key by itself.
  app.post("/api/reborn/admin/karaoke/pair", requireAdmin(async (req, res) => {
    const code = String(req.body?.code ?? "").replace(/\s/g, "");
    if (!isTvCode(code)) return res.status(400).json({ message: tr(req, { en: "Enter the 6-digit code shown on the box", zh: "请输入点歌机上显示的6位代码", id: "Masukkan kode 6 digit yang tampil di mesin" }) });
    const linked = linkKaraokeBox(code, { token: await venueBridgeToken(), cloudUrl: publicBase(req), tenantSlug: currentTenant()?.slug || "" });
    if (!linked) return res.status(404).json({ message: tr(req, { en: "That code is not on any box (it may have expired: open the app on the box again for a new one)", zh: "没有机器显示这个代码（可能已过期：请重新打开机器上的应用获取新代码）", id: "Kode itu tidak ada di mesin mana pun (mungkin kedaluwarsa: buka lagi aplikasi di mesin untuk kode baru)" }) });
    await logAdmin(req, { targetType: "system", action: "karaoke_pair", entityType: "settings", description: "Linked a song-system box by code" });
    res.json({ ok: true, message: tr(req, { en: "Box linked", zh: "已链接机器", id: "Mesin terhubung" }) });
  }));
  app.post("/api/reborn/admin/karaoke/token", requireAdmin(async (req, res) => {
    const token = randomVenueCode() + randomVenueCode() + randomVenueCode() + randomVenueCode();
    await db.insert(appSettings).values({ key: "karaokeToken", value: token, updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value: token, updatedAt: new Date() } });
    await logAdmin(req, { targetType: "system", action: "karaoke_token", entityType: "settings", description: "Made a new karaoke bridge token" });
    res.json({ token, message: tr(req, { en: "New token made — the old one stops working", zh: "已生成新令牌——旧令牌失效", id: "Token baru dibuat — token lama tidak berlaku" }) });
  }));
  // Paste the karaoke system's song list: one song per line "code, title, artist" (tab or comma).
  app.post("/api/reborn/admin/karaoke/import", requireAdmin(async (req, res) => {
    const lines = String(req.body?.text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const list = lines.map((l) => { const [code, title, ...rest] = l.split(/\t|,|;|\|/).map((x) => x.trim()); return { code, title, artist: rest.join(" ").trim() }; });
    const r = await importKaraokeCatalog(list);
    res.json({ ...r, message: tr(req, { en: "{n} songs read · {l} linked to the library · {a} added", zh: "读取 {n} 首 · 关联 {l} 首 · 新增 {a} 首", id: "{n} lagu dibaca · {l} ditautkan · {a} ditambahkan" }, { n: r.received, l: r.linked, a: r.added }) });
  }));

  // Everyone sees the queue: who's singing now (table + first name) and every waiting song.
  app.get("/api/reborn/song-queue", requireAuth, async (req, res) => {
    const cid = await rebornCompanyId(req);
    res.json({ ...(await songQueueBoard(cid, getUserId(req))), boxQueue: boxStateOf(String(cid)).filter((x) => !x.app), boxPlayingHidden: boxHiddenOf(String(cid)) }); // + what was ordered on the song system by hand
  });
  // The singer cuts their own song short, or plays it again, while it is on (no one else's, no confirmation needed).
  const mySongOn = async (req: Request) => {
    const cid = await rebornCompanyId(req);
    const current = await songNowPlaying(cid);
    return current && current.id === Number(req.params.id) && current.userId === getUserId(req) ? { cid, current } : null;
  };
  const notYourSong = (req: Request) => tr(req, { en: "Only the song you are singing now can be skipped or repeated.", zh: "只能跳过或重播你正在唱的歌。", id: "Hanya lagu yang sedang kamu nyanyikan yang bisa dilewati atau diulang." });
  app.post("/api/reborn/songs/my-requests/:id/skip", requireAuth, async (req, res) => {
    const mine = await mySongOn(req);
    if (!mine) return res.status(400).json({ message: notYourSong(req) });
    await advanceSongQueue(mine.cid, "skip", getUserId(req));
    res.json({ message: tr(req, { en: "Skipped", zh: "已跳过", id: "Dilewati" }) });
  });
  app.post("/api/reborn/songs/my-requests/:id/repeat", requireAuth, async (req, res) => {
    const mine = await mySongOn(req);
    if (!mine) return res.status(400).json({ message: notYourSong(req) });
    await db.update(songRequests).set({ repeatCount: sql`${songRequests.repeatCount} + 1` }).where(eq(songRequests.id, mine.current.id));
    emitLiveUpdate("/api/reborn/song-queue", { action: "REPEAT" });
    res.json({ message: tr(req, { en: "Playing it again", zh: "重新播放", id: "Diputar ulang" }) });
  });
  // The singer switches their own voice on / off for their song, waiting or on now: the bridge presses the box's button.
  app.post("/api/reborn/songs/my-requests/:id/vocal", requireAuth, async (req, res) => {
    const cid = await rebornCompanyId(req);
    const [row] = await db.select().from(songRequests).where(and(eq(songRequests.id, Number(req.params.id)), eq(songRequests.companyId, cid), eq(songRequests.userId, getUserId(req)!), inArray(songRequests.status, ["pending", "playing"])));
    if (!row) return res.status(404).json({ message: tr(req, { en: "That song is not waiting or playing any more.", zh: "这首歌已不在等待或播放中。", id: "Lagu itu sudah tidak menunggu atau diputar." }) });
    const vocal = req.body?.vocal === "original" ? "original" : "karaoke";
    await db.update(songRequests).set({ vocal }).where(eq(songRequests.id, row.id));
    emitLiveUpdate("/api/reborn/song-queue", { action: "VOCAL" });
    res.json({ vocal, message: vocal === "original" ? tr(req, { en: "Singer's voice on", zh: "原唱已开启", id: "Suara penyanyi aktif" }) : tr(req, { en: "Singer's voice off", zh: "原唱已关闭", id: "Suara penyanyi mati" }) });
  });
  // A member takes back their own song that hasn't started yet.
  app.post("/api/reborn/songs/my-requests/:id/cancel", requireAuth, async (req, res) => {
    const [row] = await db.update(songRequests).set({ status: "cancelled", adminNote: "Cancelled by member" })
      .where(and(eq(songRequests.id, Number(req.params.id)), eq(songRequests.userId, getUserId(req)!), eq(songRequests.status, "pending"))).returning();
    if (!row) return res.status(400).json({ message: tr(req, { en: "This song can't be cancelled any more", zh: "这首歌已无法取消", id: "Lagu ini tidak bisa dibatalkan lagi" }) });
    emitLiveUpdate("/api/reborn/song-queue", { action: "CANCELLED" });
    emitLiveUpdate("/api/reborn/admin/song-requests", { action: "CANCELLED" });
    res.json({ message: tr(req, { en: "Song removed from the queue", zh: "已从队列移除", id: "Lagu dihapus dari antrean" }) });
  });
  // Staff: the song on now is done → next song in the fair queue (skip = cut it short).
  app.post("/api/reborn/admin/song-queue/next", requireStaff(async (req, res) => {
    const skip = req.body?.skip === true;
    const r = await advanceSongQueue(await rebornCompanyId(req), skip ? "skip" : "done", getUserId(req));
    if (r.finished) await logAdmin(req, { targetUserId: r.finished.userId, targetType: "song_request", targetId: String(r.finished.id), action: skip ? "skip" : "done", entityType: "song_request", description: `${skip ? "Skipped" : "Finished"} "${r.finished.title}"` });
    res.json({ message: r.playing ? tr(req, { en: "Now playing: {song}", zh: "正在播放：{song}", id: "Sedang diputar: {song}" }, { song: r.playing.title }) : tr(req, { en: "The queue is empty", zh: "队列已空", id: "Antrean kosong" }), playing: r.playing });
  }));
  // Staff: cancel one waiting song, or every waiting song of a table / member (they're leaving).
  app.post("/api/reborn/admin/song-requests/:id/cancel", requireStaff(async (req, res) => {
    const note = String(req.body?.note || "").trim() || "Cancelled by staff";
    const [row] = await db.update(songRequests).set({ status: "rejected", adminNote: note, adminId: getUserId(req) })
      .where(and(eq(songRequests.id, Number(req.params.id)), inArray(songRequests.status, ["pending", "playing"]))).returning();
    if (!row) return res.status(404).json({ message: tr(req, { en: "Not found", zh: "未找到", id: "Tidak ditemukan" }) });
    await logAdmin(req, { targetUserId: row.userId, targetType: "song_request", targetId: String(row.id), action: "cancel", entityType: "song_request", description: `Cancelled "${row.title}" (${note})` });
    emitLiveUpdate("/api/reborn/song-queue", { action: "CANCELLED" });
    emitLiveUpdate("/api/reborn/songs/my-requests", { action: "CANCELLED" });
    res.json({ message: tr(req, { en: "Song cancelled", zh: "已取消这首歌", id: "Lagu dibatalkan" }) });
  }));
  // Admin panel (staff, managers, admin): pause / resume the song queue. Resume starts the next song if nothing is on.
  app.post("/api/reborn/admin/song-queue/pause", requireStaff(async (req, res) => {
    const paused = req.body?.paused !== false;
    const cid = await rebornCompanyId(req);
    await setSongQueuePaused(paused);
    let playing: any = null;
    if (!paused && !(await songNowPlaying(cid))) playing = (await advanceSongQueue(cid, "done", getUserId(req))).playing;
    await logAdmin(req, { targetType: "song_request", action: paused ? "pause_queue" : "resume_queue", entityType: "song_request", description: paused ? "Paused the song queue" : "Resumed the song queue" });
    emitLiveUpdate("/api/reborn/song-queue", { action: paused ? "PAUSED" : "RESUMED" });
    emitLiveUpdate("/api/reborn/admin/song-requests", { action: paused ? "PAUSED" : "RESUMED" });
    res.json({ paused, playing, message: paused
      ? tr(req, { en: "Song queue paused", zh: "点歌队列已暂停", id: "Antrean lagu dijeda" })
      : tr(req, { en: "Song queue resumed", zh: "点歌队列已继续", id: "Antrean lagu dilanjutkan" }) });
  }));
  // Admin panel (staff, managers, admin): move a waiting song to the front — it plays right after the song on now.
  app.post("/api/reborn/admin/song-requests/:id/play-next", requireStaff(async (req, res) => {
    const [row] = await db.update(songRequests).set({ bumpedAt: new Date(), adminId: getUserId(req) })
      .where(and(eq(songRequests.id, Number(req.params.id)), eq(songRequests.status, "pending"))).returning();
    if (!row) return res.status(404).json({ message: tr(req, { en: "This song isn't waiting any more", zh: "这首歌已不在排队中", id: "Lagu ini sudah tidak dalam antrean" }) });
    await logAdmin(req, { targetUserId: row.userId, targetType: "song_request", targetId: String(row.id), action: "play_next", entityType: "song_request", description: `Moved "${row.title}" to play next` });
    emitLiveUpdate("/api/reborn/song-queue", { action: "MOVED" });
    emitLiveUpdate("/api/reborn/songs/my-requests", { action: "QUEUE_MOVED" });
    emitLiveUpdate("/api/reborn/admin/song-requests", { action: "MOVED" });
    res.json({ message: tr(req, { en: "\"{song}\" plays next", zh: "「{song}」将下一首播放", id: "\"{song}\" diputar berikutnya" }, { song: row.title }) });
  }));
  app.post("/api/reborn/admin/song-queue/cancel-group", requireStaff(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const table = String(req.body?.table || "").trim();
    const userId = String(req.body?.userId || "").trim();
    if (!table && !userId) return res.status(400).json({ message: tr(req, { en: "Pick a table or member", zh: "请选择桌位或会员", id: "Pilih meja atau member" }) });
    // The queue knows each song's current table (check-in), so match on that.
    const ids = (await fairSongQueue(cid)).filter((r) => (table ? (r.table || r.tableLabel) === table : r.userId === userId)).map((r) => r.id);
    if (ids.length) await db.update(songRequests).set({ status: "rejected", adminNote: "Customer left — cancelled by staff", adminId: getUserId(req) }).where(and(inArray(songRequests.id, ids), eq(songRequests.status, "pending")));
    await logAdmin(req, { targetUserId: userId || undefined, targetType: "song_request", action: "cancel_group", entityType: "song_request", description: `Cancelled ${ids.length} waiting song(s) for ${table ? `table ${table}` : `member ${userId}`}` });
    emitLiveUpdate("/api/reborn/song-queue", { action: "CANCELLED" });
    emitLiveUpdate("/api/reborn/songs/my-requests", { action: "CANCELLED" });
    res.json({ message: tr(req, { en: "{n} waiting songs cancelled", zh: "已取消 {n} 首排队中的歌", id: "{n} lagu dalam antrean dibatalkan" }, { n: ids.length }), count: ids.length });
  }));
  app.post("/api/reborn/admin/song-requests/:id", requireStaff(async (req, res) => {
    const adminId = getUserId(req)!;
    const approve = req.body?.approve !== false;
    const comment = String(req.body?.comment || "").trim() || null;
    const [prev] = await db.select({ userId: songRequests.userId, tableLabel: songRequests.tableLabel }).from(songRequests).where(eq(songRequests.id, Number(req.params.id))).limit(1);
    const seat = prev ? await activeCheckin(prev.userId).catch(() => null) : null;
    const [row] = await db.update(songRequests).set({ status: approve ? "confirmed" : "rejected", confirmedAt: new Date(), adminId, adminNote: comment, tableLabel: seat?.tableLabel || prev?.tableLabel || null }).where(eq(songRequests.id, Number(req.params.id))).returning();
    await logAdmin(req, { targetUserId: row?.userId, targetType: "song_request", targetId: req.params.id, action: approve ? "approve" : "reject", entityType: "song_request", description: `${approve ? "Confirmed" : "Rejected"} song "${row?.title}"${comment ? ` (${comment})` : ""}` });
    await notifyUserI18n(row?.userId, "song_request_update", (lang) => ({
      title: approve ? pick(lang, { en: "Song request confirmed", zh: "点歌已确认", id: "Permintaan lagu dikonfirmasi" }) : pick(lang, { en: "Song request update", zh: "点歌请求有更新", id: "Kabar permintaan lagu" }),
      body: `${row?.title || pick(lang, { en: "Your song", zh: "你的歌曲", id: "Lagumu" })}${comment ? ` · ${comment}` : ""}`,
    }), { path: "/songs", songRequestId: row?.id, status: row?.status });
    // Tell the member on WhatsApp too.
    if (row?.userId) {
      const phone = await memberWaPhone(row.userId);
      if (phone) {
        const lang = await langForPhone(phone, row.userId);
        const song = [row.title, row.artist].filter(Boolean).join(" — ");
        const msg = waText(lang, approve ? "songConfirmed" : "songRejected", { song, note: comment ? ` (${comment})` : "" });
        sendToMember(phone, msg, row.userId).then((ok) => { if (!ok) console.warn(`[wa] song request #${row.id}: WhatsApp not delivered to ${phone}`); }).catch(() => {});
      }
    }
    emitLiveUpdate("/api/reborn/songs/my-requests", { action: approve ? "CONFIRMED" : "REJECTED" });
    res.json(row);
  }));
  app.post("/api/reborn/admin/songs", requireStaff(async (req, res) => {
    const adminId = getUserId(req)!; const b = req.body || {};
    const [row] = await db.insert(songs).values({
      title: b.title || "New song", titlePinyin: b.titlePinyin || "", artist: b.artist || "", artistPinyin: b.artistPinyin || "",
      spotifyUrl: b.spotifyUrl || null, artistPhoto: b.artistPhoto || null, isHit: b.isHit !== false, requestCount: Number(b.requestCount) || 0, createdBy: adminId,
    }).returning();
    res.json(row);
  }));
  app.put("/api/reborn/admin/songs/:id", requireStaff(async (req, res) => {
    const id = Number(req.params.id); const b = req.body || {}; const patch: any = {};
    for (const k of ["title", "titlePinyin", "artist", "artistPinyin", "spotifyUrl", "artistPhoto"]) if (b[k] !== undefined) patch[k] = b[k];
    if (b.isHit !== undefined) patch.isHit = !!b.isHit;
    if (b.requestCount !== undefined) patch.requestCount = Number(b.requestCount);
    const [row] = await db.update(songs).set(patch).where(eq(songs.id, id)).returning();
    res.json(row);
  }));
  app.delete("/api/reborn/admin/songs/:id", requireStaff(async (req, res) => {
    await db.delete(songs).where(eq(songs.id, Number(req.params.id)));
    res.json({ message: tr(req, { en: "Deleted", zh: "已删除", id: "Dihapus" }) });
  }));

  // Admin: KOS gift catalog + KGOLD settings
  app.get("/api/reborn/admin/gifttypes", requireAdmin(async (req, res) => {
    const cid = await rebornCompanyId(req);
    await seedGiftTypesIfEmpty(cid);
    res.json(await db.select().from(kosGiftTypes).where(eq(kosGiftTypes.companyId, cid)).orderBy(kosGiftTypes.kgoldCost, kosGiftTypes.sortOrder, kosGiftTypes.id));
  }));
  app.post("/api/reborn/admin/gifttypes", requireAdmin(async (req, res) => {
    const b = req.body || {};
    const [row] = await db.insert(kosGiftTypes).values({
      companyId: await rebornCompanyId(req),
      name: b.name || "New gift", emoji: b.emoji || "🎁", imageUrl: b.imageUrl || null,
      animation: b.animation || "pop", kgoldCost: Number(b.kgoldCost) || 100, active: b.active !== false, sortOrder: Number(b.sortOrder) || 0,
    }).returning();
    res.json(row);
  }));
  app.put("/api/reborn/admin/gifttypes/:id", requireAdmin(async (req, res) => {
    const id = Number(req.params.id); const b = req.body || {}; const patch: any = {};
    const cid = await rebornCompanyId(req);
    for (const k of ["name", "emoji", "imageUrl", "animation"]) if (b[k] !== undefined) patch[k] = b[k];
    if (b.kgoldCost !== undefined) patch.kgoldCost = Number(b.kgoldCost);
    if (b.sortOrder !== undefined) patch.sortOrder = Number(b.sortOrder);
    if (b.active !== undefined) patch.active = !!b.active;
    const [row] = await db.update(kosGiftTypes).set(patch).where(and(eq(kosGiftTypes.id, id), eq(kosGiftTypes.companyId, cid))).returning();
    res.json(row);
  }));
  app.delete("/api/reborn/admin/gifttypes/:id", requireAdmin(async (req, res) => {
    const cid = await rebornCompanyId(req);
    await db.delete(kosGiftTypes).where(and(eq(kosGiftTypes.id, Number(req.params.id)), eq(kosGiftTypes.companyId, cid)));
    res.json({ message: tr(req, { en: "Deleted", zh: "已删除", id: "Dihapus" }) });
  }));

  // App download links (public): the home page shows a button for each one that's set,
  // and /download/android|ios forward to the current link so shared links never go stale.
  app.get("/api/public/app-links", async (_req, res) => {
    const s = await getSettings();
    res.set("Cache-Control", "no-cache").json({ android: !!s.appAndroidUrl, ios: !!s.appIosUrl });
  });
  app.get("/download/:platform", async (req, res) => {
    const s = await getSettings();
    const url = req.params.platform === "ios" ? s.appIosUrl : req.params.platform === "android" ? s.appAndroidUrl : "";
    if (/^https?:\/\//i.test(url)) return res.redirect(302, url);
    res.redirect(302, "/login");
  });
  // App Links / Universal Links: lets a table QR (https://…/kos?table=…) scanned
  // with the phone camera open straight in the installed app. Needs the Android
  // signing-cert SHA-256 (ANDROID_CERT_SHA256, comma-separated) and the Apple
  // Team ID (APPLE_TEAM_ID) — without them phones just open the website.
  app.get("/.well-known/assetlinks.json", (_req, res) => {
    const fingerprints = String(process.env.ANDROID_CERT_SHA256 || "").split(",").map((f) => f.trim().toUpperCase()).filter(Boolean);
    res.type("application/json").json(fingerprints.length ? [{
      relation: ["delegate_permission/common.handle_all_urls"],
      target: { namespace: "android_app", package_name: process.env.ANDROID_PACKAGE || "com.zensee.rebornwavegroup", sha256_cert_fingerprints: fingerprints },
    }] : []);
  });
  app.get(["/.well-known/apple-app-site-association", "/apple-app-site-association"], (_req, res) => {
    const team = String(process.env.APPLE_TEAM_ID || "").trim();
    const appID = `${team}.${process.env.IOS_BUNDLE_ID || "com.zensee.rebornwavegroup"}`;
    res.type("application/json").json({ applinks: { apps: [], details: team ? [{ appID, appIDs: [appID], paths: ["/kos", "/kos*"], components: [{ "/": "/kos*" }] }] : [] } });
  });

  // Keys the main admin saves in the website instead of the host's variables (AES-256-GCM in the database, see server/secrets.ts).
  // They belong to the platform, so only the platform's own main admin sees them; a value is never sent back, only whether it is set.
  const secretsGuard = (handler: (req: Request, res: Response, name?: string) => Promise<any>) => requireAdmin(async (req, res) => {
    if (currentTenant()) return res.status(403).json({ message: tr(req, { en: "Only the platform's main admin can change these keys.", zh: "只有平台主管理员可以更改这些密钥。", id: "Hanya admin utama platform yang dapat mengubah kunci ini." }) });
    const name = String(req.params.name || "");
    if (name && !isSecretName(name)) return res.status(404).json({ message: tr(req, { en: "Unknown key.", zh: "未知的密钥。", id: "Kunci tidak dikenal." }) });
    const { mainAdminPassword } = await getSettings();
    if (req.method !== "GET" && !(await verifyMainAdminPassword(String(req.body?.password || ""), mainAdminPassword))) return res.status(403).json({ message: tr(req, { en: "Wrong main-admin password.", zh: "主管理员密码错误。", id: "Kata sandi admin utama salah." }) });
    return handler(req, res, name);
  });
  app.get("/api/reborn/admin/secrets", secretsGuard(async (_req, res) => res.json({ canSave: canSaveSecrets(), keys: secretStates() })));
  app.post("/api/reborn/admin/secrets/:name", secretsGuard(async (req, res, name) => {
    if (!canSaveSecrets()) return res.status(409).json({ message: tr(req, { en: "The server has no SESSION_SECRET or SECRETS_KEY to lock keys with.", zh: "服务器没有 SESSION_SECRET 或 SECRETS_KEY 来加密密钥。", id: "Server tidak punya SESSION_SECRET atau SECRETS_KEY untuk mengunci kunci." }) });
    const value = String(req.body?.value || "").trim();
    if (!value || value.length > 4000) return res.status(400).json({ message: tr(req, { en: "Type the key first.", zh: "请先输入密钥。", id: "Ketik kuncinya dulu." }) });
    await saveSecret(name as any, value, getUserId(req));
    await logAdmin(req, { targetType: "settings", action: "secret_save", entityType: "settings", description: `Saved key ${name} in the website` });
    res.json({ ok: true });
  }));
  app.post("/api/reborn/admin/secrets/:name/remove", secretsGuard(async (req, res, name) => {
    await removeSecret(name as any);
    await logAdmin(req, { targetType: "settings", action: "secret_remove", entityType: "settings", description: `Removed key ${name} from the website` });
    res.json({ ok: true });
  }));

  app.get("/api/reborn/admin/settings", requireAdmin(async (_req, res) => {
    const { mainAdminPassword, ...settings } = await getSettings();
    res.json({ ...settings, mainAdminPassword: "", mainAdminPasswordSet: !!mainAdminPassword });
  }));
  // Every table of the venue (booking areas + the extra tables of Admin › QR codes), so the "Songs by table" board lists them all, with or without songs.
  app.get("/api/reborn/admin/song-tables", requireStaff(async (_req, res) => {
    res.set("Cache-Control", "no-store").json({ tables: (await venueTables()).map((t) => ({ label: t.label, area: t.area })) });
  }));
  app.post("/api/reborn/admin/song-queue/switches", requireStaff(async (req, res) => {
    if (typeof req.body?.tables === "boolean") await setSongSwitch(SONG_TABLES_KEY, req.body.tables);
    if (typeof req.body?.system === "boolean") await setSongSwitch(SONG_SYSTEM_KEY, req.body.system);
    emitLiveUpdate("/api/reborn/song-queue", { action: "SWITCHES" });
    emitLiveUpdate("/api/reborn/admin/song-requests", { action: "SWITCHES" });
    res.json({ ...(await songSwitches()), message: tr(req, { en: "Saved", zh: "已保存", id: "Tersimpan" }) });
  }));
  app.post("/api/reborn/admin/settings", requireAdmin(async (req, res) => {
    const allowed = ["referralOn", "referralPercent", "referralHoldHours", "appDiscountOn", "appDiscountPercent", "receiptQrKind", "receiptQrLink", "receiptQrCaption", "wifiName", "wifiPassword", "wifiSecurity", "appOrdersAutoAccept", "petName", "petImageUrl", "petEggImageUrl", "giftFeePercent", "kgoldPerRp", "minBuyKgold", "minCashoutRp", "taxPercent", "serviceFeePercent", "clubName", "receiptLogoUrl", "receiptFooter", "posAutoPrint", "bookingImageUrl", "bookingNote", "bookingTables", "bookingAreas", "googleReviewUrl", "businessAddress", "businessMapUrl", "houseReferralUserId", "spinPoolPercent", "spinPoolMin", "spinTokenCost", "spinAssumedBill", "mainAdminPassword", "songRequestModeEnabled", "songQueueOrder", "songQueueMode", "songsPerTurn", "songLookahead", "timezone", "bottleExpiryDays", "payrollDay", "payrollStartDay", "overtimeHourlyRate", "allowNegativeStock", "bookingTableDayLock", "bookingAskHours", "bookingAskSpecial", "bookingLastTime", "appAndroidUrl", "appIosUrl", "giftLevelSenderBase", "giftLevelSenderGrowth", "giftLevelSenderList", "giftLevelReceiverBase", "giftLevelReceiverGrowth", "giftLevelReceiverList"];
    for (const k of allowed) {
      if (req.body?.[k] !== undefined) {
        let v = String(req.body[k]);
        if (k === "mainAdminPassword") {
          if (!v.trim()) continue; // the screen sends it empty unless a new one was typed: keep the saved one
          if (v.length < MIN_MAIN_ADMIN_PASSWORD_LENGTH) return res.status(400).json({ message: tr(req, { en: "The main-admin password needs at least 8 characters.", zh: "主管理员密码至少需要 8 个字符。", id: "Kata sandi admin utama minimal 8 karakter." }) });
          v = await hashSecret(v);
        }
        if (k === "songQueueOrder") v = cleanSongQueueOrder(req.body[k]);
        if (k === "songQueueMode") v = req.body[k] === "table" ? "table" : "user";
        if (k === "songsPerTurn") v = String(Math.min(3, Math.max(1, Math.floor(Number(req.body[k]) || 2))));
        if (k === "spinPoolMin") v = String(Math.max(1000000, Number(req.body[k]) || 1000000)); // floor 1,000,000
        if (k === "spinPoolPercent") v = String(Math.max(0, Math.min(100, Number(req.body[k]) || 0)));
        await db.insert(appSettings).values({ key: k, value: v, updatedAt: new Date() })
          .onConflictDoUpdate({ target: appSettings.key, set: { value: v, updatedAt: new Date() } });
      }
    }
    if (req.body?.loyalty && typeof req.body.loyalty === "object") {
      const loyalty = req.body.loyalty;
      const clean = {
        pointsSpendRp: Math.max(1, Number(loyalty.pointsSpendRp) || 1000),
        rewardsEnabled: loyalty.rewardsEnabled !== false,
        tiers: Array.isArray(loyalty.tiers) ? loyalty.tiers.slice(0, 20) : [],
      };
      await db.execute(sql`UPDATE bridge_company_settings s SET config=jsonb_set(COALESCE(s.config,'{}'::jsonb),'{loyalty}',${JSON.stringify(clean)}::jsonb,true), updated_at=now() FROM bridge_companies c WHERE s.company_id=c.id AND c.slug=${homeCompanySlug()}`);
    }
    if (req.body?.timezone !== undefined) setBookingTimezone(String(req.body.timezone));
    if (req.body?.bookingTableDayLock !== undefined) setBookingRules({ tableDayLock: String(req.body.bookingTableDayLock) === "true" });
    if (req.body?.bookingLastTime !== undefined) setBookingRules({ lastBooking: String(req.body.bookingLastTime || "") });
    res.json(await getSettings());
  }));
  // Prize pool status + manual adjust (top-up or set).
  app.get("/api/reborn/admin/spin-pool", requireAdmin(async (_req, res) => {
    const s = await getSettings();
    res.json({ balance: await getSpinPool(), percent: s.spinPoolPercent, min: s.spinPoolMin });
  }));
  app.post("/api/reborn/admin/spin-pool", requireAdmin(async (req, res) => {
    const add = Number(req.body?.add); const set = Number(req.body?.set);
    if (Number.isFinite(set) && req.body?.set !== undefined && req.body?.set !== "") { await setSpinPool(Math.max(0, set)); }
    else if (Number.isFinite(add) && add !== 0) { await adjustSpinPool(add); }
    else return res.status(400).json({ message: tr(req, { en: "Provide 'add' or 'set'", zh: "请填写“增加”或“设定”的数值", id: "Isi nilai 'tambah' atau 'atur'" }) });
    const bal = await getSpinPool();
    await logAdmin(req, { targetType: "spin_pool", action: "adjust", entityType: "spin", description: `Prize pool → RP ${bal.toLocaleString()}` });
    res.json({ balance: bal });
  }));

  // Admin: manage members (search, edit balances, change role)
  const userCols = { id: users.id, firstName: users.firstName, lastName: users.lastName, username: users.username, email: users.email, phoneNumber: users.phoneNumber, role: users.role, credits: users.credits, loyaltyPoints: users.loyaltyPoints, tokens: users.tokens, kgold: users.kgold, referralCode: users.referralCode, membershipCardNumber: users.membershipCardNumber };
  app.get("/api/reborn/admin/users", requireStaff(async (req, res) => {
    const q = String(req.query.q || "").trim();
    const filter = String(req.query.filter || "all"); // all | active | admin
    const sort = String(req.query.sort || "recent"); // recent | tokens
    const cid = await rebornCompanyId(req);
    // Only members of THIS business (bridge_company_members). Reborn has every user enrolled.
    // Someone who signed up since the last restart has no row there yet (rows are filled in at startup) — they belong to this space until they join another business.
    // An account removed with its records kept has its details cleared (see the delete route): it is gone from every list.
    const memberOf = sql`((${users.id} IN (SELECT user_id FROM bridge_company_members WHERE company_id=${cid}) OR ${users.id} NOT IN (SELECT user_id FROM bridge_company_members)) AND NOT (${users.firstName} = 'Removed' AND ${users.lastName} = 'user' AND ${users.email} IS NULL AND ${users.password} IS NULL))`;
    let rows = q.length >= 1
      ? await db.select(userCols).from(users).where(and(memberOf, or(ilike(users.username, `${q}%`), ilike(users.firstName, `${q}%`), ilike(users.lastName, `${q}%`), ilike(users.email, `${q}%`), ilike(users.membershipCardNumber, `${q}%`), ilike(users.referralCode, `${q}%`)))).orderBy(users.firstName).limit(60)
      : await db.select(userCols).from(users).where(memberOf).orderBy(sort === "tokens" ? desc(users.tokens) : desc(users.createdAt)).limit(200);
    if (filter === "active") rows = rows.filter((u: any) => (u.tokens || 0) > 0 || (u.loyaltyPoints || 0) > 0 || Number(u.credits || 0) > 0 || (u.kgold || 0) > 0);
    if (filter === "admin") rows = rows.filter((u: any) => u.role === "admin" || u.role === "staff");
    if (sort === "tokens") rows = [...rows].sort((a: any, b: any) => (b.tokens || 0) - (a.tokens || 0));
    // Whole-base summary (independent of the current page/filter) — scoped to this company.
    const [agg] = await db.select({ count: sql<number>`count(*)`, tokens: sql<number>`coalesce(sum(${users.tokens}),0)`, points: sql<number>`coalesce(sum(${users.loyaltyPoints}),0)` }).from(users).where(memberOf);
    const result = await db.execute(sql`SELECT m.user_id, m.position_id, m.branch_id, m.role AS member_role, p.name position_name, (SELECT sp.staff_kind FROM bridge_staff_profiles sp WHERE sp.company_id=m.company_id AND sp.user_id=m.user_id LIMIT 1) AS staff_kind FROM bridge_company_members m LEFT JOIN bridge_positions p ON p.id=m.position_id WHERE m.company_id=${cid}`);
    const positionRows = (result.rows || result) as any[];
    const partners = await partnerAdminIds();
    const listed = rows.map((u: any) => ({ ...u, partner: partners.includes(u.id), ...(positionRows.find((p) => p.user_id === u.id) || {}) }));
    if (await isSecurityAccount(getUserId(req))) {
      // Security sees who is staff and who is a normal member: no admins or managers, no balances, no contact details.
      const plain = listed.filter((u: any) => u.role !== "admin" && !["manager", "owner", "admin"].includes(u.member_role))
        .map((u: any) => ({ id: u.id, firstName: u.firstName, lastName: u.lastName, username: u.username, role: u.role, profileImageUrl: u.profileImageUrl, membershipCardNumber: u.membershipCardNumber, createdAt: u.createdAt, position_name: u.position_name, member_role: u.member_role, staff_kind: u.staff_kind }));
      return res.json({ users: plain, summary: { totalUsers: plain.length, totalTokens: 0, totalPoints: 0 } });
    }
    res.json({ users: listed, summary: { totalUsers: Number(agg?.count) || 0, totalTokens: Number(agg?.tokens) || 0, totalPoints: Number(agg?.points) || 0 } });
  }));
  // Delete a user (admin only; not yourself).
  // Remove a person from this business. They leave this business's list and lose their staff role; if they belong to no other business the
  // account is erased. A person with records (bookings, bills, log entries…) can't be erased without breaking those records, so their
  // sign-in details are cleared instead — the records stay, the person can no longer log in and is gone from every list.
  app.delete("/api/reborn/admin/users/:id", requireAdmin(async (req, res) => {
    const id = req.params.id;
    if (id === getUserId(req)) return res.status(400).json({ message: tr(req, { en: "You can't delete your own account", zh: "不能删除自己的账户", id: "Kamu tidak bisa menghapus akunmu sendiri" }) });
    const [u] = await db.select().from(users).where(eq(users.id, id));
    if (!u) return res.status(404).json({ message: tr(req, { en: "User not found", zh: "找不到该用户", id: "Pengguna tidak ditemukan" }) });
    const cid = await rebornCompanyId(req);
    const who = u.username || u.email || id;
    await db.delete(bridgeCompanyMembers).where(and(eq(bridgeCompanyMembers.companyId, cid), eq(bridgeCompanyMembers.userId, id)));
    await db.delete(bridgeStaffProfiles).where(and(eq(bridgeStaffProfiles.companyId, cid), eq(bridgeStaffProfiles.userId, id)));
    const [stillMember] = await db.select({ count: sql<number>`count(*)` }).from(bridgeCompanyMembers).where(eq(bridgeCompanyMembers.userId, id));
    let outcome: "left" | "erased" | "cleared" = "left";
    if (Number(stillMember?.count) > 0) {
      await db.update(users).set({ role: "user", updatedAt: new Date() }).where(eq(users.id, id));
    } else {
      try {
        await db.delete(users).where(eq(users.id, id));
        outcome = "erased";
      } catch (error) {
        if ((error as { code?: string })?.code !== "23503") throw error;
        await db.update(users).set({
          email: null, username: null, password: null, googleId: null, appleId: null, phoneNumber: null, membershipCardNumber: null, passwordResetToken: null,
          firstName: "Removed", lastName: "user", role: "user", updatedAt: new Date(),
        }).where(eq(users.id, id));
        outcome = "cleared";
      }
    }
    await logAdmin(req, { targetUserId: outcome === "erased" ? undefined : id, targetType: "user", targetId: id, action: "delete", entityType: "user", oldValues: { name: [u.firstName, u.lastName].filter(Boolean).join(" "), email: u.email, role: u.role }, description: `Removed user ${who} (${outcome})` });
    res.json({ outcome, message: tr(req, { en: "User removed", zh: "用户已移除", id: "Pengguna dihapus" }) });
  }));
  // Main-admin reset: zero every number — member balances/points, the prize pool and the stock count of every
  // inventory item. Keeps users and items (only the numbers change); each stock change is logged as a movement.
  app.post("/api/reborn/admin/reset-numbers", requireAdmin(async (req, res) => {
    const s = await getSettings();
    if (!s.mainAdminPassword) return res.status(400).json({ message: tr(req, { en: "Set a main-admin password in Settings first.", zh: "请先在设置中设定主管理员密码。", id: "Atur kata sandi admin utama di Pengaturan terlebih dahulu." }) });
    if (!(await verifyMainAdminPassword(String(req.body?.password || ""), s.mainAdminPassword))) return res.status(403).json({ message: tr(req, { en: "Wrong main-admin password.", zh: "主管理员密码错误。", id: "Kata sandi admin utama salah." }) });
    const cid = await rebornCompanyId(req);
    const actor = getUserId(req)!;
    const note = "Main-admin reset: stock set to 0";
    // One transaction: the stock count and its movement row are written from the same rows, so a sale in the middle can't skew the log.
    const stockZeroed = await db.transaction(async (tx) => {
      await tx.update(users).set({ tokens: 0, loyaltyPoints: 0, lifetimePoints: 0, credits: "0.00", kgold: 0, referralEarnings: "0.00", updatedAt: new Date() });
      const shop = await tx.execute(sql`
        WITH old AS (SELECT id, stock FROM pos_products WHERE company_id = ${cid} AND stock <> 0 FOR UPDATE),
        zeroed AS (UPDATE pos_products p SET stock = 0 FROM old WHERE p.id = old.id RETURNING p.id, old.stock AS was)
        INSERT INTO stock_movements (company_id, product_id, delta, reason, note, user_id)
        SELECT ${cid}::int, id, -was, 'adjustment', ${note}::text, ${actor}::varchar FROM zeroed RETURNING product_id`);
      const modules = await tx.execute(sql`
        WITH old AS (SELECT item_id, branch_id, quantity FROM bridge_stock_levels WHERE company_id = ${cid} AND quantity <> 0 FOR UPDATE),
        zeroed AS (UPDATE bridge_stock_levels l SET quantity = 0, updated_at = now() FROM old WHERE l.item_id = old.item_id AND l.branch_id = old.branch_id RETURNING l.item_id, l.branch_id, old.quantity AS was)
        INSERT INTO bridge_stock_movements (company_id, item_id, branch_id, type, quantity, note, user_id)
        SELECT ${cid}::int, item_id, branch_id, 'adjustment', -was, ${note}::text, ${actor}::varchar FROM zeroed RETURNING item_id`);
      return shop.rows.length + modules.rows.length;
    });
    await setSpinPool(0);
    // Everything still waiting is cleared too: song requests, prizes to redeem and open POS bills.
    await clearSongQueue("Reset");
    await db.update(spinResults).set({ status: "cancelled" }).where(and(eq(spinResults.companyId, cid), sql`${spinResults.status} in ('unused','redeeming')`));
    await db.update(posTickets).set({ status: "cancelled" }).where(and(eq(posTickets.companyId, cid), eq(posTickets.status, "open")));
    // Levels start again: gift levels (Gifter + Star) count only gifts after now, game rank stars and the member level go back to the start, kept bottles are cleared.
    const now = new Date();
    await db.insert(appSettings).values({ key: GIFT_LEVELS_SINCE_KEY, value: now.toISOString(), updatedAt: now }).onConflictDoUpdate({ target: appSettings.key, set: { value: now.toISOString(), updatedAt: now } });
    await db.update(users).set({ level: 1 });
    await db.update(gameRanks).set({ stars: 0, peakStars: 0, updatedAt: now });
    const bottles = await db.update(bottleKeeps).set({ quantity: 0, status: "expired", note: sql`concat_ws(' | ', ${bottleKeeps.note}, 'Main-admin reset')` }).where(eq(bottleKeeps.status, "kept")).returning({ id: bottleKeeps.id });
    emitLiveUpdate("kos", { type: "reset" });
    await logAdmin(req, { targetType: "system", action: "reset_numbers", entityType: "system", description: `Reset all member balances/points + gift levels + game ranks + ${bottles.length} kept bottle(s) + prize pool + pending songs/prizes/POS bills + stock of ${stockZeroed} item${stockZeroed === 1 ? "" : "s"}` });
    res.json({ stockZeroed, bottlesCleared: bottles.length, message: tr(req, {
      en: "All member balances, points, tokens, gift levels, game ranks, kept bottles, the prize pool and every stock count have been reset, and waiting song requests, prizes to redeem and open POS bills were cleared. Users and items are kept.",
      zh: "所有会员余额、积分、代币、礼物等级、游戏段位、寄存酒瓶、奖池以及全部库存数量已重置，等待中的点歌、待兑奖品和未结账的POS账单也已清除。用户和物品均已保留。",
      id: "Semua saldo, poin, token member, level hadiah, peringkat game, botol titipan, kumpulan hadiah, dan jumlah stok telah direset, serta permintaan lagu yang menunggu, hadiah yang belum ditukar, dan tagihan POS yang terbuka telah dihapus. Pengguna dan item tetap ada.",
    }) });
  }));
  app.post("/api/reborn/admin/users/:id", requireAdmin(async (req, res) => {
    const id = req.params.id; const b = req.body || {};
    const [old] = await db.select().from(users).where(eq(users.id, id));
    if (!old) return res.status(404).json({ message: tr(req, { en: "User not found", zh: "找不到该用户", id: "Pengguna tidak ditemukan" }) });
    const patch: any = { updatedAt: new Date() };
    if (b.credits !== undefined) patch.credits = String(Number(b.credits));
    if (b.loyaltyPoints !== undefined) patch.loyaltyPoints = Number(b.loyaltyPoints);
    if (b.tokens !== undefined) patch.tokens = Number(b.tokens);
    if (b.kgold !== undefined) patch.kgold = Number(b.kgold);
    if (b.role !== undefined && ["admin", "staff", "user", "manager", "security", "partner"].includes(b.role)) patch.role = b.role === "manager" || b.role === "security" ? "staff" : b.role === "partner" ? "admin" : b.role; // manager = staff account + company role manager; security = staff account + payroll kind Security guard
    if (b.email !== undefined) patch.email = String(b.email).trim().toLowerCase() || null;
    if (b.firstName !== undefined) patch.firstName = b.firstName;
    if (b.lastName !== undefined) patch.lastName = b.lastName;
    if (b.username !== undefined) {
      const uname = String(b.username).trim();
      if (uname) {
        const [taken] = await db.select({ id: users.id }).from(users).where(and(ilike(users.username, uname), sql`${users.id} <> ${id}`)).limit(1);
        if (taken) return res.status(400).json({ message: tr(req, { en: "That username is already taken", zh: "该用户名已被使用", id: "Nama pengguna itu sudah dipakai" }) });
      }
      patch.username = uname || null;
    }
    if (b.membershipCardNumber !== undefined) patch.membershipCardNumber = String(b.membershipCardNumber).trim() || null;
    if (b.password) patch.password = await bcrypt.hash(String(b.password), 12);
    const [row] = await db.update(users).set(patch).where(eq(users.id, id)).returning();
    if (b.role !== undefined) await setPartnerAdmin(id, b.role === "partner"); // partner = an admin who can see everything and change nothing (server/viewOnlyGuard.ts)
    if (b.role === "staff" || b.role === "admin" || b.role === "manager" || b.role === "security" || b.role === "partner") {
      const memberRole = b.role === "security" ? "staff" : b.role === "partner" ? "admin" : b.role;
      const kind = b.role === "security" ? { staffKind: "guard", needsAttendance: false } : { staffKind: "staff" };
      const reborn = (await db.select().from(bridgeCompanies).where(eq(bridgeCompanies.slug, homeCompanySlug())).limit(1))[0];
      if (reborn) {
        await db.insert(bridgeCompanyMembers).values({ companyId: reborn.id, userId: id, positionId: b.positionId ? Number(b.positionId) : null, role: memberRole }).onConflictDoUpdate({ target: [bridgeCompanyMembers.companyId, bridgeCompanyMembers.userId], set: { positionId: b.positionId ? Number(b.positionId) : null, role: memberRole, status: "active", updatedAt: new Date() } });
        await db.insert(bridgeStaffProfiles).values({ companyId: reborn.id, userId: id, positionId: b.positionId ? Number(b.positionId) : null, ...kind }).onConflictDoUpdate({ target: [bridgeStaffProfiles.companyId, bridgeStaffProfiles.userId], set: { positionId: b.positionId ? Number(b.positionId) : null, ...kind, updatedAt: new Date() } });
      }
    }
    const changed = Object.keys(patch).filter((k) => k !== "updatedAt");
    await logAdmin(req, { targetUserId: id, targetType: "user", action: "update", entityType: "profile", oldValues: { credits: old.credits, loyaltyPoints: old.loyaltyPoints, tokens: old.tokens, kgold: old.kgold, role: old.role, email: old.email }, newValues: { ...patch, password: patch.password ? "***reset***" : undefined }, description: `Edited member ${old.username || old.email || id}: ${changed.join(", ")}` });
    res.json({ ...row, password: undefined });
  }));

  // Member self-service profile: name, image, phone, address, DOB, country, language, password.
  app.post("/api/reborn/profile", requireAuth, async (req, res) => {
    const userId = getUserId(req)!;
    const b = req.body || {};
    const patch: any = { updatedAt: new Date() };
    for (const k of ["firstName", "lastName", "phoneNumber", "profileImageUrl", "address", "country"]) if (b[k] !== undefined) patch[k] = b[k];
    if (b.username !== undefined) {
      const uname = String(b.username).trim();
      if (uname) {
        const [taken] = await db.select({ id: users.id }).from(users).where(and(ilike(users.username, uname), sql`${users.id} <> ${userId}`)).limit(1);
        if (taken) return res.status(400).json({ message: tr(req, { en: "That username is already taken", zh: "该用户名已被使用", id: "Nama pengguna itu sudah dipakai" }) });
      }
      patch.username = uname || null;
    }
    if (b.dateOfBirth !== undefined) patch.dateOfBirth = b.dateOfBirth ? new Date(b.dateOfBirth) : null;
    if (b.preferredLanguage !== undefined && ["en", "zh", "id"].includes(b.preferredLanguage)) patch.preferredLanguage = b.preferredLanguage;
    if (b.newPassword) {
      const [u] = await db.select().from(users).where(eq(users.id, userId));
      // Skip the current-password check on a forced first-login reset (bot-created accounts).
      if (u?.password && !(u as any).mustChangePassword) {
        const ok = await bcrypt.compare(String(b.currentPassword || ""), u.password);
        if (!ok) return res.status(400).json({ message: tr(req, { en: "Current password is incorrect", zh: "当前密码不正确", id: "Kata sandi saat ini salah" }) });
      }
      if (String(b.newPassword).length < 6) return res.status(400).json({ message: tr(req, { en: "New password must be at least 6 characters", zh: "新密码至少需要 6 个字符", id: "Kata sandi baru minimal 6 karakter" }) });
      patch.password = await bcrypt.hash(String(b.newPassword), 12);
      patch.mustChangePassword = false; // first-login reset satisfied
    }
    const [row] = await db.update(users).set(patch).where(eq(users.id, userId)).returning();
    res.json({ ...row, password: undefined });
  });

  // Member RP top-up requests (approved by staff/admin → credits added)
  const MAX_TOPUP_RP = 1_000_000_000;
  // Admin helper: translate English text into Chinese + Bahasa (FAQ editor's Translate button).
  app.post("/api/reborn/admin/translate", requireStaff(async (req, res) => {
    const texts: string[] = (Array.isArray(req.body?.texts) ? req.body.texts : []).slice(0, 20).map((x: any) => String(x ?? "").slice(0, 4000));
    if (!texts.some((x) => x.trim())) return res.status(400).json({ message: tr(req, { en: "Type the English text first", zh: "请先填写英文内容", id: "Isi teks bahasa Inggris dulu" }) });
    try {
      const [zh, id] = await Promise.all([translateTexts(texts, "zh"), translateTexts(texts, "id")]);
      res.json({ zh, id });
    } catch (e) {
      console.error("[translate]", e);
      res.status(502).json({ message: tr(req, { en: "Auto-translate is not available right now. Please type the translation or try again later.", zh: "自动翻译暂时不可用，请手动填写翻译或稍后再试。", id: "Terjemahan otomatis sedang tidak tersedia. Silakan ketik terjemahannya atau coba lagi nanti." }) });
    }
  }));
  app.post("/api/reborn/topup", requireAuth, async (req, res) => {
    const userId = getUserId(req)!;
    const amount = Math.round((Number(req.body?.amount) || 0) * 100) / 100;
    if (amount <= 0) return res.status(400).json({ message: tr(req, { en: "Enter an amount", zh: "请输入金额", id: "Masukkan jumlah" }) });
    // Credits are numeric(16,2) (see moneyColumns.ts); the cap is a business limit.
    if (amount > MAX_TOPUP_RP) return res.status(400).json({ message: tr(req, { en: "The maximum top-up is RP {n}.", zh: "单次最多充值 RP {n}。", id: "Isi ulang maksimal RP {n}." }, { n: MAX_TOPUP_RP.toLocaleString(localeOf(reqLang(req))) }) });
    const method = req.body?.paymentMethod === "card" ? "card" : "cash";
    const [row] = await db.insert(topUpRequests).values({ userId, amount: String(amount), paymentMethod: method, paymentProof: req.body?.paymentProof || null, status: "pending" }).returning();
    res.json({ message: tr(req, { en: "Top-up request sent. Staff will confirm and add your credits.", zh: "充值申请已提交。员工确认后会为你添加余额。", id: "Permintaan isi saldo terkirim. Staf akan mengonfirmasi dan menambahkan saldomu." }), request: row });
  });
  app.get("/api/reborn/topup/mine", requireAuth, async (req, res) => {
    const userId = getUserId(req)!;
    res.json(await db.select().from(topUpRequests).where(eq(topUpRequests.userId, userId)).orderBy(desc(topUpRequests.createdAt)).limit(50));
  });
  app.get("/api/reborn/admin/topups", requireStaff(async (_req, res) => {
    res.json(await db.select().from(topUpRequests).where(eq(topUpRequests.status, "pending")).orderBy(desc(topUpRequests.createdAt)).limit(200));
  }));
  app.post("/api/reborn/admin/topups/:id", requireStaff(async (req, res) => {
    const adminId = getUserId(req)!; const id = Number(req.params.id); const approve = req.body?.approve !== false;
    const [t] = await db.select().from(topUpRequests).where(eq(topUpRequests.id, id));
    if (!t || t.status !== "pending") return res.status(400).json({ message: tr(req, { en: "Not pending", zh: "该申请不在待处理状态", id: "Permintaan ini tidak sedang menunggu" }) });
    await db.update(topUpRequests).set({ status: approve ? "approved" : "rejected", adminId, adminNotes: req.body?.notes || null, processedAt: new Date(), updatedAt: new Date() }).where(eq(topUpRequests.id, id));
    if (approve) {
      await db.update(users).set({ credits: sql`${users.credits} + ${Number(t.amount)}`, updatedAt: new Date() }).where(eq(users.id, t.userId));
    }
    const topupNotes = req.body?.notes ? String(req.body.notes) : "";
    pushUserI18n(t.userId, (lang) => approve
      ? { title: pick(lang, { en: "💰 Top-up approved", zh: "💰 充值已批准", id: "💰 Isi saldo disetujui" }), body: pick(lang, { en: "RP {n} added to your balance.", zh: "RP {n} 已添加到你的余额。", id: "RP {n} telah ditambahkan ke saldomu." }, { n: fmtN(Number(t.amount), lang) }), url: "/reborn", tag: `topup-${id}` }
      : { title: pick(lang, { en: "Top-up not approved", zh: "充值未获批准", id: "Isi saldo tidak disetujui" }), body: pick(lang, { en: "Your RP {n} top-up was rejected{note}", zh: "你的 RP {n} 充值申请被拒绝{note}", id: "Isi saldo RP {n} kamu ditolak{note}" }, { n: fmtN(Number(t.amount), lang), note: topupNotes ? (lang === "zh" ? `：${topupNotes}` : `: ${topupNotes}`) : (lang === "zh" ? "。" : ".") }), url: "/reborn", tag: `topup-${id}` }).catch(() => {});
    await logAdmin(req, { targetUserId: t.userId, targetType: "topup", targetId: id, action: approve ? "approve" : "reject", entityType: "credits", description: `${approve ? "Approved" : "Rejected"} RP ${t.amount} top-up` });
    res.json({ message: approve ? tr(req, { en: "Approved — credits added.", zh: "已批准——余额已添加。", id: "Disetujui — saldo ditambahkan." }) : tr(req, { en: "Rejected.", zh: "已拒绝。", id: "Ditolak." }) });
  }));

  // Events (homepage / login announcements)
  // Upcoming events, nearest date first; an event disappears once its last day has passed.
  // ?date=YYYY-MM-DD → only the events happening that day (shown when booking that date).
  app.get("/api/reborn/events", async (req, res) => {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || "")) ? String(req.query.date) : "";
    // Posters are big (sharp A4) — send a cached link instead of the bytes in the list.
    res.json((await upcomingEvents(date || undefined)).map((e) => ({ ...e, imageUrl: eventImageLink(e) })));
  });
  app.get("/api/reborn/events/past", async (_req, res) => {
    res.json((await pastEvents()).map((e) => ({ ...e, imageUrl: eventImageLink(e) })));
  });
  app.get(`${PRODUCT_IMAGE_ROUTE}:id`, async (req, res) => {
    const [row] = await db.select({ imageUrl: posProducts.imageUrl }).from(posProducts).where(eq(posProducts.id, Number(req.params.id))).limit(1);
    const m = /^data:([^;]+);base64,(.+)$/.exec(row?.imageUrl || "");
    if (!m) return row?.imageUrl && /^https?:\/\//.test(row.imageUrl) ? res.redirect(302, row.imageUrl) : res.status(404).end();
    res.set("Cache-Control", "public, max-age=31536000, immutable").type(m[1]).send(Buffer.from(m[2], "base64"));
  });
  app.get("/api/reborn/events/:id/image", async (req, res) => {
    const [ev] = await db.select({ imageUrl: events.imageUrl }).from(events).where(eq(events.id, Number(req.params.id))).limit(1);
    const m = /^data:([^;]+);base64,(.+)$/.exec(ev?.imageUrl || "");
    if (!m) return ev?.imageUrl && /^https?:\/\//.test(ev.imageUrl) ? res.redirect(302, ev.imageUrl) : res.status(404).end();
    res.set("Cache-Control", "public, max-age=31536000, immutable").type(m[1]).send(Buffer.from(m[2], "base64"));
  });
  app.get("/api/reborn/admin/events", requireStaff(async (_req, res) => { res.json(await db.select().from(events).orderBy(desc(events.createdAt))); }));
  app.post("/api/reborn/admin/events", requireStaff(async (req, res) => {
    const b = req.body || {};
    const [row] = await db.insert(events).values({ title: b.title || "New event", body: b.body || "", imageUrl: b.imageUrl || null, startDate: isoDay(b.startDate), endDate: isoDay(b.endDate), showOnLogin: b.showOnLogin !== false, active: b.active !== false, sortOrder: Number(b.sortOrder) || 0, createdBy: getUserId(req)! }).returning();
    await logAdmin(req, { targetType: "event", targetId: row.id, action: "create", entityType: "event", description: `Posted event "${row.title}"` });
    if (row.active) await notifyAllI18n("new_event", (lang) => ({ title: row.title, body: row.body?.slice(0, 140) || pick(lang, { en: "A new event was posted", zh: "发布了新活动", id: "Ada acara baru" }) }), { path: "/", eventId: row.id });
    res.json(row);
  }));
  app.put("/api/reborn/admin/events/:id", requireStaff(async (req, res) => {
    const id = Number(req.params.id); const b = req.body || {}; const patch: any = {};
    for (const k of ["title", "body", "imageUrl"]) if (b[k] !== undefined) patch[k] = b[k];
    if (b.startDate !== undefined) patch.startDate = isoDay(b.startDate);
    if (b.endDate !== undefined) patch.endDate = isoDay(b.endDate);
    if (b.showOnLogin !== undefined) patch.showOnLogin = !!b.showOnLogin;
    if (b.active !== undefined) patch.active = !!b.active;
    if (b.sortOrder !== undefined) patch.sortOrder = Number(b.sortOrder);
    const [row] = await db.update(events).set(patch).where(eq(events.id, id)).returning();
    res.json(row);
  }));
  app.delete("/api/reborn/admin/events/:id", requireStaff(async (req, res) => { await db.delete(events).where(eq(events.id, Number(req.params.id))); res.json({ message: tr(req, { en: "Deleted", zh: "已删除", id: "Dihapus" }) }); }));

  // Admin overview — counts for the admin home dashboard
  app.get("/api/reborn/admin/overview", requireStaff(async (_req, res) => {
    const n = async (q: any) => { const [r] = await q; return Number((r as any)?.c || 0); };
    const cnt = (tbl: any, where?: any) => n((where ? db.select({ c: sql`count(*)` }).from(tbl).where(where) : db.select({ c: sql`count(*)` }).from(tbl)));
    const [songReq, spinRedemptions, puzzleRedemptions, topups, openTickets, appOrders, bottles, users_, products, lowStock] = await Promise.all([
      cnt(songRequests, eq(songRequests.status, "pending")),
      cnt(spinResults, eq(spinResults.status, "redeeming")),
      cnt(puzzleWins, eq(puzzleWins.status, "pending")),
      cnt(topUpRequests, eq(topUpRequests.status, "pending")),
      cnt(posTickets, eq(posTickets.status, "open")),
      cnt(posTickets, and(eq(posTickets.status, "open"), eq(posTickets.source, "app"))),
      cnt(bottleKeeps, eq(bottleKeeps.status, "kept")),
      cnt(users),
      cnt(posProducts),
      n(db.select({ c: sql`count(*)` }).from(posProducts).where(sql`${posProducts.stock} <= 5 AND ${posProducts.archived} = false`)),
    ]);
    res.json({ songRequests: songReq, redemptions: spinRedemptions + puzzleRedemptions, topups, openTickets, appOrders, bottles, users: users_, products, lowStock });
  }));

  // Broadcast a message + email to all members (admin only)
  app.post("/api/reborn/admin/broadcast", requireAdmin(async (req, res) => {
    const subject = String(req.body?.subject || "").trim();
    const body = String(req.body?.body || "").trim();
    // Channels: `channels` {inapp,email,whatsapp} flags, or the older `channel` = both|inapp|email.
    const legacy = ["email", "inapp", "both"].includes(req.body?.channel) ? req.body.channel : "both";
    const ch = req.body?.channels && typeof req.body.channels === "object"
      ? { inapp: !!req.body.channels.inapp, email: !!req.body.channels.email, whatsapp: !!req.body.channels.whatsapp }
      : { inapp: legacy !== "email", email: legacy !== "inapp", whatsapp: false };
    if (!subject || !body) return res.status(400).json({ message: tr(req, { en: "Subject and message are required", zh: "请填写主题和内容", id: "Subjek dan pesan wajib diisi" }) });
    const parsedImage = parseBroadcastImage(req.body?.image);
    if (!parsedImage.ok) return res.status(400).json({ message: parsedImage.reason === "size"
      ? tr(req, { en: "That image is too big — please pick a smaller one.", zh: "图片太大了——请选一张小一点的。", id: "Gambar terlalu besar — pilih yang lebih kecil." })
      : tr(req, { en: "That file is not a JPG, PNG or WebP image.", zh: "该文件不是 JPG、PNG 或 WebP 图片。", id: "File itu bukan gambar JPG, PNG, atau WebP." }) });
    const image = parsedImage.image;
    if (!ch.inapp && !ch.email && !ch.whatsapp) return res.status(400).json({ message: tr(req, { en: "Pick at least one way to send", zh: "请至少选择一种发送方式", id: "Pilih minimal satu cara kirim" }) });
    if (ch.whatsapp && !(await whatsappAvailable())) return res.status(400).json({ message: tr(req, { en: "WhatsApp is not connected — connect it in the CRM tab first.", zh: "WhatsApp 未连接 — 请先在 CRM 页面连接。", id: "WhatsApp belum terhubung — hubungkan dulu di tab CRM." }) });
    const everyone = await db.select({ id: users.id, email: users.email, firstName: users.firstName, phone: users.phoneNumber }).from(users);
    let inapp = 0, emails = 0, emailFail = 0, waQueued = 0;

    let imageMarker = "";
    if (ch.inapp && image) {
      // Store the poster once; every member's message points at it.
      const imageId = randomUUID();
      await db.insert(appSettings).values({ key: BROADCAST_IMAGE_KEY_PREFIX + imageId, value: image.dataUrl, updatedAt: new Date() })
        .onConflictDoUpdate({ target: appSettings.key, set: { value: image.dataUrl, updatedAt: new Date() } });
      imageMarker = broadcastImageMarker(imageId);
    }
    if (ch.inapp) {
      for (const u of everyone) {
        try {
          const [existing] = await db.select().from(supportTickets).where(and(eq(supportTickets.userId, u.id), sql`${supportTickets.status} != 'closed'`)).orderBy(desc(supportTickets.createdAt)).limit(1);
          const ticket = existing || (await db.insert(supportTickets).values({ userId: u.id, subject: "Announcement", category: "broadcast", status: "open", priority: "normal" }).returning())[0];
          await db.insert(supportMessages).values({ ticketId: ticket.id, senderType: "staff", senderId: getUserId(req)!, content: `📢 ${subject}\n\n${body}${imageMarker}` });
          await db.update(supportTickets).set({ status: "open", updatedAt: new Date() }).where(eq(supportTickets.id, ticket.id));
          inapp++;
        } catch (e) { console.error("broadcast inapp", e); }
      }
    }
    if (ch.email) {
      const esc = (t: string) => t.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]!));
      const imgHtml = image ? `<img src="${image.dataUrl}" alt="" style="display:block;width:100%;max-width:520px;border-radius:12px;margin:0 0 16px" />` : "";
      const html = `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto"><h2 style="color:#c9a84c">${esc(subject)}</h2>${imgHtml}<p style="white-space:pre-line;color:#333;line-height:1.6">${esc(body)}</p><p style="color:#999;font-size:12px;margin-top:24px">Reborn Wave Group</p></div>`;
      const attachments = image ? [{ filename: image.filename, content: Buffer.from(image.base64, "base64"), contentType: image.mime }] : undefined;
      for (const u of everyone) {
        if (!u.email) continue;
        try { const ok = await sendEmail({ to: u.email, subject, text: body, html, attachments }); ok ? emails++ : emailFail++; }
        catch (e) { emailFail++; console.error("broadcast email", e); }
      }
    }
    if (ch.whatsapp) {
      // Every WhatsApp number we know: people who chatted with the bot + members' phones (each number once).
      const contacts = await db.select({ id: crmContacts.id, phone: crmContacts.phone }).from(crmContacts);
      const targets = new Map<string, number | null>();
      for (const c of contacts) { const d = waDigits(c.phone); if (d.length >= 8) targets.set(d, c.id); }
      for (const u of everyone) { const d = waDigits(u.phone); if (d.length >= 8 && !targets.has(d)) targets.set(d, null); }
      waQueued = targets.size;
      const text = `📢 *${subject}*\n\n${body}`;
      // Send in the background, one every ~1.5s so WhatsApp doesn't flag the number.
      (async () => {
        let ok = 0, fail = 0;
        for (const [phone, contactId] of Array.from(targets)) {
          try {
            // With a poster: image + caption (WhatsApp captions cap ~1024 chars,
            // so a long message goes as image+title, then the full text).
            const sent = !image ? await sendWhatsApp(phone, text)
              : text.length <= 1000 ? await sendWhatsAppImage(phone, image.dataUrl, text)
              : (await sendWhatsAppImage(phone, image.dataUrl, `📢 *${subject}*`)) && (await sendWhatsApp(phone, text));
            if (sent) {
              ok++;
              if (contactId) await db.insert(crmMessages).values({ contactId, phone, direction: "out", body: text, viaBot: false }).catch(() => {});
            } else fail++;
          } catch (e) { fail++; console.error("broadcast wa", e); }
          await new Promise((r) => setTimeout(r, 1500));
        }
        await logAdmin(req, { targetType: "broadcast", action: "whatsapp", entityType: "broadcast", description: `Broadcast "${subject}" · WhatsApp ${ok} sent${fail ? `, ${fail} failed` : ""}` }).catch(() => {});
      })();
    }
    const pushed = await sendPushToUsers(everyone.map((u) => u.id), { title: `📢 ${subject}`, body, url: "/chat", tag: "broadcast" }).catch(() => 0);
    await sendRebornAllNotification({ type: "admin_broadcast", title: subject, body: body.slice(0, 160), data: { path: "/chat" } });
    await logAdmin(req, { targetType: "broadcast", action: "send", entityType: "broadcast", description: `Broadcast "${subject}"${image ? " + image" : ""} · ${inapp} in-app, ${emails} emails, ${pushed} push${emailFail ? `, ${emailFail} failed` : ""}${ch.whatsapp ? `, ${waQueued} WhatsApp queued` : ""}` });
    const waNote = ch.whatsapp ? tr(req, { en: " WhatsApp: sending to {w} number(s) now (about {m} min).", zh: " WhatsApp：正在发送给 {w} 个号码（约 {m} 分钟）。", id: " WhatsApp: sedang mengirim ke {w} nomor (sekitar {m} menit)." }, { w: waQueued, m: Math.max(1, Math.ceil(waQueued * 1.6 / 60)) }) : "";
    res.json({ message: tr(req, { en: "Sent — {a} in-app, {e} email(s), {p} push{f}.", zh: "已发送——应用内 {a} 条，邮件 {e} 封，推送 {p} 条{f}。", id: "Terkirim — {a} di aplikasi, {e} email, {p} push{f}." }, { a: inapp, e: emails, p: pushed, f: emailFail ? tr(req, { en: ", {x} email(s) failed", zh: "，{x} 封邮件发送失败", id: ", {x} email gagal" }, { x: emailFail }) : "" }) + waNote, inapp, emails, emailFail, pushed, whatsappQueued: waQueued });
  }));

  // Admin activity log (full admin only) — resolves which admin account did each action
  registerClientErrorRoute(app);
  // Admin › Errors: the error watcher's log (song, booking, POS, order, check-in, WhatsApp).
  app.get("/api/reborn/admin/errors", requireAdmin(async (req, res) => {
    const { listErrors } = await import("./errorWatch");
    res.json(await listErrors({ area: String(req.query.area || ""), days: Number(req.query.days) || 7 }));
  }));
  // "Fix with Claude": the click only leaves a request; the error-watch task on the owner's PC sees it within minutes, finds the cause of the errors and ships the fix.
  const ERROR_FIX_KEY = "errorFixRequest";
  app.post("/api/reborn/admin/errors/request-fix", requireAdmin(async (req, res) => {
    const request = { requestedAt: new Date().toISOString(), requestedBy: getUserId(req), area: String(req.body?.area || "").slice(0, 40) };
    await db.insert(appSettings).values({ key: ERROR_FIX_KEY, value: JSON.stringify(request), updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value: JSON.stringify(request), updatedAt: new Date() } });
    await logAdmin(req, { targetType: "errors", targetId: "fix", action: "request_error_fix", entityType: "settings", description: `Asked Claude to fix the errors${request.area ? ` (${request.area})` : ""}` });
    res.json({ requestedAt: request.requestedAt, message: tr(req, { en: "Sent. Claude will look at the errors and fix them within a few minutes.", zh: "已发送。Claude 会在几分钟内查看错误并修复。", id: "Terkirim. Claude akan memeriksa error dan memperbaikinya dalam beberapa menit." }) });
  }));
  app.get("/api/reborn/admin/errors/fix-request", requireAdmin(async (_req, res) => {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, ERROR_FIX_KEY));
    let requestedAt: string | null = null;
    try { requestedAt = row?.value ? JSON.parse(row.value).requestedAt ?? null : null; } catch { requestedAt = null; }
    res.json({ requestedAt });
  }));
  app.delete("/api/reborn/admin/errors", requireAdmin(async (req, res) => {
    const { clearErrors } = await import("./errorWatch");
    await clearErrors(String(req.query.area || ""));
    res.json({ message: tr(req, { en: "Cleared", zh: "已清除", id: "Dibersihkan" }) });
  }));
  app.get("/api/reborn/admin/logs", requireAdmin(async (_req, res) => {
    const rows = await db.select().from(adminLogs).orderBy(desc(adminLogs.createdAt)).limit(200);
    const adminIds = Array.from(new Set(rows.map((r) => r.adminUserId).filter(Boolean))) as string[];
    const admins = adminIds.length ? await db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, username: users.username, email: users.email }).from(users).where(or(...adminIds.map((i) => eq(users.id, i)))) : [];
    const nameOf = new Map(admins.map((a) => [a.id, [a.firstName, a.lastName].filter(Boolean).join(" ") || a.username || a.email || a.id]));
    res.json(rows.map((r) => ({ ...r, adminName: nameOf.get(r.adminUserId) || r.adminUserId })));
  }));

  // Admin support: list open tickets + reply as staff
  app.get("/api/reborn/admin/support", requireStaff(async (_req, res) => {
    const tickets = await db.select().from(supportTickets).where(sql`${supportTickets.status} != 'closed'`).orderBy(desc(supportTickets.updatedAt)).limit(100);
    res.json(tickets);
  }));
  app.get("/api/reborn/admin/support/:ticketId", requireStaff(async (req, res) => {
    const tid = Number(req.params.ticketId);
    const msgs = await db.select().from(supportMessages).where(eq(supportMessages.ticketId, tid)).orderBy(supportMessages.createdAt);
    res.json(msgs);
  }));
  // Common words to ignore when turning a question into FAQ keywords.
  const STOPWORDS = new Set("the a an is are do does can how what when where why who i you my me to of in on for and or it this that with your our can't cannot will would should if at be have has".split(" "));
  app.post("/api/reborn/admin/support/:ticketId", requireStaff(async (req, res) => {
    const adminId = getUserId(req)!;
    const tid = Number(req.params.ticketId);
    const content = String(req.body?.message || "").trim();
    if (!content) return res.status(400).json({ message: tr(req, { en: "Empty message", zh: "消息不能为空", id: "Pesan kosong" }) });
    await db.insert(supportMessages).values({ ticketId: tid, senderType: "staff", senderId: adminId, content });
    await db.update(supportTickets).set({ status: "open", updatedAt: new Date() }).where(eq(supportTickets.id, tid));

    // Auto-learn: if the customer's last question had no confident FAQ answer, save this reply
    // as a new FAQ entry (unless learning is turned off) so it auto-answers next time.
    let learned = false;
    if (req.body?.learn !== false) {
      const msgs = await db.select().from(supportMessages).where(eq(supportMessages.ticketId, tid)).orderBy(desc(supportMessages.createdAt));
      const lastQ = msgs.find((m) => m.senderType === "user")?.content?.trim();
      if (lastQ && lastQ.length >= 4) {
        const faqs = await db.select().from(faqItems);
        const lc = lastQ.toLowerCase();
        const already = faqs.some((f) => {
          const kws = (f.keywords || "").toLowerCase().split(",").map((k) => k.trim()).filter(Boolean);
          return kws.some((k) => k.length > 2 && lc.includes(k)) || (f.question || "").toLowerCase() === lc;
        });
        if (!already) {
          const keywords = Array.from(new Set(lc.replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 2 && !STOPWORDS.has(w)))).slice(0, 8).join(",");
          await db.insert(faqItems).values({ question: lastQ.slice(0, 200), answer: content, keywords, active: true, sortOrder: 100 });
          learned = true;
          await logAdmin(req, { targetType: "faq", action: "auto_learn", entityType: "faq", description: `Learned FAQ from chat: "${lastQ.slice(0, 60)}"` });
        }
      }
    }
    res.json({ message: learned ? tr(req, { en: "Sent · added to auto-replies", zh: "已发送 · 已加入自动回复", id: "Terkirim · ditambahkan ke balasan otomatis" }) : tr(req, { en: "Sent", zh: "已发送", id: "Terkirim" }), learned });
  }));

  // ── POS · Inventory · In-app ordering · Accounting ──────────────────────────
  async function pointsSpendRp() {
    const result = await db.execute(sql`SELECT COALESCE((s.config->'loyalty'->>'pointsSpendRp')::numeric,1000) value FROM bridge_company_settings s JOIN bridge_companies c ON c.id=s.company_id WHERE c.slug=${homeCompanySlug()} LIMIT 1`);
    return Math.max(1, Number((result.rows || result as any)[0]?.value) || 1000);
  }

  // `u` is the member account; with no account (a guest) the typed name is kept on the bottle and nothing is added to any account.
  // Stock is deliberately untouched here and on collect: the bottle was sold and paid for (stock already
  // taken off at the sale), so keeping/redeeming only moves the customer's own bottle in and out of the locker.
  async function storeBottleForMember(u: any, bottle: any, staffId: string, lang: Lang = "en", guestName = "") {
    if ((!u && !guestName) || !bottle?.enabled) return null;
    const name = String(bottle.name || "").trim();
    if (!name) throw new Error(pick(lang, { en: "Enter the bottle name before payment", zh: "付款前请输入酒名", id: "Masukkan nama botol sebelum pembayaran" }));
    if (["wine", "whisky"].includes(String(bottle.type || "")) && !bottle.photoUrl) throw new Error(pick(lang, { en: "A bottle photo is required for wine and whisky", zh: "葡萄酒和威士忌需要拍摄酒瓶照片", id: "Foto botol wajib untuk wine dan wiski" }));
    const now = new Date();
    const keepDays = (await getSettings()).bottleExpiryDays;
    const [row] = await db.insert(bottleKeeps).values({
      userId: u ? u.id : null, memberName: u ? [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username || u.email : guestName,
      memberCode: u ? u.referralCode : null, type: ["beer", "wine", "whisky", "other"].includes(bottle.type) ? bottle.type : "beer",
      name, quantity: Math.max(1, Math.floor(Number(bottle.quantity) || 1)), photoUrl: bottle.photoUrl || null,
      note: [bottle.isOwn ? "Own bottle" : "", bottle.note].filter(Boolean).join(" · ") || null, storedByStaffId: staffId, status: "kept", storedAt: now, expiresAt: addDays(keepDays, now),
    }).returning();
    return row;
  }

  // The QR printed on the customer receipt (text it holds + the line under it), or null when the admin chose none.
function receiptQrOf(settings: any): { text: string; caption: string } | null {
  const text = receiptQrText(settings);
  return text ? { text, caption: settings.receiptQrCaption || "" } : null;
}
// ── Packages (server/memberPackages.ts) ──
  const needMemberForPackage = (req: Request) => tr(req, { en: "Select a member to sell a package — it goes into their packages", zh: "出售套餐前请先选择会员——套餐会存入会员账户", id: "Pilih member untuk menjual paket — paket masuk ke akun member" });
  const packageCreditChanged = (req: Request) => tr(req, { en: "The member's package credit just changed — please try again", zh: "会员的套餐余额刚刚有变动——请重试", id: "Kredit paket member baru saja berubah — silakan coba lagi" });
  // The extra lines after "Paid RP …" on a POS payment.
  function paidExtras(req: Request, x: { points: number; bottle: boolean; creditUse: number; perkAmount: number; perkPercent: number; packages: number }) {
    const lang = reqLang(req);
    return (x.creditUse ? tr(req, { en: " · RP {n} paid with package credit", zh: " · 套餐余额支付 RP {n}", id: " · RP {n} dibayar dengan kredit paket" }, { n: fmtN(x.creditUse, lang) }) : "")
      + (x.perkAmount ? tr(req, { en: " · member {p}% off: RP {n}", zh: " · 会员 {p}% 折扣：RP {n}", id: " · diskon member {p}%: RP {n}" }, { p: x.perkPercent, n: fmtN(x.perkAmount, lang) }) : "")
      + (x.packages ? tr(req, { en: " · {n} package(s) added to the member", zh: " · 已为会员添加 {n} 个套餐", id: " · {n} paket ditambahkan ke member" }, { n: x.packages }) : "")
      + (x.points ? tr(req, { en: " · {p} points added", zh: " · 已增加 {p} 积分", id: " · {p} poin ditambahkan" }, { p: x.points }) : "")
      + (x.bottle ? tr(req, { en: " · bottle stored for 30 days", zh: " · 酒瓶已寄存 30 天", id: " · botol disimpan selama 30 hari" }) : "");
  }
  // Packages bought on a paid bill → the member's inventory + a notification.
  async function afterPackageSale(member: any, ticketId: number, companyId: number | null, items: { productId?: number | null; qty: number; price: any }[]) {
    const made = await issuePackages({ id: member.id, name: [member.firstName, member.lastName].filter(Boolean).join(" ") || member.username || member.email, code: member.referralCode }, ticketId, companyId, items);
    for (const p of made) await notifyUserI18n(member.id, "package_added", (lang) => ({
      title: pick(lang, { en: "🎁 Package added: {name}", zh: "🎁 已添加套餐：{name}", id: "🎁 Paket ditambahkan: {name}" }, { name: p.name }),
      body: p.kind === "uses"
        ? pick(lang, { en: "{n} visits ready to use. Show your member code at the counter.", zh: "共 {n} 次可用。在柜台出示会员码即可使用。", id: "{n} kunjungan siap dipakai. Tunjukkan kode member di kasir." }, { n: p.usesTotal })
        : pick(lang, { en: "RP {n} credit ready to spend.", zh: "RP {n} 余额可以使用了。", id: "Kredit RP {n} siap dipakai." }, { n: fmtN(Number(p.creditTotal), lang) }),
    }), { path: "/bottles" });
    return made;
  }
  // A credit package was used up → tell the member about their new discount.
  async function notifyPerks(userId: string, perks: { percent: number; until: Date | null; name: string }[]) {
    for (const k of perks) await notifyUserI18n(userId, "package_perk", (lang) => ({
      title: pick(lang, { en: "🎉 You now get {p}% off", zh: "🎉 你现在享有 {p}% 折扣", id: "🎉 Kamu sekarang dapat diskon {p}%" }, { p: k.percent }),
      body: k.until
        ? pick(lang, { en: "Your {name} credit is used up — {p}% off every bill until {d}.", zh: "你的 {name} 余额已用完——{d} 前每张账单享 {p}% 折扣。", id: "Kredit {name} kamu sudah habis — diskon {p}% setiap tagihan sampai {d}." }, { name: k.name, p: k.percent, d: k.until.toISOString().slice(0, 10) })
        : pick(lang, { en: "Your {name} credit is used up — {p}% off every bill, for life.", zh: "你的 {name} 余额已用完——终身每张账单享 {p}% 折扣。", id: "Kredit {name} kamu sudah habis — diskon {p}% setiap tagihan, seumur hidup." }, { name: k.name, p: k.percent }),
    }), { path: "/bottles" });
  }

  // Products — staff can read (to sell); admin manages catalogue/prices/stock.
  app.get("/api/reborn/pos/products", requireStaff(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const allowNegative = (await getSettings()).allowNegativeStock;
    const rows = await db.select().from(posProducts).where(and(eq(posProducts.companyId, cid), eq(posProducts.archived, false))).orderBy(posProducts.sortOrder, posProducts.name);
    // soldOut = nothing left to sell: the POS (tables + staff orders) leaves such an item out of its picker.
    res.json(withHappyHour(await withBundleStock(rows)).map((p) => ({ ...p, imageUrl: productImageLink(p), soldOut: p.offHours || (!p.packageKind && !p.isService && !allowNegative && (p.stock ?? 0) <= 0) })));
  }));
  // "People I referred" on the member's referral page: who signed up with their code, what their paid bills earned, and when a new referral starts earning.
  app.get("/api/reborn/my-referrals", requireAuth, async (req, res) => {
    const uid = getUserId(req);
    if (!uid) return res.status(401).json({ message: "Not signed in" });
    const settings = await getSettings();
    const links = await db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, linkedAt: referrals.createdAt, earned: referrals.totalEarnings }).from(referrals).innerJoin(users, eq(users.id, referrals.referredId)).where(eq(referrals.referrerId, uid)).orderBy(desc(referrals.createdAt));
    const ids = links.map((l) => l.id);
    const bills = ids.length ? await db.select({ memberId: posTickets.memberId, n: sql<number>`count(*)::int` }).from(posTickets).where(and(inArray(posTickets.memberId, ids), eq(posTickets.status, "paid"))).groupBy(posTickets.memberId) : [];
    const billsOf = new Map(bills.map((b) => [b.memberId, b.n]));
    res.json({ percent: settings.referralPercent, holdHours: settings.referralHoldHours, people: links.map((l) => ({
      name: [l.firstName, (l.lastName || "").charAt(0)].filter(Boolean).join(" "),
      joinedAt: l.linkedAt,
      startsAt: l.linkedAt && isReferralHeld(new Date(l.linkedAt), settings.referralHoldHours) ? referralReleaseAt(new Date(l.linkedAt), settings.referralHoldHours).toISOString() : null,
      bills: billsOf.get(l.id) ?? 0,
      earned: Number(l.earned) || 0,
    })) });
  });
  // The name and address printed at the top of the food and drinks menu image.
  // The company's logo is the menu's title picture; the admin's category order decides which category comes first.
  const MENU_ORDER_KEY = "menuCategoryOrder";
  const menuCategoryOrder = async (): Promise<string[]> => {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, MENU_ORDER_KEY)).limit(1);
    try { const list = JSON.parse(row?.value || "[]"); return Array.isArray(list) ? list.map((x) => String(x)).filter(Boolean) : []; } catch { return []; }
  };
  app.get("/api/reborn/pos/menu-info", requireStaff(async (_req, res) => {
    const settings = await getSettings();
    const [company] = await db.select({ logoUrl: bridgeCompanies.logoUrl }).from(bridgeCompanies).where(eq(bridgeCompanies.slug, homeCompanySlug())).limit(1);
    res.json({ clubName: settings.clubName, businessAddress: settings.businessAddress || "", logoUrl: company?.logoUrl || "", categoryOrder: await menuCategoryOrder() });
  }));
  app.put("/api/reborn/admin/menu-category-order", requireManager(async (req, res) => {
    const order: string[] = Array.isArray(req.body?.order) ? Array.from(new Set<string>(req.body.order.map((x: unknown) => String(x).trim()).filter(Boolean))).slice(0, 200) : [];
    await db.insert(appSettings).values({ key: MENU_ORDER_KEY, value: JSON.stringify(order) }).onConflictDoUpdate({ target: appSettings.key, set: { value: JSON.stringify(order) } });
    res.json({ ok: true, order });
  }));
  // Free drinks with a product (a bottle gives N soft drinks the guest picks):
  // the admin's setting, kept only when the picked drinks really exist here.
  const freeDrinkFields = async (b: any, cid: number, selfId?: number): Promise<{ freeDrinkQty: number; freeDrinkItemIds: string | null } | { error: string }> => {
    const config = freeDrinkConfig(b.freeDrinkQty, b.freeDrinkItemIds, selfId);
    if (!config.freeDrinkQty) return config;
    const ids = parseFreeDrinkIds(config.freeDrinkItemIds);
    const rows = await db.select({ id: posProducts.id, category: posProducts.category, station: posProducts.station, packageKind: posProducts.packageKind, isService: posProducts.isService, bundleItemId: posProducts.bundleItemId }).from(posProducts)
      .where(and(eq(posProducts.companyId, cid), eq(posProducts.archived, false), inArray(posProducts.id, ids)));
    // Drinks only: a food/service/package choice saved by an older picker is dropped.
    const valid = ids.filter((id) => rows.some((r) => r.id === id && isFreeDrinkChoice(r, selfId)));
    if (!valid.length) return { error: "Pick at least one drink guests can choose as their free drink, or set the free-drink number to 0." };
    return { freeDrinkQty: config.freeDrinkQty, freeDrinkItemIds: JSON.stringify(valid) };
  };
  // Members browse the active menu to order in-app.
  const shopMenu = async (req: Request) => {
    const cid = await rebornCompanyId(req);
    const rows = await db.select().from(posProducts).where(and(eq(posProducts.companyId, cid), eq(posProducts.active, true), eq(posProducts.archived, false), eq(posProducts.posVisible, true))).orderBy(posProducts.sortOrder, posProducts.name);
    const allowNegative = (await getSettings()).allowNegativeStock;
    // An item with no stock is not shown to members at all (not even greyed out).
    // A package of items ("6 beers") lists the items it can be redeemed for, by name.
    const itemIdsOf = (p: typeof rows[number]): number[] => { try { const ids = JSON.parse(p.packageItemIds || "[]"); return Array.isArray(ids) ? ids.map(Number).filter(Boolean) : []; } catch { return []; } };
    const wanted = Array.from(new Set(rows.flatMap((p) => [...itemIdsOf(p), ...parseFreeDrinkIds(p.freeDrinkItemIds)])));
    const named = wanted.length ? await db.select({ id: posProducts.id, name: posProducts.name, stock: posProducts.stock }).from(posProducts).where(inArray(posProducts.id, wanted)) : [];
    const nameOf = new Map(named.map((x) => [x.id, x.name]));
    const freeOf = (p: typeof rows[number]) => (p.freeDrinkQty > 0
      ? parseFreeDrinkIds(p.freeDrinkItemIds).map((id) => named.find((x) => x.id === id)).filter(Boolean).map((x) => ({ id: x!.id, name: x!.name, stock: x!.stock }))
      : []);
    return withHappyHour(await withBundleStock(rows)).filter((p) => Number(p.price) > 0 && !p.offHours && (p.packageKind || p.isService || allowNegative || (p.stock ?? 0) > 0)).map((p) => ({
      id: p.id, name: p.name, category: p.category, price: p.salePrice, regularPrice: p.happyNow ? p.price : undefined, happyNow: p.happyNow, deal: p.happyNow ? dealOf(p) : null, stock: p.stock, imageUrl: productImageLink(p), recommended: p.recommended, soldOut: false,
      packageKind: p.packageKind, packageUses: p.packageUses, packageCredit: p.packageCredit, packageValidDays: p.packageValidDays,
      packageItems: itemIdsOf(p).map((id) => nameOf.get(id)).filter(Boolean),
      freeDrinkQty: p.freeDrinkQty || 0, freeDrinkItems: freeOf(p),
    }));
  };
  app.get("/api/reborn/shop/products", requireAuth, async (req, res) => { res.json(await shopMenu(req)); });
  app.post("/api/reborn/admin/pos/products", requireManager(async (req, res) => {
    const b = req.body || {};
    if (!String(b.name || "").trim()) return res.status(400).json({ message: tr(req, { en: "Name required", zh: "请输入名称", id: "Nama wajib diisi" }) });
    const cid = await rebornCompanyId(req);
    const bundle = await bundleFieldsFor(b, cid);
    if ("error" in bundle) return res.status(400).json({ message: bundle.error });
    const freeDrinks = await freeDrinkFields(b, cid);
    if ("error" in freeDrinks) return res.status(400).json({ message: freeDrinks.error });
    const isService = !!b.isService;
    const [row] = await db.insert(posProducts).values({
      companyId: cid,
      name: String(b.name).trim(), category: b.category || "General", department: b.department || null, price: String(Number(b.price) || 0),
      cost: isService ? "0" : String(Number(b.cost) || 0), stock: isService ? 0 : Number(b.stock) || 0, imageUrl: await pictureFromAddress(b.imageUrl),
      ...packPricingFields(b),
      supplierName: b.supplierName || null, supplierAddress: b.supplierAddress || null, supplierPhone: b.supplierPhone || null,
      active: b.active !== false, posVisible: b.posVisible !== false, recommended: !!b.recommended, referralOk: b.referralOk !== false, salesCommissionOk: b.salesCommissionOk !== false, appDiscountOk: b.appDiscountOk !== false, noDiscount: !!b.noDiscount, claimQr: !!b.claimQr, ...staffCommissionFields(b), sortOrder: Number(b.sortOrder) || 0,
      ...happyFieldsOf(b),
      isService: !!b.isService,
      ...packageFields(b),
      bundleItemId: bundle.bundleItemId, bundleQty: bundle.bundleQty, ...(bundle.cost && !(Number(b.cost) > 0) ? { cost: bundle.cost } : {}),
      ...freeDrinks,
    }).returning();
    if ((row.stock ?? 0) > 0) await db.insert(stockMovements).values({ productId: row.id, delta: row.stock, reason: "stock_in", supplier: b.supplierName || null, note: "Initial stock", userId: getUserId(req)! });
    await logAdmin(req, { targetType: "pos_product", targetId: row.id, action: "create", entityType: "product", description: `Added product "${row.name}" @ RP ${row.price}` });
    res.json(row);
  }));
  // Removes an item that was never sold (e.g. added twice by mistake) together with its stock history. A sold item
  // can only be hidden (active = false), so past bills keep their lines.
  app.delete("/api/reborn/admin/pos/products/:id", requireManager(async (req, res) => {
    const id = Number(req.params.id);
    const cid = await rebornCompanyId(req);
    const [product] = await db.select().from(posProducts).where(and(eq(posProducts.id, id), eq(posProducts.companyId, cid)));
    if (!product) return res.status(404).json({ message: tr(req, { en: "Item not found", zh: "找不到该商品", id: "Item tidak ditemukan" }) });
    const [sold] = await db.select({ count: sql<number>`count(*)` }).from(posTicketItems).where(eq(posTicketItems.productId, id));
    if (Number(sold?.count) > 0) {
      // Sold before: its bills and accounting still point at it, so it is archived — gone from every list and the POS, history kept.
      await db.update(posProducts).set({ archived: true, active: false, posVisible: false }).where(eq(posProducts.id, id));
      await logAdmin(req, { targetType: "pos_product", targetId: id, action: "delete_product", entityType: "stock", description: `Deleted item "${product.name}" (sold before: archived, sales history kept)` });
      return res.json({ message: tr(req, { en: "Item deleted (past sales keep it in their history)", zh: "商品已删除（过往销售记录仍保留）", id: "Item dihapus (riwayat penjualan tetap tersimpan)" }), archived: true });
    }
    await db.transaction(async (tx) => {
      await tx.delete(stockMovements).where(eq(stockMovements.productId, id));
      await tx.delete(posProducts).where(eq(posProducts.id, id));
    });
    await logAdmin(req, { targetType: "pos_product", targetId: id, action: "delete_product", entityType: "stock", description: `Deleted item "${product.name}"` });
    res.json({ message: tr(req, { en: "Item deleted", zh: "商品已删除", id: "Item dihapus" }) });
  }));
  app.patch("/api/reborn/admin/pos/products/:id", requireManager(async (req, res) => {
    const id = Number(req.params.id); const b = req.body || {};
    const cid = await rebornCompanyId(req);
    const [prev] = await db.select().from(posProducts).where(and(eq(posProducts.id, id), eq(posProducts.companyId, cid)));
    if (!prev) return res.status(404).json({ message: tr(req, { en: "Not found", zh: "未找到", id: "Tidak ditemukan" }) });
    const patch: any = {};
    for (const k of ["name", "category", "department", "imageUrl", "supplierName", "supplierAddress", "supplierPhone"]) if (b[k] !== undefined) patch[k] = b[k] || null;
    if (typeof b.imageUrl === "string" && b.imageUrl.startsWith(PRODUCT_IMAGE_ROUTE)) patch.imageUrl = await pictureFromAddress(b.imageUrl);
    for (const k of ["price", "cost"]) if (b[k] !== undefined) patch[k] = String(Number(b[k]) || 0);
    if (b.unitsPerPack !== undefined || b.packPrice !== undefined) Object.assign(patch, packPricingFields({ unitsPerPack: b.unitsPerPack ?? prev.unitsPerPack, packPrice: b.packPrice ?? prev.packPrice }));
    if (b.sortOrder !== undefined) patch.sortOrder = Number(b.sortOrder);
    if (b.active !== undefined) patch.active = !!b.active;
    if (b.posVisible !== undefined) patch.posVisible = !!b.posVisible;
    if (b.recommended !== undefined) patch.recommended = !!b.recommended;
    if (b.referralOk !== undefined) patch.referralOk = !!b.referralOk;
    if (b.salesCommissionOk !== undefined) patch.salesCommissionOk = !!b.salesCommissionOk;
    if (b.appDiscountOk !== undefined) patch.appDiscountOk = !!b.appDiscountOk;
    if (b.noDiscount !== undefined) patch.noDiscount = !!b.noDiscount;
    if (b.claimQr !== undefined) patch.claimQr = !!b.claimQr;
    if (b.noExpenseCost !== undefined) patch.noExpenseCost = !!b.noExpenseCost;
    if (b.staffCommissionKind !== undefined || b.staffCommissionValue !== undefined || b.staffCommissionStaffIds !== undefined) Object.assign(patch, staffCommissionFields({ staffCommissionKind: prev.staffCommissionKind, staffCommissionValue: prev.staffCommissionValue, staffCommissionStaffIds: prev.staffCommissionStaffIds, ...b }));
    if (b.isService !== undefined) patch.isService = !!b.isService;
    if (patch.isService) patch.cost = "0"; // a service has no cost and holds no stock (its stock count is ignored from now on)
    if (b.happyPrice !== undefined || b.happyStart !== undefined || b.happyEnd !== undefined || b.happyOnly !== undefined || b.happyBuyQty !== undefined || b.happyFreeQty !== undefined || b.happyDays !== undefined) Object.assign(patch, happyFieldsOf({ happyDays: prev.happyDays, happyPrice: prev.happyPrice, happyStart: prev.happyStart, happyEnd: prev.happyEnd, happyOnly: prev.happyOnly, happyBuyQty: prev.happyBuyQty, happyFreeQty: prev.happyFreeQty, ...b }));
    if (b.bundleItemId !== undefined || b.bundleQty !== undefined) {
      const bundle = await bundleFieldsFor({ ...b, packageKind: b.packageKind !== undefined ? b.packageKind : prev.packageKind }, cid, id);
      if ("error" in bundle) return res.status(400).json({ message: bundle.error });
      patch.bundleItemId = bundle.bundleItemId; patch.bundleQty = bundle.bundleQty;
      if (bundle.cost) patch.cost = bundle.cost;
    }
    if (b.freeDrinkQty !== undefined || b.freeDrinkItemIds !== undefined) {
      const freeDrinks = await freeDrinkFields({ freeDrinkQty: prev.freeDrinkQty, freeDrinkItemIds: prev.freeDrinkItemIds, ...b }, cid, id);
      if ("error" in freeDrinks) return res.status(400).json({ message: freeDrinks.error });
      Object.assign(patch, freeDrinks);
    }
    if (b.packageKind !== undefined) Object.assign(patch, packageFields(b));
    else if (b.creditOk !== undefined && !prev.packageKind) patch.creditOk = !!b.creditOk;
    const [row] = await db.update(posProducts).set(patch).where(and(eq(posProducts.id, id), eq(posProducts.companyId, cid))).returning();
    if (b.noExpenseCost !== undefined && row.noExpenseCost) { // ticking (or saving a ticked item) takes its old purchase lines off the accounts; the stock stays
      const done = await removeTickedPurchases(cid, getUserId(req)!, id).catch((error) => { console.error("[ticked purchases] could not clean up after saving", error); return null; });
      if (done) await logAdmin(req, { targetType: "ledger", targetId: id, action: "remove_ticked_purchases", entityType: "accounting", description: `"${row.name}" ticked as cost already in the expenses: took ${done.total} of its purchases off the accounts (${done.removed} lines removed, ${done.reduced} receipts reduced, backup #${done.backupId}); stock untouched` });
    }
    if (b.cost !== undefined && String(prev.cost) !== String(row.cost))
      await logAdmin(req, { targetType: "pos_product", targetId: id, action: "edit_cost", entityType: "product", oldValues: { cost: prev.cost }, newValues: { cost: row.cost }, description: `Cost of "${row.name}" ${prev.cost} → ${row.cost}` });
    if (b.price !== undefined && String(prev.price) !== String(row.price))
      await logAdmin(req, { targetType: "pos_product", targetId: id, action: "edit_price", entityType: "product", oldValues: { price: prev.price }, newValues: { price: row.price }, description: `Price of "${row.name}" RP ${prev.price} → RP ${row.price}` });
    res.json(row);
  }));

  // Set the same free-drinks setting on many products at once (e.g. every
  // hard-liquor bottle gives 4 soft drinks), so it is keyed in once.
  app.post("/api/reborn/admin/pos/products/free-drinks-bulk", requireManager(async (req, res) => {
    const b = req.body || {};
    const cid = await rebornCompanyId(req);
    const ids = cleanBulkProductIds(b.productIds);
    if (!ids.length) return res.status(400).json({ message: tr(req, { en: "Select at least one product first.", zh: "请先至少选择一个商品。", id: "Pilih minimal satu produk dulu." }) });
    // Copy-from: take the setting of one product that already has it.
    let qty = b.freeDrinkQty, choiceIds = b.freeDrinkItemIds;
    if (Number(b.copyFromProductId) > 0) {
      const [source] = await db.select().from(posProducts).where(and(eq(posProducts.id, Number(b.copyFromProductId)), eq(posProducts.companyId, cid), eq(posProducts.archived, false)));
      if (!source || !(source.freeDrinkQty > 0)) return res.status(400).json({ message: tr(req, { en: "That product has no free-drinks setting to copy.", zh: "该商品没有可复制的送饮料设置。", id: "Produk itu tidak punya pengaturan minuman gratis untuk disalin." }) });
      qty = source.freeDrinkQty; choiceIds = source.freeDrinkItemIds;
    }
    const targets = await db.select({ id: posProducts.id, packageKind: posProducts.packageKind }).from(posProducts)
      .where(and(eq(posProducts.companyId, cid), eq(posProducts.archived, false), inArray(posProducts.id, ids)));
    const eligible = targets.filter((x) => !x.packageKind).map((x) => x.id);
    if (!eligible.length) return res.status(400).json({ message: tr(req, { en: "None of the selected products can take a free-drinks setting.", zh: "所选商品都不能设置送饮料。", id: "Tidak ada produk terpilih yang bisa diberi pengaturan minuman gratis." }) });
    // Choices must really exist here (same rule as the single-product form).
    const checked = await freeDrinkFields({ freeDrinkQty: qty, freeDrinkItemIds: choiceIds }, cid);
    if ("error" in checked) return res.status(400).json({ message: checked.error });
    const plan = bulkFreeDrinkPlan(eligible, checked.freeDrinkQty, checked.freeDrinkItemIds);
    if (plan.invalidIds.length) return res.status(400).json({ message: tr(req, { en: "Pick at least one more free-drink choice: a product cannot be its own free drink.", zh: "请再多勾选一种可选饮料：商品不能送自己。", id: "Centang minimal satu pilihan minuman gratis lagi: produk tidak bisa jadi minuman gratisnya sendiri." }) });
    await db.transaction(async (tx) => {
      for (const u of plan.updates)
        await tx.update(posProducts).set({ freeDrinkQty: u.freeDrinkQty, freeDrinkItemIds: u.freeDrinkItemIds }).where(and(eq(posProducts.id, u.productId), eq(posProducts.companyId, cid)));
    });
    await logAdmin(req, { targetType: "pos_product", action: "free_drinks_bulk", entityType: "product", description: `Free drinks set on ${plan.updates.length} products: ${checked.freeDrinkQty} per unit, ${parseFreeDrinkIds(checked.freeDrinkItemIds).length} choices` });
    res.json({ ok: true, updated: plan.updates.length, skipped: ids.length - plan.updates.length, freeDrinkQty: checked.freeDrinkQty });
  }));
  // Stock-in — receive inventory. Records a movement and (if unit cost given) a purchase expense.
  app.post("/api/reborn/pos/stock-in", requireStaff(async (req, res) => {
    const id = Number(req.body?.productId); const qty = Math.floor(Number(req.body?.qty) || 0);
    const unitCost = Number(req.body?.unitCost);
    if (!id || qty === 0) return res.status(400).json({ message: tr(req, { en: "Product and quantity required", zh: "请填写商品和数量", id: "Produk dan jumlah wajib diisi" }) });
    const cid = await rebornCompanyId(req);
    const [p] = await db.select().from(posProducts).where(and(eq(posProducts.id, id), eq(posProducts.companyId, cid)));
    if (!p) return res.status(404).json({ message: tr(req, { en: "Product not found", zh: "找不到该商品", id: "Produk tidak ditemukan" }) });
    const supplier = String(req.body?.supplier || "").trim() || null;
    const receivedAt = req.body?.receivedAt ? new Date(req.body.receivedAt) : null;
    if (receivedAt && (Number.isNaN(receivedAt.getTime()) || receivedAt.getTime() > Date.now() + STOCK_IN_FUTURE_SLACK_MS || receivedAt.getTime() < Date.now() - STOCK_IN_MAX_AGE_MS))
      return res.status(400).json({ message: tr(req, { en: "The delivery date and time must be within the last year and not in the future", zh: "收货日期和时间必须在过去一年内，且不能是未来", id: "Tanggal dan jam penerimaan harus dalam setahun terakhir dan tidak di masa depan" }) });
    const createdAt = receivedAt ?? undefined;
    // Taking stock out needs a reason (damaged, expired, …): it is kept on the movement and, unless it is only a count correction, booked as a loss at cost.
    const outReason = String(req.body?.reason || "").trim().slice(0, STOCK_OUT_REASON_MAX);
    const outNote = String(req.body?.note || "").trim().slice(0, STOCK_OUT_REASON_MAX);
    // Stock bought with a price: say whether it is paid (by cash or card) or not paid yet (kept as a bill to pay, like a receipt).
    const buyingWithCost = qty > 0 && unitCost > 0;
    const unpaidStock = buyingWithCost ? unpaidOf(req.body?.paid, req.body?.dueDate) : null;
    const stockPayMethod = payMethodOf(req.body?.payMethod);
    // The supplier's receipt photo, kept on the purchase line (paid or not) so Accounting shows "View receipt photo".
    const stockPhoto = buyingWithCost && typeof req.body?.photoUrl === "string" && req.body.photoUrl.startsWith("data:image/") && req.body.photoUrl.length <= MAX_EXPENSE_PHOTO_LENGTH ? req.body.photoUrl : null;
    if (qty < 0 && !outReason) return res.status(400).json({ message: tr(req, { en: "Choose a reason for taking stock out", zh: "请选择减少库存的原因", id: "Pilih alasan pengurangan stok" }) });
    if (qty < 0 && !(await getSettings()).allowNegativeStock && (p.stock ?? 0) + qty < 0) return res.status(400).json({ message: tr(req, { en: "Only {n} in stock", zh: "库存只有 {n}", id: "Stok hanya {n}" }, { n: p.stock ?? 0 }) });
    await db.update(posProducts).set({ stock: sql`${posProducts.stock} + ${qty}`, ...(supplier ? { supplierName: supplier } : {}) }).where(eq(posProducts.id, id));
    await db.insert(stockMovements).values({ productId: id, delta: qty, reason: qty > 0 ? "stock_in" : "adjustment", supplier, createdAt, unitCost: unitCost > 0 ? String(unitCost) : null, note: qty < 0 ? [outReason, outNote].filter(Boolean).join(": ") : (req.body?.note || null), userId: getUserId(req)! });
    const lossCost = roundMoney((Number(p.cost) || 0) * -qty);
    if (qty < 0 && outReason !== STOCK_OUT_CORRECTION && lossCost > 0)
      await db.insert(ledgerEntries).values({ kind: "expense", category: "loss", amount: String(lossCost), note: `Stock out: ${-qty} × ${p.name} (${outReason}${outNote ? `: ${outNote}` : ""})`, refType: "stock_out", refId: String(id), createdAt, userId: getUserId(req)! });
    if (qty < 0 && outReason !== STOCK_OUT_CORRECTION) await chargeStaff(req, { userId: req.body?.chargeStaffId, productId: id, name: p.name, qty: -qty, amount: lossCost, reason: `${outReason}${outNote ? `: ${outNote}` : ""}`, source: "stock_out", refId: String(id) });
    if (buyingWithCost && !isFoodItem(p)) { // food (or an item whose raw cost is already in the expenses) is not booked again (the cost stays on the stock movement as a note)
      const [purchase] = await db.insert(ledgerEntries).values({ kind: "expense", category: "purchase", amount: String(qty * unitCost), note: `Stock in: ${qty} × ${p.name} @ RP ${unitCost}${supplier ? ` from ${supplier}` : ""}${stockPayMethod && req.body?.paid === true ? ` · ${stockPayMethod}` : ""}${unpaidStock ? " · not paid yet" : ""}`, photoUrl: stockPhoto, refType: "stock_movement", refId: String(id), createdAt, userId: getUserId(req)! }).returning();
      if (unpaidStock) await recordPayable(db, cid, { ledgerEntryId: purchase.id, kind: "stock", supplier, invoiceNo: null, amount: qty * unitCost, spentOn: (createdAt ?? new Date()).toISOString().slice(0, 10), dueDate: unpaidStock.dueDate, userId: getUserId(req)!, note: `${qty} × ${p.name}` });
    }
    await logAdmin(req, { targetType: "pos_product", targetId: id, action: "stock_in", entityType: "stock", description: `Stock ${qty > 0 ? "+" : ""}${qty} for "${p.name}"${supplier ? ` (${supplier})` : ""}${qty < 0 ? ` — ${outReason}${outNote ? `: ${outNote}` : ""}` : ""}` });
    res.json({ message: tr(req, { en: "Stock updated", zh: "库存已更新", id: "Stok diperbarui" }) });
  }));
  app.get("/api/reborn/pos/stock", requireStaff(async (req, res) => {
    const cid = await rebornCompanyId(req);
    res.json(await db.select().from(posProducts).where(and(eq(posProducts.companyId, cid), eq(posProducts.archived, false), isNull(posProducts.packageKind), eq(posProducts.isService, false))).orderBy(posProducts.stock)); // packages hold no stock
  }));

  // Member lookup by member code (referral code), email, or phone — for POS key-in.
  app.get("/api/reborn/pos/member/:code", requireStaff(async (req, res) => {
    const code = String(req.params.code || "").trim();
    if (!code) return res.status(400).json({ message: tr(req, { en: "Enter a member code", zh: "请输入会员码", id: "Masukkan kode member" }) });
    const cid = await rebornCompanyId(req);
    const memberOf = sql`${users.id} IN (SELECT user_id FROM bridge_company_members WHERE company_id=${cid})`;
    const [u] = await db.select().from(users).where(and(memberOf,
      or(ilike(users.referralCode, code), ilike(users.membershipCardNumber, code), ilike(users.username, code), ilike(users.email, code), eq(users.phoneNumber, code), eq(users.id, code)))
    ).limit(1);
    if (!u) return res.status(404).json({ message: tr(req, { en: "Member not found", zh: "找不到该会员", id: "Member tidak ditemukan" }) });
    res.json({ id: u.id, name: [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username || u.email, code: u.referralCode, membershipCardNumber: u.membershipCardNumber, credits: u.credits, loyaltyPoints: u.loyaltyPoints, tokens: u.tokens });
  }));
  app.get("/api/reborn/pos/members", requireStaff(async (req, res) => {
    const q = String(req.query.q || "").trim();
    if (!q) return res.json([]);
    const cid = await rebornCompanyId(req);
    const memberOf = sql`${users.id} IN (SELECT user_id FROM bridge_company_members WHERE company_id=${cid})`;
    const rows = await db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, username: users.username, email: users.email, phone: users.phoneNumber, code: users.referralCode, card: users.membershipCardNumber }).from(users).where(and(memberOf, or(
      ilike(users.firstName, `%${q}%`), ilike(users.lastName, `%${q}%`), ilike(users.username, `%${q}%`), ilike(users.email, `%${q}%`), ilike(users.referralCode, `%${q}%`), ilike(users.membershipCardNumber, `%${q}%`)
    ))).orderBy(users.firstName).limit(12);
    res.json(rows.map((u) => ({ ...u, name: [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username || u.email })));
  }));

  // Deduct stock for a set of items, append them to an order, and re-total the ticket.
  // Who is ordering: the staff member's name (real name when the admin set one), or the member's name for an order from the app.
  async function orderedByName(orderId: number, userId: string, source: string): Promise<string> {
    const [ticket] = await db.select({ companyId: posTickets.companyId }).from(posTickets).where(eq(posTickets.id, orderId));
    const real = ticket?.companyId && source !== "app" ? (await realNamesOf(ticket.companyId, [userId])).get(userId) : undefined;
    const [u] = real ? [] : await db.select({ first: users.firstName, last: users.lastName, username: users.username, email: users.email }).from(users).where(eq(users.id, userId));
    const name = real || [u?.first, u?.last].filter(Boolean).join(" ") || u?.username || u?.email || (userId === "open-order" ? "Guest" : "");
    return source === "app" && name ? `${name} (app)` : name;
  }
  async function appendItems(orderId: number, orderNo: string, items: any[], userId: string, status: string = "accepted", source: string = "pos", viaPhone = false) {
    const ordererName = await orderedByName(orderId, userId, source);
    const addedByName = viaPhone && ordererName ? `${ordererName} (phone)` : ordererName; // a staff login used in the phone app is not the same as the staff member at the POS
    for (const it of items) {
      const [made] = it.productId ? await db.select({ category: posProducts.category, station: posProducts.station }).from(posProducts).where(eq(posProducts.id, it.productId)) : [];
      await db.insert(posTicketItems).values({ orderId, productId: it.productId || null, name: it.name, price: String(it.price), qty: it.qty, lineTotal: String(Number(it.price) * it.qty), status, source, station: stationFor(made?.category, made?.station), addedBy: userId, addedByName, isFree: !!it.isFree, freeParentProductId: it.freeParentProductId || null });
      if (it.productId) {
        const moved = await moveStock(it.productId, -it.qty, "sale", `Ticket ${orderNo}`, userId);
        const before = moved ? { stock: moved.before, name: moved.name } : undefined;
        const remaining = (before?.stock ?? 0) + (moved?.units ?? -it.qty);
        if ((before?.stock ?? 0) > 5 && remaining <= 5) await notifyStaffI18n("low_stock", (lang) => ({ title: pick(lang, { en: "Low stock warning", zh: "库存不足提醒", id: "Peringatan stok menipis" }), body: pick(lang, { en: "{item}: {n} left", zh: "{item}：剩余 {n}", id: "{item}: sisa {n}" }, { item: it.name, n: Math.max(0, remaining) }) }), { path: "/reborn-pos", productId: it.productId });
      }
    }
    return recalcTicket(orderId);
  }
  // Ticket subtotal/total = sum of non-rejected line totals.
  // A line taken off the bill: rejected (never served) or lost (spilled / broken after it was made).
  const GONE_ITEM = ["rejected", "lost"];
  // What the bill holds of each item that was ordered INSIDE its happy hour (paid units and free units), for the "buy X get Y free" deal.
  async function unitsOnBill(orderId: number | undefined): Promise<Map<number, DealState>> {
    const units = new Map<number, DealState>();
    if (!orderId) return units;
    const rows = await db.select({ productId: posTicketItems.productId, qty: posTicketItems.qty, status: posTicketItems.status, lineTotal: posTicketItems.lineTotal, addedAt: posTicketItems.addedAt }).from(posTicketItems).where(eq(posTicketItems.orderId, orderId));
    const live = rows.filter((row) => row.productId && !GONE_ITEM.includes(row.status));
    const ids = Array.from(new Set(live.map((row) => row.productId!)));
    const products = ids.length ? await db.select().from(posProducts).where(inArray(posProducts.id, ids)) : [];
    const productById = new Map(products.map((product) => [product.id, product]));
    const timeZone = countryOf(companyCountry()).timezone;
    for (const row of live) {
      const product = productById.get(row.productId!);
      if (!product || !row.addedAt || !isHappyNow(product, clockInZone(row.addedAt, timeZone))) continue;
      const state = units.get(row.productId!) ?? { paid: 0, free: 0 };
      if (Number(row.lineTotal) === 0) state.free += row.qty; else state.paid += row.qty;
      units.set(row.productId!, state);
    }
    return units;
  }
  async function recalcTicket(orderId: number) {
    const rows = await db.select().from(posTicketItems).where(eq(posTicketItems.orderId, orderId));
    const total = rows.filter((r) => !GONE_ITEM.includes(r.status)).reduce((s, r) => s + Number(r.lineTotal), 0);
    await db.update(posTickets).set({ subtotal: String(total), total: String(total) }).where(eq(posTickets.id, orderId));
    return total;
  }

  // A bundle is a product of its own (its own price) that is made of N units of another item: one sale takes N off that item's stock.
  const MAX_BUNDLE_QTY = 1000;
  async function bundleFieldsFor(b: any, cid: number, selfId?: number): Promise<{ bundleItemId: number | null; bundleQty: number | null; cost?: string } | { error: string }> {
    const itemId = Number(b.bundleItemId);
    const qty = Math.floor(Number(b.bundleQty));
    if (!(itemId > 0) || !(qty >= 2) || b.packageKind) return { bundleItemId: null, bundleQty: null };
    const [base] = await db.select().from(posProducts).where(and(eq(posProducts.id, itemId), eq(posProducts.companyId, cid)));
    if (!base || base.id === selfId || base.packageKind || base.bundleItemId) return { error: "A bundle is made of a normal item (not a package, not another bundle)." };
    return { bundleItemId: base.id, bundleQty: Math.min(qty, MAX_BUNDLE_QTY), cost: String(Math.round(Number(base.cost) * Math.min(qty, MAX_BUNDLE_QTY) * 100) / 100) };
  }
  // Takes `delta` units of a sold product off (negative) or puts them back (positive); a bundle moves its item's stock (delta × bundle size).
  async function moveStock(productId: number, delta: number, reason: string, note: string, userId: string): Promise<{ before: number; name: string; units: number } | null> {
    const [product] = await db.select().from(posProducts).where(eq(posProducts.id, productId));
    if (!product || product.packageKind || product.isService) return null; // packages and services hold no stock
    const bundled = !!(product.bundleItemId && product.bundleQty);
    const [target] = bundled ? await db.select().from(posProducts).where(eq(posProducts.id, product.bundleItemId!)) : [product];
    if (!target) return null;
    const units = delta * (bundled ? product.bundleQty! : 1);
    await db.update(posProducts).set({ stock: sql`${posProducts.stock} + ${units}` }).where(eq(posProducts.id, target.id));
    await db.insert(stockMovements).values({ productId: target.id, delta: units, reason, note: bundled ? `${note} · bundle "${product.name}"` : note, userId });
    return { before: target.stock ?? 0, name: target.name, units };
  }
  registerPuzzleRoutes(app, { requireAdmin, requireStaff, logAdmin, moveStock, publicBase });
  // What the lists show as a bundle's stock: how many whole bundles its item can still make.
  async function withBundleStock<T extends { bundleItemId: number | null; bundleQty: number | null; stock: number | null }>(rows: T[]): Promise<T[]> {
    const ids = Array.from(new Set(rows.map((p) => p.bundleItemId).filter((x): x is number => !!x)));
    if (!ids.length) return rows;
    const bases = await db.select({ id: posProducts.id, stock: posProducts.stock }).from(posProducts).where(inArray(posProducts.id, ids));
    const stockOf = new Map(bases.map((x) => [x.id, x.stock ?? 0]));
    return rows.map((p) => (p.bundleItemId && p.bundleQty ? { ...p, stock: Math.max(0, Math.floor((stockOf.get(p.bundleItemId) ?? 0) / p.bundleQty)) } : p));
  }
  // What a customer sees and pays right now: the happy-hour price inside the window, and items sold only in the window hidden outside it.
  const venueClockNow = () => clockInZone(new Date(), countryOf(companyCountry()).timezone);
  const withHappyHour = <T extends { price: any; noDiscount?: boolean; happyPrice?: any; happyStart?: any; happyEnd?: any; happyOnly?: any; happyDays?: any; happyBuyQty?: any; happyFreeQty?: any }>(rows: T[]) => {
    const clock = venueClockNow();
    // A no-discount item always sells at its normal price: no happy-hour price, no free-unit deal (its "only in the window" hours still apply).
    return rows.map((p) => ({ ...p, salePrice: String(p.noDiscount ? Number(p.price) : salePriceNow(p, clock)), happyNow: !p.noDiscount && isHappyNow(p, clock), offHours: isOffHours(p, clock), deal: !p.noDiscount && isHappyNow(p, clock) ? dealOf(p) : null }));
  };
  // Validate requested items against the live catalogue + stock.
  // `onBill` = units of each item the bill already holds, so a "buy 1 get 1 free" deal keeps counting across orders added one at a time.
  async function resolveItems(items: any[], lang: Lang = "en", alreadySold = false, onBill: Map<number, DealState> = new Map()): Promise<{ clean?: any[]; error?: string }> {
    const ids = items.flatMap((it) => [Number(it.productId), ...(Array.isArray(it.freeChoices) ? it.freeChoices.map((c: any) => Number(c?.productId)) : [])]).filter(Boolean);
    const products = ids.length ? await db.select().from(posProducts).where(or(...ids.map((i: number) => eq(posProducts.id, i)))) : [];
    const byId = new Map((await withBundleStock(products)).map((p) => [p.id, p]));
    const allowNegative = (await getSettings()).allowNegativeStock;
    const clean: any[] = [];
    const demanded = new Map<number, number>(); // paid + free units together, so a mix cannot take more than the shelf holds
    const demand = (productId: number, qty: number) => demanded.set(productId, (demanded.get(productId) || 0) + qty);
    for (const it of items) {
      const p = byId.get(Number(it.productId));
      if (!p || !p.active) return { error: pick(lang, { en: "An item is no longer available", zh: "有商品已不再供应", id: "Ada item yang sudah tidak tersedia" }) };
      const qty = Math.max(1, Math.floor(Number(it.qty) || 1));
      if (!allowNegative && !alreadySold && !p.packageKind && !p.isService && (p.stock ?? 0) < qty) return { error: pick(lang, { en: "{item} is sold out", zh: "{item} 已售罄", id: "{item} habis terjual" }, { item: p.name }) };
      if (!alreadySold && isOffHours(p, venueClockNow())) return { error: pick(lang, { en: "{item} is only sold during its happy hour", zh: "{item} 仅在欢乐时段供应", id: "{item} hanya dijual saat happy hour" }, { item: p.name }) };
      const state = onBill.get(p.id) ?? { paid: 0, free: 0 };
      const free = alreadySold || p.noDiscount ? 0 : freeUnitsGiven(p, venueClockNow(), qty, state);
      if (free < qty) clean.push({ productId: p.id, name: p.name, price: p.noDiscount ? Number(p.price) : salePriceNow(p, venueClockNow()), qty: qty - free });
      if (free > 0) clean.push({ productId: p.id, name: `${p.name} ${pick(lang, { en: "(free)", zh: "（赠送）", id: "(gratis)" })}`, price: 0, qty: free, isFree: true, freeParentProductId: p.id });
      demand(p.id, qty);
      if (isHappyNow(p, venueClockNow())) onBill.set(p.id, { paid: state.paid + qty - free, free: state.free + free });
      // Free drinks that come with this item: the guest picks from the admin's
      // list, may mix, may take fewer — never more than allowance × qty.
      if (Array.isArray(it.freeChoices) && it.freeChoices.length) {
        const allowance = freeAllowance(p.freeDrinkQty, qty);
        const picked = cleanFreeChoices(it.freeChoices, parseFreeDrinkIds(p.freeDrinkItemIds), allowance);
        if (picked.error === "not-allowed") return { error: pick(lang, { en: "That drink is not one of the free choices for {item}", zh: "该饮料不在{item}的免费选择里", id: "Minuman itu bukan pilihan gratis untuk {item}" }, { item: p.name }) };
        if (picked.error === "over-allowance") return { error: pick(lang, { en: "{item} gives {n} free drinks — choose {n} or fewer", zh: "{item}送{n}杯免费饮料——最多选{n}杯", id: "{item} memberi {n} minuman gratis — pilih {n} atau kurang" }, { item: p.name, n: allowance }) };
        for (const choice of picked.choices) {
          const fp = byId.get(choice.productId);
          if (!fp || !fp.active || fp.packageKind || fp.isService) return { error: pick(lang, { en: "A free drink choice is no longer available", zh: "有免费饮料已不再供应", id: "Ada pilihan minuman gratis yang sudah tidak tersedia" }) };
          clean.push({ productId: fp.id, name: `${fp.name} ${pick(lang, { en: "(free)", zh: "（赠送）", id: "(gratis)" })}`, price: 0, qty: choice.qty, isFree: true, freeParentProductId: p.id });
          demand(fp.id, choice.qty);
        }
      }
    }
    if (!allowNegative && !alreadySold) {
      for (const [productId, qty] of Array.from(demanded)) {
        const p = byId.get(productId);
        if (p && !p.packageKind && !p.isService && (p.stock ?? 0) < qty) return { error: pick(lang, { en: "{item} is sold out", zh: "{item} 已售罄", id: "{item} habis terjual" }, { item: p.name }) };
      }
    }
    return { clean };
  }
  async function findMemberByCode(code: string) {
    if (!code?.trim()) return null;
    const c = code.trim();
    const [u] = await db.select().from(users).where(or(ilike(users.referralCode, c), ilike(users.membershipCardNumber, c), ilike(users.username, c), ilike(users.email, c), eq(users.id, c))).limit(1);
    return u || null;
  }
  // Type-ahead member search — powers the username dropdowns (prize award, manual booking, etc.)
  app.get("/api/reborn/admin/user-search", requireStaff(async (req, res) => {
    const q = String(req.query.q || "").trim();
    if (q.length < 1) return res.json([]);
    const like = `%${q}%`;
    const cid = await rebornCompanyId(req);
    const memberOf = sql`${users.id} IN (SELECT user_id FROM bridge_company_members WHERE company_id=${cid})`;
    const rows = await db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, username: users.username, email: users.email, referralCode: users.referralCode, membershipCardNumber: users.membershipCardNumber })
      .from(users)
      .where(and(memberOf, or(ilike(users.firstName, like), ilike(users.lastName, like), ilike(users.username, like), ilike(users.email, like), ilike(users.referralCode, like), ilike(users.membershipCardNumber, like))))
      .limit(12);
    res.json(rows.map((u: any) => ({
      id: u.id,
      name: [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username || u.email || u.id,
      username: u.username || "", email: u.email || "", code: u.referralCode || u.membershipCardNumber || u.username || u.email || u.id,
    })));
  }));
  const memberTag = (u: any) => u ? { memberId: u.id, memberCode: u.referralCode, memberName: [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email } : {};

  // Staff accounts (for the salesperson / commission dropdown)
  app.get("/api/reborn/pos/staff", requireStaff(async (_req, res) => {
    const rows = await db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, username: users.username, email: users.email, role: users.role })
      .from(users).where(or(eq(users.role, "staff"), eq(users.role, "admin"))).orderBy(users.firstName).limit(200);
    res.json(rows.map((u) => ({ id: u.id, name: [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username || u.email, role: u.role })));
  }));
  // The names in the staff-price drop-down, each with what they used this month and what is left under the cap (the cap itself is the main admin's).
  const staffPricePeople = async () => {
    const zone = countryOf(companyCountry()).timezone;
    const [people, spentRows, caps] = await Promise.all([
      db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, username: users.username, email: users.email, role: users.role }).from(users).where(or(eq(users.role, "staff"), eq(users.role, "admin"))).orderBy(users.firstName).limit(200),
      db.execute(sql`SELECT staff_price_user_id AS id, COALESCE(SUM(subtotal::numeric), 0) AS spent FROM pos_tickets WHERE staff_price_user_id IS NOT NULL AND staff_price_mode IN ('cost', 'half') AND status = 'paid' AND ((paid_at AT TIME ZONE 'UTC') AT TIME ZONE ${zone}) >= date_trunc('month', now() AT TIME ZONE ${zone}) GROUP BY staff_price_user_id`),
      staffPriceCapsOf(),
    ]);
    const spentBy = new Map<string, number>((((spentRows as any).rows || spentRows) as any[]).map((r) => [String(r.id), Number(r.spent) || 0]));
    return { caps, people: people.map((u) => { const cap = capOf(caps, u.id), spent = spentBy.get(u.id) || 0; return { id: u.id, name: [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username || u.email, role: u.role, spent, cap, hasOwnCap: Object.prototype.hasOwnProperty.call(caps.perPerson, u.id), isCapReached: cap > 0 && spent >= cap }; }) };
  };
  app.get("/api/reborn/pos/staff-price-people", requireStaff(async (_req, res) => {
    const { caps, people } = await staffPricePeople();
    res.json({ discountPercent: caps.discountPercent, people: people.map(({ hasOwnCap, ...person }) => person) });
  }));
  app.get("/api/reborn/admin/staff-price-caps", requireAdmin(async (_req, res) => {
    const { caps, people } = await staffPricePeople();
    res.json({ ...caps, people });
  }));
  app.put("/api/reborn/admin/staff-price-caps", requireAdmin(async (req, res) => {
    const caps = cleanStaffPriceCaps(req.body);
    await db.insert(appSettings).values({ key: STAFF_PRICE_CAPS_KEY, value: JSON.stringify(caps) }).onConflictDoUpdate({ target: appSettings.key, set: { value: JSON.stringify(caps) } });
    await logAdmin(req, { targetType: "settings", targetId: STAFF_PRICE_CAPS_KEY, action: "staff_price_caps", entityType: "settings", description: `Staff price monthly cap: default ${caps.defaultCap}, discount after the cap ${caps.discountPercent}%, ${Object.keys(caps.perPerson).length} personal caps` });
    res.json({ ok: true, ...caps });
  }));
  // People set to "no commission" in Payroll earn none of it: no item commission, no daily tiers, no sales %.
  const noCommissionUsers = async (): Promise<Set<string>> => new Set((await db.select({ userId: bridgeStaffProfiles.userId }).from(bridgeStaffProfiles).where(eq(bridgeStaffProfiles.noCommission, true))).map((row) => row.userId));
  // Staff commission on items (ladies drinks): when a bill is paid, every paid line of an item with a rule earns its commission for the person picked on the
  // line (else the one who ordered it, else the cashier). A refund cancels what is not yet in a payroll.
  const bookItemCommissions = async (ticketId: number, cashierId: string | null) => {
    try {
      const lines = await db.select().from(posTicketItems).where(eq(posTicketItems.orderId, ticketId));
      const ids = Array.from(new Set(lines.map((l) => l.productId).filter((x): x is number => !!x)));
      if (ids.length === 0) return;
      const products = new Map((await db.select().from(posProducts).where(inArray(posProducts.id, ids))).map((p) => [p.id, p]));
      const cid = await rebornCompanyId();
      const decimals = companyMoney().decimals;
      const barred = await noCommissionUsers();
      await db.delete(staffItemCommissions).where(and(eq(staffItemCommissions.ticketId, ticketId), isNull(staffItemCommissions.settledAt)));
      for (const line of lines) {
        if (GONE_ITEM.includes(line.status) || line.status === "cancelled" || !line.productId) continue;
        const product = products.get(line.productId);
        const linePercent = line.commissionPercent == null ? null : Number(line.commissionPercent);
        const ruleOfItem = linePercent !== null ? ruleOf({ kind: "percent", value: linePercent }) : ruleOf({ kind: product?.staffCommissionKind, value: product?.staffCommissionValue });
        const eligible = eligibleStaffOf(product?.staffCommissionStaffIds);
        const parts = splitPartsOf(line.commissionSplit, line.qty);
        const lineTotal = Number(line.lineTotal);
        // Only items with a commission rule earn, and only for a person picked on the line (or in its split): never the one who ordered or the cashier by default. The main admin can add any other commission on the bill afterwards.
        for (const part of parts) {
          const amount = commissionForPart(ruleOfItem, lineTotal, line.qty, part.qty, decimals);
          if (amount > 0 && canEarn(eligible, part.staffId) && !barred.has(part.staffId)) await db.insert(staffItemCommissions).values({ companyId: cid, userId: part.staffId, ticketId, itemId: line.id, name: line.name, qty: part.qty, base: String(roundMoney(lineTotal * part.qty / line.qty)), amount: String(amount) });
        }
        const restQty = line.qty - parts.reduce((sum, part) => sum + part.qty, 0);
        if (restQty <= 0) continue;
        const amount = commissionForPart(ruleOfItem, lineTotal, line.qty, restQty, decimals);
        const userId = canEarn(eligible, line.commissionStaffId) && !barred.has(line.commissionStaffId ?? "") ? line.commissionStaffId : null;
        if (amount <= 0 || !userId) continue;
        await db.insert(staffItemCommissions).values({ companyId: cid, userId, ticketId, itemId: line.id, name: line.name, qty: restQty, base: String(roundMoney(lineTotal * restQty / line.qty)), amount: String(amount) });
      }
    } catch (error) { console.error("[item commission]", error); }
  };
  const voidItemCommissions = async (ticketId: number) => {
    await db.update(staffItemCommissions).set({ voidedAt: new Date() }).where(and(eq(staffItemCommissions.ticketId, ticketId), isNull(staffItemCommissions.settledAt), isNull(staffItemCommissions.voidedAt)));
  };
  // Pick who earns the staff commission of one bill line (a ladies drink): any staff member / admin; empty = back to the person who ordered it.
  app.post("/api/reborn/pos/items/:id/commission-staff", requireStaff(async (req, res) => {
    const id = Number(req.params.id);
    const [line] = await db.select().from(posTicketItems).where(eq(posTicketItems.id, id));
    if (!line) return res.status(404).json({ message: tr(req, { en: "Item not found", zh: "找不到该品项", id: "Item tidak ditemukan" }) });
    const staffId = String(req.body?.staffId || "").trim();
    let name: string | null = null;
    if (staffId && line.productId) {
      const [product] = await db.select({ ids: posProducts.staffCommissionStaffIds }).from(posProducts).where(eq(posProducts.id, line.productId));
      if (!canEarn(eligibleStaffOf(product?.ids), staffId)) return res.status(400).json({ message: tr(req, { en: "This item's commission is only for the staff chosen in Inventory", zh: "此商品的佣金只给库存中指定的员工", id: "Komisi item ini hanya untuk staf yang dipilih di Inventory" }) });
    }
    if (staffId) {
      const person = await storage.getUser(staffId);
      if (!person || (person.role !== "staff" && person.role !== "admin")) return res.status(400).json({ message: tr(req, { en: "Pick a staff member", zh: "请选择员工", id: "Pilih staf" }) });
      name = [person.firstName, person.lastName].filter(Boolean).join(" ") || person.username || person.email || staffId;
    }
    const percent = staffId && req.body?.percent !== undefined && req.body?.percent !== null && req.body?.percent !== "" ? Math.min(MAX_PERCENT, Math.max(0, Number(req.body.percent) || 0)) : null;
    await db.update(posTicketItems).set({ commissionStaffId: staffId || null, commissionStaffName: name, commissionPercent: percent === null ? null : String(percent) }).where(eq(posTicketItems.id, id));
    res.json({ ok: true, staffId: staffId || null, staffName: name, percent });
  }));
  // Main admin: every per-item staff commission booked in a period, to correct who earns it or how much (it follows payroll and accounting), or to cancel it.
  app.get("/api/reborn/admin/item-commissions", requireAdmin(async (req, res) => {
    const days = Math.min(366, Math.max(1, Number(req.query.days) || 31));
    const onlyTicket = Number(req.query.ticketId) || 0;
    const rows = await db.select({ id: staffItemCommissions.id, userId: staffItemCommissions.userId, ticketId: staffItemCommissions.ticketId, name: staffItemCommissions.name, qty: staffItemCommissions.qty, base: staffItemCommissions.base, amount: staffItemCommissions.amount, createdAt: staffItemCommissions.createdAt, settledAt: staffItemCommissions.settledAt, paidLedgerId: staffItemCommissions.paidLedgerId, itemId: staffItemCommissions.itemId, orderNo: posTickets.orderNo, firstName: users.firstName, lastName: users.lastName })
      .from(staffItemCommissions).leftJoin(posTickets, eq(posTickets.id, staffItemCommissions.ticketId)).leftJoin(users, eq(users.id, staffItemCommissions.userId))
      .where(and(isNull(staffItemCommissions.voidedAt), onlyTicket ? eq(staffItemCommissions.ticketId, onlyTicket) : gte(staffItemCommissions.createdAt, new Date(Date.now() - days * 86400000)))).orderBy(desc(staffItemCommissions.createdAt)).limit(500);
    const items = onlyTicket ? (await db.select({ id: posTicketItems.id, name: posTicketItems.name, qty: posTicketItems.qty, lineTotal: posTicketItems.lineTotal, status: posTicketItems.status }).from(posTicketItems).where(eq(posTicketItems.orderId, onlyTicket))).filter((it) => !GONE_ITEM.includes(it.status) && it.status !== "cancelled") : [];
    const [ticket] = onlyTicket ? await db.select().from(posTickets).where(eq(posTickets.id, onlyTicket)) : [];
    const bill = ticket ? { salesStaffId: ticket.salesStaffId, salesStaffName: ticket.salesStaffName, commissionLabel: ticket.commissionLabel, commissionPayee: ticket.commissionPayee, commissionAmount: ticket.commissionAmount, bringerId: ticket.bringerId, bringerName: ticket.bringerName, base: await agencyBaseOf(ticket.id, Number(ticket.subtotal), Number(ticket.discount)), isPaid: ticket.status === "paid" } : null;
    res.json({ bill, items, rows: rows.map((r) => ({ ...r, staffName: [r.firstName, r.lastName].filter(Boolean).join(" ") || r.userId, isSettled: !!r.settledAt, isCashPaid: !!r.paidLedgerId })) });
  }));
  // The staff member picked in "Commission to" on an OPEN bill is saved on the bill at once (not only on the cashier's device), so whoever pays it, from any device, credits the right person.
  app.post("/api/reborn/pos/orders/:id/sales-staff", requireStaff(async (req, res) => {
    const [order] = await db.select().from(posTickets).where(eq(posTickets.id, Number(req.params.id)));
    if (!order || order.status !== "open") return res.status(400).json({ message: tr(req, { en: "Only an open bill can be changed here", zh: "这里只能修改未结账单", id: "Hanya tagihan terbuka yang bisa diubah di sini" }) });
    const asked = String(req.body?.staffId || "").trim();
    let name: string | null = null;
    if (asked) {
      const person = await storage.getUser(asked);
      if (!person || (person.role !== "staff" && person.role !== "admin")) return res.status(400).json({ message: tr(req, { en: "Pick a staff member", zh: "请选择员工", id: "Pilih staf" }) });
      name = [person.firstName, person.lastName].filter(Boolean).join(" ") || person.username || person.email || asked;
    }
    await db.update(posTickets).set({ salesStaffId: asked || null, salesStaffName: name }).where(eq(posTickets.id, order.id));
    res.json({ salesStaffId: asked || null, salesStaffName: name });
  }));
  // Change who is credited with a bill ("Commission to" the staff member on the pay panel): their daily sales and tier commission follow the bill. Empty = no one.
  app.post("/api/reborn/admin/accounting/orders/:id/sales-staff", requireAdmin(async (req, res) => {
    const [order] = await db.select().from(posTickets).where(eq(posTickets.id, Number(req.params.id)));
    if (!order) return res.status(404).json({ message: tr(req, { en: "Bill not found", zh: "找不到该账单", id: "Tagihan tidak ditemukan" }) });
    const asked = String(req.body?.staffId || "").trim();
    let name: string | null = null;
    if (asked) {
      const person = await storage.getUser(asked);
      if (!person || (person.role !== "staff" && person.role !== "admin")) return res.status(400).json({ message: tr(req, { en: "Pick a staff member", zh: "请选择员工", id: "Pilih staf" }) });
      name = [person.firstName, person.lastName].filter(Boolean).join(" ") || person.username || person.email || asked;
    }
    await db.update(posTickets).set({ salesStaffId: asked || null, salesStaffName: name }).where(eq(posTickets.id, order.id));
    await logAdmin(req, { targetType: "pos_order", targetId: String(order.id), action: "edit_sales_staff", entityType: "accounting", description: `Commission to of ${order.orderNo}: ${order.salesStaffName || "no one"} → ${name || "no one"}` });
    res.json({ salesStaffId: asked || null, salesStaffName: name });
  }));
  // The commission of the whole receipt of a paid sale: set it, change who gets it / the % or amount, or remove it (value 0).
  app.post("/api/reborn/admin/accounting/orders/:id/commission", requireAdmin(async (req, res) => {
    const [order] = await db.select().from(posTickets).where(eq(posTickets.id, Number(req.params.id)));
    if (!order || order.status !== "paid") return res.status(400).json({ message: tr(req, { en: "Only a paid bill can be changed", zh: "只有已付款的账单才能修改", id: "Hanya tagihan yang sudah dibayar yang bisa diubah" }) });
    const done = await changeBillCommission(req, order, { commission: req.body }, Number(order.subtotal) - Number(order.discount), `sale edit ${order.orderNo}`);
    if (req.body?.bringerId !== undefined) await setBringer(order.id, order.orderNo, String(req.body.bringerId || ""), await agencyBaseOf(order.id, Number(order.subtotal), Number(order.discount)));
    await logAdmin(req, { targetType: "pos_order", targetId: String(order.id), action: "edit_bill_commission", entityType: "accounting", description: `Commission of ${order.orderNo}: RP ${done.oldAmount} → ${done.newAmount}${done.payee ? ` to ${done.payee}` : ""}` });
    res.json({ commissionLabel: done.label || null, commissionPayee: done.payee || null, commissionAmount: String(done.newAmount) });
  }));
  // Main admin: give a commission to one line of a bill that has none (or one more person on the same line), as a percent of the line or a fixed amount.
  app.post("/api/reborn/admin/item-commissions", requireAdmin(async (req, res) => {
    const [line] = await db.select().from(posTicketItems).where(eq(posTicketItems.id, Number(req.body?.itemId)));
    if (!line) return res.status(404).json({ message: tr(req, { en: "Item not found", zh: "找不到该品项", id: "Item tidak ditemukan" }) });
    const person = await storage.getUser(String(req.body?.userId || ""));
    if (!person || (person.role !== "staff" && person.role !== "admin")) return res.status(400).json({ message: tr(req, { en: "Pick a staff member", zh: "请选择员工", id: "Pilih staf" }) });
    const qty = Math.max(1, Math.min(line.qty, Math.floor(Number(req.body?.qty) || line.qty)));
    const base = roundMoney(Number(line.lineTotal) * qty / line.qty);
    const hasPercent = req.body?.percent !== undefined && req.body.percent !== "";
    const amount = hasPercent ? roundMoney(base * Number(req.body.percent) / 100) : roundMoney(Number(req.body?.amount));
    const isPercentValid = !hasPercent || (Number(req.body.percent) >= 0 && Number(req.body.percent) <= 100);
    if (!Number.isFinite(amount) || amount < 0 || !isPercentValid || (!hasPercent && (req.body?.amount === undefined || req.body.amount === ""))) return res.status(400).json({ message: tr(req, { en: "Enter a percent (0-100) or an amount", zh: "请输入百分比(0-100)或金额", id: "Masukkan persen (0-100) atau jumlah" }) });
    const [row] = await db.insert(staffItemCommissions).values({ companyId: await rebornCompanyId(req), userId: person.id, ticketId: line.orderId, itemId: line.id, name: line.name, qty, base: String(base), amount: String(amount) }).returning();
    await logAdmin(req, { targetUserId: person.id, targetType: "item_commission", targetId: String(row.id), action: "create", entityType: "payroll", newValues: { amount, itemId: line.id }, description: `Item commission added on "${line.name}" (bill ${line.orderId})` });
    res.json({ ok: true, id: row.id });
  }));
  app.patch("/api/reborn/admin/item-commissions/:id", requireAdmin(async (req, res) => {
    const id = Number(req.params.id);
    const [row] = await db.select().from(staffItemCommissions).where(eq(staffItemCommissions.id, id));
    if (!row || row.voidedAt) return res.status(404).json({ message: tr(req, { en: "Commission not found", zh: "找不到佣金", id: "Komisi tidak ditemukan" }) });
    if (row.settledAt) return res.status(400).json({ message: tr(req, { en: "Already paid out in a payroll", zh: "已在工资单中发放", id: "Sudah dibayar lewat gaji" }) });
    const patch: { amount?: string; userId?: string } = {};
    if (req.body?.amount !== undefined) {
      const amount = roundMoney(Number(req.body.amount));
      if (!Number.isFinite(amount) || amount < 0) return res.status(400).json({ message: tr(req, { en: "Enter an amount of 0 or more", zh: "请输入不小于 0 的金额", id: "Masukkan jumlah 0 atau lebih" }) });
      patch.amount = String(amount);
    }
    if (req.body?.userId) {
      const person = await storage.getUser(String(req.body.userId));
      if (!person || (person.role !== "staff" && person.role !== "admin")) return res.status(400).json({ message: tr(req, { en: "Pick a staff member", zh: "请选择员工", id: "Pilih staf" }) });
      patch.userId = person.id;
    }
    if (Object.keys(patch).length === 0) return res.status(400).json({ message: tr(req, { en: "Nothing to change", zh: "没有可修改的内容", id: "Tidak ada yang diubah" }) });
    await db.update(staffItemCommissions).set(patch).where(eq(staffItemCommissions.id, id));
    await logAdmin(req, { targetUserId: patch.userId || row.userId, targetType: "item_commission", targetId: String(id), action: "edit", entityType: "payroll", oldValues: { userId: row.userId, amount: row.amount }, newValues: patch, description: `Item commission on "${row.name}" (bill ${row.ticketId}) changed` });
    res.json({ ok: true });
  }));
  app.delete("/api/reborn/admin/item-commissions/:id", requireAdmin(async (req, res) => {
    const id = Number(req.params.id);
    const [row] = await db.select().from(staffItemCommissions).where(eq(staffItemCommissions.id, id));
    if (!row || row.voidedAt) return res.status(404).json({ message: tr(req, { en: "Commission not found", zh: "找不到佣金", id: "Komisi tidak ditemukan" }) });
    if (row.settledAt) return res.status(400).json({ message: tr(req, { en: "Already paid out in a payroll", zh: "已在工资单中发放", id: "Sudah dibayar lewat gaji" }) });
    await db.update(staffItemCommissions).set({ voidedAt: new Date() }).where(eq(staffItemCommissions.id, id));
    await logAdmin(req, { targetUserId: row.userId, targetType: "item_commission", targetId: String(id), action: "void", entityType: "payroll", oldValues: { amount: row.amount }, description: `Item commission on "${row.name}" (bill ${row.ticketId}) cancelled` });
    res.json({ ok: true });
  }));
  // Main admin: pay chosen commissions now in cash instead of waiting for the payroll. One accounting expense per person; the lines are marked paid and the
  // payroll of that month no longer adds them (paid_ledger_id), so nothing is paid twice.
  app.post("/api/reborn/admin/item-commissions/pay", requireAdmin(async (req, res) => {
    const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map((x: unknown) => Number(x)).filter((x: number) => Number.isInteger(x) && x > 0);
    if (ids.length === 0) return res.status(400).json({ message: tr(req, { en: "Tick the commissions to pay", zh: "请勾选要支付的佣金", id: "Centang komisi yang akan dibayar" }) });
    const rows = await db.select({ id: staffItemCommissions.id, userId: staffItemCommissions.userId, amount: staffItemCommissions.amount, ticketId: staffItemCommissions.ticketId, firstName: users.firstName, lastName: users.lastName })
      .from(staffItemCommissions).leftJoin(users, eq(users.id, staffItemCommissions.userId))
      .where(and(inArray(staffItemCommissions.id, ids), isNull(staffItemCommissions.voidedAt), isNull(staffItemCommissions.settledAt)));
    if (rows.length === 0) return res.status(400).json({ message: tr(req, { en: "Those commissions are already paid or cancelled", zh: "这些佣金已支付或已取消", id: "Komisi itu sudah dibayar atau dibatalkan" }) });
    const adminId = getUserId(req)!;
    const byPerson = new Map<string, typeof rows>();
    for (const row of rows) byPerson.set(row.userId, [...(byPerson.get(row.userId) || []), row]);
    let total = 0;
    await db.transaction(async (tx) => {
      for (const [userId, lines] of Array.from(byPerson)) {
        const amount = roundMoney(lines.reduce((sum, line) => sum + Number(line.amount), 0));
        if (amount <= 0) continue;
        const name = [lines[0].firstName, lines[0].lastName].filter(Boolean).join(" ") || userId;
        const [entry] = await tx.insert(ledgerEntries).values({ kind: "expense", category: "commission", amount: String(amount), note: `Commission paid to ${name} (RP) · ${lines.length} item${lines.length === 1 ? "" : "s"}`, refType: "item_commission_pay", refId: userId, userId: adminId }).returning();
        await tx.update(staffItemCommissions).set({ settledAt: new Date(), paidLedgerId: entry.id }).where(inArray(staffItemCommissions.id, lines.map((line) => line.id)));
        total += amount;
      }
    });
    await logAdmin(req, { targetType: "item_commission", targetId: rows.map((row) => row.id).join(","), action: "pay", entityType: "payroll", newValues: { count: rows.length, total }, description: `Paid ${rows.length} item commission(s), RP ${total}, in cash` });
    res.json({ ok: true, count: rows.length, total, message: tr(req, { en: "Paid RP {n} commission.", zh: "已支付佣金 RP {n}。", id: "Komisi RP {n} dibayarkan." }, { n: fmtN(total, reqLang(req)) }) });
  }));
  // Main admin: take back a commission that was paid in cash here by mistake. The accounts get a matching "commission returned" income line (nothing is deleted),
  // and the commission is waiting again. One paid through a payroll is changed in that payroll, not here.
  app.post("/api/reborn/admin/item-commissions/:id/unpay", requireAdmin(async (req, res) => {
    const id = Number(req.params.id);
    const [row] = await db.select().from(staffItemCommissions).where(eq(staffItemCommissions.id, id));
    if (!row || row.voidedAt) return res.status(404).json({ message: tr(req, { en: "Commission not found", zh: "找不到佣金", id: "Komisi tidak ditemukan" }) });
    if (!row.settledAt || !row.paidLedgerId) return res.status(400).json({ message: tr(req, { en: "Only a commission paid in cash here can be set back to not paid; a payroll one is changed in Payroll", zh: "只有在此以现金支付的佣金可以改回未支付；工资单发放的请在工资中修改", id: "Hanya komisi yang dibayar tunai di sini yang bisa dikembalikan ke belum dibayar; yang lewat gaji diubah di Gaji" }) });
    const adminId = getUserId(req)!;
    await db.transaction(async (tx) => {
      await tx.insert(ledgerEntries).values({ kind: "income", category: "commission_reversal", amount: row.amount, note: `Commission set back to not paid: "${row.name}" (bill ${row.ticketId})`, refType: "item_commission_unpay", refId: String(id), userId: adminId });
      await tx.update(staffItemCommissions).set({ settledAt: null, paidLedgerId: null }).where(eq(staffItemCommissions.id, id));
    });
    await logAdmin(req, { targetUserId: row.userId, targetType: "item_commission", targetId: String(id), action: "unpay", entityType: "payroll", oldValues: { amount: row.amount }, description: `Item commission on "${row.name}" (bill ${row.ticketId}) set back to not paid` });
    res.json({ ok: true });
  }));
  // Share one bill line between staff ("1 beer by Ana, 2 by Budi"): parts = [{ staffId, qty }]; an empty list clears it. Units not listed stay with the person picked on the line.
  app.post("/api/reborn/pos/items/:id/commission-split", requireStaff(async (req, res) => {
    const id = Number(req.params.id);
    const [line] = await db.select().from(posTicketItems).where(eq(posTicketItems.id, id));
    if (!line) return res.status(404).json({ message: tr(req, { en: "Item not found", zh: "找不到该品项", id: "Item tidak ditemukan" }) });
    const asked = splitPartsOf(req.body?.parts, line.qty);
    const parts: { staffId: string; name: string; qty: number }[] = [];
    for (const part of asked) {
      const person = await storage.getUser(part.staffId);
      if (!person || (person.role !== "staff" && person.role !== "admin")) return res.status(400).json({ message: tr(req, { en: "Pick a staff member", zh: "请选择员工", id: "Pilih staf" }) });
      parts.push({ ...part, name: [person.firstName, person.lastName].filter(Boolean).join(" ") || person.username || person.email || part.staffId });
    }
    await db.update(posTicketItems).set({ commissionSplit: parts.length ? JSON.stringify(parts) : null }).where(eq(posTicketItems.id, id));
    res.json({ ok: true, parts });
  }));
  // Commission paid to someone for a sale (an agent, a driver ...): our own cost. It never raises what the customer pays and is left off the customer's copy of the receipt.
  const COMMISSION_TYPES_KEY = "commissionTypes";
  const COMMISSION_LABEL_MAX = 40;
  const COMMISSION_PAYEE_MAX = 60;
  const MAX_COMMISSION_TYPES = 30;
  const commissionTypesOf = async () => {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, COMMISSION_TYPES_KEY)).limit(1);
    try { const list = JSON.parse(row?.value || "[]"); return Array.isArray(list) ? list : []; } catch { return []; }
  };
  // `base` caps a typed amount; a percent is worked out on `percentBase` (the items that may earn commission).
  const commissionOf = (body: any, base: number, percentBase: number = base) => {
    const c = body?.commission;
    if (!c || typeof c !== "object") return null;
    const value = Number(c.value);
    if (!Number.isFinite(value) || value <= 0) return null;
    const kind = c.kind === "percent" ? "percent" : "amount";
    if (kind === "percent" && value > 100) return null;
    const amount = Math.min(Math.max(0, base), roundMoney(kind === "percent" ? (percentBase * value) / 100 : value));
    if (amount <= 0) return null;
    return { label: clean(c.label, COMMISSION_LABEL_MAX), payee: clean(c.payee, COMMISSION_PAYEE_MAX), amount };
  };
  const AGENCY_RATES_KEY = "agencyRates";
  const agencyRates = async () => { try { return cleanAgencyRates(JSON.parse((await readSettingValue(AGENCY_RATES_KEY)) || "null")); } catch { return cleanAgencyRates(null); } };
  const agencyBaseOf = async (ticketId: number, subtotal: number, discount: number) => {
    const items = (await db.select().from(posTicketItems).where(eq(posTicketItems.orderId, ticketId))).filter((item) => !GONE_ITEM.includes(item.status) && item.status !== "cancelled");
    const ids = Array.from(new Set(items.map((item) => item.productId).filter((id): id is number => !!id)));
    const products = new Map((ids.length ? await db.select().from(posProducts).where(inArray(posProducts.id, ids)) : []).map((product) => [product.id, product]));
    return roundMoney(agencyBase(items.map((item) => {
      const product = item.productId ? products.get(item.productId) : undefined;
      return { name: item.name, qty: item.qty, price: Number(item.price), lineTotal: Number(item.lineTotal), regularPrice: product ? Number(product.price) : Number(item.price), isReferralOk: !!product && product.referralOk && product.salesCommissionOk, isPackage: !!product?.packageKind };
    }), subtotal, discount));
  };
  // The bringer's share of a bill, kept as an unpaid staff commission (item id 0 = the whole bill), so payroll, cash payment and refunds treat it like any other.
  const BILL_ITEM_ID = 0;
  const setBringer = async (ticketId: number, orderNo: string, staffId: string, base: number) => {
    const open = and(eq(staffItemCommissions.ticketId, ticketId), eq(staffItemCommissions.itemId, BILL_ITEM_ID), isNull(staffItemCommissions.voidedAt));
    const rows = await db.select().from(staffItemCommissions).where(open);
    if (rows.some((row) => row.settledAt)) return; // already paid out: the bill keeps what was paid
    await db.delete(staffItemCommissions).where(open);
    const person = staffId ? await storage.getUser(staffId) : undefined;
    const isStaff = !!person && (person.role === "staff" || person.role === "admin") && !(await noCommissionUsers()).has(person.id);
    const { bringerPercent } = await agencyRates();
    const amount = isStaff ? roundMoney(base * bringerPercent / 100) : 0;
    const name = isStaff ? [person!.firstName, person!.lastName].filter(Boolean).join(" ") || person!.username || person!.email || staffId : null;
    await db.update(posTickets).set({ bringerId: isStaff ? person!.id : null, bringerName: name, bringerPercent: String(isStaff ? bringerPercent : 0), bringerAmount: String(amount) }).where(eq(posTickets.id, ticketId));
    if (amount > 0) await db.insert(staffItemCommissions).values({ companyId: await rebornCompanyId(), userId: person!.id, ticketId, itemId: BILL_ITEM_ID, name: `Brought customer · ${orderNo}`, qty: 1, base: String(base), amount: String(amount) });
  };
  // The agency commission and the bringer's share of a bill that is being paid. Runs after bookItemCommissions, which clears the bill's unpaid rows.
  const bookAgencyCommission = async (body: any, ticketId: number, orderNo: string, billBase: number, subtotal: number, discount: number, userId: string | null) => {
    if (!body?.commission) return;
    const base = await agencyBaseOf(ticketId, subtotal, discount);
    const commission = commissionOf(body, billBase, base);
    await db.update(posTickets).set({ ...commissionColumns(commission), commissionBase: String(base) }).where(eq(posTickets.id, ticketId));
    if (commission) await bookCommission(ticketId, orderNo, commission, userId);
    await setBringer(ticketId, orderNo, String(body.commission.bringerId || ""), base);
  };
  // The tax and service fee a bill is opened with stay on that bill: a change in Accounting only reaches bills opened after it.
  const ticketRates = async () => { const current = await getSettings(); return { taxPercent: String(current.taxPercent), serviceFeePercent: String(current.serviceFeePercent) }; };
  // The cashier's own tax / service fee for one bill: only honoured when the admin allowed it (Accounting › Tax and service fee), else the admin's rates stand.
  const feeOverride = (raw: any, settings: { posCanChangeFees: boolean }): { tax: number; service: number } | null => {
    if (!settings.posCanChangeFees || !raw) return null;
    const tax = cleanRate(raw.taxPercent);
    const service = cleanRate(raw.serviceFeePercent);
    return tax === null || service === null ? null : { tax, service };
  };
  const ticketRate = (stored: unknown, current: number): number => (stored === null || stored === undefined || stored === "" || !Number.isFinite(Number(stored)) ? current : Number(stored));
  const appDiscountPercentOf = (settings: { appDiscountOn: boolean; appDiscountPercent: number }) => (settings.appDiscountOn ? settings.appDiscountPercent : 0);
  // The POS can leave the app-order discount off one bill (`removeAppDiscount` on the quote and the pay request, any staff member; the customer's receipt then simply has no app line).
  // `savedOff` is the flag kept on the bill itself, so the discount stays off after the cashier leaves the bill and comes back.
  const appPercentFor = (settings: { appDiscountOn: boolean; appDiscountPercent: number }, body: any, savedOff = false) => (savedOff || body?.removeAppDiscount === true ? 0 : appDiscountPercentOf(settings));
  // The referrer's share of a paid bill (server/referralCommission.ts); the referrer is told when RP credits arrive. A failure here never stops the payment.
  const payReferral = async (ticketId: number, totals: { subtotal: number; discount: number; total: number; due: number }, settings: { referralOn: boolean; referralPercent: number; referralHoldHours: number; houseReferralUserId: string }) => {
    try {
      const paid = await payReferralCommission(ticketId, totals, { isOn: settings.referralOn, percent: settings.referralPercent, holdHours: settings.referralHoldHours, houseUserId: settings.houseReferralUserId });
      if (paid) await notifyUserI18n(paid.referrerId, "referral_commission", (lang) => ({ title: pick(lang, { en: "Referral commission", zh: "推荐佣金", id: "Komisi referral" }), body: pick(lang, { en: "You earned RP {n} credits from a member you referred.", zh: "你推荐的会员消费，你获得了 RP {n} 余额。", id: "Kamu mendapat kredit RP {n} dari member yang kamu referensikan." }, { n: fmtN(paid.amount, lang) }) }), { path: "/my-referral" });
    } catch (error) { console.error("referral commission failed", error); }
  };
  const commissionColumns = (c: ReturnType<typeof commissionOf>) => (c ? { commissionLabel: c.label || null, commissionPayee: c.payee || null, commissionAmount: String(c.amount) } : {});
  const bookCommission = async (ticketId: number, orderNo: string, c: NonNullable<ReturnType<typeof commissionOf>>, userId: string | null) => {
    await db.insert(ledgerEntries).values({ kind: "expense", category: "commission", amount: String(c.amount), note: `Commission${c.label ? ` ${c.label}` : ""}${c.payee ? ` · ${c.payee}` : ""} · ${orderNo}`, refType: "pos_commission", refId: String(ticketId), userId });
  };
  // Changes or removes the commission paid out of a finished sale (name, payee, % or amount, worked out on `base` = the bill after discount, before service fee and tax). The accounting follows by the difference.
  const changeBillCommission = async (req: Request, order: typeof posTickets.$inferSelect, body: any, base: number, why: string) => {
    const oldAmount = Number(order.commissionAmount) || 0;
    const earning = await agencyBaseOf(order.id, Number(order.subtotal), Number(order.discount));
    const next = commissionOf(body, base, earning);
    await db.update(posTickets).set({ commissionLabel: next?.label || null, commissionPayee: next?.payee || null, commissionAmount: String(next?.amount || 0), commissionBase: String(earning) }).where(eq(posTickets.id, order.id));
    const diff = roundMoney((next?.amount || 0) - oldAmount);
    const userId = getUserId(req);
    if (diff > 0) await bookCommission(order.id, order.orderNo, { label: next!.label, payee: next!.payee, amount: diff }, userId);
    if (diff < 0) await db.insert(ledgerEntries).values({ kind: "income", category: "commission_reversal", amount: String(Math.abs(diff)), note: `Commission lowered (${why})`, refType: "pos_commission_reversal", refId: String(order.id), userId });
    return { oldAmount, newAmount: next?.amount || 0, label: next?.label || "", payee: next?.payee || "" };
  };
  // Top-up on a bill (typed by the cashier): the customer pays more than the bill; the extra is kept as the member's RP credits and a spending credit
  // that pays only full-price items (no bundle, no happy-hour / discounted line) is given with it. Neither is a sale; the bill itself is booked as usual.
  const topUpOf = (req: Request) => {
    const read = (value: unknown) => { const n = roundMoney(Number(value)); return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_TOPUP_RP) : 0; };
    return { cash: read(req.body?.topUp?.cash), credit: read(req.body?.topUp?.credit) };
  };
  const applyTopUp = async (req: Request, order: typeof posTickets.$inferSelect, topUp: { cash: number; credit: number }) => {
    if (topUp.cash <= 0 && topUp.credit <= 0) return;
    const memberId = order.memberId!;
    await db.transaction(async (tx) => {
      if (topUp.cash > 0) {
        await tx.update(users).set({ credits: sql`${users.credits} + ${topUp.cash}`, updatedAt: new Date() }).where(eq(users.id, memberId));
        await tx.insert(memberWalletTransactions).values({ userId: memberId, type: "pos_topup", rpAmount: String(topUp.cash), kgoldAmount: 0, description: `Top-up on bill ${order.orderNo}`, referenceType: "pos_order", referenceId: String(order.id) });
      }
      if (topUp.credit > 0) await tx.insert(memberPackages).values({ companyId: order.companyId, userId: memberId, memberName: order.memberName, memberCode: order.memberCode, ticketId: order.id, kind: "credit", name: "Top-up credit (full-price items only)", creditTotal: String(topUp.credit), creditLeft: String(topUp.credit), pricePaid: "0", fullPriceOnly: true });
      await tx.update(posTickets).set({ topupCash: String(topUp.cash), topupCredit: String(topUp.credit) }).where(eq(posTickets.id, order.id));
    });
    await logAdmin(req, { targetUserId: memberId, targetType: "pos_order", targetId: String(order.id), action: "bill_topup", entityType: "credits", description: `Top-up on ${order.orderNo}: RP ${topUp.cash} kept as credits, RP ${topUp.credit} spending credit (full-price items only)` });
    pushUserI18n(memberId, (lang) => ({ title: pick(lang, { en: "💰 Credit added", zh: "💰 余额已增加", id: "💰 Saldo ditambahkan" }), body: pick(lang, { en: "RP {cash} added to your balance and RP {credit} spending credit (full-price items only).", zh: "已为你增加 RP {cash} 余额，以及 RP {credit} 消费额度（仅限原价商品）。", id: "RP {cash} ditambahkan ke saldomu dan RP {credit} kredit belanja (hanya item harga penuh)." }, { cash: fmtN(topUp.cash, lang), credit: fmtN(topUp.credit, lang) }) })).catch(() => {});
  };
  // The receipt roll (width + shift) and the number of copies are shared by every browser of the shop, so a second browser or PC prints the same.
  const RECEIPT_PAPER_KEY = "receiptPaper";
  app.get("/api/reborn/pos/receipt-paper", requireStaff(async (_req, res) => {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, RECEIPT_PAPER_KEY)).limit(1);
    let saved: unknown = {};
    try { saved = JSON.parse(row?.value || "{}"); } catch { /* bad value: nothing saved */ }
    res.set("Cache-Control", "no-store").json(saved);
  }));
  app.put("/api/reborn/pos/receipt-paper", requireStaff(async (req, res) => {
    const width = Number(req.body?.widthMm), shift = Number(req.body?.shiftMm);
    if (!(width >= 40 && width <= 120)) return res.status(400).json({ message: tr(req, { en: "Paper width must be 40–120 mm", zh: "纸宽须为 40–120 毫米", id: "Lebar kertas harus 40–120 mm" }) });
    const value = JSON.stringify({ widthMm: Math.round(width * 10) / 10, shiftMm: Math.max(0, Math.min(40, Math.round((Number.isFinite(shift) ? shift : 0) * 10) / 10)), copies: req.body?.copies === "two" ? "two" : "one" });
    await db.insert(appSettings).values({ key: RECEIPT_PAPER_KEY, value, updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
    res.json(JSON.parse(value));
  }));
  app.get("/api/reborn/pos/topup-packages", requireStaff(async (_req, res) => {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, TOPUP_PACKAGES_KEY));
    let saved: unknown = [];
    try { saved = JSON.parse(row?.value || "[]"); } catch { /* a damaged setting reads as no packages */ }
    res.set("Cache-Control", "no-store").json(cleanTopUpPackages(saved));
  }));
  app.put("/api/reborn/admin/topup-packages", requireManager(async (req, res) => {
    const packages = cleanTopUpPackages(req.body?.packages);
    const value = JSON.stringify(packages);
    await db.insert(appSettings).values({ key: TOPUP_PACKAGES_KEY, value }).onConflictDoUpdate({ target: appSettings.key, set: { value } });
    await logAdmin(req, { targetType: "settings", targetId: TOPUP_PACKAGES_KEY, action: "topup_packages", entityType: "settings", description: `Top-up packages: ${packages.map((p) => `pay ${p.paid} + ${p.bonus}`).join(", ") || "none"}` });
    res.json(packages);
  }));
  app.get("/api/reborn/pos/agency-rates", requireStaff(async (_req, res) => { res.set("Cache-Control", "no-store").json(await agencyRates()); }));
  app.put("/api/reborn/admin/agency-rates", requireAdmin(async (req, res) => {
    const rates = cleanAgencyRates(req.body);
    await saveSettingValue(AGENCY_RATES_KEY, JSON.stringify(rates));
    await logAdmin(req, { targetType: "settings", targetId: AGENCY_RATES_KEY, action: "agency_rates", entityType: "settings", description: `Agency commission ${rates.agencyPercent}%, bring-in ${rates.bringerPercent}%` });
    res.json(rates);
  }));
  app.get("/api/reborn/pos/commission-types", requireStaff(async (_req, res) => { res.set("Cache-Control", "no-store").json(await commissionTypesOf()); }));
  app.put("/api/reborn/admin/commission-types", requireAdmin(async (req, res) => {
    const list = (Array.isArray(req.body?.types) ? req.body.types : []).slice(0, MAX_COMMISSION_TYPES).map((x: any, i: number) => {
      const value = Number(x?.value);
      const kind = x?.kind === "percent" ? "percent" : "amount";
      return { id: clean(x?.id, 20) || `c${Date.now().toString(36)}${i}`, name: clean(x?.name, COMMISSION_LABEL_MAX), kind, value: Number.isFinite(value) && value > 0 ? (kind === "percent" ? Math.min(100, value) : value) : 0 };
    }).filter((x: any) => x.name && x.value > 0);
    const value = JSON.stringify(list);
    await db.insert(appSettings).values({ key: COMMISSION_TYPES_KEY, value, updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
    await logAdmin(req, { targetType: "settings", action: "commission_types", entityType: "settings", description: `Saved commission list: ${list.map((x: any) => `${x.name} ${x.kind === "percent" ? `${x.value}%` : x.value}`).join(", ") || "none"}` });
    res.json(list);
  }));
  // Extra commission by tiers of ONE venue day's sales per salesperson (Staff tab › Daily commission; rules in shared/dailyCommission.ts).
  const DAILY_COMMISSION_KEY = "dailyCommission";
  const COMMISSION_EDITORS_KEY = "commissionEditors";
  const readSettingValue = async (key: string) => (await db.select().from(appSettings).where(eq(appSettings.key, key)).limit(1))[0]?.value ?? null;
  const saveSettingValue = (key: string, value: string) => db.insert(appSettings).values({ key, value, updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
  const commissionEditorIds = async (): Promise<string[]> => {
    try { const list = JSON.parse((await readSettingValue(COMMISSION_EDITORS_KEY)) || "[]"); return Array.isArray(list) ? list.map(String) : []; } catch { return []; }
  };
  // Who may change the tiers: the main admin, managers and the head staff the main admin picked.
  const canSetCommission = async (userId: string) => {
    const role = await adminRole(userId);
    return role === "admin" || role === "manager" || (await commissionEditorIds()).includes(userId);
  };
  const dailyCommissionSetup = async () => readSetup(await readSettingValue(DAILY_COMMISSION_KEY));
  // The pay period of staff sales and payroll (shared/payPeriod.ts): a calendar month unless the admin set another start day (16 = from the 16th to the 15th, paid on the 15th).
  const payPeriodOf = async (label?: string) => {
    const startDay = (await getSettings()).payrollStartDay;
    const month = label && /^\d{4}-(0[1-9]|1[0-2])$/.test(label) ? label : labelOfDay((await ensureVenueSession()).day, startDay);
    return { month, startDay, ...periodOf(month, startDay) };
  };
  const tiersProblemText = (req: Request, problem: TiersProblem) => tr(req, problem === "percent"
    ? { en: "Each % must be between 0 and 100", zh: "每个百分比必须在 0 到 100 之间", id: "Setiap persen harus antara 0 dan 100" }
    : problem === "order"
      ? { en: "Each tier must end at a higher amount than the one before", zh: "每一级的上限必须高于前一级", id: "Setiap tingkat harus berakhir di jumlah yang lebih tinggi dari sebelumnya" }
      : problem === "open"
        ? { en: "Keep one last tier with no top (\"and above\")", zh: "请保留一个没有上限的最后一级（“以上”）", id: "Sisakan satu tingkat terakhir tanpa batas atas (\"ke atas\")" }
        : { en: "Add at least one tier", zh: "请至少添加一级", id: "Tambahkan setidaknya satu tingkat" });
  // Per salesperson and venue day (from <= day < to): the day's sales before service fee and tax, the % of the tier reached and the commission. Only days from the start day on count.
  // What a bill counts: its items after the discount, so no service fee and no tax, and without the items the admin ticked "no commission" in Inventory (their share of the bill is left out).
  // One row per salesperson and venue day (from <= day < to).
  const staffDaySales = async (from: string, to: string, onlyUserId?: string) => {
    const rows = await db.execute(sql`SELECT t.sales_staff_id AS user_id, to_char(${VENUE_DAY_OF(sql`t.paid_at`)}, 'YYYY-MM-DD') AS day,
        sum(CASE WHEN COALESCE(l.valid, 0) > 0 THEN (COALESCE(t.subtotal::numeric, 0) - COALESCE(t.discount::numeric, 0)) * COALESCE(l.eligible, 0) / l.valid ELSE 0 END) AS sales
      FROM pos_tickets t
      LEFT JOIN LATERAL (SELECT sum(i.line_total::numeric) AS valid, sum(i.line_total::numeric) FILTER (WHERE COALESCE(p.sales_commission_ok, true)) AS eligible
        FROM pos_ticket_items i LEFT JOIN pos_products p ON p.id = i.product_id WHERE i.order_id = t.id AND i.status NOT IN ('rejected', 'lost', 'cancelled')) l ON true
      WHERE t.status = 'paid' AND t.sales_staff_id IS NOT NULL AND ${VENUE_DAY_OF(sql`t.paid_at`)} >= ${from}::date AND ${VENUE_DAY_OF(sql`t.paid_at`)} < ${to}::date ${onlyUserId ? sql`AND t.sales_staff_id = ${onlyUserId}` : sql``}
      GROUP BY 1, 2 ORDER BY 2`);
    return (((rows as any).rows || rows) as any[]).map((row) => ({ userId: String(row.user_id), day: String(row.day), sales: roundMoney(Number(row.sales) || 0) }));
  };
  // Per salesperson and venue day: the day's sales, the % of the tier reached and the commission. Only days from the start day on count.
  const dailyTierCommissions = async (from: string, to: string, onlyUserId?: string) => {
    const setup = await dailyCommissionSetup();
    const result = new Map<string, { total: number; days: { day: string; sales: number; percent: number; amount: number }[] }>();
    if (!setup.enabled || !setup.startDay) return result;
    const first = setup.startDay > from ? setup.startDay : from;
    if (first >= to) return result;
    const barred = await noCommissionUsers();
    for (const row of await staffDaySales(first, to, onlyUserId)) {
      if (barred.has(row.userId)) continue;
      const { percent, amount } = dayCommission(row.sales, setup.tiers);
      const entry = result.get(row.userId) || { total: 0, days: [] };
      entry.total = roundMoney(entry.total + roundMoney(amount));
      entry.days.push({ day: row.day, sales: row.sales, percent, amount: roundMoney(amount) });
      result.set(row.userId, entry);
    }
    return result;
  };
  const nextDayOf = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  // Staff › Daily sales: every salesperson's chosen day side by side with the tier each reached, so staff can compare; the caller's own days of the pay period; the caller's own commission only.
  app.get("/api/reborn/staff/team-sales", requireStaff(async (req, res) => {
    const userId = getUserId(req)!;
    const cid = await rebornCompanyId(req);
    const currentDay = (await ensureVenueSession()).day;
    const asked = String(req.query.day || "");
    const day = /^\d{4}-\d{2}-\d{2}$/.test(asked) && asked <= currentDay ? asked : currentDay;
    const setup = await dailyCommissionSetup();
    const period = await payPeriodOf();
    const tiersOn = setup.enabled && !!setup.startDay;
    const ranges = tierRanges(setup.tiers);
    const standing = (sales: number, forDay: string) => {
      if (!tiersOn || forDay < setup.startDay) return { percent: null, amount: 0, from: 0, to: null, next: null };
      const { percent, amount, tierIndex } = dayCommission(sales, setup.tiers);
      return { percent, amount: roundMoney(amount), from: ranges[tierIndex].from, to: ranges[tierIndex].to, next: nextTierAfter(sales, setup.tiers) };
    };
    const members = ((await db.execute(sql`SELECT m.user_id, COALESCE(NULLIF(trim(concat(u.first_name,' ',u.last_name)),''),u.username,u.email) name FROM bridge_company_members m JOIN users u ON u.id=m.user_id WHERE m.company_id=${cid} AND m.role IN ('owner','admin','manager','staff') AND u.role IN ('admin','staff')`)) as any);
    const memberRows = (members.rows || members) as any[];
    const real = await realNamesOf(cid, memberRows.map((member) => String(member.user_id)));
    const nameOf = new Map<string, string>(memberRows.map((member) => [String(member.user_id), real.get(String(member.user_id)) || member.name || ""]));
    const dayRows = await staffDaySales(day, nextDayOf(day));
    const salesOf = new Map(dayRows.map((row) => [row.userId, row.sales]));
    const ids = Array.from(new Set([...dayRows.map((row) => row.userId), userId])).filter((id) => nameOf.has(id));
    const people = ids.map((id) => {
      const sales = salesOf.get(id) ?? 0;
      const state = standing(sales, day);
      return { userId: id, name: nameOf.get(id) || "", isMe: id === userId, sales, percent: state.percent, from: state.from, to: state.to, next: state.next, ...(id === userId ? { amount: state.amount } : {}) };
    }).sort((a, b) => b.sales - a.sales);
    const periodEnd = nextDayOf(currentDay) < period.to ? nextDayOf(currentDay) : period.to;
    const mine = await staffDaySales(period.from, periodEnd, userId);
    const myDays = mine.map((row) => ({ day: row.day, sales: row.sales, percent: standing(row.sales, row.day).percent, amount: standing(row.sales, row.day).amount })).sort((a, b) => b.day.localeCompare(a.day));
    res.set("Cache-Control", "no-store").json({ day, currentDay, enabled: tiersOn, startDay: setup.startDay, tiers: ranges, period: { from: period.from, to: period.to, startDay: period.startDay }, people, myDays, myPeriodSales: roundMoney(mine.reduce((sum, row) => sum + row.sales, 0)) });
  }));
  app.get("/api/reborn/staff/daily-commission", requireStaff(async (req, res) => {
    const userId = getUserId(req)!;
    const setup = await dailyCommissionSetup();
    res.set("Cache-Control", "no-store").json({ setup, canEdit: await canSetCommission(userId), canPickEditors: (await adminRole(userId)) === "admin", editors: await commissionEditorIds() });
  }));
  app.put("/api/reborn/staff/daily-commission", requireStaff(async (req, res) => {
    if (!(await canSetCommission(getUserId(req)!))) return res.status(403).json({ message: tr(req, { en: "Only the main admin, managers and head staff can change the commission tiers", zh: "只有主管理员、经理和主管员工可以更改佣金级别", id: "Hanya admin utama, manajer, dan kepala staf yang dapat mengubah tingkat komisi" }) });
    const { setup, problem } = cleanSetup(req.body, (await ensureVenueSession()).day);
    if (problem) return res.status(400).json({ message: tiersProblemText(req, problem) });
    await saveSettingValue(DAILY_COMMISSION_KEY, JSON.stringify(setup));
    await logAdmin(req, { targetType: "settings", action: "daily_commission", entityType: "settings", description: `Daily commission tiers ${setup.enabled ? `on from ${setup.startDay}` : "off"}: ${setup.tiers.map((tier) => `${tier.upTo === null ? "above" : `up to ${tier.upTo}`} ${tier.percent}%`).join(", ")}` });
    res.json({ setup });
  }));
  app.put("/api/reborn/admin/daily-commission/editors", requireAdmin(async (req, res) => {
    const ids = Array.from(new Set((Array.isArray(req.body?.userIds) ? req.body.userIds : []).map((id: unknown) => String(id)).filter(Boolean))).slice(0, 50);
    await saveSettingValue(COMMISSION_EDITORS_KEY, JSON.stringify(ids));
    await logAdmin(req, { targetType: "settings", action: "commission_editors", entityType: "settings", description: `Head staff who can change the commission tiers: ${ids.length}` });
    res.json({ editors: ids });
  }));
  async function salesTag(body: any) {
    if (!body?.salesStaffId) return {};
    const [s] = await db.select().from(users).where(eq(users.id, String(body.salesStaffId))).limit(1);
    if (!s) return {};
    return { salesStaffId: s.id, salesStaffName: [s.firstName, s.lastName].filter(Boolean).join(" ") || s.username || s.email };
  }

  // Staff opens a running tab for a table (optionally tagged to a member). One open ticket per table.
  app.post("/api/reborn/pos/orders", requireStaff(async (req, res) => {
    const tableNumber = String(req.body?.tableNumber || "").trim();
    if (!tableNumber) return res.status(400).json({ message: tr(req, { en: "Enter a table number", zh: "请输入桌号", id: "Masukkan nomor meja" }) });
    const cid = await rebornCompanyId(req);
    const [existing] = await db.select().from(posTickets).where(and(eq(posTickets.companyId, cid), eq(posTickets.status, "open"), eq(posTickets.onAccount, false), eq(posTickets.tableNumber, tableNumber))).limit(1);
    if (existing) return res.json({ message: tr(req, { en: "Table {t} already has an open ticket", zh: "{t} 号桌已有未结账单", id: "Meja {t} sudah punya tagihan terbuka" }, { t: tableNumber }), order: existing });
    const u = await findMemberByCode(req.body?.memberCode || "");
    const [row] = await db.insert(posTickets).values({
      companyId: cid,
      orderNo: "T" + Date.now().toString(36).toUpperCase(), source: "pos", status: "open", ...(await ticketRates()),
      ...memberTag(u), ...(await salesTag(req.body)), tableNumber, orderMode: req.body?.orderMode === "take_away" ? "take_away" : "dine_in",
      subtotal: "0", total: "0", staffId: getUserId(req)!,
    }).returning();
    await logAdmin(req, { targetUserId: u?.id, targetType: "pos_order", targetId: row.id, action: "open_ticket", entityType: "order", description: `Opened ticket ${row.orderNo} for table ${tableNumber}` });
    res.json({ message: tr(req, { en: "Opened ticket for table {t}", zh: "已为 {t} 号桌开单", id: "Tagihan dibuka untuk meja {t}" }, { t: tableNumber }), order: row });
  }));

  // Staff adds items to an open ticket (accumulate over the night).
  app.post("/api/reborn/pos/orders/:id/items", requireStaff(async (req, res) => {
    const id = Number(req.params.id);
    const addToTicket = async (): Promise<{ status: number; body: Record<string, unknown> }> => {
      const [o] = await db.select().from(posTickets).where(eq(posTickets.id, id));
      if (!o || o.status !== "open") return { status: 400, body: { message: tr(req, { en: "Ticket not open", zh: "该账单未开启", id: "Tagihan tidak terbuka" }) } };
      const { clean, error } = await resolveItems(Array.isArray(req.body?.items) ? req.body.items : [], reqLang(req), false, await unitsOnBill(id));
      if (error) return { status: 400, body: { message: error } };
      if (!clean!.length) return { status: 400, body: { message: tr(req, { en: "No items", zh: "没有商品", id: "Tidak ada item" }) } };
      const total = await appendItems(id, o.orderNo, clean!, getUserId(req)!);
      await logAdmin(req, { targetType: "pos_order", targetId: String(id), action: "add_items", entityType: "order", description: `Table ${o.tableNumber || "-"} (${o.orderNo}): ordered ${clean!.map((x: any) => `${x.qty}× ${x.name}`).join(", ")}` });
      void announceStaffOrder(o, getUserId(req)!, clean!).catch((error) => console.warn("order alert failed", error));
      return { status: 200, body: { message: tr(req, { en: "Added to ticket", zh: "已加入账单", id: "Ditambahkan ke tagihan" }), total } };
    };
    // The POS sends the same key again when its connection dropped mid-request: the items are added once, the retry gets the same answer.
    const clientKey = typeof req.body?.clientKey === "string" ? req.body.clientKey.trim().slice(0, 64) : "";
    const out = clientKey ? await addItemsOnce(`${id}:${clientKey}`, addToTicket) : await addToTicket();
    res.status(out.status).json(out.body);
  }));
  // Tag / change the member on an open ticket (so points go to the right person).
  app.post("/api/reborn/pos/orders/:id/member", requireStaff(async (req, res) => {
    const id = Number(req.params.id);
    const [o] = await db.select().from(posTickets).where(eq(posTickets.id, id));
    if (!o || o.status !== "open") return res.status(400).json({ message: tr(req, { en: "Ticket not open", zh: "该账单未开启", id: "Tagihan tidak terbuka" }) });
    const u = await findMemberByCode(req.body?.memberCode || "");
    if (!u) return res.status(404).json({ message: tr(req, { en: "Member not found", zh: "找不到该会员", id: "Member tidak ditemukan" }) });
    await db.update(posTickets).set(memberTag(u)).where(eq(posTickets.id, id));
    res.json({ message: tr(req, { en: "Tagged to {name}", zh: "已关联到 {name}", id: "Ditandai ke {name}" }, { name: String(memberTag(u).memberName || "") }) });
  }));

  // Quick walk-in sale: open, fill, and close in one step.
  app.post("/api/reborn/pos/sale", requireStaff(async (req, res) => {
    // A sale made while the POS had no internet is sent later with its own id: the same id never makes a second sale, and it is booked at the time the customer paid.
    const offlineId = typeof req.body?.offlineId === "string" ? req.body.offlineId.trim().slice(0, 64) : "";
    const offlineAtRaw = offlineId ? new Date(String(req.body?.offlineAt || "")) : null;
    const offlineAt = offlineAtRaw && !Number.isNaN(offlineAtRaw.getTime()) && offlineAtRaw.getTime() <= Date.now() + 5 * 60_000 && offlineAtRaw.getTime() > Date.now() - OFFLINE_SALE_MAX_AGE_MS ? offlineAtRaw : null;
    if (offlineId) {
      const [already] = await db.select().from(posTickets).where(and(eq(posTickets.companyId, await rebornCompanyId(req)), eq(posTickets.offlineId, offlineId))).limit(1);
      if (already) return res.json({ duplicate: true, order: already, message: tr(req, { en: "This sale was already sent.", zh: "这笔销售已发送过。", id: "Penjualan ini sudah terkirim." }) });
    }
    const { clean, error } = await resolveItems(Array.isArray(req.body?.items) ? req.body.items : [], reqLang(req), !!offlineId);
    if (error) return res.status(400).json({ message: error });
    if (!clean!.length) return res.status(400).json({ message: tr(req, { en: "No items", zh: "没有商品", id: "Tidak ada item" }) });
    const paymentReference = String(req.body?.paymentReference || "").trim();
    const u = await findMemberByCode(req.body?.memberCode || "");
    if ((req.body?.paymentMethod === "credits" || splitCreditsOf(req) > 0) && !u) return res.status(400).json({ message: needMemberForCredits(req) });
    if (req.body?.keepBottle?.enabled && !u) return res.status(400).json({ message: tr(req, { en: "Select a member before keeping a bottle at checkout", zh: "结账寄存酒瓶前请先选择会员", id: "Pilih member sebelum menitipkan botol saat pembayaran" }) });
    if (req.body?.keepBottle?.enabled && !String(req.body.keepBottle.name || "").trim()) return res.status(400).json({ message: tr(req, { en: "Enter the bottle name before payment", zh: "付款前请输入酒名", id: "Masukkan nama botol sebelum pembayaran" }) });
    const settings = await getSettings();
    const costRequest = await atCostRequest(req);
    if (costRequest.error) return res.status(403).json({ message: costRequest.error });
    const saleRates = feeOverride(req.body?.rates, settings) || { tax: settings.taxPercent, service: settings.serviceFeePercent };
    const q = await quoteBill({ lines: clean!.map((it) => ({ productId: it.productId, lineTotal: it.price * it.qty, qty: it.qty })), manualDiscount: Number(req.body?.discount) || 0, userId: u?.id, usePackageCredit: !!req.body?.usePackageCredit, serviceFeePercent: saleRates.service, taxPercent: saleRates.tax, atCost: costRequest.atCost?.mode === "cost", staffHalf: costRequest.atCost?.mode === "half", staffPercent: costRequest.atCost?.mode === "percent" ? costRequest.atCost.percent : 0 });
    const { subtotal, discount, serviceFee, tax, total, due } = q;
    if (q.hasPackages && !u) return res.status(400).json({ message: needMemberForPackage(req) });
    const split = due > 0 ? splitPlanOf(req, due) : null;
    if (split?.error) return res.status(400).json({ message: split.error });
    const paymentMethod = due <= 0 ? "package" : split ? "split" : posMethod(req.body?.paymentMethod);
    const cashReceived = split ? split.plan.cashReceived : paymentMethod === "cash" ? Number(req.body?.cashReceived) : null;
    if (paymentMethod === "cash" && (!Number.isFinite(cashReceived) || cashReceived! < due)) return res.status(400).json({ message: tr(req, { en: "Cash received must be at least RP {n}", zh: "收到的现金至少需为 RP {n}", id: "Uang tunai yang diterima minimal RP {n}" }, { n: fmtN(due, reqLang(req)) }) });
    const changeGiven = split ? split.plan.change : paymentMethod === "cash" ? cashReceived! - due : null;
    const keepType = String(req.body?.keepBottle?.type || "");
    if (req.body?.keepBottle?.enabled && ["wine", "whisky"].includes(keepType) && !req.body?.keepBottle?.photoUrl) return res.status(400).json({ message: tr(req, { en: "A bottle photo is required for wine and whisky", zh: "葡萄酒和威士忌需要拍摄酒瓶照片", id: "Foto botol wajib untuk wine dan wiski" }) });
    if (paymentMethod === "credits" && Number(u!.credits || 0) < due) return res.status(400).json({ message: notEnoughCredits(req, due, Number(u!.credits || 0)) });
    if (split && split.creditsAmount > Number(u?.credits || 0)) return res.status(400).json({ message: notEnoughCredits(req, split.creditsAmount, Number(u?.credits || 0)) });
    const points = u ? Math.floor(due / await pointsSpendRp()) : 0;
    const orderMode = req.body?.orderMode === "take_away" ? "take_away" : "dine_in";
    const staffId = getUserId(req)!;
    const [row] = await db.insert(posTickets).values({
      companyId: await rebornCompanyId(req),
      orderNo: "R" + Date.now().toString(36).toUpperCase(), source: "pos", status: "paid", taxPercent: String(saleRates.tax), serviceFeePercent: String(saleRates.service), ...(offlineId ? { offlineId } : {}), ...(offlineAt ? { createdAt: offlineAt } : {}),
      ...memberTag(u), ...(await salesTag(req.body)), tableNumber: req.body?.tableNumber || null,
      subtotal: String(subtotal), discount: String(discount), discountReason: [q.perkAmount > 0 ? `Member ${q.perkPercent}%` : "", costRequest.atCost ? atCostLabel(costRequest.atCost) : ""].filter(Boolean).join(" · ") || null, ...staffPriceColumns(costRequest.atCost), serviceFee: String(serviceFee), tax: String(tax), total: String(total), packageCreditUsed: String(q.creditUse), orderMode,
      paymentMethod, paymentSplit: split ? JSON.stringify(split.plan.parts) : null, paymentReference: (split ? split.reference : paymentReference) || null, cashReceived: cashReceived === null ? null : String(cashReceived), changeGiven: changeGiven === null ? null : String(changeGiven), pointsEarned: points, staffId, paidAt: offlineAt ?? new Date(),
    }).returning();
    const spent = await spendPackageCredit(u?.id || "", q.creditUse, row.id, staffId, q.fullPriceUse);
    if (spent.spent < q.creditUse) { await restorePackageCredit(row.id, staffId, "Payment not completed"); await db.delete(posTickets).where(eq(posTickets.id, row.id)); return res.status(409).json({ message: packageCreditChanged(req) }); }
    const creditsToPay = split ? split.creditsAmount : paymentMethod === "credits" ? due : 0;
    if (creditsToPay > 0) {
      const paid = await payWithCredits(u!.id, creditsToPay, row.orderNo, row.id);
      if (!paid.ok) { if (spent.spent) await restorePackageCredit(row.id, staffId, "Payment not completed"); await db.delete(posTickets).where(eq(posTickets.id, row.id)); return res.status(400).json({ message: notEnoughCredits(req, creditsToPay, paid.balance) }); }
    }
    await appendItems(row.id, row.orderNo, clean!, staffId);
    await logAdmin(req, { targetType: "pos_order", targetId: String(row.id), action: "add_items", entityType: "order", description: `${row.tableNumber ? `Table ${row.tableNumber}` : "Sale"} (${row.orderNo}): ordered ${clean!.map((x: any) => `${x.qty}× ${x.name}`).join(", ")}` });
    await db.update(posTickets).set({ subtotal: String(subtotal), discount: String(discount), serviceFee: String(serviceFee), tax: String(tax), total: String(total) }).where(eq(posTickets.id, row.id));
    if (u && points > 0) await db.update(users).set({ loyaltyPoints: sql`${users.loyaltyPoints} + ${points}`, lifetimePoints: sql`${users.lifetimePoints} + ${points}`, updatedAt: new Date() }).where(eq(users.id, u.id));
    if (due > 0) await db.insert(ledgerEntries).values({ kind: "income", category: "product_sale", amount: String(due), note: `Sale ${row.orderNo} (${paymentMethod})`, refType: "pos_order", refId: String(row.id), ...(offlineAt ? { createdAt: offlineAt } : {}), userId: u?.id || null });
    if (!costRequest.atCost) await payReferral(row.id, { subtotal, discount, total, due }, settings);
    await recordSpend(row.id, !!costRequest.atCost);
    await issueItemClaims(row.id);
    await bookItemCommissions(row.id, staffId);
    await bookAgencyCommission(req.body, row.id, row.orderNo, subtotal - discount, subtotal, discount, staffId);
    await notifyStaffI18n("payment_completed", (lang) => ({ title: pick(lang, { en: "Payment completed · {no}", zh: "付款完成 · {no}", id: "Pembayaran selesai · {no}" }, { no: row.orderNo }), body: `RP ${fmtN(total, lang)} · ${methodLabel(paymentMethod, lang)}` }), { path: "/reborn-admin", ticketId: row.id });
    if (u?.id) await notifyUserI18n(u.id, "order_paid", (lang) => ({ title: pick(lang, { en: "Payment completed", zh: "付款完成", id: "Pembayaran selesai" }), body: pick(lang, { en: "{no} · RP {n}. Your receipt is ready.", zh: "{no} · RP {n}。你的收据已准备好。", id: "{no} · RP {n}. Struk kamu sudah siap." }, { no: row.orderNo, n: fmtN(total, lang) }) }), { path: "/history", ticketId: row.id });
    const keptBottle = u ? await storeBottleForMember(u, req.body?.keepBottle, staffId, reqLang(req)) : null;
    const packagesAdded = u && q.hasPackages ? await afterPackageSale(u, row.id, row.companyId, clean!) : [];
    if (u) await notifyPerks(u.id, spent.perks);
    await logAdmin(req, { targetUserId: u?.id, targetType: "pos_order", targetId: row.id, action: "sale", entityType: "order", description: `Quick sale ${row.orderNo} RP ${total}${q.creditUse ? ` · package credit RP ${q.creditUse}` : ""}` });
    if (u) {
      crmRecordVisit({ userId: u.id, phone: (u as any).phoneNumber, name: [u.firstName, u.lastName].filter(Boolean).join(" ") }).catch(() => {});
      sendReviewRequest({ userId: u.id, phone: (u as any).phoneNumber, name: u.firstName, club: settings.clubName, reviewUrl: settings.googleReviewUrl }).catch(() => {});
    }
    contributeSpinPoolIfUnreferred(u?.id ?? null, due).catch(() => {});
    await freeTableAfterBill(row.companyId, row.tableNumber); // paid at a table → the table's booking frees it
    const items = await db.select().from(posTicketItems).where(eq(posTicketItems.orderId, row.id));
    const numbered = (await receiptNumbers(row.companyId, [row.id])).get(row.id);
    const [referralRow] = await db.select().from(posTickets).where(eq(posTickets.id, row.id)); // the referral and commission figures were written after the ticket was made
    res.json({ message: tr(req, { en: "Paid RP {n}", zh: "已付款 RP {n}", id: "Dibayar RP {n}" }, { n: fmtN(total, reqLang(req)) }) + paidExtras(req, { points, bottle: !!keptBottle, creditUse: q.creditUse, perkAmount: q.perkAmount, perkPercent: q.perkPercent, packages: packagesAdded.length }), order: { ...row, ...referralRow, referralPayee: referralRow?.referralPayee, referralBase: referralRow?.referralBase, referralPercent: referralRow?.referralPercent, referralAmount: referralRow?.referralAmount, referralNote: referralRow?.referralNote, subtotal: String(subtotal), discount: String(discount), serviceFee: String(serviceFee), tax: String(tax), total: String(total), items, receiptSeq: numbered?.seq, receiptDay: numbered?.day }, bottle: keptBottle ? bottleView(keptBottle) : null, packages: packagesAdded, receipt: { clubName: settings.clubName, logoUrl: settings.receiptLogoUrl, footer: settings.receiptFooter, serviceFeePercent: settings.serviceFeePercent, taxPercent: settings.taxPercent, autoPrint: settings.posAutoPrint, qr: receiptQrOf(settings) } });
  }));

  // Member orders from the app — merges into their table's open ticket (or opens one).
  app.post("/api/reborn/shop/order", requireAuth, async (req, res) => {
    const userId = getUserId(req)!;
    // A staff member sending the order through the app for a guest (scanned the table) is the counter's own order, not the guest's: no app discount, no member perk on the staff account, no accept step.
    const byStaff = (await adminRole(userId)) !== "user";
    const tableNumber = String(req.body?.tableNumber || "").trim() || (await activeCheckin(getUserId(req)!).catch(() => null))?.tableLabel || "";
    if (!tableNumber) return res.status(400).json({ message: tr(req, { en: "Enter your table number", zh: "请输入你的桌号", id: "Masukkan nomor mejamu" }) });
    const cid = await rebornCompanyId(req);
    let [order] = await db.select().from(posTickets).where(and(eq(posTickets.companyId, cid), eq(posTickets.status, "open"), eq(posTickets.onAccount, false), eq(posTickets.tableNumber, tableNumber))).limit(1);
    const { clean, error } = await resolveItems(Array.isArray(req.body?.items) ? req.body.items : [], reqLang(req), false, await unitsOnBill(order?.id));
    if (error) return res.status(400).json({ message: error });
    if (!clean!.length) return res.status(400).json({ message: tr(req, { en: "Your order is empty", zh: "你的订单是空的", id: "Pesananmu kosong" }) });
    const [u] = await db.select().from(users).where(eq(users.id, userId));
    const openedNow = !order;
    if (!order) {
      [order] = await db.insert(posTickets).values({
        companyId: cid,
        orderNo: (byStaff ? "T" : "A") + Date.now().toString(36).toUpperCase(), source: byStaff ? "pos" : "app", status: "open", ...(await ticketRates()),
        ...(byStaff ? { staffId: userId } : {
          memberId: userId, memberCode: u?.referralCode || null,
          memberName: [u?.firstName, u?.lastName].filter(Boolean).join(" ") || u?.email || null,
        }),
        tableNumber, orderMode: req.body?.orderMode === "take_away" ? "take_away" : "dine_in", subtotal: "0", total: "0",
      }).returning();
    }
    const autoAccept = (await getSettings()).appOrdersAutoAccept;
    await appendItems(order.id, order.orderNo, clean!, userId, byStaff || autoAccept ? "accepted" : "pending", byStaff ? "pos" : "app", byStaff); // with auto-accept off the counter must accept a guest's own order
    emitLiveUpdate("/api/reborn/pos/orders", { action: "NEW_ORDER", resource: String(order.id) });
    if (byStaff) {
      // Same trace as an order typed at the POS, so Admin › Logs shows who sent it from which table (a staff login used in the phone app used to leave none).
      if (openedNow) await logAdmin(req, { targetType: "pos_order", targetId: order.id, action: "open_ticket", entityType: "order", description: `Opened ticket ${order.orderNo} for table ${tableNumber} from the phone app` });
      await logAdmin(req, { targetType: "pos_order", targetId: String(order.id), action: "add_items", entityType: "order", description: `Table ${tableNumber} (${order.orderNo}): ordered ${clean!.map((x: any) => `${x.qty}× ${x.name}`).join(", ")} from the phone app` });
      void announceStaffOrder(order, userId, clean!).catch((error) => console.warn("order alert failed", error));
      return res.json({ message: tr(req, { en: "Order added to the table's bill.", zh: "已加入该桌的账单。", id: "Pesanan ditambahkan ke tagihan meja." }), order });
    }
    // Phone push first and independently: a stalled WhatsApp send used to hold
    // this request open so the admin app alert never went out.
    const itemCount = clean!.length;
    notifyStaffI18n("new_order", (lang) => ({
      title: pick(lang, { en: "New order {no}", zh: "新订单 {no}", id: "Pesanan baru {no}" }, { no: order.orderNo }),
      body: pick(lang, itemCount === 1
        ? { en: "{name} · Table {t} · {n} item", zh: "{name} · {t} 号桌 · {n} 件商品", id: "{name} · Meja {t} · {n} item" }
        : { en: "{name} · Table {t} · {n} items", zh: "{name} · {t} 号桌 · {n} 件商品", id: "{name} · Meja {t} · {n} item" }, { name: order.memberName || pick(lang, { en: "Member", zh: "会员", id: "Member" }), t: tableNumber, n: itemCount }),
    }), { path: "/reborn-pos", ticketId: order.id }).catch((e) => console.warn("new_order app push failed", e));
    pushAdminsI18n((lang) => ({ title: pick(lang, { en: "🛎️ New order", zh: "🛎️ 新订单", id: "🛎️ Pesanan baru" }), body: pick(lang, { en: "Table {t} · {name} — needs Accept/Reject", zh: "{t} 号桌 · {name} — 需要接单/拒单", id: "Meja {t} · {name} — perlu Terima/Tolak" }, { t: tableNumber, name: order.memberName || pick(lang, { en: "member", zh: "会员", id: "member" }) }), url: "/reborn-pos", tag: "new-order", urgent: !autoAccept })).catch(() => {});
    res.json({ message: tr(req, { en: "Order sent — waiting for the counter to accept.", zh: "订单已发送——等待柜台接单。", id: "Pesanan terkirim — menunggu kasir menerima." }), order });
  });
  // Counter accepts / rejects / serves an app order item.
  // ── Kitchen / bar screen (pages/reborn-kitchen.tsx): what still has to be served, and the dockets still to print ──
  const stationOf = (value: unknown): string => (STATIONS as string[]).includes(String(value)) ? String(value) : "all";
  const KITCHEN_ITEMS = (cid: number, station: string, onlyUnprinted: boolean) => sql`FROM pos_ticket_items i JOIN pos_tickets t ON t.id = i.order_id LEFT JOIN pos_products p ON p.id = i.product_id
    WHERE t.company_id = ${cid} AND t.status = 'open' AND i.status = 'accepted' AND i.product_id IS NOT NULL AND COALESCE(p.is_service,false)=false AND p.package_kind IS NULL AND (${station} = 'all' OR i.station = ${station}) ${onlyUnprinted ? sql`AND i.printed_at IS NULL` : sql``}`;
  const groupByOrder = (rows: any[]) => {
    const orders = new Map<number, any>();
    for (const r of rows) {
      const order = orders.get(r.order_id) || orders.set(r.order_id, { orderId: r.order_id, orderNo: r.order_no, tableNumber: r.table_number, orderMode: r.order_mode, memberName: r.member_name, createdAt: r.order_created, addedAt: r.added_at || r.order_created, orderedByName: r.added_by_name || "", items: [] }).get(r.order_id);
      if (r.added_at && (!order.addedAt || new Date(r.added_at) > new Date(order.addedAt))) order.addedAt = r.added_at;
      order.items.push({ id: r.id, name: r.name, qty: r.qty, station: r.station, isFree: !!r.is_free, kind: receiptKind({ productId: r.product_id ?? null, category: r.category, station: r.station, isService: !!r.is_service, isPackage: !!r.package_kind }) });
    }
    return Array.from(orders.values());
  };
  app.get("/api/reborn/kitchen/orders", requireStaff(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const result = await db.execute(sql`SELECT i.id, i.order_id, i.product_id, i.name, i.qty, i.station, i.is_free, i.added_at, i.added_by_name, p.category, p.is_service, p.package_kind, t.order_no, t.table_number, t.order_mode, t.member_name, t.created_at AS order_created ${KITCHEN_ITEMS(cid, stationOf(req.query.station), false)} ORDER BY i.id`);
    res.json(groupByOrder((result.rows || result) as any[]));
  }));
  // Takes the dockets still to print (each item is handed out once, so two screens never print the same one) and marks them printed.
  app.post("/api/reborn/kitchen/claim", requireStaff(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const station = stationOf(req.body?.station);
    // Claim ids atomically first, then read the docket details with a plain SELECT. The old single
    // UPDATE ... FROM t LEFT JOIN p ON p.id = i.product_id ... RETURNING p./t. columns failed on
    // Postgres (join/RETURNING referencing the update target), so nothing ever claimed.
    const stationClause = station === "all" ? sql`` : sql`AND i.station = ${station}::text`;
    const result = await db.execute(sql`WITH claimed AS (
        UPDATE pos_ticket_items i SET printed_at = now() FROM pos_tickets t LEFT JOIN pos_products p ON p.id = i.product_id
        WHERE t.id = i.order_id AND t.company_id = ${cid}::int AND t.status = 'open' AND i.product_id IS NOT NULL AND COALESCE(p.is_service,false)=false AND p.package_kind IS NULL
          AND i.status IN ('accepted', 'ready', 'served') AND COALESCE(i.added_at, t.created_at) >= now() - interval '18 hours'
          AND i.printed_at IS NULL ${stationClause}
        RETURNING i.id
      )
      SELECT i.id, i.order_id, i.product_id, i.name, i.qty, i.station, i.is_free, i.added_at, i.added_by_name,
        p.category, p.is_service, p.package_kind, t.order_no, t.table_number, t.order_mode, t.member_name,
        t.created_at AS order_created
      FROM pos_ticket_items i
      JOIN claimed c ON c.id = i.id
      JOIN pos_tickets t ON t.id = i.order_id
      LEFT JOIN pos_products p ON p.id = i.product_id
      ORDER BY i.id`);
    const orders = groupByOrder(((result.rows || result) as any[]).sort((a, b) => a.id - b.id));
    // Diagnostic for the counter card: how many recent items are still unprinted, by status, so a
    // silent no-print is visible on screen instead of guessed at (pending = waiting for Accept).
    const waiting = await db.execute(sql`SELECT i.status, count(*)::int AS n FROM pos_ticket_items i JOIN pos_tickets t ON t.id = i.order_id
      WHERE t.company_id = ${cid} AND t.status = 'open' AND i.printed_at IS NULL AND COALESCE(i.added_at, t.created_at) >= now() - interval '18 hours' GROUP BY i.status`);
    if (orders.length) console.log(`[pos] auto-print claim: ${orders.length} order(s), items ${orders.flatMap((o: any) => o.items.map((i: any) => i.id)).join(",")}`);
    res.json({ orders, waiting: ((waiting.rows || waiting) as any[]).map((r) => ({ status: r.status, n: Number(r.n) })), checkedAt: new Date().toISOString() });
  }));
  // The printer failed: hand those dockets back so they print on the next try instead of being lost.
  app.post("/api/reborn/kitchen/unclaim", requireStaff(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const ids = (Array.isArray(req.body?.itemIds) ? req.body.itemIds : []).map(Number).filter((id: number) => Number.isInteger(id) && id > 0).slice(0, 500);
    if (!ids.length) return res.json({ ok: true, returned: 0 });
    const result = await db.execute(sql`UPDATE pos_ticket_items i SET printed_at = NULL FROM pos_tickets t
      WHERE t.id = i.order_id AND t.company_id = ${cid} AND t.status = 'open' AND i.status IN ('accepted', 'ready', 'served') AND i.id IN (${sql.join(ids.map((id: number) => sql`${id}`), sql`, `)})
      RETURNING i.id`);
    res.json({ ok: true, returned: ((result.rows || result) as any[]).length });
  }));
  // Print ONE item's receipt from its row (next to Edit/Move): claims that item (+ its free-drink
  // lines) so auto-print will not print it again; already-printed items come back as a reprint.
  app.post("/api/reborn/pos/items/:id/print", requireStaff(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const id = Number(req.params.id);
    const rows = ((await db.execute(sql`SELECT i.id, i.order_id, i.product_id, i.name, i.qty, i.station, i.is_free, i.free_parent_product_id, i.added_at, i.added_by_name, i.printed_at, i.status,
        p.category, p.is_service, p.package_kind, t.order_no, t.table_number, t.order_mode, t.member_name, t.created_at AS order_created
      FROM pos_ticket_items i JOIN pos_tickets t ON t.id = i.order_id LEFT JOIN pos_products p ON p.id = i.product_id
      WHERE t.company_id = ${cid}::int AND (i.id = ${id}::int OR (i.is_free AND i.order_id = (SELECT order_id FROM pos_ticket_items WHERE id = ${id}::int)
        AND i.free_parent_product_id = (SELECT product_id FROM pos_ticket_items WHERE id = ${id}::int)))
      ORDER BY i.is_free, i.id`)).rows || []) as any[];
    const main = rows.find((r) => r.id === id);
    if (!main) return res.status(404).json({ message: "Item not found" });
    if (["rejected", "lost", "cancelled"].includes(main.status)) return res.status(400).json({ message: "Item cannot print" });
    const picked = main.is_free ? [main] : rows;
    const reprint = !!main.printed_at;
    const itemIds = picked.map((r) => r.id);
    await db.execute(sql`UPDATE pos_ticket_items SET printed_at = COALESCE(printed_at, now()) WHERE id IN (${sql.join(itemIds.map((x: number) => sql`${x}`), sql`, `)})`);
    console.log(`[pos] individual item print: item ${id} table ${main.table_number || "-"} reprint=${reprint}`);
    res.json({ order: groupByOrder(picked)[0], reprint, itemIds });
  }));
  // End-of-day stock slip data: per item only in today / out today / left (venue day 08:00-08:00, Batam time).
  // Stock already moves with a timestamp on every order and restock (stock_movements), so in/out are real counts.
  app.get("/api/reborn/pos/stock-day", requireStaff(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const shifted = new Date(Date.now() + 7 * 3_600_000 - 8 * 3_600_000); // Batam clock, day starts 08:00
    const day = shifted.toISOString().slice(0, 10);
    const from = new Date(`${day}T08:00:00+07:00`);
    const to = new Date(from.getTime() + 24 * 3_600_000);
    const products = await db.select({ id: posProducts.id, name: posProducts.name, stock: posProducts.stock, category: posProducts.category, station: posProducts.station, isService: posProducts.isService, packageKind: posProducts.packageKind }).from(posProducts)
      .where(and(eq(posProducts.companyId, cid), eq(posProducts.archived, false), isNull(posProducts.packageKind), eq(posProducts.isService, false)));
    const ids = products.map((p) => p.id);
    const movements = ids.length
      ? await db.select({ productId: stockMovements.productId, delta: stockMovements.delta, reason: stockMovements.reason }).from(stockMovements)
          .where(and(inArray(stockMovements.productId, ids), gte(stockMovements.createdAt, from), lt(stockMovements.createdAt, to)))
      : [];
    res.set("Cache-Control", "no-store").json({ day, rows: stockDayRows(products.map((p) => ({ ...p, stock: p.stock ?? 0, isPackage: !!p.packageKind })), movements) });
  }));

  // A member's order items nobody has accepted yet: every staff phone rings until each is accepted or rejected (components/NewOrderAlert.tsx).
  app.get("/api/reborn/pos/pending-orders", requireStaff(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const result = await db.execute(sql`SELECT i.id, i.order_id, i.name, i.qty, t.order_no, t.table_number, t.order_mode, t.member_name, COALESCE(i.added_at, t.created_at) AS at FROM pos_ticket_items i JOIN pos_tickets t ON t.id = i.order_id
      WHERE t.company_id = ${cid} AND t.status = 'open' AND i.status = 'pending' ORDER BY i.id`);
    const orders = new Map<number, any>();
    for (const r of (result.rows || result) as any[]) {
      const order = orders.get(r.order_id) || orders.set(r.order_id, { orderId: r.order_id, orderNo: r.order_no, tableNumber: r.table_number, orderMode: r.order_mode, memberName: r.member_name || "", at: r.at, items: [] }).get(r.order_id);
      order.items.push({ id: r.id, name: r.name, qty: r.qty });
    }
    res.set("Cache-Control", "no-store").json(Array.from(orders.values()));
  }));
  // Orders entered by a colleague that nobody has accepted yet (the person who entered it is not asked).
  app.get("/api/reborn/pos/order-alerts", requireStaff(async (req, res) => {
    const me = getUserId(req)!;
    const alerts = (await openOrderAlerts()).filter((alert) => !alert.acceptedBy && alert.byId !== me);
    res.set("Cache-Control", "no-store").json(alerts.map((alert) => ({ id: alert.id, orderNo: alert.orderNo, table: alert.table, byName: alert.byName, lines: alert.lines, at: alert.at })));
  }));
  app.post("/api/reborn/pos/order-alerts/:id/accept", requireStaff(async (req, res) => {
    const me = getUserId(req)!;
    const name = await personName(me);
    const accepted = await changeOrderAlerts((alerts) => {
      const target = alerts.find((alert) => alert.id === req.params.id && !alert.acceptedBy);
      return { alerts: alerts.map((alert) => alert === target ? { ...alert, acceptedBy: { id: me, name } } : alert), result: !!target };
    });
    res.json({ ok: true, accepted });
  }));
  // Food / drinks the kitchen marked ready: every staff phone rings until someone collects it (then it is "served").
  app.get("/api/reborn/pos/ready-items", requireStaff(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const result = await db.execute(sql`SELECT i.id, i.name, i.qty, i.station, i.ready_by_name, i.ready_at, i.added_by_name, t.order_no, t.table_number, t.order_mode FROM pos_ticket_items i JOIN pos_tickets t ON t.id = i.order_id
      WHERE t.company_id = ${cid} AND t.status = 'open' AND i.status = 'ready' ORDER BY i.id`);
    res.set("Cache-Control", "no-store").json(((result.rows || result) as any[]).map((r) => ({ id: r.id, name: r.name, qty: r.qty, station: r.station, orderNo: r.order_no, tableNumber: r.table_number, orderMode: r.order_mode, readyByName: r.ready_by_name || "", readyAt: r.ready_at, orderedByName: r.added_by_name || "" })));
  }));
  app.post("/api/reborn/pos/items/:id/status", requireStaff(async (req, res) => {
    const id = Number(req.params.id);
    const status = ["accepted", "rejected", "served", "ready"].includes(req.body?.status) ? req.body.status : null;
    if (!status) return res.status(400).json({ message: tr(req, { en: "Bad status", zh: "状态无效", id: "Status tidak valid" }) });
    const [it] = await db.select().from(posTicketItems).where(eq(posTicketItems.id, id));
    if (!it) return res.status(404).json({ message: tr(req, { en: "Item not found", zh: "找不到该品项", id: "Item tidak ditemukan" }) });
    const patch: any = { status };
    if (status === "rejected") {
      patch.rejectReason = String(req.body?.reason || "").trim() || "Unavailable";
      if (it.status !== "rejected" && it.productId) { // return stock
        await moveStock(it.productId, it.qty, "order_reject", `Rejected item #${id}`, getUserId(req)!);
      }
    }
    if (status === "served") { patch.servedAt = new Date(); patch.servedByName = await orderedByName(it.orderId, getUserId(req)!, "pos"); }
    if (status === "ready") { patch.readyAt = new Date(); patch.readyByName = await orderedByName(it.orderId, getUserId(req)!, "pos"); } // anyone on staff can mark it ready; the name is kept
    await db.update(posTicketItems).set(patch).where(eq(posTicketItems.id, id));
    await recalcTicket(it.orderId);
    const [ticket] = await db.select().from(posTickets).where(eq(posTickets.id, it.orderId));
    emitLiveUpdate("/api/reborn/pos/orders", { action: "ITEM_STATUS", resource: String(it.orderId) });
    if (ticket?.memberId && status !== "ready") { // "ready" is for the staff to collect; the member hears when it is served
      // The default reason ("Unavailable") is stored as-is; show it in the member's language.
      const reasonFor = (lang: Lang) => String(req.body?.reason || "").trim() ? patch.rejectReason : pick(lang, { en: "Unavailable", zh: "暂无供应", id: "Tidak tersedia" });
      // Telling the member must not hold up the staff screen: the tap is answered first.
      void notifyUserI18n(ticket.memberId, "order_status", (lang) => ({
        title: status === "served" ? pick(lang, { en: "Your order is served", zh: "你的餐点已上桌", id: "Pesananmu sudah disajikan" }) : status === "accepted" ? pick(lang, { en: "Order confirmed", zh: "订单已确认", id: "Pesanan dikonfirmasi" }) : pick(lang, { en: "Order item unavailable", zh: "订单中有品项暂无供应", id: "Item pesanan tidak tersedia" }),
        body: status === "rejected" ? `${it.name}: ${reasonFor(lang)}` : `${it.name} · ${status === "served" ? pick(lang, { en: "served", zh: "已上桌", id: "disajikan" }) : pick(lang, { en: "accepted", zh: "已接单", id: "diterima" })}`,
      }), { path: "/shop", ticketId: ticket.id, itemId: id, status }).catch((error) => console.error("[pos] order status notice", error));
      pushUserI18n(ticket.memberId, (lang) => {
        const label = it.name || pick(lang, { en: "Your item", zh: "你的餐点", id: "Item kamu" });
        return {
          title: status === "accepted" ? pick(lang, { en: "👨‍🍳 Order accepted", zh: "👨‍🍳 已接单", id: "👨‍🍳 Pesanan diterima" }) : status === "served" ? pick(lang, { en: "🍽️ Order served", zh: "🍽️ 已上桌", id: "🍽️ Pesanan disajikan" }) : pick(lang, { en: "😔 Item unavailable", zh: "😔 品项暂无供应", id: "😔 Item tidak tersedia" }),
          body: status === "rejected" ? `${label} — ${reasonFor(lang)}` : status === "served" ? pick(lang, { en: "{item} is on your table. Enjoy! 💜", zh: "{item} 已送到你的桌上，请慢用！💜", id: "{item} sudah ada di mejamu. Selamat menikmati! 💜" }, { item: label }) : pick(lang, { en: "{item} is being prepared.", zh: "{item} 正在准备中。", id: "{item} sedang disiapkan." }, { item: label }),
          url: "/reborn-order", tag: `order-${it.orderId}`,
        };
      }).catch(() => {});
    }
    res.json({ message: status === "rejected" ? tr(req, { en: "Rejected: {r}", zh: "已拒绝：{r}", id: "Ditolak: {r}" }, { r: String(req.body?.reason || "").trim() ? patch.rejectReason : tr(req, { en: "Unavailable", zh: "暂无供应", id: "Tidak tersedia" }) }) : status === "served" ? tr(req, { en: "Marked served", zh: "已标记为已上桌", id: "Ditandai sudah disajikan" }) : tr(req, { en: "Accepted", zh: "已接单", id: "Diterima" }) });
  }));
  // Edit an item's price and/or qty (adjusts stock for qty change; logs reason).
  app.post("/api/reborn/pos/items/:id/edit", requireStaff(async (req, res) => {
    const id = Number(req.params.id);
    const [it] = await db.select().from(posTicketItems).where(eq(posTicketItems.id, id));
    if (!it) return res.status(404).json({ message: tr(req, { en: "Item not found", zh: "找不到该品项", id: "Item tidak ditemukan" }) });
    let price = req.body?.price !== undefined ? Math.max(0, Number(req.body.price)) : Number(it.price);
    const qty = req.body?.qty !== undefined ? Math.max(1, Math.floor(Number(req.body.qty))) : it.qty;
    // Per line: the price of one, a discount (% of the price, or an amount off the whole line) or "at cost" (the item's own cost).
    let discountNote = "";
    if (req.body?.atCost) {
      const role = await adminRole(getUserId(req));
      if (role !== "admin" && role !== "manager") return res.status(403).json({ message: tr(req, { en: "Only a manager or the main admin can sell a line at cost.", zh: "只有经理或主管理员可以按成本价出售。", id: "Hanya manajer atau admin utama yang bisa menjual baris dengan harga modal." }) });
      const [product] = it.productId ? await db.select().from(posProducts).where(eq(posProducts.id, it.productId)) : [];
      if (!product) return res.status(400).json({ message: tr(req, { en: "This line has no item with a cost", zh: "此行没有带成本的商品", id: "Baris ini tidak punya item dengan modal" }) });
      price = Math.max(0, Number(product.cost) || 0);
      discountNote = " · at cost";
    }
    // A late key-in: after the window closed the main admin puts the item's happy-hour price and its buy-X-get-Y-free deal on one line, as if it had been keyed in on time.
    let lateFree = 0;
    // A line that was ordered inside the happy hour keeps its deal when it is edited, with no tick needed; a late key-in still needs the main admin.
    const [lineProduct] = it.productId ? await db.select().from(posProducts).where(eq(posProducts.id, it.productId)) : [];
    const orderedInHappyHour = !!lineProduct && !!it.addedAt && Number(it.lineTotal) > 0 && isHappyNow(lineProduct, clockInZone(it.addedAt, countryOf(companyCountry()).timezone));
    if (req.body?.happyPrice || (orderedInHappyHour && !req.body?.atCost)) {
      if (req.body?.happyPrice && !orderedInHappyHour && (await adminRole(getUserId(req))) !== "admin") return res.status(403).json({ message: tr(req, { en: "Only the main admin can give the happy-hour price or free drinks after happy hour.", zh: "只有主管理员可以在欢乐时段结束后给予欢乐价或赠品。", id: "Hanya admin utama yang bisa memberi harga atau gratisan happy hour setelah happy hour selesai." }) });
      const [product] = it.productId ? await db.select().from(posProducts).where(eq(posProducts.id, it.productId)) : [];
      const happy = product?.happyPrice === null || product?.happyPrice === undefined || product?.happyPrice === "" ? NaN : Number(product.happyPrice);
      // The typed quantity is the drinks to pay for; buy 1 get 1 free: type 4, pay 4, get 4 free.
      const deal = product && !product.noDiscount && hasHappyWindow(product) ? dealOf(product) : null;
      lateFree = deal ? Math.floor(qty / deal.buy) * deal.free : 0;
      if (!(Number.isFinite(happy) && happy >= 0 && happy !== price) && lateFree === 0) return res.status(400).json({ message: tr(req, { en: "This item has no happy-hour price or free-drink deal to give (its happy price is the same as its normal price)", zh: "此商品没有欢乐价或赠送优惠", id: "Item ini tidak punya harga atau gratisan happy hour" }) });
      if (Number.isFinite(happy) && happy >= 0) price = happy;
      discountNote += ` · happy hour${lateFree > 0 ? `, ${lateFree} free` : ""}`;
    }
    const percent = Math.min(100, Math.max(0, Number(req.body?.discountPercent) || 0));
    if (percent > 0) { price = roundMoney(price * (1 - percent / 100)); discountNote += ` · ${percent}% off`; }
    // The free units go on their own "(free)" line at 0, like an order keyed in during happy hour, so the bill shows what was given.
    const paidQty = qty;
    let lineTotal = roundMoney(price * paidQty);
    const amountOff = Math.max(0, Number(req.body?.discountAmount) || 0);
    if (amountOff > 0) { lineTotal = Math.max(0, roundMoney(lineTotal - amountOff)); price = roundMoney(lineTotal / paidQty); discountNote += ` · RP ${amountOff} off`; }
    const [freeLine] = lateFree > 0 && it.productId ? await db.select().from(posTicketItems).where(and(eq(posTicketItems.orderId, it.orderId), eq(posTicketItems.productId, it.productId), eq(posTicketItems.lineTotal, "0"), ne(posTicketItems.id, id))) : [];
    const dQty = qty + lateFree - it.qty - (freeLine?.qty ?? 0);
    if (dQty !== 0 && it.productId) { // keep stock in sync
      await moveStock(it.productId, -dQty, "adjustment", `Edit item #${id}`, getUserId(req)!);
    }
    await db.update(posTicketItems).set({ price: String(price), qty: paidQty, lineTotal: String(lineTotal) }).where(eq(posTicketItems.id, id));
    if (lateFree > 0 && freeLine) {
      await db.update(posTicketItems).set({ qty: lateFree }).where(eq(posTicketItems.id, freeLine.id));
    } else if (lateFree > 0) {
      const { id: _id, ...rest } = it;
      await db.insert(posTicketItems).values({ ...rest, name: `${it.name} ${pick(reqLang(req), { en: "(free)", zh: "（赠送）", id: "(gratis)" })}`, price: "0", qty: lateFree, lineTotal: "0" });
    }
    await recalcTicket(it.orderId);
    await logAdmin(req, { targetType: "pos_item", targetId: id, action: "edit", entityType: "order", description: `Edited "${it.name}" (ordered by ${it.addedByName || "?"}): ${it.qty} × RP ${it.price} → ${qty} × RP ${price}${discountNote}${req.body?.reason ? ` (${req.body.reason})` : ""}` });
    res.json({ message: lateFree > 0 ? tr(req, { en: "Updated: {paid} paid + {free} free", zh: "已更新：{paid} 付费 + {free} 赠送", id: "Diperbarui: {paid} bayar + {free} gratis" }, { paid: paidQty, free: lateFree }) : tr(req, { en: "Item updated", zh: "品项已更新", id: "Item diperbarui" }) });
  }));
  // Remove an item with an optional reason (restores stock). App-ordered items are
  // marked rejected (kept visible to the customer with the reason); POS items are deleted.
  app.post("/api/reborn/pos/items/:id/remove", requireStaff(async (req, res) => {
    const id = Number(req.params.id);
    if (!(await removeItemPinOk(req.body?.pin))) return res.status(403).json({ message: tr(req, { en: "Wrong PIN. Removing an item needs the PIN.", zh: "PIN 错误。移除品项需要 PIN。", id: "PIN salah. Menghapus item butuh PIN." }) });
    const reason = String(req.body?.reason || "").trim();
    const [it] = await db.select().from(posTicketItems).where(eq(posTicketItems.id, id));
    if (!it) return res.status(404).json({ message: tr(req, { en: "Item not found", zh: "找不到该品项", id: "Item tidak ditemukan" }) });
    // The line is taken off first: only the request that really took it off gives the stock back.
    const taken = it.source === "app"
      ? await db.update(posTicketItems).set({ status: "rejected", rejectReason: reason || "Removed by staff" }).where(and(eq(posTicketItems.id, id), eq(posTicketItems.status, it.status), ne(posTicketItems.status, "rejected"))).returning()
      : await db.delete(posTicketItems).where(eq(posTicketItems.id, id)).returning();
    if (taken.length && !GONE_ITEM.includes(it.status) && it.productId) {
      await moveStock(it.productId, it.qty, "adjustment", `Removed item #${id}`, getUserId(req)!);
    }
    await recalcTicket(it.orderId);
    await logAdmin(req, { targetType: "pos_item", targetId: id, action: "remove", entityType: "order", description: `Removed ${it.qty}× "${it.name}" (ordered by ${it.addedByName || "?"})${reason ? ` (${reason})` : ""}` });
    res.json({ message: reason ? tr(req, { en: "Removed: {r}", zh: "已移除：{r}", id: "Dihapus: {r}" }, { r: reason }) : tr(req, { en: "Item removed", zh: "品项已移除", id: "Item dihapus" }) });
  }));
  // An item that was made and then spilled / broken / dropped: the customer does not pay for it, the stock stays gone, and what it cost is booked as a loss.
  app.post("/api/reborn/pos/items/:id/lose", requireStaff(async (req, res) => {
    const id = Number(req.params.id);
    const [it] = await db.select().from(posTicketItems).where(eq(posTicketItems.id, id));
    if (!it) return res.status(404).json({ message: tr(req, { en: "Item not found", zh: "找不到该品项", id: "Item tidak ditemukan" }) });
    if (GONE_ITEM.includes(it.status)) return res.status(400).json({ message: tr(req, { en: "This item is already off the bill", zh: "该品项已不在账单上", id: "Item ini sudah tidak ada di tagihan" }) });
    const [ticket] = await db.select().from(posTickets).where(eq(posTickets.id, it.orderId));
    if (!ticket || ticket.status !== "open") return res.status(400).json({ message: tr(req, { en: "Ticket not open", zh: "该账单未开启", id: "Tagihan tidak terbuka" }) });
    const reason = String(req.body?.reason || "").trim().slice(0, 200) || tr(req, { en: "Spilled / lost", zh: "洒了 / 损耗", id: "Tumpah / hilang" });
    const [product] = it.productId ? await db.select().from(posProducts).where(eq(posProducts.id, it.productId)) : [];
    const cost = roundMoney((Number(product?.cost) || 0) * it.qty);
    await db.update(posTicketItems).set({ status: "lost", rejectReason: reason }).where(eq(posTicketItems.id, id));
    await recalcTicket(it.orderId);
    if (cost > 0) await db.insert(ledgerEntries).values({ kind: "expense", category: "loss", amount: String(cost), note: `Lost: ${it.name} ×${it.qty} (${reason}) · ${ticket.orderNo}`, refType: "pos_loss", refId: String(id), userId: getUserId(req) });
    const charged = await chargeStaff(req, { userId: req.body?.chargeStaffId, productId: it.productId, name: it.name, qty: it.qty, amount: cost, reason: `Lost (${reason}) · ${ticket.orderNo}`, source: "pos_lost", refId: String(id) });
    emitLiveUpdate("/api/reborn/pos/orders", { action: "ITEM_LOST", resource: String(it.orderId) });
    await logAdmin(req, { targetType: "pos_item", targetId: id, action: "lose", entityType: "order", description: `Lost "${it.name}" ×${it.qty} (${reason}), cost ${cost}` });
    res.json({ charged, message: tr(req, { en: "Marked as lost: {n} (cost RP {c})", zh: "已记为损耗：{n}（成本 RP {c}）", id: "Dicatat hilang: {n} (modal RP {c})" }, { n: it.name, c: cost }) });
  }));
  // Move one item to another table's open ticket (split a bill). Creates the ticket if needed.
  app.post("/api/reborn/pos/items/:id/move", requireStaff(async (req, res) => {
    const id = Number(req.params.id);
    const table = String(req.body?.tableNumber || "").trim();
    if (!table) return res.status(400).json({ message: tr(req, { en: "Enter a table number", zh: "请输入桌号", id: "Masukkan nomor meja" }) });
    const [it] = await db.select().from(posTicketItems).where(eq(posTicketItems.id, id));
    if (!it) return res.status(404).json({ message: tr(req, { en: "Item not found", zh: "找不到该品项", id: "Item tidak ditemukan" }) });
    let [dest] = await db.select().from(posTickets).where(and(eq(posTickets.status, "open"), eq(posTickets.onAccount, false), eq(posTickets.tableNumber, table))).limit(1);
    if (!dest) {
      [dest] = await db.insert(posTickets).values({ orderNo: "T" + Date.now().toString(36).toUpperCase(), source: "pos", status: "open", ...(await ticketRates()), tableNumber: table, subtotal: "0", total: "0", staffId: getUserId(req)! }).returning();
    }
    if (dest.id === it.orderId) return res.status(400).json({ message: tr(req, { en: "Item already on that table", zh: "该品项已在那张桌上", id: "Item sudah ada di meja itu" }) });
    await db.update(posTicketItems).set({ orderId: dest.id }).where(eq(posTicketItems.id, id));
    await recalcTicket(it.orderId);
    await recalcTicket(dest.id);
    await logAdmin(req, { targetType: "pos_item", targetId: id, action: "move", entityType: "order", description: `Moved "${it.name}" to table ${table}` });
    res.json({ message: tr(req, { en: "Moved to table {t}", zh: "已移至 {t} 号桌", id: "Dipindahkan ke meja {t}" }, { t: table }) });
  }));
  // Change a ticket's table number.
  app.post("/api/reborn/pos/orders/:id/table", requireStaff(async (req, res) => {
    const id = Number(req.params.id);
    const table = String(req.body?.tableNumber || "").trim();
    if (!table) return res.status(400).json({ message: tr(req, { en: "Enter a table number", zh: "请输入桌号", id: "Masukkan nomor meja" }) });
    const [o] = await db.select().from(posTickets).where(eq(posTickets.id, id));
    if (!o || o.status !== "open") return res.status(400).json({ message: tr(req, { en: "Ticket not open", zh: "该账单未开启", id: "Tagihan tidak terbuka" }) });
    await retryOnDeadlock(() => db.update(posTickets).set({ tableNumber: table }).where(eq(posTickets.id, id)));
    // The guests of this bill moved with it: their check-ins say the old table, so their next app order (or song) would open / join a bill of the OLD table, where the next people to sit there order too. Move them to the new name.
    const moved = await moveCheckinsToTable(o.tableNumber, table);
    await logAdmin(req, { targetType: "pos_order", targetId: id, action: "rename_table", entityType: "order", description: `Table ${o.tableNumber} → ${table}${moved ? ` (${moved} check-in${moved === 1 ? "" : "s"} moved)` : ""}` });
    res.json({ message: tr(req, { en: "Table changed to {t}", zh: "桌号已改为 {t}", id: "Meja diubah menjadi {t}" }, { t: table }) });
  }));
  // Merge all items from this ticket into another open ticket, then close this one.
  app.post("/api/reborn/pos/orders/:id/merge", requireStaff(async (req, res) => {
    const id = Number(req.params.id);
    const intoId = Number(req.body?.intoId);
    if (!intoId || intoId === id) return res.status(400).json({ message: tr(req, { en: "Pick a different ticket to merge into", zh: "请选择另一张要合并的账单", id: "Pilih tagihan lain untuk digabungkan" }) });
    const [from] = await db.select().from(posTickets).where(eq(posTickets.id, id));
    const [into] = await db.select().from(posTickets).where(eq(posTickets.id, intoId));
    if (!from || !into || from.status !== "open" || into.status !== "open") return res.status(400).json({ message: tr(req, { en: "Both tickets must be open", zh: "两张账单都必须处于开启状态", id: "Kedua tagihan harus terbuka" }) });
    await retryOnDeadlock(() => db.update(posTicketItems).set({ orderId: intoId }).where(eq(posTicketItems.orderId, id)));
    await retryOnDeadlock(() => db.update(posTickets).set({ status: "cancelled" }).where(eq(posTickets.id, id)));
    await retryOnDeadlock(() => recalcTicket(intoId));
    await logAdmin(req, { targetType: "pos_order", targetId: id, action: "merge", entityType: "order", description: `Merged ${from.orderNo} into ${into.orderNo} (table ${into.tableNumber})` });
    res.json({ message: tr(req, { en: "Merged into table {t}", zh: "已合并到 {t} 号桌", id: "Digabungkan ke meja {t}" }, { t: String(into.tableNumber || "") }) });
  }));
  // Set a whole-bill discount with an optional reason (applied at payment).
  app.post("/api/reborn/pos/orders/:id/discount", requireStaff(async (req, res) => {
    const id = Number(req.params.id);
    const [o] = await db.select().from(posTickets).where(eq(posTickets.id, id));
    if (!o || o.status !== "open") return res.status(400).json({ message: tr(req, { en: "Ticket not open", zh: "该账单未开启", id: "Tagihan tidak terbuka" }) });
    const subtotal = Number(o.subtotal || o.total);
    let amount: number, reason: string;
    const pct = Number(req.body?.percent);
    if (req.body?.percent !== undefined && req.body?.percent !== "" && Number.isFinite(pct) && pct > 0) {
      amount = roundMoney(subtotal * Math.min(100, pct) / 100);
      reason = String(req.body?.reason || "").trim() || `${pct}% off`;
    } else {
      amount = Math.max(0, Number(req.body?.amount) || 0);
      reason = String(req.body?.reason || "").trim() || (amount ? "Discount" : "");
    }
    amount = Math.min(subtotal, amount);
    await db.update(posTickets).set({ discount: String(amount), discountReason: reason || null }).where(eq(posTickets.id, id));
    await logAdmin(req, { targetType: "pos_order", targetId: id, action: "discount", entityType: "order", description: `Discount RP ${amount}${reason ? ` (${reason})` : ""} on ${o.orderNo}` });
    res.json({ message: amount ? tr(req, { en: "Discount RP {n} set", zh: "已设置折扣 RP {n}", id: "Diskon RP {n} diterapkan" }, { n: fmtN(amount, reqLang(req)) }) : tr(req, { en: "Discount cleared", zh: "已清除折扣", id: "Diskon dihapus" }), amount });
  }));
  // Keep the app-order discount off one open bill (or give it back); saved on the bill so it survives leaving and reopening it.
  app.post("/api/reborn/pos/orders/:id/app-discount", requireStaff(async (req, res) => {
    const id = Number(req.params.id);
    const [o] = await db.select().from(posTickets).where(eq(posTickets.id, id));
    if (!o || o.status !== "open") return res.status(400).json({ message: tr(req, { en: "Ticket not open", zh: "该账单未开启", id: "Tagihan tidak terbuka" }) });
    const removed = req.body?.removed === true;
    await db.update(posTickets).set({ appDiscountRemoved: removed }).where(eq(posTickets.id, id));
    await logAdmin(req, { targetType: "pos_order", targetId: String(id), action: removed ? "remove_app_discount" : "restore_app_discount", entityType: "order", description: `App-order discount ${removed ? "left off" : "given back on"} ${o.orderNo}` });
    res.json({ removed });
  }));
  // Card-to-cash exchange: the main admin adds the cash we hand over to what the customer pays on this bill. Not our sale, so it never reaches revenue, tax, service fee or points.
  const EXTRA_MONEY_MAX = 100_000_000;
  app.post("/api/reborn/pos/orders/:id/extra-money", requireAdmin(async (req, res) => {
    const id = Number(req.params.id);
    const [o] = await db.select().from(posTickets).where(eq(posTickets.id, id));
    if (!o || o.status !== "open") return res.status(400).json({ message: tr(req, { en: "Ticket not open", zh: "该账单未开启", id: "Tagihan tidak terbuka" }) });
    const amount = roundMoney(Math.max(0, Number(req.body?.amount) || 0));
    if (amount > EXTRA_MONEY_MAX) return res.status(400).json({ message: tr(req, { en: "That amount is too large", zh: "金额太大", id: "Jumlah terlalu besar" }) });
    await db.update(posTickets).set({ extraMoney: String(amount) }).where(eq(posTickets.id, id));
    await logAdmin(req, { targetType: "pos_order", targetId: String(id), action: "extra_money", entityType: "order", description: `Extra money (card to cash) RP ${amount} on ${o.orderNo}` });
    res.json({ amount });
  }));
  app.get("/api/reborn/shop/my-orders", requireAuth, async (req, res) => {
    const userId = getUserId(req)!;
    const cid = await rebornCompanyId(req);
    const rows = await db.select().from(posTickets).where(and(eq(posTickets.companyId, cid), eq(posTickets.memberId, userId))).orderBy(desc(posTickets.createdAt)).limit(20);
    const withItems = await Promise.all(rows.map(async (o) => ({ ...o, items: await db.select().from(posTicketItems).where(eq(posTicketItems.orderId, o.id)) })));
    res.json(withItems);
  });

  // Open tickets (app orders awaiting payment) for staff to close.
  app.get("/api/reborn/pos/orders", requireStaff(async (req, res) => {
    const status = String(req.query.status || "open");
    const cid = await rebornCompanyId(req);
    // Paid / refunded bills of one venue day (`day`) or a whole month (`month`, "YYYY-MM"): any past date, not only the newest 100.
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.day || "")) ? String(req.query.day) : "";
    const month = /^\d{4}-\d{2}$/.test(String(req.query.month || "")) ? String(req.query.month) : "";
    const billDay = VENUE_DAY_OF(sql`COALESCE(${posTickets.paidAt}, ${posTickets.createdAt})`);
    const range = status === "open" ? undefined : day ? sql`${billDay} = ${day}::date` : month ? sql`${billDay} >= ${`${month}-01`}::date AND ${billDay} < (${`${month}-01`}::date + interval '1 month')` : undefined;
    const rows = await db.select().from(posTickets).where(and(eq(posTickets.companyId, cid), eq(posTickets.status, status), range)).orderBy(desc(sql`COALESCE(${posTickets.paidAt}, ${posTickets.createdAt})`)).limit(range ? 3000 : 100);
    const numbers = status === "open" ? new Map<number, { seq: number; day: string }>() : await receiptNumbers(cid, rows.map((o) => o.id));
    const ids = rows.map((o) => o.id);
    const allItemsRaw = ids.length ? await db.select().from(posTicketItems).where(inArray(posTicketItems.orderId, ids)) : [];
    const prodIds = Array.from(new Set(allItemsRaw.map((i:any)=>i.productId).filter(Boolean)));
    const prods = prodIds.length ? await db.select({id:posProducts.id,category:posProducts.category,station:posProducts.station,isService:posProducts.isService,packageKind:posProducts.packageKind}).from(posProducts).where(inArray(posProducts.id, prodIds)) : [];
    const prodById = new Map(prods.map((p:any)=>[p.id,p]));
    const allItems = allItemsRaw.map((i:any)=>{ const p=prodById.get(i.productId); return {...i, kind: receiptKind({productId:i.productId??null, category:p?.category, station:i.station||p?.station, isService:!!p?.isService, isPackage:!!p?.packageKind})}; });
    const itemsOf = new Map<number, typeof allItems>();
    for (const item of allItems) itemsOf.set(item.orderId, [...(itemsOf.get(item.orderId) || []), item]);
    res.json(rows.map((o) => ({ ...o, receiptSeq: numbers.get(o.id)?.seq, receiptDay: numbers.get(o.id)?.day, items: itemsOf.get(o.id) || [] })));
  }));
  // Not paid at closing time: the bill is kept open "on account" with who owes it, printed for them, and the table is free again. Next day it is still in the POS list; when it is paid it is paid like any bill (and counts that day).
  const ON_ACCOUNT_CUSTOMER_MAX = 80;
  const ON_ACCOUNT_NOTE_MAX = 300;
  app.post("/api/reborn/pos/orders/:id/on-account", requireStaff(async (req, res) => {
    const customer = String(req.body?.customer || "").replace(/\s+/g, " ").trim().slice(0, ON_ACCOUNT_CUSTOMER_MAX);
    const phone = String(req.body?.phone || "").trim().slice(0, 40);
    const note = String(req.body?.note || "").trim().slice(0, ON_ACCOUNT_NOTE_MAX);
    if (!customer) return res.status(400).json({ message: tr(req, { en: "Enter who has not paid yet", zh: "请填写未付款的人", id: "Isi siapa yang belum membayar" }) });
    const [ticket] = await db.select().from(posTickets).where(eq(posTickets.id, Number(req.params.id)));
    if (!ticket || ticket.status !== "open") return res.status(400).json({ message: tr(req, { en: "Order not open", zh: "该订单未开启", id: "Pesanan tidak terbuka" }) });
    if (!(Number(ticket.total) > 0)) return res.status(400).json({ message: tr(req, { en: "There is nothing on this bill", zh: "此账单没有内容", id: "Tagihan ini kosong" }) });
    const userId = getUserId(req)!;
    const day = (await ensureVenueSession()).day;
    await db.update(posTickets).set({ onAccount: true, onAccountAt: new Date(), onAccountBy: userId, onAccountByName: await userNameOf(userId), onAccountCustomer: customer, onAccountPhone: phone || null, onAccountNote: note || null, onAccountDay: day }).where(eq(posTickets.id, ticket.id));
    await logAdmin(req, { targetType: "ticket", targetId: String(ticket.id), action: "bill_on_account", entityType: "pos", description: `Bill ${ticket.orderNo} (table ${ticket.tableNumber || "—"}, RP ${ticket.total}) kept on account for ${customer}${phone ? ` ${phone}` : ""} on ${day}` });
    res.json({ message: tr(req, { en: "Kept on account: not paid yet. It stays in the POS until it is paid.", zh: "已记账：尚未付款。付款前会保留在 POS 中。", id: "Dicatat sebagai piutang: belum dibayar. Tetap ada di POS sampai dibayar." }), customer, phone, day });
  }));
  app.post("/api/reborn/pos/orders/:id/on-account/clear", requireStaff(async (req, res) => {
    const [ticket] = await db.select().from(posTickets).where(eq(posTickets.id, Number(req.params.id)));
    if (!ticket || ticket.status !== "open" || !ticket.onAccount) return res.status(400).json({ message: tr(req, { en: "That bill is not on account", zh: "该账单不是记账状态", id: "Tagihan itu bukan piutang" }) });
    if (ticket.tableNumber) {
      const [taken] = await db.select({ id: posTickets.id }).from(posTickets).where(and(eq(posTickets.status, "open"), eq(posTickets.onAccount, false), eq(posTickets.tableNumber, ticket.tableNumber))).limit(1);
      if (taken) return res.status(400).json({ message: tr(req, { en: "Table {t} has another open bill now", zh: "桌号 {t} 现在有另一张未结账单", id: "Meja {t} sekarang punya tagihan terbuka lain" }, { t: ticket.tableNumber }) });
    }
    await db.update(posTickets).set({ onAccount: false }).where(eq(posTickets.id, ticket.id));
    await logAdmin(req, { targetType: "ticket", targetId: String(ticket.id), action: "bill_on_account_cleared", entityType: "pos", description: `Bill ${ticket.orderNo} is an ordinary open bill again` });
    res.json({ message: tr(req, { en: "Back to an ordinary open bill", zh: "已恢复为普通未结账单", id: "Kembali menjadi tagihan terbuka biasa" }) });
  }));
  app.post("/api/reborn/pos/orders/:id/pay", requireStaff(async (req, res) => {
    const id = Number(req.params.id);
    const paymentReference = String(req.body?.paymentReference || "").trim();
    const [o] = await db.select().from(posTickets).where(eq(posTickets.id, id));
    if (!o || o.status !== "open") return res.status(400).json({ message: tr(req, { en: "Order not open", zh: "该订单未开启", id: "Pesanan tidak terbuka" }) });
    if ((req.body?.paymentMethod === "credits" || splitCreditsOf(req) > 0) && !o.memberId) return res.status(400).json({ message: tr(req, { en: "Tag a member to pay with their RP credits", zh: "使用 RP 余额付款前请先标记会员", id: "Tandai member untuk membayar dengan kredit RP" }) });
    if (req.body?.keepBottle?.enabled && !o.memberId) return res.status(400).json({ message: tr(req, { en: "Tag a member before keeping a bottle at checkout", zh: "结账寄存酒瓶前请先标记会员", id: "Tandai member sebelum menitipkan botol saat pembayaran" }) });
    if (req.body?.keepBottle?.enabled && !String(req.body.keepBottle.name || "").trim()) return res.status(400).json({ message: tr(req, { en: "Enter the bottle name before payment", zh: "付款前请输入酒名", id: "Masukkan nama botol sebelum pembayaran" }) });
    const settings = await getSettings();
    const lines = (await db.select().from(posTicketItems).where(eq(posTicketItems.orderId, id))).filter((x) => !GONE_ITEM.includes(x.status));
    // Use the request discount if provided, else the discount already set on the ticket.
    const reqDisc = req.body?.discount !== undefined ? Number(req.body.discount) : Number(o.discount || 0);
    const costRequest = await atCostRequest(req);
    if (costRequest.error) return res.status(403).json({ message: costRequest.error });
    const ratesUsed = { service: ticketRate(o.serviceFeePercent, settings.serviceFeePercent), tax: ticketRate(o.taxPercent, settings.taxPercent) };
    const q = await quoteBill({ lines: lines.map((x) => ({ productId: x.productId, lineTotal: Number(x.lineTotal), qty: x.qty, fromApp: x.source === "app" })), manualDiscount: reqDisc, userId: o.memberId, usePackageCredit: !!req.body?.usePackageCredit, serviceFeePercent: ratesUsed.service, taxPercent: ratesUsed.tax, appPercent: appPercentFor(settings, req.body, o.appDiscountRemoved), atCost: costRequest.atCost?.mode === "cost", staffHalf: costRequest.atCost?.mode === "half", staffPercent: costRequest.atCost?.mode === "percent" ? costRequest.atCost.percent : 0 });
    const { subtotal, discount, serviceFee, tax, total, due } = q;
    if ((req.body?.removeAppDiscount === true || o.appDiscountRemoved) &&appDiscountPercentOf(settings) > 0 && lines.some((x) => x.source === "app")) {
      await logAdmin(req, { targetType: "pos_order", targetId: String(o.id), action: "remove_app_discount", entityType: "order", description: `App-order discount (${appDiscountPercentOf(settings)}%) left off ${o.orderNo}` });
    }
    if (q.hasPackages && !o.memberId) return res.status(400).json({ message: needMemberForPackage(req) });
    const topUp = topUpOf(req);
    const hasTopUp = topUp.cash > 0 || topUp.credit > 0;
    if (hasTopUp) {
      if (!o.memberId) return res.status(400).json({ message: tr(req, { en: "Tag a member before topping up on a bill", zh: "账单加充值前请先标记会员", id: "Tandai member sebelum menambah saldo pada tagihan" }) });
      if ((due <= 0 && topUp.cash <= 0) || (Number(o.extraMoney) || 0) > 0 || splitCreditsOf(req) > 0 || posMethod(req.body?.paymentMethod) === "credits") return res.status(400).json({ message: tr(req, { en: "A top-up is paid by cash, card or both (not with RP credits)", zh: "充值须用现金、刷卡或两者支付（不能用 RP 余额）", id: "Top-up dibayar dengan tunai, kartu atau keduanya (bukan kredit RP)" }) });
    }
    const toCollect = due + topUp.cash; // what the customer hands over: the bill plus the extra kept as credits
    const split = toCollect > 0 ? splitPlanOf(req, toCollect) : null;
    if (split?.error) return res.status(400).json({ message: split.error });
    const exchangeOnly = due <= 0 && (Number(o.extraMoney) || 0) > 0; // nothing ordered, only cash handed over against the customer's card: paid by card, never a package bill
    const paymentMethod = exchangeOnly ? "card" : toCollect <= 0 ? "package" : split ? "split" : posMethod(req.body?.paymentMethod);
    if ((Number(o.extraMoney) || 0) > 0 && paymentMethod !== "card") return res.status(400).json({ message: tr(req, { en: "A bill with extra money (card to cash) must be paid by card", zh: "含额外现金（刷卡换现金）的账单必须刷卡支付", id: "Tagihan dengan uang tambahan (kartu ke tunai) harus dibayar dengan kartu" }) });
    const cashReceived = split ? split.plan.cashReceived : paymentMethod === "cash" ? Number(req.body?.cashReceived) : null;
    if (paymentMethod === "cash" && (!Number.isFinite(cashReceived) || cashReceived! < toCollect)) return res.status(400).json({ message: tr(req, { en: "Cash received must be at least RP {n}", zh: "收到的现金至少需为 RP {n}", id: "Uang tunai yang diterima minimal RP {n}" }, { n: fmtN(toCollect, reqLang(req)) }) });
    const changeGiven = split ? split.plan.change : paymentMethod === "cash" ? cashReceived! - toCollect : null;
    const keepType = String(req.body?.keepBottle?.type || "");
    if (req.body?.keepBottle?.enabled && ["wine", "whisky"].includes(keepType) && !req.body?.keepBottle?.photoUrl) return res.status(400).json({ message: tr(req, { en: "A bottle photo is required for wine and whisky", zh: "葡萄酒和威士忌需要拍摄酒瓶照片", id: "Foto botol wajib untuk wine dan wiski" }) });
    const points = o.memberId ? Math.floor(due / await pointsSpendRp()) : 0;
    const sales = await salesTag(req.body); // optional salesperson override at checkout
    const orderMode = req.body?.orderMode === "take_away" ? "take_away" : (o.orderMode || "dine_in");
    const staffId = getUserId(req)!;
    const spent = await spendPackageCredit(o.memberId || "", q.creditUse, id, staffId, q.fullPriceUse);
    if (spent.spent < q.creditUse) { await restorePackageCredit(id, staffId, "Payment not completed"); return res.status(409).json({ message: packageCreditChanged(req) }); }
    const creditsToPay = split ? split.creditsAmount : paymentMethod === "credits" ? due : 0;
    if (creditsToPay > 0) {
      const paid = await payWithCredits(o.memberId!, creditsToPay, o.orderNo, id);
      if (!paid.ok) { if (spent.spent) await restorePackageCredit(id, staffId, "Payment not completed"); return res.status(400).json({ message: notEnoughCredits(req, creditsToPay, paid.balance) }); }
    }
    const discountReason = [o.discountReason, q.perkAmount > 0 ? `Member ${q.perkPercent}%` : "", q.appDiscount > 0 ? `App order ${q.appPercent}%` : "", costRequest.atCost ? atCostLabel(costRequest.atCost) : ""].filter(Boolean).join(" · ") || null;
    await db.update(posTickets).set({ status: "paid", taxPercent: String(ratesUsed.tax), serviceFeePercent: String(ratesUsed.service), paymentMethod, paymentSplit: split ? JSON.stringify(split.plan.parts) : null, paymentReference: (split ? split.reference : paymentReference) || null, cashReceived: cashReceived === null ? null : String(cashReceived), changeGiven: changeGiven === null ? null : String(changeGiven), subtotal: String(subtotal), discount: String(discount), discountReason, ...staffPriceColumns(costRequest.atCost), serviceFee: String(serviceFee), tax: String(tax), total: String(total), packageCreditUsed: String(q.creditUse), orderMode, pointsEarned: points, staffId, paidAt: new Date(), ...sales }).where(eq(posTickets.id, id));
    if (o.memberId && points > 0)
      await db.update(users).set({ loyaltyPoints: sql`${users.loyaltyPoints} + ${points}`, lifetimePoints: sql`${users.lifetimePoints} + ${points}`, updatedAt: new Date() }).where(eq(users.id, o.memberId));
    if (due > 0) await db.insert(ledgerEntries).values({ kind: "income", category: "product_sale", amount: String(due), note: `Order ${o.orderNo} (${paymentMethod})`, refType: "pos_order", refId: String(id), userId: o.memberId || null });
    if (hasTopUp) await applyTopUp(req, o, topUp);
    if (!costRequest.atCost) await payReferral(id, { subtotal, discount, total, due }, settings);
    await recordSpend(id, !!costRequest.atCost); // the bill's pet EXP and egg QR
    await issueItemClaims(id);
    await bookItemCommissions(id, staffId);
    await bookAgencyCommission(req.body, id, o.orderNo, subtotal - discount, subtotal, discount, staffId);
    await notifyStaffI18n("payment_completed", (lang) => ({ title: pick(lang, { en: "Payment completed · {no}", zh: "付款完成 · {no}", id: "Pembayaran selesai · {no}" }, { no: o.orderNo }), body: `RP ${fmtN(total, lang)} · ${methodLabel(paymentMethod, lang)}` }), { path: "/reborn-admin", ticketId: id });
    if (o.memberId) await notifyUserI18n(o.memberId, "order_paid", (lang) => ({ title: pick(lang, { en: "Payment completed", zh: "付款完成", id: "Pembayaran selesai" }), body: pick(lang, { en: "{no} · RP {n}. Your receipt is ready.", zh: "{no} · RP {n}。你的收据已准备好。", id: "{no} · RP {n}. Struk kamu sudah siap." }, { no: o.orderNo, n: fmtN(total, lang) }) }), { path: "/history", ticketId: id });
    const [member] = o.memberId ? await db.select().from(users).where(eq(users.id, o.memberId)).limit(1) : [];
    const keptBottle = member ? await storeBottleForMember(member, req.body?.keepBottle, staffId, reqLang(req)) : null;
    const packagesAdded = member && q.hasPackages ? await afterPackageSale(member, id, o.companyId, lines.map((x) => ({ productId: x.productId, qty: x.qty, price: x.price }))) : [];
    if (member) await notifyPerks(member.id, spent.perks);
    await logAdmin(req, { targetUserId: o.memberId || undefined, targetType: "pos_order", targetId: id, action: "close", entityType: "order", description: `Closed ${o.orderNo} RP ${total} (${paymentMethod})${q.creditUse ? ` · package credit RP ${q.creditUse}` : ""}${points ? ` · ${points} pts` : ""}` });
    if (o.memberId) {
      crmRecordVisit({ userId: o.memberId, name: o.memberName }).catch(() => {});
      sendReviewRequest({ userId: o.memberId, name: o.memberName, club: settings.clubName, reviewUrl: settings.googleReviewUrl }).catch(() => {});
    }
    contributeSpinPoolIfUnreferred(o?.memberId ?? null, due).catch(() => {});
    await freeTableAfterBill(o.companyId, o.tableNumber); // bill closed → the table's booking frees it
    const items = await db.select().from(posTicketItems).where(eq(posTicketItems.orderId, id));
    const [fresh] = await db.select().from(posTickets).where(eq(posTickets.id, id));
    const numbered = (await receiptNumbers(fresh.companyId, [fresh.id])).get(fresh.id);
    res.json({ message: tr(req, { en: "Paid RP {n}", zh: "已付款 RP {n}", id: "Dibayar RP {n}" }, { n: fmtN(total, reqLang(req)) }) + paidExtras(req, { points, bottle: !!keptBottle, creditUse: q.creditUse, perkAmount: q.perkAmount, perkPercent: q.perkPercent, packages: packagesAdded.length }), order: { ...fresh, items, receiptSeq: numbered?.seq, receiptDay: numbered?.day }, bottle: keptBottle ? bottleView(keptBottle) : null, packages: packagesAdded, receipt: { clubName: settings.clubName, logoUrl: settings.receiptLogoUrl, footer: settings.receiptFooter, serviceFeePercent: settings.serviceFeePercent, taxPercent: settings.taxPercent, autoPrint: settings.posAutoPrint, qr: receiptQrOf(settings) } });
  }));
  app.post("/api/reborn/pos/orders/:id/cancel", requireStaff(async (req, res) => {
    const id = Number(req.params.id);
    const [o] = await db.select().from(posTickets).where(eq(posTickets.id, id));
    if (!o || o.status !== "open") return res.status(400).json({ message: tr(req, { en: "Order not open", zh: "该订单未开启", id: "Pesanan tidak terbuka" }) });
    // The bill is closed first: only the request that really cancelled it gives the stock back.
    const [claimed] = await db.update(posTickets).set({ status: "cancelled" }).where(and(eq(posTickets.id, id), eq(posTickets.status, "open"))).returning();
    if (!claimed) return res.status(400).json({ message: tr(req, { en: "Order not open", zh: "该订单未开启", id: "Pesanan tidak terbuka" }) });
    const items = await db.select().from(posTicketItems).where(eq(posTicketItems.orderId, id));
    for (const it of items) if (it.productId && !GONE_ITEM.includes(it.status)) { // rejected items were already returned; lost ones are gone for good
      await moveStock(it.productId, it.qty, "order_cancel", `Cancelled ${o.orderNo}`, getUserId(req)!);
    }
    await logAdmin(req, { targetType: "pos_order", targetId: id, action: "cancel", entityType: "order", description: `Cancelled ${o.orderNo}, stock restored` });
    res.json({ message: tr(req, { en: "Order cancelled, stock restored", zh: "订单已取消，库存已恢复", id: "Pesanan dibatalkan, stok dikembalikan" }) });
  }));

  // ── Bottle keep (locker) ────────────────────────────────────────────────
  const bottleView = (b: any) => {
    const now = Date.now();
    const exp = b.expiresAt ? new Date(b.expiresAt).getTime() : 0;
    const daysLeft = exp ? Math.ceil((exp - now) / DAY_MS) : 0;
    const expired = b.status === "kept" && exp && exp < now;
    return { ...b, slipNo: bottleSlipNo(b.id), daysLeft, expired, expiringSoon: b.status === "kept" && daysLeft <= 5 && daysLeft > 0 };
  };
  // Staff store an unfinished bottle for a member (beer = quantity; whisky = photo of level).
  app.post("/api/reborn/pos/bottle-keep", requireStaff(async (req, res) => {
    const b = req.body || {};
    // A member (found by code / card / username / email) gets the bottle on their account; anyone else is just a name on the bottle.
    const typed = String(b.memberCode || "").trim();
    const u = typed ? await findMemberByCode(typed) : null;
    const guestName = String(b.guestName || typed).trim().slice(0, 80);
    if (!u && !guestName) return res.status(400).json({ message: tr(req, { en: "Enter the customer's name (or pick a member) to keep a bottle.", zh: "请输入顾客姓名（或选择会员）以寄存酒瓶。", id: "Masukkan nama pelanggan (atau pilih member) untuk menitipkan botol." }) });
    // The customer's own bottle: the corkage service (a product marked as a service) is added to their table's bill, once per bottle.
    const corkageId = Number(b.corkage?.productId) || 0;
    const corkageTable = String(b.corkage?.tableNumber || "").trim();
    let corkageLines: any[] = [];
    if (corkageId) {
      if (!corkageTable) return res.status(400).json({ message: tr(req, { en: "Enter the table to put the corkage on", zh: "请输入要记入开瓶费的桌号", id: "Masukkan meja untuk biaya corkage" }) });
      const [service] = await db.select().from(posProducts).where(eq(posProducts.id, corkageId));
      if (!service?.isService) return res.status(400).json({ message: tr(req, { en: "Choose a service (like corkage) to charge", zh: "请选择要收取的服务项目（如开瓶费）", id: "Pilih layanan (seperti corkage) yang dikenakan" }) });
      const resolved = await resolveItems([{ productId: corkageId, qty: Math.max(1, Math.floor(Number(b.quantity) || 1)) }], reqLang(req));
      if (resolved.error) return res.status(400).json({ message: resolved.error });
      corkageLines = resolved.clean!;
    }
    const row = await storeBottleForMember(u, { ...b, enabled: true, name: String(b.name || "").trim() || "Bottle", note: [b.isOwn ? "Own bottle" : "", b.note].filter(Boolean).join(" · ") }, getUserId(req)!, reqLang(req), guestName);
    if (!row) return res.status(400).json({ message: tr(req, { en: "Could not store bottle", zh: "无法寄存酒瓶", id: "Tidak dapat menyimpan botol" }) });
    if (corkageLines.length) {
      const cid = await rebornCompanyId(req);
      let [ticket] = await db.select().from(posTickets).where(and(eq(posTickets.companyId, cid), eq(posTickets.status, "open"), eq(posTickets.onAccount, false), eq(posTickets.tableNumber, corkageTable))).limit(1);
      if (!ticket) [ticket] = await db.insert(posTickets).values({ companyId: cid, orderNo: "T" + Date.now().toString(36).toUpperCase(), source: "pos", status: "open", ...(await ticketRates()), ...memberTag(u), tableNumber: corkageTable, orderMode: "dine_in", subtotal: "0", total: "0", staffId: getUserId(req)! }).returning();
      await appendItems(ticket.id, ticket.orderNo, corkageLines, getUserId(req)!);
    }
    await logAdmin(req, { targetUserId: u?.id, targetType: "bottle_keep", targetId: row.id, action: "store", entityType: "bottle", description: `Kept ${row.quantity}× ${row.name} for ${row.memberName} (30 days)` });
    res.json({ message: tr(req, { en: "Stored for {name} — 30 days to collect.", zh: "已为 {name} 寄存——30 天内领取。", id: "Disimpan untuk {name} — 30 hari untuk diambil." }, { name: String(row.memberName || "") }), bottle: bottleView(row) });
  }));
  app.get("/api/reborn/pos/bottle-keeps", requireStaff(async (req, res) => {
    const q = String(req.query.q || "").trim();
    let rows = await db.select().from(bottleKeeps).where(eq(bottleKeeps.status, "kept")).orderBy(bottleKeeps.expiresAt).limit(200);
    // The number on the customer's slip (BK00012, or just 12 from a scanner or the keyboard) finds the bottle too.
    if (q) rows = rows.filter((r) => [r.memberName, r.memberCode, r.name, bottleSlipNo(r.id)].some((v) => (v || "").toLowerCase().includes(q.toLowerCase())));
    // ?totals=1 also returns how many bottles of each drink are being held in
    // total (every customer, search or no search, past the 200-row list cap).
    // Kept bottles are the customers' own, already paid for: this is a locker
    // count only and is never added to company/POS stock.
    if (String(req.query.totals || "") === "1") {
      const held = await db.select({ name: bottleKeeps.name, type: bottleKeeps.type, quantity: bottleKeeps.quantity, status: bottleKeeps.status }).from(bottleKeeps).where(eq(bottleKeeps.status, "kept"));
      return res.json({ rows: rows.map(bottleView), totals: keptBottleTotals(held) });
    }
    res.json(rows.map(bottleView));
  }));
  // Admin: correct a kept bottle: the drink's name and who it belongs to (a member found by code / card / username / email gets it on their account, a typed name is just a name).
  app.patch("/api/reborn/pos/bottle-keeps/:id", requireAdmin(async (req, res) => {
    const id = Number(req.params.id); const b = req.body || {};
    const [row] = await db.select().from(bottleKeeps).where(eq(bottleKeeps.id, id));
    if (!row || row.status !== "kept") return res.status(400).json({ message: tr(req, { en: "Not an active kept bottle", zh: "这不是有效的寄存酒瓶", id: "Bukan botol titipan yang aktif" }) });
    const patch: Partial<typeof bottleKeeps.$inferInsert> = {};
    if (b.name !== undefined) {
      const name = String(b.name).trim().slice(0, 120);
      if (!name) return res.status(400).json({ message: tr(req, { en: "Enter the drink name", zh: "请输入酒名", id: "Masukkan nama minuman" }) });
      patch.name = name;
    }
    const typed = String(b.memberCode || "").trim();
    const memberName = String(b.memberName || "").trim().slice(0, 80);
    if (typed || memberName) {
      const member = typed ? await findMemberByCode(typed) : null;
      if (member) Object.assign(patch, { userId: member.id, memberName: [member.firstName, member.lastName].filter(Boolean).join(" ") || member.username || member.email, memberCode: member.referralCode });
      else Object.assign(patch, { userId: null, memberName: memberName || typed, memberCode: null });
    }
    if (!Object.keys(patch).length) return res.status(400).json({ message: tr(req, { en: "Nothing to change", zh: "没有要修改的内容", id: "Tidak ada yang diubah" }) });
    const [saved] = await db.update(bottleKeeps).set(patch).where(eq(bottleKeeps.id, id)).returning();
    await logAdmin(req, { targetUserId: saved.userId || undefined, targetType: "bottle_keep", targetId: id, action: "edit", entityType: "bottle", oldValues: { name: row.name, memberName: row.memberName }, newValues: { name: saved.name, memberName: saved.memberName }, description: `Bottle changed: "${row.name}" for ${row.memberName} -> "${saved.name}" for ${saved.memberName}` });
    res.json({ message: tr(req, { en: "Bottle updated", zh: "酒瓶已更新", id: "Botol diperbarui" }), bottle: bottleView(saved) });
  }));
  app.post("/api/reborn/pos/bottle-keeps/:id/collect", requireStaff(async (req, res) => {
    const id = Number(req.params.id); const take = Math.max(1, Math.floor(Number(req.body?.quantity) || 1));
    const [b] = await db.select().from(bottleKeeps).where(eq(bottleKeeps.id, id));
    if (!b || b.status !== "kept") return res.status(400).json({ message: tr(req, { en: "Not an active kept bottle", zh: "这不是有效的寄存酒瓶", id: "Bukan botol titipan yang aktif" }) });
    const remaining = (b.quantity || 1) - take;
    if (remaining > 0) { await db.update(bottleKeeps).set({ quantity: remaining }).where(eq(bottleKeeps.id, id)); }
    else { await db.update(bottleKeeps).set({ status: "collected", quantity: 0, collectedAt: new Date() }).where(eq(bottleKeeps.id, id)); }
    await logAdmin(req, { targetUserId: b.userId || undefined, targetType: "bottle_keep", targetId: id, action: "collect", entityType: "bottle", description: `Collected ${take}× ${b.name} (${b.memberName})` });
    res.json({ message: remaining > 0 ? tr(req, { en: "Collected {n}. {r} left in keep.", zh: "已取走 {n}，寄存中还剩 {r}。", id: "Sudah diambil {n}. Sisa {r} di titipan." }, { n: take, r: remaining }) : tr(req, { en: "Collected — bottle keep closed.", zh: "已取走——寄存已结束。", id: "Sudah diambil — titipan botol ditutup." }) });
  }));
  // History of kept bottles: stored, redeemed (collected) and corrected, newest first, with who did it. Read from the audit log, so a part-redeem of a multi-bottle keep shows too.
  app.get("/api/reborn/pos/bottle-history", requireStaff(async (req, res) => {
    const q = String(req.query.q || "").trim().toLowerCase();
    const rows = await db.select().from(adminLogs).where(and(eq(adminLogs.targetType, "bottle_keep"), inArray(adminLogs.action, BOTTLE_HISTORY_ACTIONS))).orderBy(desc(adminLogs.createdAt)).limit(BOTTLE_HISTORY_LIMIT);
    const staffIds = Array.from(new Set(rows.map((r) => r.adminUserId).filter(Boolean))) as string[];
    const staff = staffIds.length ? await db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, username: users.username, email: users.email }).from(users).where(inArray(users.id, staffIds)) : [];
    const nameOf = new Map(staff.map((s) => [s.id, [s.firstName, s.lastName].filter(Boolean).join(" ") || s.username || s.email || s.id]));
    const list = rows.map((r) => ({ id: r.id, action: r.action, description: r.description, at: r.createdAt, by: nameOf.get(r.adminUserId) || r.adminUserId }));
    res.json(q ? list.filter((r) => r.description.toLowerCase().includes(q)) : list);
  }));
  // Member: my kept bottles + reminders.
  app.get("/api/reborn/bottles", requireAuth, async (req, res) => {
    const userId = getUserId(req)!;
    const rows = await db.select().from(bottleKeeps).where(and(eq(bottleKeeps.userId, userId), eq(bottleKeeps.status, "kept"))).orderBy(bottleKeeps.expiresAt);
    res.json(rows.map(bottleView));
  });

  // ── Packages: quote a bill, look up / list / use a member's packages ──
  // The bill with the member's perk and package credit, for the POS pay panel.
  app.post("/api/reborn/pos/quote", requireStaff(async (req, res) => {
    const settings = await getSettings();
    let lines: { productId?: number | null; lineTotal: number; qty?: number; fromApp?: boolean }[] = [];
    let userId: string | null = null;
    let rates = { service: settings.serviceFeePercent, tax: settings.taxPercent };
    let appDiscountSavedOff = false;
    let extraMoney = 0;
    if (req.body?.ticketId) {
      const [o] = await db.select().from(posTickets).where(eq(posTickets.id, Number(req.body.ticketId)));
      if (!o) return res.status(404).json({ message: tr(req, { en: "Order not found", zh: "找不到该订单", id: "Pesanan tidak ditemukan" }) });
      lines = (await db.select().from(posTicketItems).where(eq(posTicketItems.orderId, o.id))).filter((x) => !GONE_ITEM.includes(x.status)).map((x) => ({ productId: x.productId, lineTotal: Number(x.lineTotal), qty: x.qty, fromApp: x.source === "app" }));
      userId = o.memberId;
      appDiscountSavedOff = o.appDiscountRemoved;
      extraMoney = Number(o.extraMoney) || 0;
      rates = { service: ticketRate(o.serviceFeePercent, settings.serviceFeePercent), tax: ticketRate(o.taxPercent, settings.taxPercent) };
    } else {
      const custom = feeOverride(req.body?.rates, settings);
      if (custom) rates = { service: custom.service, tax: custom.tax };
      const requested = Array.isArray(req.body?.items) ? req.body.items : [];
      // The sale charges what resolveItems prices (happy-hour price, free units of a "buy X get Y free" deal), so the quote shows the same; a line it cannot price falls back to what the screen sent.
      const priced = await resolveItems(requested, reqLang(req));
      lines = priced.clean
        ? priced.clean.map((it: any) => ({ productId: it.productId, lineTotal: it.price * it.qty, qty: it.qty }))
        : requested.map((it: any) => ({ productId: Number(it.productId) || null, lineTotal: (Number(it.price) || 0) * Math.max(1, Math.floor(Number(it.qty) || 1)), qty: Math.max(1, Math.floor(Number(it.qty) || 1)) }));
      userId = (await findMemberByCode(req.body?.memberCode || ""))?.id || null;
    }
    const costRequest = await atCostRequest(req);
    if (costRequest.error) return res.status(403).json({ message: costRequest.error });
    const q = await quoteBill({ lines, manualDiscount: Number(req.body?.discount) || 0, userId, usePackageCredit: !!req.body?.usePackageCredit, serviceFeePercent: rates.service, taxPercent: rates.tax, appPercent: appPercentFor(settings, req.body, appDiscountSavedOff), atCost: costRequest.atCost?.mode === "cost", staffHalf: costRequest.atCost?.mode === "half", staffPercent: costRequest.atCost?.mode === "percent" ? costRequest.atCost.percent : 0 });
    res.json({ ...q, serviceFeePercent: rates.service, taxPercent: rates.tax, hasMember: !!userId, extraMoney });
  }));
  // A member's packages (by member code) — POS pay panel and Packages tab.
  app.get("/api/reborn/pos/member-packages", requireStaff(async (req, res) => {
    const u = await findMemberByCode(String(req.query.code || ""));
    if (!u) return res.status(404).json({ message: tr(req, { en: "Member not found", zh: "找不到该会员", id: "Member tidak ditemukan" }) });
    res.json({ member: { id: u.id, name: memberTag(u).memberName, code: u.referralCode }, ...(await memberWallet(u.id)) });
  }));
  app.get("/api/reborn/pos/packages", requireStaff(async (req, res) => {
    res.json(await listActivePackages(String(req.query.q || "")));
  }));
  // Take visits from a member's package; with an open ticket it also shows on the bill (RP 0).
  app.post("/api/reborn/pos/packages/:id/use", requireStaff(async (req, res) => {
    const id = Number(req.params.id);
    const n = Math.max(1, Math.floor(Number(req.body?.uses) || 1));
    const ticketId = Number(req.body?.ticketId) || null;
    const [ticket] = ticketId ? await db.select().from(posTickets).where(eq(posTickets.id, ticketId)) : [];
    if (ticketId && (!ticket || ticket.status !== "open")) return res.status(400).json({ message: tr(req, { en: "Ticket not open", zh: "该账单未开启", id: "Tagihan tidak terbuka" }) });
    // A package of items ("6 beers"): staff choose which one; it goes on the bill at RP 0 and comes off that item's stock like any order.
    const [pkg] = await db.select().from(memberPackages).where(eq(memberPackages.id, id));
    const itemIds = parseItemIds(pkg?.itemIds);
    let chosen: typeof posProducts.$inferSelect | undefined;
    if (itemIds.length) {
      if (!ticket) return res.status(400).json({ message: tr(req, { en: "Open the member's bill first — the item is added to it.", zh: "请先开启会员的账单——商品会加到账单上。", id: "Buka tagihan member dulu — item akan ditambahkan ke tagihan." }) });
      const productId = Number(req.body?.productId) || (itemIds.length === 1 ? itemIds[0] : 0);
      if (!itemIds.includes(productId)) return res.status(400).json({ message: tr(req, { en: "Choose which item to use.", zh: "请选择要使用的商品。", id: "Pilih item yang dipakai." }) });
      [chosen] = await db.select().from(posProducts).where(eq(posProducts.id, productId));
      if (!chosen || chosen.archived || !chosen.active) return res.status(400).json({ message: tr(req, { en: "That item is no longer available.", zh: "该商品已不再供应。", id: "Item itu sudah tidak tersedia." }) });
      if (!(await getSettings()).allowNegativeStock && (chosen.stock ?? 0) < n) return res.status(400).json({ message: tr(req, { en: "{item} is sold out", zh: "{item} 已售罄", id: "{item} habis terjual" }, { item: chosen.name }) });
    }
    const after = await takePackageUses(id, n, getUserId(req)!, ticketId);
    if (!after) return res.status(400).json({ message: tr(req, { en: "Not enough visits left on this package (or it has expired)", zh: "该套餐剩余次数不足（或已过期）", id: "Sisa kunjungan paket ini tidak cukup (atau sudah kedaluwarsa)" }) });
    if (ticket && chosen) {
      await appendItems(ticket.id, ticket.orderNo || String(ticket.id), [{ productId: chosen.id, name: `${chosen.name} · ${after.name} (${after.usesLeft}/${after.usesTotal})`, price: 0, qty: n }], getUserId(req)!);
      emitLiveUpdate("/api/reborn/pos/orders", { action: "PACKAGE_USE", resource: String(ticket.id) });
    } else if (ticket) {
      await db.insert(posTicketItems).values({ orderId: ticket.id, productId: null, name: `${after.name} · ${tr(req, { en: "package", zh: "套餐", id: "paket" })} (${after.usesLeft}/${after.usesTotal})`, price: "0", qty: n, lineTotal: "0", status: "accepted", source: "pos" });
      emitLiveUpdate("/api/reborn/pos/orders", { action: "PACKAGE_USE", resource: String(ticket.id) });
    }
    await notifyUserI18n(after.userId, "package_used", (lang) => ({
      title: pick(lang, { en: "{name}: {n} used", zh: "{name}：已使用 {n} 次", id: "{name}: {n} dipakai" }, { name: after.name, n }),
      body: pick(lang, { en: "{left} of {total} left.", zh: "剩余 {left}/{total} 次。", id: "Sisa {left} dari {total}." }, { left: after.usesLeft, total: after.usesTotal }),
    }), { path: "/bottles" });
    await logAdmin(req, { targetUserId: after.userId, targetType: "member_package", targetId: String(id), action: "use", entityType: "package", description: `Used ${n}× ${after.name} for ${after.memberName} (${after.usesLeft}/${after.usesTotal} left)` });
    res.json({ message: tr(req, { en: "Used {n} — {left} of {total} left", zh: "已使用 {n} 次——剩余 {left}/{total}", id: "Dipakai {n} — sisa {left} dari {total}" }, { n, left: after.usesLeft, total: after.usesTotal }), package: after });
  }));
  // Member: my packages, package credit and perk.
  app.get("/api/reborn/my-packages", requireAuth, async (req, res) => {
    res.json(await memberWallet(getUserId(req)!));
  });

  // Accounting — money in/out summary + ledger (admin only).
  app.get("/api/reborn/admin/accounting/summary", requireAdmin(async (req, res) => {
    const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
    const since = new Date(Date.now() - days * DAY_MS);
    const rows = await db.select(LEDGER_LIGHT).from(ledgerEntries).where(and(sql`${ledgerEntries.createdAt} >= ${since}`, sql`${ledgerEntries.refType} IS DISTINCT FROM 'pos_closing'`));
    const byCat: Record<string, number> = {};
    let income = 0, expense = 0, cogs = 0;
    for (const r of rows) {
      const amt = Number(r.amount);
      if (r.kind === "income") income += amt; else { expense += amt; if (r.category === "purchase") cogs += amt; }
      byCat[r.kind + ":" + r.category] = (byCat[r.kind + ":" + r.category] || 0) + amt;
    }
    // revenue = income; COGS = stock purchases; grossProfit = revenue - COGS; net = revenue - all expenses.
    res.json({ days, income, expense, revenue: income, cogs, grossProfit: income - cogs, otherExpense: expense - cogs, net: income - expense, byCategory: byCat, count: rows.length, spinPool: await getSpinPool() });
  }));
  app.get("/api/reborn/admin/accounting/ledger", requireAdmin(async (req, res) => {
    const limit = Math.min(2000, Number(req.query.limit) || 100);
    const dayStart = (ymd: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(ymd)) ? new Date(`${ymd}T08:00:00+07:00`) : null); // a venue day runs 08:00 to 08:00, so the From / To days follow the opening hours
    const from = dayStart(req.query.from);
    const to = dayStart(req.query.to);
    const filters = [
      req.query.kind === "income" || req.query.kind === "expense" ? eq(ledgerEntries.kind, String(req.query.kind)) : undefined,
      req.query.category ? eq(ledgerEntries.category, String(req.query.category)) : undefined,
      from ? gte(ledgerEntries.createdAt, from) : undefined,
      to ? sql`${ledgerEntries.createdAt} < ${new Date(to.getTime() + 24 * 60 * 60 * 1000)}` : undefined,
      sql`${ledgerEntries.refType} IS DISTINCT FROM 'pos_closing'`, // the closed-day snapshots are big and have their own list
    ].filter((f) => f !== undefined);
    // A snapped invoice is stored as a data URL (megabytes each): 1000 of them made this answer take minutes and ran the server out of memory, so the list only says a photo exists and /ledger/:id/photo gives it.
    const entries = await db.select({
      id: ledgerEntries.id, companyId: ledgerEntries.companyId, branchId: ledgerEntries.branchId, kind: ledgerEntries.kind, category: ledgerEntries.category, amount: ledgerEntries.amount, note: ledgerEntries.note,
      photoUrl: sql<string | null>`CASE WHEN ${ledgerEntries.photoUrl} LIKE 'data:%' THEN NULL ELSE ${ledgerEntries.photoUrl} END`,
      hasPhoto: sql<boolean>`${ledgerEntries.photoUrl} IS NOT NULL`,
      refType: ledgerEntries.refType, refId: ledgerEntries.refId, userId: ledgerEntries.userId, createdAt: ledgerEntries.createdAt,
    }).from(ledgerEntries).where(and(...filters)).orderBy(desc(ledgerEntries.createdAt)).limit(limit);
    const itemNames = await ledgerItemNames(entries);
    res.json(entries.map((entry) => ({ ...entry, itemNames: itemNames.get(entry.id) || "" })));
  }));
  app.get("/api/reborn/pos/settings", requireStaff(async (_req, res) => {
    const settings = await getSettings();
    res.json({ taxPercent: settings.taxPercent, serviceFeePercent: settings.serviceFeePercent, canChangeFees: settings.posCanChangeFees });
  }));
  // One open bill gets its own tax / service fee (only when the admin allowed the cashier to); the bill keeps them like any bill keeps the rates it was opened with.
  app.post("/api/reborn/pos/orders/:id/rates", requireStaff(async (req, res) => {
    const settings = await getSettings();
    const custom = feeOverride(req.body, settings);
    if (!custom) return res.status(403).json({ message: tr(req, { en: "Changing the tax and service fee of a bill is not switched on", zh: "未开启更改账单税费和服务费", id: "Mengubah pajak dan biaya layanan tagihan belum diaktifkan" }) });
    const [ticket] = await db.select().from(posTickets).where(eq(posTickets.id, Number(req.params.id)));
    if (!ticket) return res.status(404).json({ message: tr(req, { en: "Order not found", zh: "找不到该订单", id: "Pesanan tidak ditemukan" }) });
    if (ticket.status !== "open") return res.status(400).json({ message: tr(req, { en: "Only an open bill can be changed", zh: "只能更改未结账的账单", id: "Hanya tagihan yang masih terbuka yang bisa diubah" }) });
    await db.update(posTickets).set({ taxPercent: String(custom.tax), serviceFeePercent: String(custom.service) }).where(eq(posTickets.id, ticket.id));
    await logAdmin(req, { targetType: "ticket", targetId: String(ticket.id), action: "bill_rates", entityType: "pos", oldValues: { tax: ticket.taxPercent, service: ticket.serviceFeePercent }, newValues: { tax: custom.tax, service: custom.service }, description: `Bill ${ticket.orderNo}: tax ${ticket.taxPercent ?? settings.taxPercent}% → ${custom.tax}%, service fee ${ticket.serviceFeePercent ?? settings.serviceFeePercent}% → ${custom.service}%` });
    res.json({ taxPercent: custom.tax, serviceFeePercent: custom.service });
  }));
  const UNCLOSED_DAYS_MAX = 45;
  // One venue day bill by bill: what each customer paid and how much of it was food and drinks (end-of-day receipt screen).
  app.get("/api/reborn/admin/accounting/closing-bills", requireManager(async (req, res) => {
    const day = String(req.query.day || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return res.status(400).json({ message: tr(req, { en: "Choose a day", zh: "请选择日期", id: "Pilih hari" }) });
    const tickets = await db.select().from(posTickets).where(and(eq(posTickets.status, "paid"), sql`${VENUE_DAY_OF(sql`${posTickets.paidAt}`)} = ${day}::date`)).orderBy(asc(posTickets.paidAt), asc(posTickets.id));
    const ids = tickets.map((ticket) => ticket.id);
    const lines = ids.length ? await db.select({ orderId: posTicketItems.orderId, productId: posTicketItems.productId, lineTotal: posTicketItems.lineTotal, station: posTicketItems.station, category: posProducts.category, isService: posProducts.isService, packageKind: posProducts.packageKind })
      .from(posTicketItems).leftJoin(posProducts, eq(posTicketItems.productId, posProducts.id)).where(and(inArray(posTicketItems.orderId, ids), sql`${posTicketItems.status} <> 'rejected'`)) : [];
    const kindSales = new Map<number, { food: number; drink: number }>();
    for (const line of lines) {
      const kind = kindOf({ productId: line.productId, category: line.category, station: line.station, isService: !!line.isService, isPackage: !!line.packageKind });
      const sums = kindSales.get(line.orderId) || { food: 0, drink: 0 };
      if (kind === "food" || kind === "drink") sums[kind] += Number(line.lineTotal) || 0;
      kindSales.set(line.orderId, sums);
    }
    const numbers = await receiptNumbers(await rebornCompanyId(req), ids);
    res.json(tickets.map((ticket) => ({ id: ticket.id, receiptSeq: numbers.get(ticket.id)?.seq ?? null, orderNo: ticket.orderNo, table: ticket.tableNumber, member: ticket.memberName, paidAt: ticket.paidAt, method: ticket.paymentMethod, total: Number(ticket.total) || 0, food: kindSales.get(ticket.id)?.food ?? 0, drink: kindSales.get(ticket.id)?.drink ?? 0 })));
  }));
  app.get("/api/reborn/admin/accounting/closings", requireManager(async (req, res) => {
    const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
    const since = new Date(Date.now() - days * DAY_MS);
    const rows = await db.select().from(ledgerEntries).where(and(eq(ledgerEntries.refType, "pos_closing"), sql`${ledgerEntries.createdAt} >= ${since}`)).orderBy(desc(ledgerEntries.createdAt));
    // Days closed before items carried food/drink get it from the item's name today, so every closed day can be printed as food only or drinks only.
    const products = await db.select({ name: posProducts.name, category: posProducts.category, isService: posProducts.isService, packageKind: posProducts.packageKind, id: posProducts.id }).from(posProducts);
    const kindByName = new Map(products.map((p) => [p.name, kindOf({ productId: p.id, category: p.category, station: null, isService: !!p.isService, isPackage: !!p.packageKind })]));
    const saved = rows.map((row) => {
      try {
        const report = JSON.parse(row.note || "{}");
        const items = withDrinkCostOnly((report.items || []).map((item: any) => ({ ...item, kind: item.kind || kindByName.get(item.name) || "other" })));
        const t = report.totals || {};
        const cost = roundMoney(items.reduce((sum: number, item: any) => sum + (Number(item.cost) || 0), 0)); // days closed before drinks-only cost: food cost taken out
        return { id: row.id, ...report, items, totals: { ...t, cost, profit: roundMoney((Number(t.revenue) || 0) - (Number(t.tax) || 0) - cost - (Number(t.commission) || 0)) } };
      } catch { return null; }
    }).filter(Boolean) as any[];
    // A day nobody pressed Close POS day on has no saved report: build it from that day's paid bills, so every day with sales can be printed.
    const closedDays = new Set(saved.map((report) => report.day));
    const salesDays = await db.execute(sql`SELECT DISTINCT to_char(${VENUE_DAY_OF(sql`paid_at`)}, 'YYYY-MM-DD') AS day FROM pos_tickets WHERE status = 'paid' AND paid_at >= ${since} ORDER BY day DESC`);
    const openDays = (((salesDays as any).rows || salesDays) as any[]).map((r) => String(r.day)).filter((day) => !closedDays.has(day)).slice(0, UNCLOSED_DAYS_MAX);
    const live = await Promise.all(openDays.map(async (day) => ({ id: `day-${day}`, notClosed: true, ...(await buildDailyClosingReport(day)) })));
    res.json([...saved, ...live].sort((a, b) => String(b.day).localeCompare(String(a.day))));
  }));
  // Commission: paid sales grouped by salesperson (staff credited on each ticket).
  app.get("/api/reborn/admin/accounting/commission", requireAdmin(async (req, res) => {
    const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
    const since = new Date(Date.now() - days * DAY_MS);
    const rate = Number(req.query.rate) || 0; // optional commission % for a quick payout estimate
    const rows = await db.select().from(posTickets).where(and(eq(posTickets.status, "paid"), sql`${posTickets.paidAt} >= ${since}`));
    const byStaff: Record<string, { name: string; sales: number; tickets: number }> = {};
    for (const t of rows) {
      const key = t.salesStaffName || tr(req, { en: "Unassigned", zh: "未分配", id: "Belum ditentukan" });
      byStaff[key] ||= { name: key, sales: 0, tickets: 0 };
      byStaff[key].sales += Number(t.total); byStaff[key].tickets += 1;
    }
    const list = Object.values(byStaff).sort((a, b) => b.sales - a.sales)
      .map((s) => ({ ...s, commission: roundMoney(s.sales * rate / 100) }));
    res.json({ days, rate, staff: list });
  }));
  // Record a commission payout as an RP cash expense (not app credits) — tracked in the ledger + admin log.
  app.post("/api/reborn/admin/accounting/commission/pay", requireAdmin(async (req, res) => {
    const name = String(req.body?.staffName || "").trim();
    const amount = roundMoney(Number(req.body?.amount) || 0);
    if (!name || amount <= 0) return res.status(400).json({ message: tr(req, { en: "Staff and amount required", zh: "请填写员工和金额", id: "Staf dan jumlah wajib diisi" }) });
    const [row] = await db.insert(ledgerEntries).values({ kind: "expense", category: "commission", amount: String(amount), note: `Commission paid to ${name} (RP)`, userId: getUserId(req)! }).returning();
    await logAdmin(req, { targetType: "ledger", targetId: row.id, action: "pay_commission", entityType: "accounting", description: `Paid commission RP ${amount} to ${name}` });
    res.json({ message: tr(req, { en: "Paid RP {n} commission to {name}.", zh: "已向 {name} 支付佣金 RP {n}。", id: "Komisi RP {n} dibayarkan kepada {name}." }, { n: fmtN(amount, reqLang(req)), name }) });
  }));
  app.post("/api/reborn/admin/accounting/entry", requireAdmin(async (req, res) => {
    const b = req.body || {};
    const amount = Number(b.amount) || 0;
    if (amount <= 0) return res.status(400).json({ message: tr(req, { en: "Enter an amount", zh: "请输入金额", id: "Masukkan jumlah" }) });
    const kind = b.kind === "expense" ? "expense" : "income";
    const [row] = await db.insert(ledgerEntries).values({ kind, category: b.category || "other", amount: String(amount), note: b.note || null, photoUrl: b.photoUrl || null, userId: getUserId(req)! }).returning();
    await logAdmin(req, { targetType: "ledger", targetId: row.id, action: "manual_entry", entityType: "accounting", description: `${kind} RP ${amount} (${row.category})` });
    res.json(row);
  }));

  // ── Start the accounting again from the inventory (main admin) ─────────────────────────────────────────────
  // Every old accounting line is copied to accounting_backups (downloadable), then removed, and every stock delivery
  // still in the stock history becomes one "purchase" expense (quantity × its cost, else the item's cost).
  const backupsReady = new Map<string, Promise<unknown>>();
  const ensureBackups = () => {
    const space = homeCompanySlug();
    if (!backupsReady.has(space)) backupsReady.set(space, db.execute(sql`CREATE TABLE IF NOT EXISTS accounting_backups (
      id serial PRIMARY KEY, user_id varchar, row_count integer NOT NULL DEFAULT 0, rows jsonb NOT NULL DEFAULT '[]', created_at timestamp DEFAULT now())`).catch((e) => { backupsReady.delete(space); throw e; }));
    return backupsReady.get(space)!;
  };
  const deliveriesForReset = async (cid: number) => {
    const r: any = await db.execute(sql`SELECT m.id, p.name AS "productName", m.delta, COALESCE(NULLIF(m.unit_cost, 0), NULLIF(p.cost, 0)) AS "unitCost",
        m.supplier, m.note, m.created_at AS "createdAt"
      FROM stock_movements m JOIN pos_products p ON p.id = m.product_id
      WHERE m.reason = 'stock_in' AND m.delta > 0 AND p.company_id = ${cid} AND p.no_expense_cost = false ORDER BY m.id`);
    const decimals = companyMoney().decimals;
    const rows: any[] = r.rows || r;
    const entries = rows.map((d) => purchaseEntryFromDelivery({ ...d, source: deliverySource(d.note) }, decimals)).filter((e): e is NonNullable<typeof e> => e !== null);
    return { found: rows.length, entries };
  };
  app.get("/api/reborn/admin/accounting/reset-preview", requireAdmin(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const [old] = (await db.execute(sql`SELECT count(*)::int AS n, COALESCE(sum(CASE WHEN kind = 'income' THEN amount ELSE 0 END), 0) AS income,
      COALESCE(sum(CASE WHEN kind = 'expense' THEN amount ELSE 0 END), 0) AS expense FROM ledger_entries`) as any).rows;
    const { found, entries } = await deliveriesForReset(cid);
    await ensureBackups();
    const [last] = (await db.execute(sql`SELECT id, row_count AS "rowCount", created_at AS "createdAt" FROM accounting_backups ORDER BY id DESC LIMIT 1`) as any).rows;
    res.json({ oldRows: Number(old?.n) || 0, oldIncome: Number(old?.income) || 0, oldExpense: Number(old?.expense) || 0,
      deliveries: found, purchases: entries.length, purchaseTotal: entries.reduce((t, e) => t + Number(e.amount), 0), skipped: found - entries.length, lastBackup: last || null });
  }));
  app.post("/api/reborn/admin/accounting/reset", requireAdmin(async (req, res) => {
    if (req.body?.confirm !== true) return res.status(400).json({ message: tr(req, { en: "Please confirm first", zh: "请先确认", id: "Mohon konfirmasi dulu" }) });
    const cid = await rebornCompanyId(req);
    const userId = getUserId(req)!;
    await ensureBackups();
    const { entries } = await deliveriesForReset(cid);
    const result = await db.transaction(async (tx) => {
      const old: any[] = ((await tx.execute(sql`SELECT * FROM ledger_entries ORDER BY id`)) as any).rows;
      const [backup] = ((await tx.execute(sql`INSERT INTO accounting_backups (user_id, row_count, rows) VALUES (${userId}, ${old.length}, ${JSON.stringify(old)}::jsonb) RETURNING id`)) as any).rows;
      await tx.execute(sql`DELETE FROM ledger_entries`);
      for (const e of entries) await tx.insert(ledgerEntries).values({ kind: e.kind, category: e.category, amount: e.amount, note: e.note, refType: e.refType, refId: e.refId, userId, ...(e.createdAt ? { createdAt: e.createdAt } : {}) });
      return { removed: old.length, added: entries.length, backupId: backup.id };
    });
    await logAdmin(req, { targetType: "ledger", action: "reset_accounting", entityType: "accounting", description: `Accounting started again from the inventory: ${result.removed} old lines removed (backup #${result.backupId}), ${result.added} stock purchases added` });
    res.json({ ...result, message: tr(req, { en: "Done: {removed} old lines removed, {added} stock purchases added.", zh: "完成：已删除 {removed} 条旧记录，新增 {added} 笔进货支出。", id: "Selesai: {removed} catatan lama dihapus, {added} pembelian stok ditambahkan." }, { removed: String(result.removed), added: String(result.added) }) });
  }));
  // Purchases booked BEFORE an item was ticked "Cost is already in the expenses": the expense goes, the stock stays.
  // (1) a stock delivery line "Stock in: N × <item> @ cost" (made by Restock, Take-out screen or the accounting rebuild) is removed whole;
  // (2) a scanned receipt is ONE line for all its items: it is cut down by the ticked items' share (found through the stock movements
  //     made in the same save, same timestamp) and removed when nothing is left.
  const tickedPurchases = async (cid: number, onlyProductId?: number) => {
    const oneItem = onlyProductId ? sql`AND p.id = ${onlyProductId}` : sql``;
    const direct: any = await db.execute(sql`SELECT DISTINCT ON (l.id) l.id, l.amount, l.note, l.created_at AS "createdAt", p.name AS "productName"
      FROM ledger_entries l JOIN pos_products p ON p.company_id = ${cid} AND p.no_expense_cost = true ${oneItem}
        AND position(lower('× ' || trim(p.name) || ' @') in lower(COALESCE(l.note, ''))) > 0
      WHERE l.category = 'purchase' AND l.note LIKE 'Stock in:%'
      ORDER BY l.id`);
    const cuts: any = await db.execute(sql`SELECT l.id, l.amount, l.note, l.created_at AS "createdAt", sum(m.delta * m.unit_cost) AS cut
      FROM ledger_entries l
      JOIN stock_movements m ON m.reason = 'stock_in' AND m.delta > 0 AND m.unit_cost > 0 AND m.note LIKE 'Receipt%' AND abs(extract(epoch FROM (l.created_at - m.created_at))) < 2
      JOIN pos_products p ON p.id = m.product_id AND p.company_id = ${cid} AND p.no_expense_cost = true ${oneItem}
      WHERE l.category = 'purchase' AND l.ref_type = 'receipt'
      GROUP BY l.id, l.amount, l.note, l.created_at ORDER BY l.id`);
    return {
      lines: (direct.rows || direct) as Array<{ id: number; amount: string; note: string | null; createdAt: Date | null; productName: string }>,
      receipts: ((cuts.rows || cuts) as Array<{ id: number; amount: string; note: string | null; createdAt: Date | null; cut: string }>).map((r) => ({ ...r, cut: Math.min(Number(r.cut), Number(r.amount)) })),
    };
  };
  app.get("/api/reborn/admin/accounting/ticked-purchases", requireAdmin(async (req, res) => {
    const { lines, receipts } = await tickedPurchases(await rebornCompanyId(req));
    const total = lines.reduce((t, e) => t + Number(e.amount), 0) + receipts.reduce((t, e) => t + e.cut, 0);
    res.json({ count: lines.length, receiptCount: receipts.length, total, lines: lines.slice(0, 200), receipts: receipts.slice(0, 50) });
  }));
  // Takes the purchase lines of ticked items off the accounts (all ticked items, or just one); stock is never touched.
  const removeTickedPurchases = async (cid: number, userId: string, onlyProductId?: number) => {
    const { lines, receipts } = await tickedPurchases(cid, onlyProductId);
    if (!lines.length && !receipts.length) return null;
    await ensureBackups();
    const ids = [...lines.map((r) => r.id), ...receipts.map((r) => r.id)];
    const result = await db.transaction(async (tx) => {
      const old: any[] = ((await tx.execute(sql`SELECT * FROM ledger_entries WHERE id IN (${sql.join(ids.map((i) => sql`${i}`), sql`, `)}) ORDER BY id`)) as any).rows;
      const [backup] = ((await tx.execute(sql`INSERT INTO accounting_backups (user_id, row_count, rows) VALUES (${userId}, ${old.length}, ${JSON.stringify(old)}::jsonb) RETURNING id`)) as any).rows;
      const decimals = companyMoney().decimals;
      let removed = 0, reduced = 0;
      const wholeIds = lines.map((r) => r.id);
      if (wholeIds.length) {
        await tx.update(supplierPayables).set({ status: "void" }).where(and(inArray(supplierPayables.ledgerEntryId, wholeIds), eq(supplierPayables.status, "unpaid")));
        await tx.delete(ledgerEntries).where(inArray(ledgerEntries.id, wholeIds));
        removed += wholeIds.length;
      }
      for (const r of receipts) {
        const left = Number((Number(r.amount) - r.cut).toFixed(decimals));
        if (left <= 0) {
          await tx.update(supplierPayables).set({ status: "void" }).where(and(eq(supplierPayables.ledgerEntryId, r.id), eq(supplierPayables.status, "unpaid")));
          await tx.delete(ledgerEntries).where(eq(ledgerEntries.id, r.id));
          removed++;
        } else {
          await tx.update(ledgerEntries).set({ amount: String(left), note: `${r.note ?? ""} · cost of items already in the expenses taken off`.slice(0, 900) }).where(eq(ledgerEntries.id, r.id));
          await tx.update(supplierPayables).set({ amount: String(left) }).where(and(eq(supplierPayables.ledgerEntryId, r.id), eq(supplierPayables.status, "unpaid")));
          reduced++;
        }
      }
      return { removed, reduced, backupId: backup.id };
    });
    const total = lines.reduce((t, e) => t + Number(e.amount), 0) + receipts.reduce((t, e) => t + e.cut, 0);
    return { ...result, total };
  };
  // Stock purchases booked twice for the same goods: the same item, quantity and unit cost more than once (e.g. the Excel import's
  // opening line and a Restock typed again), or an item that has an import line AND restock lines (listed, never ticked by itself).
  const STOCK_LINE_RE = /^Stock in:\s*([\d.]+)\s*×\s*(.+?)\s*@\s*(?:RP\s*)?([\d.]+)/i;
  const IMPORT_TAG_RE = /\(Excel import\)/i;
  const nameKey = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const duplicatePurchases = async () => {
    const r: any = await db.execute(sql`SELECT id, amount, note, created_at AS "createdAt" FROM ledger_entries WHERE category = 'purchase' AND kind = 'expense' AND note LIKE 'Stock in:%' ORDER BY id`);
    const rows = (r.rows || r) as Array<{ id: number; amount: string; note: string; createdAt: Date | null }>;
    const parsed = rows.flatMap((row) => {
      const m = STOCK_LINE_RE.exec(row.note || "");
      return m ? [{ ...row, qty: Number(m[1]), name: m[2], key: nameKey(m[2]), unit: Number(m[3]), fromImport: IMPORT_TAG_RE.test(row.note) }] : [];
    });
    const exact = new Map<string, typeof parsed>();
    const byItem = new Map<string, typeof parsed>();
    for (const line of parsed) {
      const k = `${line.key}|${line.qty}|${line.unit}`;
      exact.set(k, [...(exact.get(k) || []), line]);
      byItem.set(line.key, [...(byItem.get(line.key) || []), line]);
    }
    const slim = (l: (typeof parsed)[number]) => ({ id: l.id, amount: Number(l.amount), note: l.note, createdAt: l.createdAt, fromImport: l.fromImport });
    const repeated = Array.from(exact.values()).filter((g) => g.length > 1).map((g) => ({ name: g[0].name, qty: g[0].qty, unit: g[0].unit, keep: slim(g[0]), extra: g.slice(1).map(slim) }));
    const extraIds = new Set(repeated.flatMap((g) => g.extra.map((l) => l.id)));
    const importAndRestock = Array.from(byItem.values())
      .filter((g) => g.some((l) => l.fromImport) && g.some((l) => !l.fromImport))
      .map((g) => ({ name: g[0].name, lines: g.map(slim) }))
      .filter((g) => g.lines.some((l) => !extraIds.has(l.id)));
    return { repeated, importAndRestock, repeatedTotal: repeated.reduce((t, g) => t + g.extra.reduce((s, l) => s + l.amount, 0), 0) };
  };
  app.get("/api/reborn/admin/accounting/duplicate-purchases", requireAdmin(async (_req, res) => {
    const d = await duplicatePurchases();
    res.json({ ...d, repeated: d.repeated.slice(0, 200), importAndRestock: d.importAndRestock.slice(0, 100) });
  }));
  app.post("/api/reborn/admin/accounting/duplicate-purchases/remove", requireAdmin(async (req, res) => {
    const ids: number[] = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter((n: number) => Number.isInteger(n) && n > 0).slice(0, 500) : [];
    if (req.body?.confirm !== true || !ids.length) return res.status(400).json({ message: tr(req, { en: "Tick the lines to remove and confirm", zh: "请勾选要删除的记录并确认", id: "Centang baris yang dihapus lalu konfirmasi" }) });
    const userId = getUserId(req)!;
    await ensureBackups();
    const result = await db.transaction(async (tx) => {
      const old: any[] = ((await tx.execute(sql`SELECT * FROM ledger_entries WHERE category = 'purchase' AND note LIKE 'Stock in:%' AND id IN (${sql.join(ids.map((i) => sql`${i}`), sql`, `)}) ORDER BY id`)) as any).rows;
      if (!old.length) return { removed: 0, total: 0, backupId: null };
      const found = old.map((o) => o.id as number);
      const [backup] = ((await tx.execute(sql`INSERT INTO accounting_backups (user_id, row_count, rows) VALUES (${userId}, ${old.length}, ${JSON.stringify(old)}::jsonb) RETURNING id`)) as any).rows;
      await tx.update(supplierPayables).set({ status: "void" }).where(and(inArray(supplierPayables.ledgerEntryId, found), eq(supplierPayables.status, "unpaid")));
      await tx.delete(ledgerEntries).where(inArray(ledgerEntries.id, found));
      return { removed: found.length, total: old.reduce((t, o) => t + Number(o.amount), 0), backupId: backup.id as number };
    });
    if (result.removed) await logAdmin(req, { targetType: "ledger", action: "remove_duplicate_purchases", entityType: "accounting", description: `Took ${result.total} of duplicate stock purchases off the accounts (${result.removed} lines, backup #${result.backupId}); stock untouched` });
    res.json({ ...result, message: tr(req, { en: "Done: {n} duplicate lines removed. Stock was not changed.", zh: "完成：已删除 {n} 条重复记录，库存未变。", id: "Selesai: {n} baris ganda dihapus. Stok tidak berubah." }, { n: String(result.removed) }) });
  }));
  app.post("/api/reborn/admin/accounting/ticked-purchases/remove", requireAdmin(async (req, res) => {
    if (req.body?.confirm !== true) return res.status(400).json({ message: tr(req, { en: "Please confirm first", zh: "请先确认", id: "Mohon konfirmasi dulu" }) });
    const done = await removeTickedPurchases(await rebornCompanyId(req), getUserId(req)!);
    if (!done) return res.json({ removed: 0, reduced: 0, total: 0, message: tr(req, { en: "Nothing to remove", zh: "没有可删除的记录", id: "Tidak ada yang dihapus" }) });
    await logAdmin(req, { targetType: "ledger", action: "remove_ticked_purchases", entityType: "accounting", description: `Took ${done.total} of stock purchases off the accounts for items whose cost is already in the expenses (${done.removed} lines removed, ${done.reduced} receipts reduced, backup #${done.backupId}); stock untouched` });
    res.json({ ...done, message: tr(req, { en: "Done: {n} expense lines removed, {m} receipts reduced. Stock was not changed.", zh: "完成：已删除 {n} 条支出记录，{m} 张收据已扣减，库存未变。", id: "Selesai: {n} baris pengeluaran dihapus, {m} struk dikurangi. Stok tidak berubah." }, { n: String(done.removed), m: String(done.reduced) }) });
  }));
  // Safety net: the lines of ticked items are also taken off the accounts by the server itself, shortly after it starts and then every 30 minutes,
  // so nobody has to press anything. Stock is never touched; a backup is saved whenever something is removed.
  const cleanTickedEverywhere = () => inEveryDataSpace(async () => {
    const cid = await rebornCompanyId();
    if (!cid) return;
    const done = await removeTickedPurchases(cid, "system");
    if (done) console.log(`[ticked purchases] took ${done.total} off the accounts (${done.removed} lines removed, ${done.reduced} receipts reduced, backup #${done.backupId})`);
  }).catch((error) => console.error("[ticked purchases]", error));
  if (!BACKGROUND_JOBS_OFF) {
    setTimeout(() => { void cleanTickedEverywhere(); }, TICKED_CLEANUP_FIRST_MS);
    setInterval(() => { void cleanTickedEverywhere(); }, TICKED_CLEANUP_EVERY_MS);
  }
  app.get("/api/reborn/admin/accounting/backups/:id", requireAdmin(async (req, res) => {
    await ensureBackups();
    const [row] = ((await db.execute(sql`SELECT id, rows, created_at FROM accounting_backups WHERE id = ${Number(req.params.id) || 0}`)) as any).rows;
    if (!row) return res.status(404).json({ message: tr(req, { en: "Backup not found", zh: "找不到备份", id: "Cadangan tidak ditemukan" }) });
    res.setHeader("Content-Disposition", `attachment; filename="accounting-backup-${row.id}.json"`);
    res.json(row.rows);
  }));

  // ── Supplier receipts: the AI reads the photo, the admin checks the lines, saving books stock + one purchase ──
  // Cashiers and managers upload supplier / expense receipts (they book the stock and the expense) without being able to open the accounts: the answers hold no accounting figures.
  // Suppliers we have seen before (Expenses uploads and stock receipts): the first time a supplier is typed by hand, the next receipt from the same name (or phone) fills in its address, phone, kind of expense and usual lines.
  const VENDOR_PHONE_TAIL = 8;
  const MAX_VENDOR_LINES = 20;
  const digitsOf = (value: string) => String(value || "").replace(/\D/g, "");
  const vendorKeyOf = (name: string, phone: string) => supplierKeyOf(name) || digitsOf(phone).slice(-VENDOR_PHONE_TAIL);
  type VendorLine = { name: string; qty: number; unitCost: number };
  const rememberVendor = async (cid: number, v: { name: string; address?: string | null; phone?: string | null; category?: string | null; items?: VendorLine[] }) => {
    const key = vendorKeyOf(v.name, v.phone || "");
    if (!key) return;
    const items = (v.items || []).slice(0, MAX_VENDOR_LINES);
    const patch = { name: v.name.slice(0, 120), ...(v.address ? { address: v.address } : {}), ...(v.phone ? { phone: v.phone } : {}), ...(v.category ? { category: v.category } : {}), ...(items.length ? { items: JSON.stringify(items) } : {}) };
    await db.insert(expenseVendors).values({ companyId: cid, vendorKey: key, ...patch }).onConflictDoUpdate({ target: [expenseVendors.companyId, expenseVendors.vendorKey], set: { ...patch, uses: sql`${expenseVendors.uses} + 1`, updatedAt: new Date() } });
  };
  const vendorView = (row: typeof expenseVendors.$inferSelect) => {
    let items: VendorLine[] = [];
    try { items = row.items ? JSON.parse(row.items) : []; } catch { /* unreadable saved lines */ }
    return { name: row.name, address: row.address || "", phone: row.phone || "", category: row.category || "", items };
  };
  const findVendor = async (cid: number, name: string, phone: string) => {
    const rows = await db.select().from(expenseVendors).where(eq(expenseVendors.companyId, cid));
    const key = supplierKeyOf(name);
    const tail = digitsOf(phone).slice(-VENDOR_PHONE_TAIL);
    const row = rows.find((r) => key && r.vendorKey === key) || rows.find((r) => tail.length === VENDOR_PHONE_TAIL && digitsOf(r.phone || "").slice(-VENDOR_PHONE_TAIL) === tail);
    return row ? vendorView(row) : null;
  };
  // A bill that is not paid yet (credit terms): booked in the accounts now, kept in supplier_payables until someone marks it paid.
  // How a bill was paid: cash or card (required whenever it is paid, so the day's cash can be checked against it).
  const payMethodOf = (raw: unknown): "cash" | "card" | "transfer" | null => (raw === "cash" || raw === "card" || raw === "transfer" ? raw : null);
  const needPayMethod = (req: Request) => tr(req, { en: "Choose how it was paid: cash, card or bank transfer", zh: "请选择付款方式：现金、刷卡或银行转账", id: "Pilih cara bayar: tunai, kartu atau transfer bank" });
  const unpaidOf = (paid: unknown, dueDate: unknown): { dueDate: string | null } | null => (paid === false ? { dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(dueDate || "")) ? String(dueDate) : null } : null);
  const userNameOf = async (userId: string) => {
    const [u] = await db.select().from(users).where(eq(users.id, userId));
    return [u?.firstName, u?.lastName].filter(Boolean).join(" ") || u?.username || u?.email || "";
  };
  const recordPayable = async (executor: any, cid: number, p: { ledgerEntryId: number; kind: "stock" | "expense"; supplier: string | null; invoiceNo: string | null; amount: number; spentOn: string | null; dueDate: string | null; userId: string; note?: string }) =>
    executor.insert(supplierPayables).values({ companyId: cid, ledgerEntryId: p.ledgerEntryId, kind: p.kind, supplier: p.supplier, invoiceNo: p.invoiceNo || null, amount: String(p.amount), spentOn: p.spentOn, dueDate: p.dueDate, createdBy: p.userId, createdByName: await userNameOf(p.userId), note: p.note || null });
  const MAX_OCR_TEXT = 20_000;
  const inventoryForReceipt = async (cid: number) => db.select({ id: posProducts.id, name: posProducts.name, unitsPerPack: posProducts.unitsPerPack }).from(posProducts)
    .where(and(eq(posProducts.companyId, cid), eq(posProducts.archived, false), isNull(posProducts.packageKind)));
  // A receipt as read (by the AI or from OCR text): filled from what earlier saved receipts taught (this supplier's lines — item + pack size — and whether its bills are goods or one of our expenses), then each line matched to an inventory item.
  const withInventoryMatches = async (cid: number, printed: ReadReceipt, products: Awaited<ReturnType<typeof inventoryForReceipt>>) => {
    const memory = await db.select().from(receiptMemory).where(eq(receiptMemory.companyId, cid));
    const { read, learned } = applyMemory(printed, memory, new Set(products.map((p) => p.id)));
    const vendor = await findVendor(cid, read.supplier, read.supplierPhone);
    return { ...read, learned, vendor, items: read.items.map((it) => {
      if (it.learnedProductId) return { ...it, productId: it.learnedProductId, packSize: Math.max(1, it.packSize || 1) };
      const productId = matchProduct(it, products);
      // A line priced per box (Dus, Ctn): the printed pack size, else the item's own pack size, else one.
      const itemPack = products.find((p) => p.id === productId)?.unitsPerPack || 0;
      const packSize = it.packSize || (PACK_UNIT_RE.test(it.unit || "") && itemPack > 1 ? itemPack : 1);
      return { ...it, productId, packSize };
    }) };
  };
  // No AI key: the browser reads the photo's letters itself (OCR) and sends the text; the same checks and matching follow.
  app.post("/api/reborn/admin/inventory/receipt/read-text", requireStaff(async (req, res) => {
    const text = String(req.body?.text || "").slice(0, MAX_OCR_TEXT);
    const cid = await rebornCompanyId(req);
    const printed = cleanReceipt(parseReceiptText(text));
    if (!printed.items.length && !printed.total && !printed.date && !printed.supplierPhone) return res.status(400).json({ message: tr(req, { en: "Couldn't read a receipt in this photo. Try a clearer, straight photo.", zh: "无法从这张照片读取收据，请拍一张更清晰、端正的照片。", id: "Struk di foto ini tidak terbaca. Coba foto yang lebih jelas dan lurus." }), reason: "unreadable" });
    res.json(await withInventoryMatches(cid, printed, await inventoryForReceipt(cid)));
  }));
  app.post("/api/reborn/admin/inventory/receipt/read", requireStaff(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const products = await inventoryForReceipt(cid);
    try {
      const printed = await readReceiptPhoto(String(req.body?.image || ""), products.map((p) => p.name));
      res.json(await withInventoryMatches(cid, printed, products));
    } catch (error) {
      const reason = error instanceof ReceiptReadError ? error.reason : "failed";
      const text = {
        noKey: { en: "Reading receipts needs the AI key (ANTHROPIC_API_KEY) on the server. You can still type the lines in.", zh: "读取收据需要服务器上的 AI 密钥（ANTHROPIC_API_KEY）。你仍可手动输入。", id: "Membaca struk butuh kunci AI (ANTHROPIC_API_KEY) di server. Anda tetap bisa mengetik barisnya." },
        badImage: { en: "Upload a photo of the receipt (JPG or PNG).", zh: "请上传收据照片（JPG 或 PNG）。", id: "Unggah foto struk (JPG atau PNG)." },
        unreadable: { en: "Couldn't read a receipt in this photo. Try a clearer, straight photo.", zh: "无法从这张照片读取收据，请拍一张更清晰、端正的照片。", id: "Struk di foto ini tidak terbaca. Coba foto yang lebih jelas dan lurus." },
        failed: { en: "Reading the receipt failed. Please try again.", zh: "读取收据失败，请重试。", id: "Gagal membaca struk. Silakan coba lagi." },
      }[reason];
      res.status(reason === "noKey" ? 503 : reason === "failed" ? 502 : 400).json({ message: tr(req, text), reason });
    }
  }));
  app.get("/api/reborn/admin/inventory/receipt/ready", requireStaff(async (_req, res) => res.json({ ai: receiptAiReady() })));
  const saveReceipt = async (req: Request, res: Response) => {
    const b = req.body || {};
    const lines = cleanSaveLines(b.items);
    if (!lines.length) return res.status(400).json({ message: tr(req, { en: "Add at least one line with a quantity", zh: "请至少添加一行并填写数量", id: "Tambahkan minimal satu baris dengan jumlah" }) });
    const cid = await rebornCompanyId(req);
    const userId = getUserId(req)!;
    const supplier = String(b.supplier || "").trim().slice(0, 120) || null;
    const supplierPhone = String(b.supplierPhone || "").trim().slice(0, 40) || null;
    const invoiceNo = String(b.invoiceNo || "").trim().slice(0, 60);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || "")) ? String(b.date) : "";
    const photoUrl = typeof b.photoUrl === "string" && b.photoUrl.startsWith("data:image/") ? b.photoUrl : null;
    const unpaid = unpaidOf(b.paid, b.dueDate);
    const payMethod = payMethodOf(b.payMethod);
    if (!unpaid && !payMethod) return res.status(400).json({ message: needPayMethod(req) });
    const decimals = companyMoney().decimals;
    if (supplier || supplierPhone) await rememberVendor(cid, { name: supplier || "", phone: supplierPhone }).catch(() => {});
    // The reader learns from every saved receipt: the item + pack size of each printed line, and the supplier's kind / category.
    const remember = async (executor: any, lineKey: string, patch: { productId?: number | null; packSize?: number; kind?: string | null; category?: string | null }) => {
      const supplierKey = supplierKeyOf(supplier || "");
      if (!supplierKey) return;
      const values = { companyId: cid, supplierKey, lineKey, productId: patch.productId ?? null, packSize: patch.packSize ?? 1, kind: patch.kind ?? null, category: patch.category ?? null };
      await executor.insert(receiptMemory).values(values).onConflictDoUpdate({ target: [receiptMemory.companyId, receiptMemory.supplierKey, receiptMemory.lineKey], set: { ...patch, uses: sql`${receiptMemory.uses} + 1`, updatedAt: new Date() } });
    };
    if (b.kind === "expense") { // a bill (rent, electricity ...): no stock, one expense line in the accounting, dated the bill's day
      const amount = Number(lines.reduce((sum, l) => sum + l.qty * l.unitCost, 0).toFixed(decimals));
      if (amount <= 0) return res.status(400).json({ message: tr(req, { en: "Enter the amount of the bill", zh: "请输入账单金额", id: "Masukkan jumlah tagihan" }) });
      const day = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || "")) ? String(b.date) : "";
      const when = day && new Date(`${day}${RECEIPT_TIME_SUFFIX}`) <= new Date() ? new Date(`${day}${RECEIPT_TIME_SUFFIX}`) : null;
      const category = expenseCategoryOf(b.category);
      const what = lines.map((l) => l.name).filter(Boolean).join(", ");
      const note = [`Bill${invoiceNo ? ` ${invoiceNo}` : ""}`, supplier, day, what, unpaid ? "" : payMethod].filter(Boolean).join(" · ").slice(0, 300);
      await remember(db, "", { kind: "expense", category }).catch(() => {});
      for (const l of lines) if (l.name) await remember(db, "x:" + expenseKeyOf(l.name), { kind: "expense", category }).catch(() => {});
      const [row] = await db.insert(ledgerEntries).values({ kind: "expense", category, amount: String(amount), note, photoUrl, refType: "receipt_expense", refId: invoiceNo || null, userId, ...(when ? { createdAt: when } : {}) }).returning();
      if (unpaid) await recordPayable(db, cid, { ledgerEntryId: row.id, kind: "expense", supplier, invoiceNo, amount, spentOn: day || null, dueDate: unpaid.dueDate, userId, note });
      await logAdmin(req, { targetType: "ledger", targetId: row.id, action: "receipt_expense", entityType: "accounting", description: `${note}: expense ${amount} (${category})` });
      return res.json({ lines: lines.length, created: 0, amount, message: tr(req, { en: "Saved: the bill was booked as an expense.", zh: "已保存：该账单已记为支出。", id: "Tersimpan: tagihan dicatat sebagai pengeluaran." }) });
    }
    const tag = `Receipt${invoiceNo ? ` ${invoiceNo}` : ""}${supplier ? ` from ${supplier}` : ""}`;
    // The goods came in on the receipt's date: the stock movement and the purchase carry it (not today), like Restock's delivery date.
    const receivedAt = date && new Date(`${date}${RECEIPT_TIME_SUFFIX}`) <= new Date() ? new Date(`${date}${RECEIPT_TIME_SUFFIX}`) : null;
    const eachCost = (line: { unitCost: number; packSize: number }) => Math.round((line.unitCost / line.packSize) * 100) / 100;
    try {
      const out = await db.transaction(async (tx) => {
        const saved: Array<{ name: string; qty: number }> = [];
        let total = 0, created = 0;
        for (const line of lines) {
          let product: any;
          if (line.productId) {
            [product] = await tx.select().from(posProducts).where(and(eq(posProducts.id, line.productId), eq(posProducts.companyId, cid)));
            if (!product) throw new Error("missing");
            if (unitsOfPack(product)) {
              if (line.packSize <= 1) line.packSize = unitsOfPack(product);
              [product] = await tx.select().from(posProducts).where(and(eq(posProducts.id, product.bundleItemId), eq(posProducts.companyId, cid)));
              if (!product) throw new Error("missing");
            }
          } else {
            // A new item: kept in the inventory with its supplier, phone, pack size and cost, hidden from the POS until the admin gives it a selling price.
            [product] = await tx.insert(posProducts).values({ companyId: cid, name: line.name, category: "General", price: "0", cost: String(eachCost(line)), stock: 0,
              ...(line.packSize > 1 ? { unitsPerPack: line.packSize, packPrice: String(line.unitCost) } : {}),
              supplierName: supplier, supplierPhone, active: true, posVisible: false }).returning();
            created++;
          }
          const units = line.qty * line.packSize;
          await tx.update(posProducts).set({ stock: sql`${posProducts.stock} + ${units}`, ...(line.unitCost > 0 ? { cost: String(eachCost(line)) } : {}), ...(supplier ? { supplierName: supplier } : {}), ...(supplierPhone ? { supplierPhone } : {}) }).where(eq(posProducts.id, product.id));
          await tx.insert(stockMovements).values({ companyId: cid, productId: product.id, delta: units, reason: "stock_in", supplier, unitCost: line.unitCost > 0 ? String(eachCost(line)) : null, note: `${tag}${date ? ` (${date})` : ""}${line.packSize > 1 ? ` · ${line.qty} × ${line.packSize}` : ""}`.slice(0, 200), userId, ...(receivedAt ? { createdAt: receivedAt } : {}) });
          if (!product.noExpenseCost) total += line.qty * line.unitCost; // cost already keyed in the expenses: stock goes in, no second expense
          saved.push({ name: product.name, qty: units });
          if (line.name) await remember(tx, lineKeyOf(line.name), { productId: product.id, packSize: line.packSize });
        }
        const amount = Number(total.toFixed(decimals));
        if (amount > 0) {
          const [purchase] = await tx.insert(ledgerEntries).values({ kind: "expense", category: "purchase", amount: String(amount), note: `${receiptNote({ supplier: supplier || "", invoiceNo, date }, saved)}${unpaid ? "" : ` · ${payMethod}`}`.slice(0, 900), photoUrl, refType: "receipt", refId: invoiceNo || null, userId, ...(receivedAt ? { createdAt: receivedAt } : {}) }).returning();
          if (unpaid) await recordPayable(tx, cid, { ledgerEntryId: purchase.id, kind: "stock", supplier, invoiceNo, amount, spentOn: date || null, dueDate: unpaid.dueDate, userId, note: receiptNote({ supplier: supplier || "", invoiceNo, date }, saved) });
        }
        await remember(tx, "", { kind: "goods" });
        return { lines: saved.length, created, amount };
      });
      await logAdmin(req, { targetType: "pos_product", action: "receipt_stock_in", entityType: "stock", description: `${tag}: ${out.lines} lines (${out.created} new items), purchase ${out.amount}` });
      res.json({ ...out, message: tr(req, { en: "Saved: {n} lines added to stock and booked as a purchase.", zh: "已保存：{n} 行已入库并记为进货支出。", id: "Tersimpan: {n} baris masuk stok dan dicatat sebagai pembelian." }, { n: String(out.lines) }) });
    } catch (error: any) {
      if (error?.message === "missing") return res.status(404).json({ message: tr(req, { en: "An item on the receipt was not found. Reload and try again.", zh: "收据中的某个商品不存在，请刷新后重试。", id: "Ada item di struk yang tidak ditemukan. Muat ulang dan coba lagi." }) });
      throw error;
    }
  };
  app.post("/api/reborn/admin/inventory/receipt/save", requireStaff(saveReceipt));
  // Runs a route handler for another route and hands back what it answered instead of sending it.
  const runHandler = (handler: (req: Request, res: Response) => Promise<any>, req: Request) => new Promise<{ status: number; body: any }>((resolve) => {
    const res: any = { statusCode: 200, status(code: number) { this.statusCode = code; return this; }, json(body: any) { resolve({ status: this.statusCode, body }); return this; } };
    Promise.resolve(handler(req, res)).catch((error) => { console.error("handler failed", error); resolve({ status: 500, body: { message: "failed" } }); });
  });

  app.get("/api/reborn/admin/accounting/orders", requireAdmin(async (req, res) => {
    const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
    const since = new Date(Date.now() - days * DAY_MS);
    const cid = await rebornCompanyId(req);
    const rows = await db.select().from(posTickets).where(and(eq(posTickets.companyId, cid), inArray(posTickets.status, ["paid", "refunded"]), sql`${posTickets.paidAt} >= ${since}`)).orderBy(desc(posTickets.paidAt)).limit(300);
    const prodRows = await db.select({ id: posProducts.id, department: posProducts.department }).from(posProducts).where(eq(posProducts.companyId, cid));
    const depMap = new Map(prodRows.map((p) => [p.id, p.department]));
    const salesIds = Array.from(new Set(rows.map((order) => order.salesStaffId).filter((x): x is string => !!x)));
    const salesPeople = salesIds.length ? await db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, username: users.username, email: users.email }).from(users).where(inArray(users.id, salesIds)) : [];
    const salesNameOf = new Map(salesPeople.map((u) => [u.id, [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username || u.email || u.id]));
    const result = await Promise.all(rows.map(async (order) => {
      const items = await db.select().from(posTicketItems).where(eq(posTicketItems.orderId, order.id));
      return { ...order, salesStaffName: order.salesStaffId ? salesNameOf.get(order.salesStaffId) || null : null, items: items.map((it) => ({ ...it, department: it.productId ? (depMap.get(it.productId) || null) : null })) };
    }));
    res.json(result);
  }));
  // Revenue split per industry/department (product.department) for the period.
  app.get("/api/reborn/admin/accounting/by-industry", requireAdmin(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
    const since = new Date(Date.now() - days * DAY_MS).toISOString();
    const range = chosenRange(req.query);
    const paidWhen = range ? sql`tk.paid_at >= ${range.from} AND tk.paid_at < ${range.to}` : sql`tk.paid_at >= ${since}`;
    // A product can belong to several industries (comma-separated department), so unnest it —
    // a shared item's revenue is credited to each industry it serves.
    const rows = await db.execute(sql`
      SELECT COALESCE(NULLIF(TRIM(ind),''),'Unassigned') industry,
             COALESCE(SUM(pi.line_total),0) revenue, COUNT(DISTINCT tk.id) orders, COALESCE(SUM(pi.qty),0) items
      FROM pos_ticket_items pi
      JOIN pos_tickets tk ON tk.id=pi.order_id AND tk.status='paid' AND tk.company_id=${cid} AND ${paidWhen}
      LEFT JOIN pos_products p ON p.id=pi.product_id
      LEFT JOIN LATERAL unnest(CASE WHEN COALESCE(p.department,'')='' THEN ARRAY['Unassigned'] ELSE string_to_array(p.department, ',') END) AS ind ON true
      GROUP BY 1 ORDER BY revenue DESC`);
    res.json((rows.rows || rows as any[]).map((r: any) => ({ industry: r.industry === "Unassigned" ? tr(req, { en: "Unassigned", zh: "未分配", id: "Belum ditentukan" }) : r.industry, revenue: Number(r.revenue), orders: Number(r.orders), items: Number(r.items) })));
  }));

  // Shared refund core: restores stock, reverses loyalty points, marks the ticket refunded
  // and books the expense. Returns the HTTP status + body plus the order for the audit log.
  const doPosRefund = async (id: number, reason: string, actorId: string, req: Request) => {
    const [order] = await db.select().from(posTickets).where(eq(posTickets.id, id));
    if (!order || order.status !== "paid") return { status: 400 as const, body: { message: tr(req, { en: "Only a paid bill can be refunded", zh: "只有已付款的账单才能退款", id: "Hanya tagihan yang sudah dibayar yang bisa di-refund" }) }, order: null as any };
    if (Number(order.topupCash) > 0 || Number(order.topupCredit) > 0) return { status: 400 as const, body: { message: tr(req, { en: "This bill topped up the member's balance, so it cannot be refunded here. Correct the member's credits first.", zh: "此账单为会员充值，不能在此退款。请先更正会员余额。", id: "Tagihan ini menambah saldo member, jadi tidak bisa di-refund di sini. Koreksi saldo member terlebih dahulu." }) }, order: null };
    const items = await db.select().from(posTicketItems).where(eq(posTicketItems.orderId, id));
    for (const item of items.filter((x) => !GONE_ITEM.includes(x.status) && x.productId)) {
      await moveStock(item.productId!, item.qty, "refund", `Refund ${order.orderNo}: ${reason}`, actorId);
    }
    if (order.memberId && order.pointsEarned > 0) await db.update(users).set({ loyaltyPoints: sql`greatest(0,${users.loyaltyPoints}-${order.pointsEarned})`, lifetimePoints: sql`greatest(0,${users.lifetimePoints}-${order.pointsEarned})`, updatedAt: new Date() }).where(eq(users.id, order.memberId));
    const [updated] = await db.update(posTickets).set({ status: "refunded", refundReason: reason, refundedBy: actorId, refundedAt: new Date() }).where(eq(posTickets.id, id)).returning();
    // Package credit used on the bill goes back to the member's packages; packages bought on it are closed.
    await restorePackageCredit(id, actorId, `Refund ${order.orderNo}: ${reason}`);
    await refundPackagesOfTicket(id);
    const paidAmount = Number(order.total) - Number(order.packageCreditUsed || 0); // what was paid in cash / card / RP credits
    const creditsPaid = order.paymentMethod === "credits" ? paidAmount : order.paymentMethod === "split" ? readSplit(order.paymentSplit).filter((part) => part.method === "credits").reduce((sum, part) => sum + part.amount, 0) : 0;
    if (creditsPaid > 0 && order.memberId) {
      // Paid (or part-paid) from RP credits → those credits go back to the member (the sale was booked as income when paid, so the refund is booked below like any other).
      await db.update(users).set({ credits: sql`${users.credits} + ${creditsPaid}`, updatedAt: new Date() }).where(eq(users.id, order.memberId));
      await db.insert(memberWalletTransactions).values({ userId: order.memberId, type: "pos_refund", rpAmount: String(creditsPaid), kgoldAmount: 0, description: `Refund ${order.orderNo}: ${reason}`, referenceType: "pos_order", referenceId: String(id) });
    }
    if (paidAmount > 0) await db.insert(ledgerEntries).values({ kind: "expense", category: "refund", amount: String(paidAmount), note: `Refund ${order.orderNo}: ${reason}`, refType: "pos_refund", refId: String(id), userId: order.memberId || null });
    await reverseReferralCommission(id); // the referrer's RP credits for this bill go back
    await voidItemClaims(id);
    await voidSpend(id); // its unclaimed egg is withdrawn and the pet EXP it gave is taken back
    await voidItemCommissions(id);
    if (Number(order.commissionAmount) > 0) await db.insert(ledgerEntries).values({ kind: "income", category: "commission_reversal", amount: String(order.commissionAmount), note: `Commission returned (refund ${order.orderNo})`, refType: "pos_commission_reversal", refId: String(id), userId: actorId });
    return { status: 200 as const, body: { message: tr(req, { en: "{no} refunded and stock restored", zh: "{no} 已退款，库存已恢复", id: "{no} di-refund dan stok dikembalikan" }, { no: order.orderNo }), order: { ...updated, items } }, order };
  };
  app.post("/api/reborn/admin/accounting/orders/:id/refund", requireAdmin(async (req, res) => {
    const id = Number(req.params.id); const reason = String(req.body?.reason || "").trim();
    if (!reason) return res.status(400).json({ message: tr(req, { en: "A refund reason is required", zh: "请填写退款原因", id: "Alasan refund wajib diisi" }) });
    const r = await doPosRefund(id, reason, getUserId(req)!, req);
    if (r.status !== 200) return res.status(r.status).json(r.body);
    await logAdmin(req, { targetType: "pos_order", targetId: String(id), action: "refund", entityType: "accounting", description: `Refunded ${r.order.orderNo} RP ${Number(r.order.total)}: ${reason}` });
    res.json(r.body);
  }));
  // POS-floor refund: only the main admin presses Refund (staff and managers cannot), while the bill's business day is still open.
  app.post("/api/reborn/pos/orders/:id/refund", requireAdmin(async (req, res) => {
    const id = Number(req.params.id); const reason = String(req.body?.reason || "").trim();
    if (!reason) return res.status(400).json({ message: tr(req, { en: "A refund reason is required", zh: "请填写退款原因", id: "Alasan refund wajib diisi" }) });
    const cid = await rebornCompanyId(req);
    const [order] = await db.select().from(posTickets).where(and(eq(posTickets.id, id), eq(posTickets.companyId, cid)));
    if (!order || order.status !== "paid") return res.status(400).json({ message: tr(req, { en: "Only a paid bill can be refunded", zh: "只有已付款的账单才能退款", id: "Hanya tagihan yang sudah dibayar yang bisa di-refund" }) });
    const day = wibDay(new Date(new Date(order.paidAt || order.createdAt || Date.now()).getTime() - VENUE_DAY_START_HOUR * 3600_000)); // its venue day (8am start)
    const [closed] = await db.select().from(ledgerEntries).where(and(eq(ledgerEntries.refType, "pos_closing"), eq(ledgerEntries.refId, day))).limit(1);
    if (closed) return res.status(400).json({ message: tr(req, { en: "That day is already closed — ask an admin to refund it from Accounting.", zh: "该营业日已结账——请让管理员在会计中退款。", id: "Hari itu sudah ditutup — minta admin melakukan refund dari Akuntansi." }) });
    const r = await doPosRefund(id, reason, getUserId(req)!, req);
    if (r.status !== 200) return res.status(r.status).json(r.body);
    await logAdmin(req, { targetType: "pos_order", targetId: String(id), action: "refund", entityType: "accounting", description: `POS refund ${r.order.orderNo} RP ${Number(r.order.total)}: ${reason}` });
    emitLiveUpdate("/api/reborn/pos/orders", { action: "REFUND", resource: String(id) });
    res.json(r.body);
  }));

  // Admin › Logs › "Undo refund" (main admin): the bill is paid again, as if the Refund button had not been pressed.
  // Bills whose refund also moved package credit, packages or a referral commission are refused: those cannot be put back safely.
  const COMMISSION_VOID_WINDOW_MS = 60_000;
  app.post("/api/reborn/admin/accounting/orders/:id/undo-refund", requireAdmin(async (req, res) => {
    const id = Number(req.params.id);
    const actorId = getUserId(req)!;
    const refuse = (en: string, zh: string, idText: string) => res.status(400).json({ message: tr(req, { en, zh, id: idText }) });
    const [order] = await db.select().from(posTickets).where(eq(posTickets.id, id));
    if (!order || order.status !== "refunded") return refuse("Only a refunded bill can be put back", "只有已退款的账单才能恢复", "Hanya tagihan yang sudah di-refund yang bisa dikembalikan");
    const items = await db.select().from(posTicketItems).where(eq(posTicketItems.orderId, id));
    const productIds = Array.from(new Set(items.map((item) => item.productId).filter((x): x is number => !!x)));
    const products = productIds.length ? await db.select().from(posProducts).where(inArray(posProducts.id, productIds)) : [];
    if (Number(order.packageCreditUsed || 0) > 0 || products.some((p) => p.packageKind)) return refuse("This bill used or sold a package, so its refund cannot be undone here.", "此账单使用或出售了套餐，退款不能在此撤销。", "Tagihan ini memakai atau menjual paket, jadi refund-nya tidak bisa dibatalkan di sini.");
    if (Number(order.referralAmount) > 0) return refuse("A referral commission was paid on this bill, so its refund cannot be undone here.", "此账单已发放推荐佣金，退款不能在此撤销。", "Komisi referral sudah dibayar untuk tagihan ini, jadi refund-nya tidak bisa dibatalkan di sini.");
    const day = wibDay(new Date(new Date(order.paidAt || order.createdAt || Date.now()).getTime() - VENUE_DAY_START_HOUR * 3600_000));
    const [closed] = await db.select().from(ledgerEntries).where(and(eq(ledgerEntries.refType, "pos_closing"), eq(ledgerEntries.refId, day))).limit(1);
    if (closed) return refuse("That day is already closed, so the refund cannot be undone.", "该营业日已结账，退款不能撤销。", "Hari itu sudah ditutup, jadi refund tidak bisa dibatalkan.");
    const paidAmount = Number(order.total);
    const creditsPaid = order.paymentMethod === "credits" ? paidAmount : order.paymentMethod === "split" ? readSplit(order.paymentSplit).filter((part) => part.method === "credits").reduce((sum, part) => sum + part.amount, 0) : 0;
    if (creditsPaid > 0 && order.memberId) {
      const [member] = await db.select({ credits: users.credits }).from(users).where(eq(users.id, order.memberId));
      if (Number(member?.credits || 0) < creditsPaid) return refuse("The member no longer has enough RP credits to take back.", "会员的 RP 余额已不足，无法收回。", "Saldo RP member sudah tidak cukup untuk diambil kembali.");
    }
    const note = `Undo refund ${order.orderNo}`;
    for (const item of items.filter((x) => !GONE_ITEM.includes(x.status) && x.productId)) await moveStock(item.productId!, -item.qty, "refund_undo", note, actorId);
    if (order.memberId && order.pointsEarned > 0) await db.update(users).set({ loyaltyPoints: sql`${users.loyaltyPoints} + ${order.pointsEarned}`, lifetimePoints: sql`${users.lifetimePoints} + ${order.pointsEarned}`, updatedAt: new Date() }).where(eq(users.id, order.memberId));
    if (creditsPaid > 0 && order.memberId) {
      await db.update(users).set({ credits: sql`${users.credits} - ${creditsPaid}`, updatedAt: new Date() }).where(eq(users.id, order.memberId));
      await db.insert(memberWalletTransactions).values({ userId: order.memberId, type: "pos_refund_undo", rpAmount: String(-creditsPaid), kgoldAmount: 0, description: note, referenceType: "pos_order", referenceId: String(id) });
    }
    await db.delete(ledgerEntries).where(and(inArray(ledgerEntries.refType, ["pos_refund", "pos_commission_reversal"]), eq(ledgerEntries.refId, String(id))));
    if (order.refundedAt) {
      const refundedAt = new Date(order.refundedAt).getTime();
      await db.update(staffItemCommissions).set({ voidedAt: null }).where(and(eq(staffItemCommissions.ticketId, id), isNotNull(staffItemCommissions.voidedAt), sql`${staffItemCommissions.voidedAt} BETWEEN ${new Date(refundedAt - COMMISSION_VOID_WINDOW_MS)} AND ${new Date(refundedAt + COMMISSION_VOID_WINDOW_MS)}`));
    }
    const [updated] = await db.update(posTickets).set({ status: "paid", refundReason: null, refundedBy: null, refundedAt: null }).where(eq(posTickets.id, id)).returning();
    await logAdmin(req, { targetType: "pos_order", targetId: String(id), action: "undo_refund", entityType: "accounting", description: `Undid the refund of ${order.orderNo} RP ${Number(order.total)}` });
    await restoreSpend(id);
    await restoreItemClaims(id);
    emitLiveUpdate("/api/reborn/pos/orders", { action: "REFUND_UNDONE", resource: String(id) });
    res.json({ message: tr(req, { en: "{no} is paid again", zh: "{no} 已恢复为已付款", id: "{no} kembali berstatus dibayar" }, { no: order.orderNo }), order: updated });
  }));

  app.post("/api/reborn/admin/accounting/orders/:id/edit", requireAdmin(async (req, res) => {
    const id=Number(req.params.id); const reason=String(req.body?.reason||"").trim();
    if (!reason) return res.status(400).json({message:tr(req, { en: "A dispute/edit reason is required", zh: "请填写争议/修改原因", id: "Alasan sengketa/perubahan wajib diisi" })});
    const [order]=await db.select().from(posTickets).where(eq(posTickets.id,id));
    if (!order || order.status!=="paid") return res.status(400).json({message:tr(req, { en: "Only a paid bill can be edited", zh: "只有已付款的账单才能修改", id: "Hanya tagihan yang sudah dibayar yang bisa diubah" })});
    const current=await db.select().from(posTicketItems).where(eq(posTicketItems.orderId,id));
    const requested=Array.isArray(req.body?.items)?req.body.items:[];
    for (const change of requested) {
      const old=current.find((x)=>x.id===Number(change.id)); if(!old || old.status==="rejected") continue;
      const qty=Math.max(1,Math.floor(Number(change.qty)||1)); const price=Math.max(0,Number(change.price)||0); const delta=qty-old.qty;
      if(delta>0 && old.productId){ const [p]=await db.select().from(posProducts).where(eq(posProducts.id,old.productId)); if(!p || p.stock<delta) return res.status(400).json({message:tr(req, { en: "Not enough {item} stock for that edit", zh: "{item} 库存不足，无法这样修改", id: "Stok {item} tidak cukup untuk perubahan itu" }, { item: old.name })}); }
      if(delta!==0 && old.productId){ await db.update(posProducts).set({stock:sql`${posProducts.stock}-${delta}`}).where(and(eq(posProducts.id,old.productId), isNull(posProducts.packageKind))); await db.insert(stockMovements).values({productId:old.productId,delta:-delta,reason:"bill_edit",note:`${order.orderNo}: ${reason}`,userId:getUserId(req)!}); }
      await db.update(posTicketItems).set({qty,price:String(price),lineTotal:String(qty*price)}).where(eq(posTicketItems.id,old.id));
    }
    const freshItems=await db.select().from(posTicketItems).where(eq(posTicketItems.orderId,id));
    const subtotal=freshItems.filter((x)=>x.status!=="rejected").reduce((s,x)=>s+Number(x.lineTotal),0);
    const discount=Math.min(subtotal,Math.max(0,Number(req.body?.discount ?? order.discount)||0));
    const serviceFee=Math.max(0,Number(req.body?.serviceFee ?? order.serviceFee)||0); const tax=Math.max(0,Number(req.body?.tax ?? order.tax)||0); const total=subtotal-discount+serviceFee+tax;
    const method=req.body?.paymentMethod==="card"?"card":req.body?.paymentMethod==="cash"?"cash":order.paymentMethod;
    const ref=String(req.body?.paymentReference ?? order.paymentReference ?? "").trim(); 
    const cash=method==="cash"?Number(req.body?.cashReceived ?? order.cashReceived ?? total):null; if(method==="cash"&&cash!<total)return res.status(400).json({message:tr(req, { en: "Cash received cannot be below the edited total", zh: "收到的现金不能少于修改后的总额", id: "Uang tunai yang diterima tidak boleh kurang dari total yang diubah" })});
    // The sales person credited with the bill (his monthly sales and target in Payroll follow it): empty = nobody.
    let salesStaffId=order.salesStaffId;
    let salesStaffName=order.salesStaffName; // the name written on the receipt and in POS Sales follows the person
    if(req.body?.salesStaffId!==undefined){
      const asked=String(req.body.salesStaffId||"").trim();
      if(asked&&asked!==order.salesStaffId){const person=await storage.getUser(asked);if(!person||(person.role!=="staff"&&person.role!=="admin"))return res.status(400).json({message:tr(req, { en: "Pick a staff member", zh: "请选择员工", id: "Pilih staf" })});salesStaffName=[person.firstName,person.lastName].filter(Boolean).join(" ")||person.username||person.email||asked;}
      if(!asked)salesStaffName=null;
      salesStaffId=asked||null;
    }
    const salesChanged=salesStaffId!==order.salesStaffId;
    const commissionChange=req.body?.commission===undefined?null:await changeBillCommission(req,order,req.body,subtotal-discount,`bill edit: ${reason}`);
    const diff=total-Number(order.total); if(diff!==0)await db.insert(ledgerEntries).values({kind:diff>0?"income":"expense",category:"bill_adjustment",amount:String(Math.abs(diff)),note:`Bill edit ${order.orderNo}: ${reason}`,refType:"pos_adjustment",refId:String(id),userId:order.memberId||null});
    const [updated]=await db.update(posTickets).set({subtotal:String(subtotal),discount:String(discount),serviceFee:String(serviceFee),tax:String(tax),total:String(total),paymentMethod:method,paymentReference:ref||null,cashReceived:cash===null?null:String(cash),changeGiven:cash===null?null:String(cash-total),adjustmentReason:reason,salesStaffId,salesStaffName}).where(eq(posTickets.id,id)).returning();
    await logAdmin(req,{targetType:"pos_order",targetId:String(id),action:"edit_paid_bill",entityType:"accounting",description:`Edited ${order.orderNo}: ${reason}; RP ${Number(order.total)} → ${total}${commissionChange&&commissionChange.oldAmount!==commissionChange.newAmount?`; commission RP ${commissionChange.oldAmount} → ${commissionChange.newAmount}`:""}${salesChanged?`; sales person ${order.salesStaffId||"none"} → ${salesStaffId||"none"}`:""}`});
    res.json({message:tr(req, { en: "Bill updated with an audit record", zh: "账单已更新并留有审计记录", id: "Tagihan diperbarui dengan catatan audit" }),order:{...updated,items:freshItems}});
  }));

  // App design (shared/appSkins.ts): the company's main admin picks it here in the app; the
  // BridgeX console's White label sets the same value (bridge_companies.theme.skin).
  app.get("/api/reborn/admin/app-skin", requireAdmin(async(_req,res)=>{const [c]=await db.select({theme:bridgeCompanies.theme}).from(bridgeCompanies).where(eq(bridgeCompanies.slug,homeCompanySlug())).limit(1);const th=(c?.theme as any)||{};res.json({skin:th.skin||DEFAULT_APP_SKIN,palette:th.palette||"",colours:cleanAppColours(th.colours),font:isAppFont(th.font)?th.font:""});}));
  app.post("/api/reborn/admin/app-skin", requireAdmin(async(req,res)=>{
    const skin=String(req.body?.skin||"");
    if(!isAppSkin(skin))return res.status(400).json({message:tr(req,{en:"Unknown app design",zh:"未知的应用设计",id:"Desain aplikasi tidak dikenal"})});
    const [c]=await db.select({id:bridgeCompanies.id,theme:bridgeCompanies.theme}).from(bridgeCompanies).where(eq(bridgeCompanies.slug,homeCompanySlug())).limit(1);
    if(!c)return res.status(404).json({message:tr(req,{en:"Company not found",zh:"找不到该公司",id:"Perusahaan tidak ditemukan"})});
    const before=(c.theme as any)?.skin||DEFAULT_APP_SKIN;
    // The colour is chosen apart from the design; none = the design's own colour.
    // "custom" = the admin's own four colours (theme.colours); the lettering is optional too ("" = the design's own).
    const palette=isPaletteChoice(req.body?.palette)?req.body.palette:"";
    const colours=palette===CUSTOM_PALETTE?(cleanAppColours(req.body?.colours)||DEFAULT_CUSTOM_COLOURS):null;
    const font=isAppFont(req.body?.font)?req.body.font:"";
    const old:any=(c.theme as any)||{};
    const theme:any={...old,skin};
    if(palette)theme.palette=palette;else delete theme.palette;
    if(colours)theme.colours=colours;else delete theme.colours;
    if(font)theme.font=font;else delete theme.font;
    await db.update(bridgeCompanies).set({theme,updatedAt:new Date()}).where(eq(bridgeCompanies.id,c.id));
    await logAdmin(req,{targetType:"settings",targetId:"appSkin",action:"change_app_design",entityType:"settings",oldValues:{skin:before,palette:old.palette||"",colours:old.colours||null,font:old.font||""},newValues:{skin,palette,colours,font},description:`App design ${before} → ${skin}${palette?` · colour ${palette}`:""}${font?` · font ${font}`:""}`});
    res.json({message:tr(req,{en:"App design saved — members see it the next time they open the app",zh:"应用设计已保存——会员下次打开应用时可见",id:"Desain aplikasi disimpan — member melihatnya saat membuka aplikasi lagi"}),skin,palette,colours,font});
  }));
  // The platform's Meta app (one for every company): only Reborn's own admin sets it here.
  const ownerOnly=(req:Request,res:Response)=>{if(homeCompanySlug()===DEFAULT_COMPANY_SLUG)return true;res.status(403).json({message:tr(req,{en:"Only the platform owner can change this",zh:"只有平台所有者可以更改",id:"Hanya pemilik platform yang dapat mengubah ini"})});return false;};
  app.get("/api/reborn/admin/meta-app", requireAdmin(async(req,res)=>{if(!ownerOnly(req,res))return;res.json(metaAppStatus());}));
  app.post("/api/reborn/admin/meta-app", requireAdmin(async(req,res)=>{
    if(!ownerOnly(req,res))return;
    const appId=String(req.body?.appId||"").trim(),appSecret=String(req.body?.appSecret||"").trim();
    if(appId&&!/^\d{8,20}$/.test(appId))return res.status(400).json({message:tr(req,{en:"The App ID is the number from Meta › Settings › Basic",zh:"App ID 是 Meta › 设置 › 基本 中的数字",id:"App ID adalah angka dari Meta › Settings › Basic"})});
    if(appSecret&&!/^[0-9a-f]{32}$/i.test(appSecret))return res.status(400).json({message:tr(req,{en:"The App Secret is the 32-character code from Meta › Settings › Basic",zh:"App Secret 是 Meta › 设置 › 基本 中的32位代码",id:"App Secret adalah kode 32 karakter dari Meta › Settings › Basic"})});
    await saveMetaApp(appId,appSecret);
    await logAdmin(req,{targetType:"settings",targetId:"metaApp",action:"change_meta_app",entityType:"settings",description:"Meta app credentials changed"});
    res.json(metaAppStatus());
  }));
  // The company's own logo and tab/app icon: uploaded pictures, changed here by its admin.
  app.get("/api/reborn/admin/brand", requireAdmin(async(_req,res)=>{const [c]=await db.select({logoUrl:bridgeCompanies.logoUrl,appIconUrl:bridgeCompanies.appIconUrl}).from(bridgeCompanies).where(eq(bridgeCompanies.slug,homeCompanySlug())).limit(1);res.json({logoUrl:c?.logoUrl||"",appIconUrl:c?.appIconUrl||""});}));
  app.post("/api/reborn/admin/brand", requireAdmin(async(req,res)=>{
    const bad=tr(req,{en:"Upload a picture (not a link)",zh:"请上传图片（不是链接）",id:"Unggah gambar (bukan tautan)"});
    const patch:any={};
    for(const key of ["logoUrl","appIconUrl"]){const v=req.body?.[key];if(v===undefined)continue;if(v!==""&&!isBrandImage(v))return res.status(400).json({message:bad});patch[key]=v||null;}
    const [c]=await db.select({id:bridgeCompanies.id}).from(bridgeCompanies).where(eq(bridgeCompanies.slug,homeCompanySlug())).limit(1);
    if(!c)return res.status(404).json({message:tr(req,{en:"Company not found",zh:"找不到该公司",id:"Perusahaan tidak ditemukan"})});
    await db.update(bridgeCompanies).set({...patch,updatedAt:new Date()}).where(eq(bridgeCompanies.id,c.id));
    await logAdmin(req,{targetType:"settings",targetId:"brand",action:"change_company_brand",entityType:"settings",description:"Company logo / app icon changed"});
    res.json({message:tr(req,{en:"Logo and icon saved",zh:"标志和图标已保存",id:"Logo dan ikon disimpan"})});
  }));
  // Statutory contributions (CPF / BPJS / EPF…): the company's country rates, editable by the admin.
  const payrollRules=async()=>{const [row]=await db.select().from(appSettings).where(eq(appSettings.key,"payrollRules"));let saved:any=null;try{saved=row?.value?JSON.parse(row.value):null}catch{}return saved?cleanPayrollRules(saved,companyCountry()):defaultPayrollRules(companyCountry());};
  // A charge the admin decides not to take from the pay.
  app.post("/api/reborn/admin/staff-charges/:id/waive", requireAdmin(async (req, res) => {
    const id = Number(req.params.id);
    const [row] = await db.update(staffCharges).set({ settledAt: new Date(), settledNote: "Waived" }).where(and(eq(staffCharges.id, id), isNull(staffCharges.settledAt))).returning();
    if (!row) return res.status(404).json({ message: tr(req, { en: "Charge not found", zh: "找不到该扣款", id: "Tagihan tidak ditemukan" }) });
    await logAdmin(req, { targetType: "staff_charge", targetId: id, action: "waive", entityType: "payroll", description: `Waived charge ${row.name} ×${row.qty} (${row.amount}) for ${row.userId}` });
    res.json({ ok: true });
  }));
  app.get("/api/reborn/admin/payroll/rules", requireAdmin(async(_req,res)=>{res.json({rules:await payrollRules(),country:companyCountry(),money:companyMoney(),defaults:defaultPayrollRules(companyCountry())});}));
  app.post("/api/reborn/admin/payroll/rules", requireAdmin(async(req,res)=>{
    const rules=req.body?.reset?defaultPayrollRules(companyCountry()):cleanPayrollRules(req.body?.rules,companyCountry());
    const value=JSON.stringify(rules);
    await db.insert(appSettings).values({key:"payrollRules",value,updatedAt:new Date()}).onConflictDoUpdate({target:appSettings.key,set:{value,updatedAt:new Date()}});
    await logAdmin(req,{targetType:"settings",targetId:"payrollRules",action:"update_payroll_rules",entityType:"accounting",description:`Statutory contribution rates (${rules.country}) changed`});
    res.json({message:tr(req,{en:"Contribution rates saved",zh:"缴费比例已保存",id:"Tarif iuran disimpan"}),rules});
  }));
  app.get("/api/reborn/admin/payroll", requireAdmin(async (req,res)=>{
    const {month,from,to,startDay:periodStartDay}=await payPeriodOf(String(req.query.month||""));
    const reborn=(await db.select().from(bridgeCompanies).where(eq(bridgeCompanies.slug,homeCompanySlug())).limit(1))[0]; if(!reborn)return res.json({month,staff:[],referrals:[]});
    const otRate=(await getSettings()).overtimeHourlyRate;
    const result=await db.execute(sql`SELECT m.user_id,COALESCE(NULLIF(trim(p.real_name),''),NULLIF(trim(concat(u.first_name,' ',u.last_name)),''),u.email) name,m.role,m.position_id,u.username nickname,COALESCE(p.no_commission,false) no_commission,COALESCE(p.status,'active') status,(SELECT bp.name FROM bridge_positions bp WHERE bp.id=m.position_id) position_name,p.employment_type,p.pay_type,COALESCE(p.base_salary,0) base_salary,COALESCE(p.hourly_rate,0) hourly_rate,COALESCE(p.commission_rate,0) commission_rate,COALESCE(p.sales_target,0) sales_target,EXISTS(SELECT 1 FROM payslips ps WHERE ps.company_id=m.company_id AND ps.user_id=m.user_id AND ps.month=${month}) has_payslip,p.birth_date,COALESCE(p.residency,'citizen') residency,COALESCE(p.statutory_on,true) statutory_on,COALESCE(p.deposit,0) deposit,p.deposit_note,p.bank_name,p.bank_account_number,p.bank_account_holder,p.bank_updated_at,COALESCE(p.staff_kind,'staff') staff_kind,p.shift_start,p.shift_end,COALESCE(p.needs_attendance,true) needs_attendance,COALESCE(a.hours,0) hours,COALESCE(a.ot_hours,0) ot_hours,COALESCE(s.sales,0) sales,COALESCE(s.tickets,0) tickets FROM bridge_company_members m JOIN users u ON u.id=m.user_id LEFT JOIN bridge_staff_profiles p ON p.company_id=m.company_id AND p.user_id=m.user_id LEFT JOIN (SELECT user_id,sum(greatest(extract(epoch from(check_out_at-check_in_at))-coalesce(break_seconds,0),0)/3600) hours,sum(coalesce(overtime_seconds,0)/3600.0) ot_hours FROM staff_attendance WHERE status IN ('approved','present') AND work_date>=${from} AND work_date<${to} AND check_out_at IS NOT NULL GROUP BY user_id)a ON a.user_id=m.user_id LEFT JOIN (SELECT sales_staff_id,sum(total::numeric) sales,count(*) tickets FROM pos_tickets WHERE status='paid' AND paid_at>=${new Date(from+"T00:00:00Z")} AND paid_at<${new Date(to+"T00:00:00Z")} GROUP BY sales_staff_id)s ON s.sales_staff_id=m.user_id WHERE m.company_id=${reborn.id} AND m.role IN ('owner','admin','manager','staff') AND u.role IN ('admin','staff') ${req.query.resigned==="1"?sql``:sql`AND COALESCE(p.status,'active')<>'resigned'`} ORDER BY name`);
    const rules=await payrollRules(); const money=companyMoney();
    const itemCommissionRows=((await db.execute(sql`SELECT user_id,sum(amount)::numeric total,count(*)::int n FROM staff_item_commissions WHERE voided_at IS NULL AND paid_ledger_id IS NULL AND created_at>=${new Date(from+"T00:00:00Z")} AND created_at<${new Date(to+"T00:00:00Z")} GROUP BY user_id`)) as any);
    const itemCommissionOf=new Map(((itemCommissionRows.rows||itemCommissionRows) as any[]).map((r:any)=>[r.user_id,{total:roundMoney(Number(r.total)),count:Number(r.n)}]));
    const tierOf=await dailyTierCommissions(from,to);
    // Item commission lines still open for this period (they can be removed here): waiting ones, and ones already paid in cash.
    const lineRows=((await db.execute(sql`SELECT id,user_id,name,qty,amount::numeric amount,ticket_id,paid_ledger_id FROM staff_item_commissions WHERE voided_at IS NULL AND (settled_at IS NULL OR paid_ledger_id IS NOT NULL) AND created_at>=${new Date(from+"T00:00:00Z")} AND created_at<${new Date(to+"T00:00:00Z")} ORDER BY created_at`)) as any);
    const linesOf=new Map<string,any[]>();for(const r of ((lineRows.rows||lineRows) as any[]))linesOf.set(r.user_id,[...(linesOf.get(r.user_id)||[]),{id:r.id,name:r.name,qty:r.qty,amount:roundMoney(Number(r.amount)),ticketId:r.ticket_id,paid:r.paid_ledger_id!=null}]);
    const staff=((result.rows||result) as any[]).map((x)=>{const tierCommission=tierOf.get(x.user_id)?.total||0;const itemCommission=itemCommissionOf.get(x.user_id)?.total||0;const itemCommissionCount=itemCommissionOf.get(x.user_id)?.count||0;const basic=roundMoney(x.pay_type==="hourly"?Number(x.hourly_rate)*Number(x.hours):Number(x.base_salary));const salesCommission=roundMoney(Number(x.sales)*Number(x.no_commission?0:x.commission_rate)/100+itemCommission+tierCommission);const overtimePay=roundMoney(Number(x.ot_hours)*otRate);const total=roundMoney(basic+salesCommission+overtimePay);return{...x,commission_rate:x.no_commission?0:x.commission_rate,commissionLines:linesOf.get(x.user_id)||[],itemCommission,itemCommissionCount,tierCommission,tierDays:tierOf.get(x.user_id)?.days||[],basic,salesCommission,overtimePay,otRate,total,contributions:computeContributions(rules,total,{birthDate:x.birth_date,residency:x.residency,statutoryOn:x.statutory_on},month,money.decimals),targetHit:Number(x.sales)>=Number(x.sales_target)&&Number(x.sales_target)>0};});
    // Leave, MC and absence of the month (shared/payrollLeave.ts): the unpaid days are taken off a salaried person's pay, and the deduction box starts filled in with it.
    const leaveRules=await readLeaveRules();
    const leaveRows=((await db.execute(sql`SELECT user_id,type,start_date,end_date,paid FROM leave_requests WHERE status='approved' AND start_date<${to} AND end_date>=${from} AND (company_id=${reborn.id} OR company_id IS NULL)`)) as any);
    const shiftRows=((await db.execute(sql`SELECT user_id,shift_date FROM worker_shifts WHERE shift_date>=${from} AND shift_date<${to} AND (company_id=${reborn.id} OR company_id IS NULL)`)) as any);
    const attendRows=((await db.execute(sql`SELECT DISTINCT user_id,work_date FROM staff_attendance WHERE work_date>=${from} AND work_date<${to} AND check_in_at IS NOT NULL AND (company_id=${reborn.id} OR company_id IS NULL)`)) as any);
    const todayText=new Date(Date.now()+7*3_600_000).toISOString().slice(0,10);
    for(const row of staff as any[]){
      const mine=(rows:any)=>(rows.rows||rows).filter((x:any)=>x.user_id===row.user_id);
      const summary=leaveSummary({month,range:{from,to},leaves:mine(leaveRows).map((x:any)=>({type:x.type,startDate:x.start_date,endDate:x.end_date,paid:x.paid})),noLeaveMonths:leaveRules.noLeaveMonths,scheduledDates:mine(shiftRows).map((x:any)=>x.shift_date),attendedDates:mine(attendRows).map((x:any)=>x.work_date),needsAttendance:row.needs_attendance!==false,today:todayText});
      const isSalaried=row.pay_type!=="hourly";
      const off=isSalaried?unpaidDeduction(Number(row.base_salary),leaveRules.payDays,summary.unpaidDays):0;
      row.leave={...summary,payDays:leaveRules.payDays,deduction:off};
      if(off>0){row.deduction=off;row.deduction_note=[summary.unpaidLeaveDays?`${summary.unpaidLeaveDays} unpaid leave / MC day(s)${summary.isNoLeaveMonth?" (no-leave month)":""}`:"",summary.absentDays?`${summary.absentDays} day(s) scheduled but not at work`:""].filter(Boolean).join(", ");}
    }
    const openCharges=await db.select().from(staffCharges).where(isNull(staffCharges.settledAt));
    for(const row of staff as any[]){const mine=openCharges.filter((x)=>x.userId===row.user_id);row.charges=mine.map((x)=>({id:x.id,name:x.name,qty:x.qty,amount:Number(x.amount),reason:x.reason,at:x.createdAt}));}
    const refs=await db.execute(sql`SELECT c.introducer_id,COALESCE(NULLIF(trim(concat(u.first_name,' ',u.last_name)),''),u.email) name,count(*) referrals,sum(c.transaction_amount::numeric) referred_sales,sum(c.commission_amount::numeric) commission FROM commission_history c JOIN users u ON u.id=c.introducer_id WHERE c.status='completed' AND c.created_at>=${new Date(from+"T00:00:00Z")} AND c.created_at<${new Date(to+"T00:00:00Z")} GROUP BY c.introducer_id,u.first_name,u.last_name,u.email ORDER BY commission DESC`);
    // The service fee bonus of the period: added to each person's gross pay.
    const bonus=await payrollBonus({month,from,to,companyId:reborn.id,staff:staff as any[],settings:await readBonusSettings(),payDays:leaveRules.payDays,timeZone:countryOf(companyCountry()).timezone,venueDayOf:VENUE_DAY_OF,round:roundMoney});
    // A commission the admin typed for this person and month replaces the worked-out one (the worked-out figure stays visible beside it).
    const commissionEdits=await readCommissionEdits();
    for(const row of staff as any[]){const edit=commissionEdits[`${row.user_id}|${month}`];if(!edit)continue;row.commissionEdit=edit;row.total=roundMoney(row.total-row.salesCommission+edit.amount);row.salesCommission=edit.amount;row.contributions=computeContributions(rules,row.total,{birthDate:row.birth_date,residency:row.residency,statutoryOn:row.statutory_on},month,money.decimals);}
    // The bonus is NOT part of the salary: it is paid on its own day (the 5th of the month after the period, `bonusDue`) with its own button, so it never enters `total` or the contributions.
    const openAdvances=await db.select().from(staffAdvances).where(and(isNull(staffAdvances.repaidAt),isNull(staffAdvances.voidedAt)));
    for(const row of staff as any[])row.advances=openAdvances.filter((x)=>x.userId===row.user_id).map((x)=>({id:x.id,amount:Number(x.amount),note:x.note||"",at:x.givenAt}));
    const bonusDue=bonusDueDate(month,periodStartDay);
    const bonusPaidRows=(((await db.execute(sql`SELECT user_id,amount,created_at FROM ledger_entries WHERE ref_type='payroll_bonus' AND ref_id LIKE ${`%:${month}`}`)) as any).rows||[]) as any[];
    const bonusPaidOf=new Map<string,any>(bonusPaidRows.map((r:any)=>[r.user_id,{amount:Number(r.amount),at:r.created_at}]));
    for(const row of staff as any[]){row.bonus=bonus.people.get(row.user_id)||null;row.bonusDue=bonusDue;row.bonusPaid=bonusPaidOf.get(row.user_id)||null;}
    res.json({month,from,to,startDay:periodStartDay,staff,referrals:refs.rows||refs,rules,money,country:companyCountry(),leaveRules,bonusPool:{revenue:bonus.revenue,losses:bonus.losses,pool:bonus.pool,qualified:bonus.qualified,share:bonus.share}});
  }));
  const readBonusSettings=async():Promise<BonusSettings>=>({excused:await readSetting<string[]>("bonusExcused",[]),members:await readSetting<Record<string,boolean>>("bonusMembers",{}),forfeited:await readSetting<string[]>("bonusForfeited",[])});
  // The admin's choices on the service fee bonus: excuse one MC / leave / late / absent day, put a person in or out, or take one month's bonus away.
  app.put("/api/reborn/admin/payroll/bonus",requireAdmin(async(req,res)=>{
    const b=req.body||{};const on=b.on===true;const userId=String(b.userId||"");
    const settings=await readBonusSettings();
    const toggled=(list:string[],key:string)=>on?Array.from(new Set([...list,key])):list.filter((x)=>x!==key);
    const key=String(b.key||"");
    if(b.change==="excuse"&&/^[^|]+\|(day|late|absent)\|\d{4}-\d{2}-\d{2}$/.test(key))await writeSetting("bonusExcused",toggled(settings.excused,key));
    else if(b.change==="member"&&userId)await writeSetting("bonusMembers",{...settings.members,[userId]:on});
    else if(b.change==="forfeit"&&userId&&/^\d{4}-\d{2}$/.test(String(b.month)))await writeSetting("bonusForfeited",toggled(settings.forfeited,`${userId}|${b.month}`));
    else return res.status(400).json({message:tr(req, { en: "Nothing to change", zh: "没有可更改的内容", id: "Tidak ada yang diubah" })});
    await logAdmin(req,{targetType:"payroll",targetId:userId||key,action:"service_bonus",entityType:"accounting",description:`Service fee bonus: ${b.change} ${on?"on":"off"} ${key||`${userId} ${b.month||""}`}`});
    res.json({ok:true});
  }));
  // Which months leave and MC are not paid, and how many days of pay a month has (one day of pay = the monthly salary over that).
  const readLeaveRules=async()=>{
    const noLeaveMonths=cleanNoLeaveMonths(await readSetting<unknown>("payrollNoLeaveMonths",[]));
    const days=Number(await readSetting<unknown>("payrollWorkDays",DEFAULT_PAY_DAYS));
    return {noLeaveMonths,payDays:Number.isFinite(days)&&days>=MIN_PAY_DAYS&&days<=MAX_PAY_DAYS?Math.floor(days):DEFAULT_PAY_DAYS};
  };
  app.put("/api/reborn/admin/payroll/leave-rules",requireAdmin(async(req,res)=>{
    const noLeaveMonths=cleanNoLeaveMonths(req.body?.noLeaveMonths);
    const payDays=Math.min(MAX_PAY_DAYS,Math.max(MIN_PAY_DAYS,Math.floor(Number(req.body?.payDays))||DEFAULT_PAY_DAYS));
    await writeSetting("payrollNoLeaveMonths",noLeaveMonths);await writeSetting("payrollWorkDays",payDays);
    await logAdmin(req,{targetType:"settings",targetId:"payrollLeave",action:"payroll_leave_rules",entityType:"accounting",description:`Leave / MC not paid in: ${noLeaveMonths.join(", ")||"no month"}; ${payDays} days of pay a month`});
    res.json({noLeaveMonths,payDays});
  }));
  // The staff member's own bank account for the salary (App › Profile › My employment); the admin sees and edits the same fields in Payroll.
  app.get("/api/reborn/my-bank", requireStaff(async (req, res) => {
    const reborn = (await db.select().from(bridgeCompanies).where(eq(bridgeCompanies.slug, homeCompanySlug())).limit(1))[0];
    const [p] = reborn ? await db.select().from(bridgeStaffProfiles).where(and(eq(bridgeStaffProfiles.companyId, reborn.id), eq(bridgeStaffProfiles.userId, getUserId(req)!))).limit(1) : [];
    res.json({ bankName: p?.bankName || "", accountNumber: p?.bankAccountNumber || "", accountHolder: p?.bankAccountHolder || "", updatedAt: p?.bankUpdatedAt || null });
  }));
  app.put("/api/reborn/my-bank", requireStaff(async (req, res) => {
    const reborn = (await db.select().from(bridgeCompanies).where(eq(bridgeCompanies.slug, homeCompanySlug())).limit(1))[0];
    if (!reborn) return res.status(404).json({ message: tr(req, { en: "Company not found", zh: "找不到该公司", id: "Perusahaan tidak ditemukan" }) });
    const check = cleanBankDetails(req.body || {});
    if (!check.ok) return res.status(400).json({ message: bankMessage(req, check.error) });
    const userId = getUserId(req)!;
    const columns = bankColumns(check);
    await db.insert(bridgeStaffProfiles).values({ companyId: reborn.id, userId, ...columns }).onConflictDoUpdate({ target: [bridgeStaffProfiles.companyId, bridgeStaffProfiles.userId], set: columns });
    res.json({ message: tr(req, { en: "Bank account saved.", zh: "银行账户已保存。", id: "Rekening bank disimpan." }) });
  }));
  app.post("/api/reborn/admin/payroll/profile", requireAdmin(async(req,res)=>{const b=req.body||{};const reborn=(await db.select().from(bridgeCompanies).where(eq(bridgeCompanies.slug,homeCompanySlug())).limit(1))[0];if(!reborn)return res.status(404).json({message:tr(req, { en: "Company not found", zh: "找不到该公司", id: "Perusahaan tidak ditemukan" })});const bank=b.bankAccountNumber===undefined&&b.bankName===undefined?null:cleanBankDetails({bankName:b.bankName,accountNumber:b.bankAccountNumber,accountHolder:b.bankAccountHolder});if(bank&&!bank.ok)return res.status(400).json({message:bankMessage(req,bank.error)});const values={...bankColumns(bank),companyId:reborn.id,userId:String(b.userId),payType:b.payType==="hourly"?"hourly":"salary",employmentType:b.employmentType||"full_time",baseSalary:String(Math.max(0,Number(b.baseSalary)||0)),hourlyRate:String(Math.max(0,Number(b.hourlyRate)||0)),commissionRate:String(Math.max(0,Number(b.commissionRate)||0)),salesTarget:String(Math.max(0,Number(b.salesTarget)||0)),birthDate:/^\d{4}-\d{2}-\d{2}$/.test(String(b.birthDate||""))?String(b.birthDate):null,residency:asResidency(b.residency),statutoryOn:b.statutoryOn!==false,deposit:String(Math.max(0,Number(b.deposit)||0)),depositNote:String(b.depositNote||"").trim().slice(0,300)||null,staffKind:b.staffKind==="guard"?"guard":"staff",shiftStart:isValidClock(b.shiftStart)?b.shiftStart:null,shiftEnd:isValidClock(b.shiftEnd)?b.shiftEnd:null,needsAttendance:b.staffKind==="guard"?b.needsAttendance===true:b.needsAttendance!==false,updatedAt:new Date()};const[row]=await db.insert(bridgeStaffProfiles).values(values).onConflictDoUpdate({target:[bridgeStaffProfiles.companyId,bridgeStaffProfiles.userId],set:values}).returning();const wantedPosition=Number(b.positionId);if(Number.isInteger(wantedPosition)&&wantedPosition>0){const[position]=await db.select().from(bridgePositions).where(and(eq(bridgePositions.companyId,reborn.id),eq(bridgePositions.id,wantedPosition))).limit(1);if(position){await db.update(bridgeCompanyMembers).set({positionId:position.id}).where(and(eq(bridgeCompanyMembers.companyId,reborn.id),eq(bridgeCompanyMembers.userId,String(b.userId))));await db.update(bridgeStaffProfiles).set({positionId:position.id}).where(and(eq(bridgeStaffProfiles.companyId,reborn.id),eq(bridgeStaffProfiles.userId,String(b.userId))));}}res.json(row);}));
  // Take commission lines away (entered by mistake, or a person who gets none): a waiting one is cancelled; one already paid in cash is also taken out of its accounting line.
  // A line that went through a payroll is changed in that payroll, not here.
  const removeCommissionLines = async (ids: number[]) => {
    const rows = ids.length ? await db.select().from(staffItemCommissions).where(and(inArray(staffItemCommissions.id, ids), isNull(staffItemCommissions.voidedAt))) : [];
    let removed = 0, refused = 0;
    await db.transaction(async (tx) => {
      for (const row of rows) {
        if (row.settledAt && !row.paidLedgerId) { refused += 1; continue; }
        if (row.paidLedgerId) {
          const [entry] = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.id, row.paidLedgerId));
          if (entry) {
            const left = roundMoney(Number(entry.amount) - Number(row.amount));
            if (left > 0) await tx.update(ledgerEntries).set({ amount: String(left) }).where(eq(ledgerEntries.id, entry.id));
            else await tx.delete(ledgerEntries).where(eq(ledgerEntries.id, entry.id));
          }
        }
        await tx.update(staffItemCommissions).set({ voidedAt: new Date() }).where(eq(staffItemCommissions.id, row.id));
        removed += 1;
      }
    });
    return { removed, refused };
  };
  app.post("/api/reborn/admin/payroll/commission/remove", requireAdmin(async (req, res) => {
    const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map((x: unknown) => Number(x)).filter((x: number) => Number.isInteger(x) && x > 0);
    if (ids.length === 0) return res.status(400).json({ message: tr(req, { en: "Pick a commission line", zh: "请选择佣金记录", id: "Pilih baris komisi" }) });
    const result = await removeCommissionLines(ids);
    if (result.removed === 0) return res.status(400).json({ message: tr(req, { en: "Nothing removed: it is already cancelled or went through a payroll", zh: "未移除：已取消或已计入工资", id: "Tidak ada yang dihapus: sudah dibatalkan atau sudah masuk gaji" }) });
    await logAdmin(req, { targetType: "item_commission", targetId: ids.join(","), action: "remove_from_payroll", entityType: "payroll", description: `Removed ${result.removed} commission line(s) from payroll (and from the accounts when they were paid in cash)` });
    res.json({ ...result, message: tr(req, { en: "Commission removed", zh: "佣金已移除", id: "Komisi dihapus" }) });
  }));
  // "No commission" for one person: sales %, item commission and daily tiers all stop, and the lines still open are removed (from the accounts too when paid in cash).
  app.post("/api/reborn/admin/payroll/no-commission", requireAdmin(async (req, res) => {
    const userId = String(req.body?.userId || "");
    const off = req.body?.off !== false;
    const reborn = (await db.select().from(bridgeCompanies).where(eq(bridgeCompanies.slug, homeCompanySlug())).limit(1))[0];
    if (!reborn || !userId) return res.status(400).json({ message: tr(req, { en: "Staff not found", zh: "找不到员工", id: "Staf tidak ditemukan" }) });
    const change = off ? { noCommission: true, commissionRate: "0" } : { noCommission: false };
    await db.insert(bridgeStaffProfiles).values({ companyId: reborn.id, userId, ...change }).onConflictDoUpdate({ target: [bridgeStaffProfiles.companyId, bridgeStaffProfiles.userId], set: { ...change, updatedAt: new Date() } });
    let removed = 0;
    if (off) {
      const open = await db.select({ id: staffItemCommissions.id }).from(staffItemCommissions).where(and(eq(staffItemCommissions.userId, userId), isNull(staffItemCommissions.voidedAt), sql`(${staffItemCommissions.settledAt} IS NULL OR ${staffItemCommissions.paidLedgerId} IS NOT NULL)`));
      removed = (await removeCommissionLines(open.map((row) => row.id))).removed;
    }
    await logAdmin(req, { targetUserId: userId, targetType: "staff", targetId: userId, action: off ? "no_commission_on" : "no_commission_off", entityType: "profile", description: off ? `Staff ${userId} set to no commission; ${removed} open commission line(s) removed` : `Staff ${userId} earns commission again` });
    res.json({ removed, message: tr(req, off ? { en: "Set to no commission", zh: "已设为无佣金", id: "Diatur tanpa komisi" } : { en: "Commission is on again", zh: "已恢复佣金", id: "Komisi aktif lagi" }) });
  }));
  // A staff member who resigned leaves the payroll, schedule and attendance lists; their pay history, payslips and accounts stay, and they can be brought back.
  app.post("/api/reborn/admin/payroll/resign", requireAdmin(async(req,res)=>{const b=req.body||{};const userId=String(b.userId||"");const resigned=b.resigned!==false;const reborn=(await db.select().from(bridgeCompanies).where(eq(bridgeCompanies.slug,homeCompanySlug())).limit(1))[0];
    if(!reborn||!userId)return res.status(400).json({message:tr(req, { en: "Staff not found", zh: "找不到员工", id: "Staf tidak ditemukan" })});
    const status=resigned?"resigned":"active";
    await db.insert(bridgeStaffProfiles).values({companyId:reborn.id,userId,status}).onConflictDoUpdate({target:[bridgeStaffProfiles.companyId,bridgeStaffProfiles.userId],set:{status,updatedAt:new Date()}});
    await logAdmin(req,{targetType:"staff",targetId:userId,action:resigned?"staff_resigned":"staff_back",entityType:"profile",description:resigned?`Staff ${userId} marked as resigned (left the payroll list)`:`Staff ${userId} brought back to the payroll list`});
    res.json({message:tr(req, resigned?{ en: "Removed from the payroll list", zh: "已从工资名单移除", id: "Dihapus dari daftar gaji" }:{ en: "Brought back to the payroll list", zh: "已恢复到工资名单", id: "Dikembalikan ke daftar gaji" })});
  }));
  // Early pay: money a staff member takes before payday. It is booked as a salary expense when it is given; at payday it is taken off the pay (the deduction) and the salary expense is that much smaller.
  app.post("/api/reborn/admin/payroll/advance", requireAdmin(async(req,res)=>{
    const b=req.body||{};const amount=roundMoney(Math.max(0,Number(b.amount)||0));const userId=String(b.userId||"");const note=String(b.note||"").trim().slice(0,200)||null;
    if(!amount||!userId)return res.status(400).json({message:tr(req, { en: "Staff and amount are required", zh: "请填写员工和金额", id: "Staf dan jumlah wajib diisi" })});
    const company=(await db.select().from(bridgeCompanies).where(eq(bridgeCompanies.slug,homeCompanySlug())).limit(1))[0];
    if(!company)return res.status(404).json({message:tr(req, { en: "Company not found", zh: "找不到该公司", id: "Perusahaan tidak ditemukan" })});
    const row=await db.transaction(async(tx:any)=>{
      const [advance]=await tx.insert(staffAdvances).values({companyId:company.id,userId,amount:String(amount),note,givenBy:getUserId(req)}).returning();
      await tx.insert(ledgerEntries).values({kind:"expense",category:"salary",amount:String(amount),note:`Early pay ${b.name||userId}${note?` · ${note}`:""} (taken off the next pay)`,refType:"staff_advance",refId:String(advance.id),userId});
      return advance;
    });
    await logAdmin(req,{targetType:"payroll",targetId:String(row.id),action:"give_advance",entityType:"accounting",description:`Early pay ${b.name||userId}: ${amount}${note?` (${note})`:""}`});
    void notifyUserI18n(userId,"advance_given",(lang)=>({title:pick(lang,{ en: "💵 Early pay recorded", zh: "💵 已记录预支工资", id: "💵 Gaji dimuka dicatat" }),body:`${formatMoneyIn(companyMoney(),amount)}${note?` · ${note}`:""}`})).catch(()=>{});
    res.json({message:tr(req, { en: "Early pay recorded: {amount}", zh: "已记录预支工资：{amount}", id: "Gaji dimuka dicatat: {amount}" },{amount:formatMoneyIn(companyMoney(),amount)}),advance:row});
  }));
  // Cancel an early pay entered by mistake (only while it is not taken off a pay yet): the salary expense is put back as income.
  app.post("/api/reborn/admin/payroll/advance/:id/void", requireAdmin(async(req,res)=>{
    const id=Number(req.params.id);
    const result=await db.transaction(async(tx:any)=>{
      const [row]=await tx.update(staffAdvances).set({voidedAt:new Date(),voidedBy:getUserId(req)}).where(and(eq(staffAdvances.id,id),isNull(staffAdvances.repaidAt),isNull(staffAdvances.voidedAt))).returning();
      if(!row)return null;
      await tx.insert(ledgerEntries).values({kind:"income",category:"expense_reversal",amount:row.amount,note:`Early pay cancelled (${row.note||row.userId})`,refType:"staff_advance_void",refId:String(row.id),userId:row.userId});
      return row;
    });
    if(!result)return res.status(404).json({message:tr(req, { en: "Early pay not found, or it is already taken off a pay", zh: "找不到该预支，或已从工资中扣除", id: "Gaji dimuka tidak ditemukan, atau sudah dipotong dari gaji" })});
    await logAdmin(req,{targetType:"payroll",targetId:String(id),action:"void_advance",entityType:"accounting",description:`Early pay cancelled: ${result.amount} for ${result.userId}`});
    res.json({ok:true});
  }));
  // A staff member's own early pay (what they took, and whether it was taken off a pay).
  app.get("/api/reborn/my-advances", requireStaff(async(req,res)=>{
    const rows=await db.select().from(staffAdvances).where(and(eq(staffAdvances.userId,getUserId(req)!),isNull(staffAdvances.voidedAt))).orderBy(desc(staffAdvances.givenAt)).limit(60);
    res.json(rows.map((x)=>({id:x.id,amount:Number(x.amount),note:x.note||"",at:x.givenAt,repaidAt:x.repaidAt,repaidMonth:x.repaidMonth})));
  }));
  // ── Commission of one person and pay period: the admin can type the amount, and see the invoices behind the worked-out figure ──
  const COMMISSION_EDITS_KEY = "payrollCommissionEdit";
  const readCommissionEdits = () => readSetting<Record<string, { amount: number; note: string }>>(COMMISSION_EDITS_KEY, {});
  app.put("/api/reborn/admin/payroll/commission-edit", requireAdmin(async(req,res)=>{
    const b=req.body||{};const userId=String(b.userId||"");const month=String(b.month||"");
    const isReset=b.amount===null||b.amount===undefined||b.amount==="";const amount=roundMoney(Number(b.amount));
    if(!userId||!/^\d{4}-\d{2}$/.test(month)||(!isReset&&!(amount>=0)))return res.status(400).json({message:tr(req, { en: "Staff, month and amount are required", zh: "请填写员工、月份和金额", id: "Staf, bulan, dan jumlah wajib diisi" })});
    const edits={...(await readCommissionEdits())};const key=`${userId}|${month}`;const before=edits[key]?.amount;
    if(isReset)delete edits[key];else edits[key]={amount,note:String(b.note||"").trim().slice(0,200)};
    await writeSetting(COMMISSION_EDITS_KEY,edits);
    await logAdmin(req,{targetType:"payroll",targetId:`${userId}:${month}`,action:"edit_commission",entityType:"accounting",description:`Commission ${month} of ${b.name||userId}: ${before??"worked out"} → ${isReset?"worked out":amount}${b.note?` (${String(b.note).slice(0,200)})`:""}`});
    res.json({ok:true});
  }));
  app.get("/api/reborn/admin/payroll/commission-bills", requireAdmin(async(req,res)=>{
    const userId=String(req.query.userId||"");const {from,to}=await payPeriodOf(String(req.query.month||""));
    const cid=await rebornCompanyId(req);
    const inPeriod=sql`${VENUE_DAY_OF(sql`t.paid_at`)} >= ${from}::date AND ${VENUE_DAY_OF(sql`t.paid_at`)} < ${to}::date`;
    const rowsOfQuery=(r:any)=>(r.rows||r) as any[];
    // Bills credited to the person ("Commission to"): `counted` = the bill after discount, without service fee, tax and no-commission items.
    const own=rowsOfQuery(await db.execute(sql`SELECT t.id, t.table_number, t.total, t.paid_at,
        CASE WHEN COALESCE(l.valid,0)>0 THEN (COALESCE(t.subtotal::numeric,0)-COALESCE(t.discount::numeric,0))*COALESCE(l.eligible,0)/l.valid ELSE 0 END AS counted
      FROM pos_tickets t LEFT JOIN LATERAL (SELECT sum(i.line_total::numeric) AS valid, sum(i.line_total::numeric) FILTER (WHERE COALESCE(p.sales_commission_ok,true)) AS eligible
        FROM pos_ticket_items i LEFT JOIN pos_products p ON p.id=i.product_id WHERE i.order_id=t.id AND i.status NOT IN ('rejected','lost','cancelled')) l ON true
      WHERE t.status='paid' AND t.sales_staff_id=${userId} AND ${inPeriod} ORDER BY t.paid_at`));
    // Commission on items, and as the 2nd person (PR) who accompanied the client (item 0 = the whole bill).
    const lines=rowsOfQuery(await db.execute(sql`SELECT c.ticket_id AS id, c.item_id, c.name, c.qty, c.amount, t.table_number, t.total, t.paid_at FROM staff_item_commissions c JOIN pos_tickets t ON t.id=c.ticket_id
      WHERE c.user_id=${userId} AND c.voided_at IS NULL AND c.created_at>=${new Date(from+"T00:00:00Z")} AND c.created_at<${new Date(to+"T00:00:00Z")} ORDER BY t.paid_at`));
    const ids=Array.from(new Set([...own,...lines].map((r)=>Number(r.id))));
    const numbers=ids.length?await receiptNumbers(cid,ids):new Map<number,{seq:number;day:string}>();
    const bill=(r:any)=>({ticketId:Number(r.id),receiptSeq:numbers.get(Number(r.id))?.seq??null,day:numbers.get(Number(r.id))?.day??null,table:r.table_number||"",total:roundMoney(Number(r.total))});
    res.set("Cache-Control","no-store").json({from,to,sales:own.map((r)=>({...bill(r),counted:roundMoney(Number(r.counted)||0)})),lines:lines.map((r)=>({...bill(r),isPr:Number(r.item_id)===0,name:r.name,qty:r.qty,amount:roundMoney(Number(r.amount))}))});
  }));
  // A salary recorded for the wrong month: take that record back, so the right month can be recorded. The removed lines are written into Admin › Logs first.
  app.post("/api/reborn/admin/payroll/undo", requireAdmin(async(req,res)=>{
    const b=req.body||{};const userId=String(b.userId||"");const month=String(b.month||"");
    if(!userId||!/^\d{4}-\d{2}$/.test(month))return res.status(400).json({message:tr(req, { en: "Staff and month are required", zh: "请填写员工和月份", id: "Staf dan bulan wajib diisi" })});
    const refId=`${userId}:${month}`;
    const company=(await db.select().from(bridgeCompanies).where(eq(bridgeCompanies.slug,homeCompanySlug())).limit(1))[0];
    const mine=and(inArray(ledgerEntries.refType,["payroll","payroll_employer"]),eq(ledgerEntries.refId,refId));
    const lines=await db.select().from(ledgerEntries).where(mine);
    if(!lines.length)return res.status(404).json({message:tr(req, { en: "No salary is recorded for this month", zh: "该月份没有工资记录", id: "Belum ada gaji tercatat untuk bulan ini" })});
    const {from,to}=await payPeriodOf(month);
    await logAdmin(req,{targetUserId:userId,targetType:"payroll",targetId:refId,action:"undo_payroll",entityType:"accounting",oldValues:lines,description:`Payroll ${b.name||userId} ${month} taken back: ${lines.map((l)=>`${l.category} ${l.amount}`).join(", ")}`});
    await db.transaction(async(tx:any)=>{
      await tx.delete(ledgerEntries).where(mine);
      if(company)await tx.execute(sql`DELETE FROM payslips WHERE company_id=${company.id} AND user_id=${userId} AND month=${month}`);
      // What that payment had marked as done is open again.
      await tx.execute(sql`UPDATE staff_item_commissions SET settled_at=NULL WHERE user_id=${userId} AND voided_at IS NULL AND paid_ledger_id IS NULL AND settled_at IS NOT NULL AND created_at>=${new Date(from+"T00:00:00Z")} AND created_at<${new Date(to+"T00:00:00Z")}`);
      await tx.update(staffCharges).set({settledAt:null,settledNote:null}).where(and(eq(staffCharges.userId,userId),eq(staffCharges.settledNote,`Taken from the pay of ${month}`)));
      await tx.update(staffAdvances).set({repaidAt:null,repaidMonth:null}).where(and(eq(staffAdvances.userId,userId),eq(staffAdvances.repaidMonth,month)));
    });
    res.json({message:tr(req, { en: "Payment record removed. You can record the right month now.", zh: "已撤销付款记录。现在可以记录正确的月份。", id: "Catatan pembayaran dihapus. Sekarang catat bulan yang benar." })});
  }));
  // Pay the service fee bonus of a period (on the 5th of the month after it): its own expense, never mixed with the salary. One per person per period.
  app.post("/api/reborn/admin/payroll/bonus/pay", requireAdmin(async(req,res)=>{
    const b=req.body||{};const amount=roundMoney(Math.max(0,Number(b.amount)||0));const month=String(b.month||"");const userId=String(b.userId||"");
    if(!amount||!/^\d{4}-\d{2}$/.test(month)||!userId)return res.status(400).json({message:tr(req, { en: "Staff, month and amount are required", zh: "请填写员工、月份和金额", id: "Staf, bulan, dan jumlah wajib diisi" })});
    const refId=`${userId}:${month}`;
    const existing=await db.select().from(ledgerEntries).where(and(eq(ledgerEntries.refType,"payroll_bonus"),eq(ledgerEntries.refId,refId))).limit(1);
    if(existing.length)return res.status(409).json({message:tr(req, { en: "This bonus has already been recorded as paid", zh: "该奖金已记录为已付", id: "Bonus ini sudah dicatat dibayar" })});
    const [row]=await db.insert(ledgerEntries).values({kind:"expense",category:"salary",amount:String(amount),note:`Service fee bonus ${b.name||userId} · ${month} (paid separately from the salary)`,refType:"payroll_bonus",refId,userId}).returning();
    await logAdmin(req,{targetType:"payroll",targetId:refId,action:"pay_bonus",entityType:"accounting",description:`Service fee bonus ${b.name||userId} ${month}: ${amount}`});
    void notifyUserI18n(userId,"bonus_paid",(lang)=>({title:pick(lang,{ en: "🎁 Your bonus is paid", zh: "🎁 奖金已发放", id: "🎁 Bonusmu sudah dibayar" }),body:formatMoneyIn(companyMoney(),amount)})).catch(()=>{});
    res.json({message:tr(req, { en: "Bonus recorded as paid: {amount}", zh: "奖金已记录为已付：{amount}", id: "Bonus dicatat dibayar: {amount}" },{amount:formatMoneyIn(companyMoney(),amount)}),row});
  }));
  // Record a month's pay: the gross salary as an expense, plus the employer's statutory
  // contributions (CPF / BPJS…) as their own expense. The employee's share is part of the
  // gross: it is withheld from the staff member and paid to the fund with the employer's.
  app.post("/api/reborn/admin/payroll/pay", requireAdmin(async(req,res)=>{
    const b=req.body||{};const amount=roundMoney(Math.max(0,Number(b.amount)||0));const month=String(b.month||"");const userId=String(b.userId||"");
    if(!amount||!/^\d{4}-\d{2}$/.test(month)||!userId)return res.status(400).json({message:tr(req, { en: "Staff, month and amount are required", zh: "请填写员工、月份和金额", id: "Staf, bulan, dan jumlah wajib diisi" })});
    const existing=await db.select().from(ledgerEntries).where(and(eq(ledgerEntries.refType,"payroll"),eq(ledgerEntries.refId,`${userId}:${month}`))).limit(1);
    if(existing.length)return res.status(409).json({message:tr(req, { en: "This staff payroll has already been recorded for the month", zh: "该员工本月的工资已记录", id: "Gaji staf ini sudah dicatat untuk bulan tersebut" })});
    const company=(await db.select().from(bridgeCompanies).where(eq(bridgeCompanies.slug,homeCompanySlug())).limit(1))[0];
    const [profile]=company?await db.select().from(bridgeStaffProfiles).where(and(eq(bridgeStaffProfiles.companyId,company.id),eq(bridgeStaffProfiles.userId,userId))).limit(1):[];
    const c=computeContributions(await payrollRules(),amount,{birthDate:profile?.birthDate,residency:profile?.residency,statutoryOn:profile?.statutoryOn},month,companyMoney().decimals);
    const parts=c.lines.map((l)=>`${(l.label||l.code).toUpperCase()} ee ${l.ee} / er ${l.er}`).join(", ");
    // A deduction (late, penalty…) is taken from the pay: the staff member receives less and the salary expense is that much smaller.
    const deduction=Math.min(roundMoney(Math.max(0,Number(b.deduction)||0)),Math.max(0,c.net));const deductionNote=String(b.deductionNote||"").trim().slice(0,300);const netPay=roundMoney(c.net-deduction);
    const [row]=await db.insert(ledgerEntries).values({kind:"expense",category:"salary",amount:String(roundMoney(amount-deduction)),note:`Payroll ${b.name||userId} · ${month} · gross ${amount}, staff contributions ${c.employee}${deduction>0?`, deduction ${deduction}${deductionNote?` (${deductionNote})`:""}`:""}, net pay ${netPay}${parts?` (${parts})`:""}`,refType:"payroll",refId:`${userId}:${month}`,userId}).returning();
    if(c.employer>0)await db.insert(ledgerEntries).values({kind:"expense",category:"statutory_contribution",amount:String(c.employer),note:`Employer contributions ${b.name||userId} · ${month}${parts?` (${parts})`:""}`,refType:"payroll_employer",refId:`${userId}:${month}`,userId});
    const {from:settleFrom,to:settleTo}=await payPeriodOf(month);
    const chargeIds=(Array.isArray(b.chargeIds)?b.chargeIds:[]).map((x:unknown)=>Number(x)).filter((x:number)=>Number.isInteger(x)&&x>0);
    await db.execute(sql`UPDATE staff_item_commissions SET settled_at=now() WHERE user_id=${userId} AND voided_at IS NULL AND settled_at IS NULL AND created_at>=${new Date(settleFrom+"T00:00:00Z")} AND created_at<${new Date(settleTo+"T00:00:00Z")}`);
    // Early pay taken off this pay: only the advances the deduction really covers (after the charges ticked above) are marked paid back.
    const advanceIds=(Array.isArray(b.advanceIds)?b.advanceIds:[]).map((x:unknown)=>Number(x)).filter((x:number)=>Number.isInteger(x)&&x>0);
    if(advanceIds.length){
      const chargeTotal=chargeIds.length?(await db.select().from(staffCharges).where(and(inArray(staffCharges.id,chargeIds),eq(staffCharges.userId,userId)))).reduce((n,x)=>n+Number(x.amount),0):0;
      const mine=await db.select().from(staffAdvances).where(and(inArray(staffAdvances.id,advanceIds),eq(staffAdvances.userId,userId),isNull(staffAdvances.repaidAt),isNull(staffAdvances.voidedAt)));
      const covered=coveredAdvances(mine.map((x)=>({id:x.id,amount:Number(x.amount)})),deduction-chargeTotal);
      if(covered.length)await db.update(staffAdvances).set({repaidAt:new Date(),repaidMonth:month}).where(inArray(staffAdvances.id,covered));
    }
    if(chargeIds.length)await db.update(staffCharges).set({settledAt:new Date(),settledNote:`Taken from the pay of ${month}`}).where(and(inArray(staffCharges.id,chargeIds),eq(staffCharges.userId,userId),isNull(staffCharges.settledAt)));
    await logAdmin(req,{targetType:"payroll",targetId:`${userId}:${month}`,action:"record_payroll",entityType:"accounting",description:`Payroll ${b.name||userId} ${month}: gross ${amount}, deduction ${deduction}${deductionNote?` (${deductionNote})`:""}, net ${netPay}, employer ${c.employer}`});
    // The payslip: what was earned (the parts must add up to the gross, else it is all "basic"), what the staff member paid, and the net pay.
    try{
      const part=(v:unknown)=>roundMoney(Math.max(0,Number(v)||0));const basic=part(b.basic),commission=part(b.commission),overtime=part(b.overtime),serviceShare=part(b.bonus);const adds=Math.abs(basic+commission+overtime+serviceShare-amount)<=1;const salesPart=part(b.salesPart),itemPart=part(b.itemPart),tierPart=part(b.tierPart);const partsAdd=adds&&commission>0&&Math.abs(salesPart+itemPart+tierPart-commission)<=1;const positionRows=((await db.execute(sql`SELECT bp.name FROM bridge_positions bp JOIN bridge_company_members m ON m.position_id=bp.id WHERE m.company_id=${company!.id} AND m.user_id=${userId}`)) as any);const positionName=((positionRows.rows||positionRows) as any[])[0]?.name||undefined;
      const staff=await storage.getUser(userId);const money=companyMoney();
      const payslip:PayslipData={company:(await getSettings()).clubName||"Reborn Wave",staffName:String(b.name||[staff?.firstName,staff?.lastName].filter(Boolean).join(" ")||userId),month,paidAt:new Date().toISOString(),currency:{symbol:money.symbol,decimals:money.decimals},
        basic:adds?basic:amount,commission:adds?commission:0,commissionParts:partsAdd?{sales:salesPart,items:itemPart,tiers:tierPart}:undefined,position:positionName,nickname:staff?.username||undefined,overtime:adds?overtime:0,serviceBonus:adds?serviceShare:0,gross:amount,contributions:c.lines.filter((l)=>l.ee>0).map((l)=>({label:(l.label||l.code).toUpperCase(),amount:l.ee})),deduction,deductionNote,net:netPay};
      await savePayslip(payslipDeps,company!.id,userId,payslip,staff?.email||null);
    }catch(error){console.error("[payslip]",error);}
    res.json({message:tr(req, { en: "Payroll recorded: net pay {net}, staff contributions {ee}, company contributions {er}", zh: "工资已记录：实发 {net}，员工缴费 {ee}，公司缴费 {er}", id: "Gaji dicatat: gaji bersih {net}, iuran staf {ee}, iuran perusahaan {er}" },{net:formatMoneyIn(companyMoney(),netPay),ee:formatMoneyIn(companyMoney(),c.employee),er:formatMoneyIn(companyMoney(),c.employer)}),row,contributions:c});
  }));

  // White-label feature flags — read the club's enabled modules from the
  // BridgeX company config so the app/admin only show ticked functions.
  app.get("/api/reborn/modules", async (req, res) => {
    try {
      // Tenant-aware: resolve the business for this request (header/domain, default Reborn).
      const company = await rebornCompany(req);
      const rows: any = company ? await db.execute(sql`SELECT module_key, enabled FROM bridge_company_modules WHERE company_id=${company.id}`) : { rows: [] };
      const list = rows.rows || rows;
      const modules: Record<string, boolean> = {};
      for (const r of list) modules[r.module_key] = r.enabled !== false;
      res.json({ modules });
    } catch { res.json({ modules: {} }); }
  });

  // ── Web Push (mobile pop-up notifications) ───────────────────────────
  app.get("/api/reborn/push/public-key", (_req, res) => {
    res.json({ key: getVapidPublicKey(), enabled: pushEnabled() });
  });
  app.post("/api/reborn/push/subscribe", requireAuth, async (req, res) => {
    try {
      await savePushSubscription(getUserId(req)!, req.body?.subscription, req.headers["user-agent"] as string);
      res.json({ ok: true });
    } catch (e: any) { res.status(400).json({ message: tr(req, { en: "Could not subscribe", zh: "无法开启推送通知", id: "Tidak dapat mengaktifkan notifikasi push" }) }); }
  });
  app.post("/api/reborn/push/unsubscribe", requireAuth, async (req, res) => {
    await removePushSubscription(String(req.body?.endpoint || ""));
    res.json({ ok: true });
  });
  // Let the member send themselves a test push to confirm it works.
  app.post("/api/reborn/push/test", requireAuth, async (req, res) => {
    const n = await sendPushToUser(getUserId(req)!, { title: "🔔 Reborn Wave", body: tr(req, { en: "Push notifications are on — you're all set!", zh: "推送通知已开启——一切就绪！", id: "Notifikasi push aktif — semuanya siap!" }), url: "/reborn", tag: "test" });
    res.json({ sent: n });
  });

  // ── Attendance QR — main admin posts this at the workplace; staff scan to clock in ──
  // The clock-in QR is shown by managers, the main admin and security guards (Payroll › Kind of staff = Security guard), so a guard can put it up for staff to scan. Only the main admin can change the code.
  const requireAttendanceQr = (handler: (req: Request, res: Response) => Promise<any>) => requireStaff(async (req, res) => {
    const userId = getUserId(req)!;
    const role = await adminRole(userId);
    const [profile] = await db.select({ kind: bridgeStaffProfiles.staffKind }).from(bridgeStaffProfiles).where(and(eq(bridgeStaffProfiles.companyId, await rebornCompanyId(req)), eq(bridgeStaffProfiles.userId, userId))).limit(1);
    if (role !== "admin" && role !== "manager" && profile?.kind !== "guard") return res.status(403).json({ message: tr(req, { en: "Only security, managers and the main admin can show the clock-in QR", zh: "只有保安、经理和主管理员可以显示打卡二维码", id: "Hanya keamanan, manajer, dan admin utama yang dapat menampilkan QR absen" }) });
    return handler(req, res);
  });
  app.get("/api/reborn/admin/attendance/code", requireAttendanceQr(async (req, res) => {
    const code = await currentAttendCode();
    res.json({ code, url: `${req.protocol}://${req.get("host")}/attend?c=${code}` });
  }));
  app.post("/api/reborn/admin/attendance/rotate", requireAdmin(async (_req, res) => {
    const code = await rotateAttendCode();
    res.json({ code });
  }));
  app.get("/api/reborn/admin/attendance/qr", requireAttendanceQr(async (req, res) => {
    const code = await currentAttendCode();
    const svg = await QRCode.toString(`${req.protocol}://${req.get("host")}/attend?c=${code}`, { type: "svg", width: 720, margin: 2, color: { dark: "#120b20", light: "#ffffff" } });
    res.type("image/svg+xml").send(svg);
  }));

  // ── HR: attendance, schedule, leave ──────────────────────────────────
  // Worker self-service (any staff/admin account)
  // Scan to check in, scan to check out, for every staff account: both need the workplace QR (the code in Admin › QR codes). A shift can run past midnight, so the open
  // check-in is the latest one still open (not today's row) and a check-in left open for 20 hours is a forgotten one, not a shift in progress.
  const OPEN_SHIFT_MAX_MS = 20 * 3_600_000;
  type AttendOutcome = { status: number; body: any };
  const attendanceCodeOk = async (code: unknown) => { const given = String(code || "").trim(); return !!given && given === (await currentAttendCode()); };
  const openAttendanceOf = async (uid: string) => {
    const [row] = await db.select().from(staffAttendance).where(and(eq(staffAttendance.userId, uid), isNull(staffAttendance.checkOutAt))).orderBy(desc(staffAttendance.id)).limit(1);
    return row && Date.now() - new Date(row.checkInAt ?? 0).getTime() < OPEN_SHIFT_MAX_MS ? row : null;
  };
  const checkInStaff = async (req: Request, uid: string, code: unknown): Promise<AttendOutcome> => {
    if (!(await attendanceCodeOk(code))) return { status: 400, body: { message: tr(req, { en: "Scan the workplace QR code to check in.", zh: "请扫描工作场所的二维码签到。", id: "Pindai QR tempat kerja untuk absen masuk." }) } };
    if (await openAttendanceOf(uid)) return { status: 400, body: { message: tr(req, { en: "You are already checked in.", zh: "你已经签到了。", id: "Kamu sudah absen masuk." }) } };
    const workDate = todayStr();
    const [shift] = await db.select().from(workerShifts).where(and(eq(workerShifts.userId, uid), eq(workerShifts.shiftDate, workDate))).limit(1);
    const lateMinutes = lateMinutesAt(shift ? { date: workDate, startTime: shift.startTime || "", endTime: shift.endTime || "" } : undefined, new Date(), countryOf(companyCountry()).timezone);
    const [row] = await db.insert(staffAttendance).values({ userId: uid, companyId: await rebornCompanyId(req), workDate, status: "present", decisionNote: "QR check-in", lateMinutes }).returning();
    const staff = await storage.getUser(uid);
    await notifyStaffI18n("attendance", (lang) => ({ title: pick(lang, { en: "Staff checked in", zh: "员工已签到", id: "Staf absen masuk" }), body: pick(lang, { en: "{name} checked in", zh: "{name} 已签到", id: "{name} sudah absen masuk" }, { name: staff?.firstName || staff?.username || pick(lang, { en: "Staff", zh: "员工", id: "Staf" }) }) }), { path: "/reborn-admin", attendanceId: row.id });
    return { status: 200, body: row };
  };
  const checkOutStaff = async (req: Request, uid: string, code: unknown): Promise<AttendOutcome> => {
    if (!(await attendanceCodeOk(code))) return { status: 400, body: { message: tr(req, { en: "Scan the workplace QR code to check out.", zh: "请扫描工作场所的二维码签退。", id: "Pindai QR tempat kerja untuk absen pulang." }) } };
    const row = await openAttendanceOf(uid);
    if (!row) return { status: 400, body: { message: tr(req, { en: "No open check-in to close.", zh: "没有可结束的签到记录。", id: "Tidak ada absen masuk yang bisa ditutup." }) } };
    const now = new Date();
    // Close an in-progress break into the accumulator.
    let breakSeconds = row.breakSeconds || 0;
    if (row.onBreak && row.breakStartedAt) breakSeconds += Math.floor((now.getTime() - new Date(row.breakStartedAt).getTime()) / 1000);
    // Overtime = time worked past the scheduled shift end (if any); a shift that ends before it starts (18:00 to 02:00) ends on the next day.
    let overtimeSeconds = 0;
    const shift = (await db.select().from(workerShifts).where(and(eq(workerShifts.userId, uid), eq(workerShifts.shiftDate, row.workDate))).limit(1))[0];
    if (shift?.endTime) {
      const [eh, em] = shift.endTime.split(":").map(Number);
      const end = new Date(row.workDate + "T00:00:00"); end.setHours(eh || 0, em || 0, 0, 0);
      if (shift.startTime && shift.endTime <= shift.startTime) end.setDate(end.getDate() + 1);
      if (now.getTime() > end.getTime()) overtimeSeconds = Math.floor((now.getTime() - end.getTime()) / 1000);
    }
    const [upd] = await db.update(staffAttendance).set({ checkOutAt: now, onBreak: false, breakStartedAt: null, breakSeconds, overtimeSeconds }).where(eq(staffAttendance.id, row.id)).returning();
    const staff = await storage.getUser(uid);
    await notifyStaffI18n("attendance", (lang) => ({ title: pick(lang, { en: "Staff checked out", zh: "员工已签退", id: "Staf absen pulang" }), body: pick(lang, { en: "{name} checked out", zh: "{name} 已签退", id: "{name} sudah absen pulang" }, { name: staff?.firstName || staff?.username || pick(lang, { en: "Staff", zh: "员工", id: "Staf" }) }) }), { path: "/reborn-admin", attendanceId: row.id });
    return { status: 200, body: upd };
  };
  // A late check-in is never refused; the staff member is asked why right after, and it is saved on the record (they cannot change another person's).
  app.post("/api/reborn/staff/attendance/:id/late-reason", requireStaff(async (req, res) => {
    const reason = cleanLateReason(req.body?.reason);
    if (!reason) return res.status(400).json({ message: tr(req, { en: "Please write why you were late.", zh: "请写下迟到的原因。", id: "Tulis kenapa kamu terlambat." }) });
    const uid = getUserId(req)!;
    const [row] = await db.update(staffAttendance).set({ lateReason: reason, lateReasonAt: new Date() }).where(and(eq(staffAttendance.id, Number(req.params.id)), eq(staffAttendance.userId, uid), sql`${staffAttendance.lateMinutes} > 0`)).returning();
    if (!row) return res.status(404).json({ message: tr(req, { en: "No late check-in found", zh: "找不到迟到的签到记录", id: "Absen terlambat tidak ditemukan" }) });
    const staff = await storage.getUser(uid);
    await notifyStaffI18n("attendance", (lang) => ({ title: pick(lang, { en: "Late check-in", zh: "迟到签到", id: "Absen terlambat" }), body: pick(lang, { en: "{name} was {m} min late: {why}", zh: "{name} 迟到 {m} 分钟：{why}", id: "{name} terlambat {m} menit: {why}" }, { name: staff?.firstName || staff?.username || pick(lang, { en: "Staff", zh: "员工", id: "Staf" }), m: row.lateMinutes, why: reason }) }), { path: "/reborn-admin", attendanceId: row.id });
    res.json({ ok: true, record: row });
  }));
  app.post("/api/reborn/staff/check-in", requireStaff(async (req, res) => {
    const outcome = await checkInStaff(req, getUserId(req)!, req.body?.code);
    res.status(outcome.status).json(outcome.body);
  }));
  app.post("/api/reborn/staff/check-out", requireStaff(async (req, res) => {
    const outcome = await checkOutStaff(req, getUserId(req)!, req.body?.code);
    res.status(outcome.status).json(outcome.body);
  }));
  // The one workplace QR serves both: scanned with a phone camera (/attend?c=CODE) it checks out when a check-in is open and checks in otherwise; the scanner in the app sends
  // `intent` ("in" | "out") so a wrong tap is refused instead of doing the opposite.
  app.post("/api/reborn/staff/attend-scan", requireStaff(async (req, res) => {
    const uid = getUserId(req)!;
    const intent = req.body?.intent === "in" || req.body?.intent === "out" ? String(req.body.intent) : "";
    const action = intent || ((await openAttendanceOf(uid)) ? "out" : "in");
    const outcome = action === "out" ? await checkOutStaff(req, uid, req.body?.code) : await checkInStaff(req, uid, req.body?.code);
    res.status(outcome.status).json(outcome.status === 200 ? { action, record: outcome.body } : outcome.body);
  }));
  // Break in / out — accumulates break time; a member can't check out while on break.
  app.post("/api/reborn/staff/break", requireStaff(async (req, res) => {
    const uid = getUserId(req)!;
    const row = await openAttendanceOf(uid);
    if (!row) return res.status(400).json({ message: tr(req, { en: "Check in first.", zh: "请先签到。", id: "Absen masuk dulu." }) });
    const start = req.body?.start !== false;
    if (start) {
      if (row.onBreak) return res.status(400).json({ message: tr(req, { en: "Already on break.", zh: "你已在休息中。", id: "Sudah sedang istirahat." }) });
      const [upd] = await db.update(staffAttendance).set({ onBreak: true, breakStartedAt: new Date() }).where(eq(staffAttendance.id, row.id)).returning();
      return res.json(upd);
    }
    if (!row.onBreak) return res.status(400).json({ message: tr(req, { en: "You're not on a break.", zh: "你目前没有在休息。", id: "Kamu sedang tidak istirahat." }) });
    const add = row.breakStartedAt ? Math.floor((Date.now() - new Date(row.breakStartedAt).getTime()) / 1000) : 0;
    const [upd] = await db.update(staffAttendance).set({ onBreak: false, breakStartedAt: null, breakSeconds: sql`${staffAttendance.breakSeconds} + ${add}` }).where(eq(staffAttendance.id, row.id)).returning();
    res.json(upd);
  }));
  app.get("/api/reborn/staff/my-attendance", requireStaff(async (req, res) => {
    const uid = getUserId(req)!;
    res.json(await db.select().from(staffAttendance).where(eq(staffAttendance.userId, uid)).orderBy(desc(staffAttendance.id)).limit(60));
  }));
  app.get("/api/reborn/staff/my-shifts", requireStaff(async (req, res) => {
    const uid = getUserId(req)!;
    res.json(await db.select().from(workerShifts).where(eq(workerShifts.userId, uid)).orderBy(desc(workerShifts.shiftDate)).limit(120));
  }));
  app.post("/api/reborn/staff/leave", requireStaff(async (req, res) => {
    const b = req.body || {};
    if (!b.startDate || !b.endDate || !String(b.reason || "").trim()) return res.status(400).json({ message: tr(req, { en: "Dates and a reason are required.", zh: "请填写日期和原因。", id: "Tanggal dan alasan wajib diisi." }) });
    const [row] = await db.insert(leaveRequests).values({
      userId: getUserId(req)!, companyId: await rebornCompanyId(req), type: b.type === "mc" ? "mc" : "leave",
      startDate: b.startDate, endDate: b.endDate, reason: String(b.reason).trim(), attachmentUrl: b.attachmentUrl || null,
    }).returning();
    const staff = await storage.getUser(row.userId);
    await notifyStaffI18n("leave_request", (lang) => ({ title: row.type === "mc" ? pick(lang, { en: "New medical leave", zh: "新的病假申请", id: "Cuti sakit baru" }) : pick(lang, { en: "New leave request", zh: "新的请假申请", id: "Pengajuan cuti baru" }), body: pick(lang, { en: "{name} · {from} to {to}", zh: "{name} · {from} 至 {to}", id: "{name} · {from} sampai {to}" }, { name: staff?.firstName || staff?.username || pick(lang, { en: "Staff", zh: "员工", id: "Staf" }), from: row.startDate, to: row.endDate }) }), { path: "/reborn-admin", leaveId: row.id });
    res.json(row);
  }));
  app.get("/api/reborn/staff/my-leave", requireStaff(async (req, res) => {
    const uid = getUserId(req)!;
    res.json(await db.select().from(leaveRequests).where(eq(leaveRequests.userId, uid)).orderBy(desc(leaveRequests.id)).limit(60));
  }));

  // Which admin-panel view this account gets (admin / manager / staff).
  app.get("/api/reborn/my-role", requireAuth, async (req, res) => {
    const userId = getUserId(req);
    res.json({ role: (await isSecurityAccount(userId)) ? "security" : await adminRole(userId), viewOnly: !!userId && (await isPartnerAdmin(userId)) });
  });
  // Month-to-date paid sales per salesperson vs their target (WIB month).
  async function salesTargets(cid: number, month: string, onlyUser?: string) {
    const { from, to } = await payPeriodOf(month);
    const today = (await ensureVenueSession()).day;
    const result = await db.execute(sql`SELECT m.user_id, COALESCE(NULLIF(trim(concat(u.first_name,' ',u.last_name)),''),u.username,u.email) name, m.role,
        COALESCE(p.sales_target,0)::numeric target, COALESCE(s.sales,0) sales, COALESCE(s.tickets,0) tickets, COALESCE(s.today,0) today
      FROM bridge_company_members m JOIN users u ON u.id=m.user_id
      LEFT JOIN bridge_staff_profiles p ON p.company_id=m.company_id AND p.user_id=m.user_id
      LEFT JOIN (SELECT sales_staff_id, sum(total::numeric) sales, count(*) tickets,
          sum(total::numeric) FILTER (WHERE ${VENUE_DAY_OF(sql`paid_at`)} = ${today}::date) today
        FROM pos_tickets WHERE status='paid' AND ${VENUE_DAY_OF(sql`paid_at`)} >= ${from}::date AND ${VENUE_DAY_OF(sql`paid_at`)} < ${to}::date GROUP BY sales_staff_id) s ON s.sales_staff_id=m.user_id
      WHERE m.company_id=${cid} AND m.role IN ('owner','admin','manager','staff') ${onlyUser ? sql`AND m.user_id=${onlyUser}` : sql``}
      ORDER BY COALESCE(s.sales,0) DESC, name`);
    return (((result as any).rows || result) as any[])
      .map((r) => ({ userId: r.user_id, name: r.name, role: r.role, target: Number(r.target) || 0, sales: Number(r.sales) || 0, tickets: Number(r.tickets) || 0, today: Number(r.today) || 0 }))
      .map((r) => ({ ...r, percent: r.target > 0 ? Math.round((r.sales / r.target) * 100) : null }));
  }
  // Manager › Daily sales: today's (or a chosen day's) total + every salesperson's target.
  app.get("/api/reborn/manager/daily-sales", requireManager(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.day || "")) ? String(req.query.day) : (await ensureVenueSession()).day;
    const report = await buildDailyClosingReport(day);
    const [closed] = await db.select({ id: ledgerEntries.id, at: ledgerEntries.createdAt }).from(ledgerEntries).where(and(eq(ledgerEntries.refType, "pos_closing"), eq(ledgerEntries.refId, day))).limit(1);
    const month = labelOfDay(day, (await getSettings()).payrollStartDay);
    const targets = await salesTargets(cid, month);
    const { from, to } = await payPeriodOf(month);
    const tierOf = await dailyTierCommissions(from, to);
    const shown = targets.filter((r) => r.target > 0 || r.sales > 0).map((r) => ({ ...r, tierCommission: tierOf.get(r.userId)?.total ?? 0 }));
    res.json({ day, currentDay: (await ensureVenueSession()).day, closed: !!closed, report, month, period: { from, to }, monthTotal: targets.reduce((n, r) => n + r.sales, 0), commissionTotal: roundMoney(shown.reduce((n, r) => n + r.tierCommission, 0)), targets: shown });
  }));
  const MY_TARGET_BILLS_MAX = 300;
  // One person's month: target, sales, the bills behind the sales and the commission earned (a % of sales from Payroll + the item commissions).
  const targetDetailOf = async (cid: number, userId: string) => {
    const { month, from, to, startDay } = await payPeriodOf();
    const [me] = await salesTargets(cid, month, userId);
    const bills = await db.select({ id: posTickets.id, orderNo: posTickets.orderNo, tableNumber: posTickets.tableNumber, memberName: posTickets.memberName, total: posTickets.total, paidAt: posTickets.paidAt })
      .from(posTickets).where(and(eq(posTickets.companyId, cid), eq(posTickets.salesStaffId, userId), eq(posTickets.status, "paid"), sql`${VENUE_DAY_OF(sql`paid_at`)} >= ${from}::date`, sql`${VENUE_DAY_OF(sql`paid_at`)} < ${to}::date`))
      .orderBy(desc(posTickets.paidAt)).limit(MY_TARGET_BILLS_MAX);
    const [profile] = await db.select({ rate: bridgeStaffProfiles.commissionRate }).from(bridgeStaffProfiles).where(and(eq(bridgeStaffProfiles.companyId, cid), eq(bridgeStaffProfiles.userId, userId)));
    const itemRows = await db.select({ amount: staffItemCommissions.amount, settledAt: staffItemCommissions.settledAt, itemId: staffItemCommissions.itemId }).from(staffItemCommissions)
      .where(and(eq(staffItemCommissions.userId, userId), isNull(staffItemCommissions.voidedAt), gte(staffItemCommissions.createdAt, new Date(`${from}T00:00:00Z`)), sql`${staffItemCommissions.createdAt} < ${new Date(`${to}T00:00:00Z`)}`));
    const sales = me?.sales || 0;
    const ratePercent = Number(profile?.rate) || 0;
    const salesCommission = roundMoney(sales * ratePercent / 100);
    const itemCommission = roundMoney(itemRows.reduce((sum, row) => sum + Number(row.amount), 0));
    const bringerCommission = roundMoney(itemRows.filter((row) => row.itemId === BILL_ITEM_ID).reduce((sum, row) => sum + Number(row.amount), 0));
    const itemCommissionPaid = roundMoney(itemRows.filter((row) => row.settledAt).reduce((sum, row) => sum + Number(row.amount), 0));
    const tier = (await dailyTierCommissions(from, to, userId)).get(userId);
    const tierCommission = roundMoney(tier?.total || 0);
    const tierSetup = await dailyCommissionSetup();
    const today = (await ensureVenueSession()).day;
    const todaySales = tier?.days.find((entry) => entry.day === today)?.sales ?? 0;
    const daily = tierSetup.enabled && today >= tierSetup.startDay ? { day: today, sales: todaySales, ...dayCommission(todaySales, tierSetup.tiers), next: nextTierAfter(todaySales, tierSetup.tiers) } : null;
    return { month, period: { from, to, startDay }, ...(me || { target: 0, sales: 0, tickets: 0, today: 0, percent: null }), bills, daily, commission: { ratePercent, salesCommission, tierCommission, tierDays: tier?.days.length ?? 0, itemCommission, bringerCommission, itemCommissionPaid, total: roundMoney(salesCommission + tierCommission + itemCommission) } };
  };
  // Staff › My target: this month's sales credited to me vs my target, the bills behind them and my commission.
  // My own service fee bonus of this pay period so far, with what has been taken off (only ever shown to the person themselves).
  const myBonusOf = async (cid: number, userId: string) => {
    const { month, from, to } = await payPeriodOf();
    const result = await db.execute(sql`SELECT m.user_id, m.role, COALESCE(p.status,'active') status, p.pay_type, COALESCE(p.base_salary,0) base_salary, COALESCE(p.hourly_rate,0) hourly_rate, COALESCE(p.needs_attendance,true) needs_attendance
      FROM bridge_company_members m JOIN users u ON u.id=m.user_id LEFT JOIN bridge_staff_profiles p ON p.company_id=m.company_id AND p.user_id=m.user_id
      WHERE m.company_id=${cid} AND m.role IN ('owner','admin','manager','staff') AND u.role IN ('admin','staff')`);
    const bonus = await payrollBonus({ month, from, to, companyId: cid, staff: ((result as any).rows || result) as any[], settings: await readBonusSettings(), payDays: (await readLeaveRules()).payDays, timeZone: countryOf(companyCountry()).timezone, venueDayOf: VENUE_DAY_OF, round: roundMoney });
    const mine = bonus.people.get(userId);
    return mine?.isMember ? mine : null;
  };
  app.get("/api/reborn/staff/my-target", requireStaff(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const userId = getUserId(req)!;
    res.json({ ...(await targetDetailOf(cid, userId)), bonus: await myBonusOf(cid, userId) });
  }));
  // Manager / admin: the same page for one salesperson (Daily sales › tap a name).
  app.get("/api/reborn/manager/staff-target/:userId", requireManager(async (req, res) => {
    res.json(await targetDetailOf(await rebornCompanyId(req), String(req.params.userId)));
  }));

  // Admin/manager (full admin)
  const nameOf = (u: any) => u ? (`${u.firstName || ""} ${u.lastName || ""}`.trim() || u.username || u.email || u.id) : "Unknown";
  // The real names the admin typed for staff whose account uses another name (shown in contacts, schedule, payroll, contracts, payslips).
  const realNamesOf = async (cid: number, ids: string[]): Promise<Map<string, string>> => {
    if (!ids.length) return new Map();
    const rows = await db.select({ userId: bridgeStaffProfiles.userId, realName: bridgeStaffProfiles.realName }).from(bridgeStaffProfiles).where(and(eq(bridgeStaffProfiles.companyId, cid), inArray(bridgeStaffProfiles.userId, ids)));
    return new Map(rows.filter((r) => r.realName?.trim()).map((r) => [r.userId, r.realName!.trim()] as [string, string]));
  };
  const MAX_REAL_NAME = 120;
  app.get("/api/reborn/admin/staff-real-names", requireAdmin(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const rows = await db.select({ userId: bridgeStaffProfiles.userId, realName: bridgeStaffProfiles.realName }).from(bridgeStaffProfiles).where(eq(bridgeStaffProfiles.companyId, cid));
    res.json(Object.fromEntries(rows.filter((r) => r.realName?.trim()).map((r) => [r.userId, r.realName])));
  }));
  app.put("/api/reborn/admin/staff-real-name/:userId", requireAdmin(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const userId = String(req.params.userId);
    const name = String(req.body?.name || "").trim().slice(0, MAX_REAL_NAME) || null;
    await db.insert(bridgeStaffProfiles).values({ companyId: cid, userId, realName: name }).onConflictDoUpdate({ target: [bridgeStaffProfiles.companyId, bridgeStaffProfiles.userId], set: { realName: name, updatedAt: new Date() } });
    await logAdmin(req, { targetUserId: userId, targetType: "user", action: "real_name", entityType: "profile", description: name ? `Real name set to "${name}"` : "Real name cleared" });
    res.json({ name, message: tr(req, { en: "Real name saved", zh: "真实姓名已保存", id: "Nama asli tersimpan" }) });
  }));
  app.get("/api/reborn/admin/staff-list", requireManager(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const result = await db.execute(sql`SELECT m.user_id AS id, m.role, COALESCE(NULLIF(trim(sp.real_name),''),NULLIF(trim(concat(u.first_name,' ',u.last_name)),''),u.username,u.email,u.id) name FROM bridge_company_members m JOIN users u ON u.id=m.user_id LEFT JOIN bridge_staff_profiles sp ON sp.company_id=m.company_id AND sp.user_id=m.user_id WHERE m.company_id=${cid} AND m.role IN ('owner','admin','manager','staff') AND u.role IN ('admin','staff') AND COALESCE(sp.status,'active')<>'resigned' ORDER BY name`);
    res.json((result.rows || result as any[]).map((x: any) => ({ id: x.id, name: x.name, role: x.role })));
  }));
  // Duties of each job (position), written once by the admin and filled into every contract of that job.
  const JOB_SCOPES_KEY = "jobScopes";
  const MAX_JOB_SCOPE_TEXT = 2000;
  const readJobScopes = async (): Promise<Record<string, string>> => {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, JOB_SCOPES_KEY));
    try { const parsed = JSON.parse(row?.value || "{}"); return parsed && typeof parsed === "object" ? parsed : {}; } catch { return {}; }
  };
  app.get("/api/reborn/admin/job-scopes", requireAdmin(async (_req, res) => { res.json(await readJobScopes()); }));
  app.put("/api/reborn/admin/job-scopes/:positionId", requireAdmin(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const positionId = Number(req.params.positionId);
    const [position] = await db.select().from(bridgePositions).where(and(eq(bridgePositions.companyId, cid), eq(bridgePositions.id, positionId))).limit(1);
    if (!position) return res.status(404).json({ message: tr(req, { en: "Job not found", zh: "找不到该职位", id: "Jabatan tidak ditemukan" }) });
    const scopes = await readJobScopes();
    const text = String(req.body?.text || "").trim().slice(0, MAX_JOB_SCOPE_TEXT);
    if (text) scopes[String(positionId)] = text; else delete scopes[String(positionId)];
    await db.insert(appSettings).values({ key: JOB_SCOPES_KEY, value: JSON.stringify(scopes), updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value: JSON.stringify(scopes), updatedAt: new Date() } });
    await logAdmin(req, { targetType: "position", targetId: String(positionId), action: "job_scope", entityType: "profile", description: `Duties of the job "${position.name}" ${text ? "saved" : "cleared"}` });
    res.json({ ok: true, message: tr(req, { en: "Duties saved for this job", zh: "已保存该职位的职责", id: "Tugas untuk jabatan ini tersimpan" }) });
  }));
  app.get("/api/reborn/admin/staff-positions", requireAdmin(async (req, res) => {
    const cid = await rebornCompanyId(req);
    res.json(await db.select().from(bridgePositions).where(eq(bridgePositions.companyId, cid)).orderBy(bridgePositions.name));
  }));
  app.get("/api/reborn/staff/leaderboard", requireStaff(async (req, res) => {
    const cid = await rebornCompanyId(req); if (!cid) return res.json([]);
    const industry = String(req.query.industry || "").trim();
    // Weekly sales credited to each salesperson — either the whole ticket, or (when
    // an industry is chosen) only the line items of products in that industry.
    const salesExpr = industry
      ? sql`COALESCE((SELECT SUM(pi.line_total) FROM pos_ticket_items pi JOIN pos_tickets t ON t.id=pi.order_id LEFT JOIN pos_products p2 ON p2.id=pi.product_id WHERE t.company_id=m.company_id AND t.sales_staff_id=m.user_id AND t.status='paid' AND t.paid_at >= now()-interval '7 days' AND ${industry} = ANY(string_to_array(COALESCE(p2.department,''), ','))),0)`
      : sql`COALESCE(sum(t.total::numeric) FILTER (WHERE t.paid_at >= now()-interval '7 days'),0)`;
    const salesJoin = industry ? sql`` : sql`LEFT JOIN pos_tickets t ON t.company_id=m.company_id AND t.sales_staff_id=m.user_id AND t.status='paid'`;
    const result = await db.execute(sql`SELECT m.user_id, COALESCE(NULLIF(trim(sp.real_name),''),NULLIF(trim(concat(u.first_name,' ',u.last_name)),''),u.email) name, p.name position, ${salesExpr} weekly_sales, COALESCE(avg(r.rating),0)::numeric(3,2) rating, count(DISTINCT r.id) review_count, count(DISTINCT r.id) FILTER (WHERE r.rating <= 2) bad_reviews FROM bridge_company_members m JOIN users u ON u.id=m.user_id LEFT JOIN bridge_positions p ON p.id=m.position_id LEFT JOIN bridge_staff_profiles sp ON sp.company_id=m.company_id AND sp.user_id=m.user_id ${salesJoin} LEFT JOIN bridge_staff_reviews r ON r.company_id=m.company_id AND r.staff_user_id=m.user_id AND r.visible=true WHERE m.company_id=${cid} AND m.role IN ('owner','admin','manager','staff') AND u.role IN ('admin','staff') GROUP BY m.user_id,u.first_name,u.last_name,u.email,p.name,sp.real_name ORDER BY weekly_sales DESC, rating DESC`);
    const rows=(result.rows||result) as any[]; res.json(rows.map((x,i)=>({...x,rank:i+1,redFlag:(Number(x.rating)>0&&Number(x.rating)<2.5)||Number(x.bad_reviews)>=3})));
  }));
  // Distinct industries (product departments) for filters.
  // Which buttons (tabs) each person of the admin page can see: set by the main admin, per person. No entry = all of their kind's tabs.
  const TAB_ACCESS_KEY = "tabAccess";
  const readTabAccess = async (): Promise<Record<string, string[]>> => {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, TAB_ACCESS_KEY));
    try { const parsed = JSON.parse(row?.value || "{}"); return parsed && typeof parsed === "object" ? parsed : {}; } catch { return {}; }
  };
  app.get("/api/reborn/my-tabs", requireStaff(async (req, res) => { res.json({ tabs: (await readTabAccess())[getUserId(req)!] ?? null }); }));
  app.get("/api/reborn/admin/tab-access", requireAdmin(async (_req, res) => { res.json(await readTabAccess()); }));
  app.put("/api/reborn/admin/tab-access/:userId", requireAdmin(async (req, res) => {
    const id = req.params.userId;
    if (id === getUserId(req)) return res.status(400).json({ message: tr(req, { en: "You can't limit your own access", zh: "不能限制自己的权限", id: "Kamu tidak bisa membatasi aksesmu sendiri" }) });
    const cid = await rebornCompanyId(req);
    const [target] = await db.select({ role: users.role, memberRole: bridgeCompanyMembers.role }).from(users)
      .innerJoin(bridgeCompanyMembers, and(eq(bridgeCompanyMembers.userId, users.id), eq(bridgeCompanyMembers.companyId, cid))).where(eq(users.id, id));
    if (!target) return res.status(404).json({ message: tr(req, { en: "User not found", zh: "找不到该用户", id: "Pengguna tidak ditemukan" }) });
    const role: AdminRole = target.role === "staff" && target.memberRole === "manager" ? "manager" : (await isSecurityAccount(id)) ? "security" : (target.role as AdminRole);
    if (role === "user") return res.status(400).json({ message: tr(req, { en: "Only staff, managers and admins have an admin page", zh: "只有员工、经理和管理员有管理页面", id: "Hanya staf, manajer, dan admin yang punya halaman admin" }) });
    const access = await readTabAccess();
    const tabs = cleanTabAccess(req.body?.tabs, role);
    if (tabs) access[id] = tabs; else delete access[id];
    await db.insert(appSettings).values({ key: TAB_ACCESS_KEY, value: JSON.stringify(access), updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value: JSON.stringify(access), updatedAt: new Date() } });
    await logAdmin(req, { targetUserId: id, targetType: "user", action: "tab_access", entityType: "profile", newValues: { tabs }, description: tabs ? `Admin page limited to: ${tabs.join(", ")}` : "Admin page: all buttons of their role" });
    res.json({ tabs });
  }));
  // ── Running costs, the daily target and the day's expenses (Admin › Accounting › Fixed costs, Daily sales, Admin › Expenses) ──
  const FIXED_COSTS_KEY = "fixedCosts";
  const FIXED_ACTUALS_KEY = "fixedCostActuals";
  const SALARY_FROM_PAYROLL_KEY = "fixedSalaryFromPayroll";
  const MARGIN_LOOKBACK_DAYS = 30;
  const PAYROLL_COST_ID = "payroll";
  const MAX_EXPENSE_AMOUNT = 1_000_000_000_000;
  const MAX_EXPENSE_PHOTO_LENGTH = 4_000_000;
  const EXPENSE_NOTE_MAX = 300;
  const EXPENSE_PAYEE_MAX = 80;
  const EXPENSE_ADDRESS_MAX = 200;
  const EXPENSE_MAX_LINES = 80;
  const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
  const UPLOAD_CATEGORIES = ["rent", "electricity", "water", "internet", "salary", "security", "police", "supplies", "other"];
  // Kinds the admin makes himself (renovation, entertainment ...): saved as the typed name behind this prefix, so the stored category carries its own label; they count under Company expenses.
  const CUSTOM_CATEGORY_PREFIX = "x:";
  const CUSTOM_CATEGORIES_KEY = "expenseCustomCategories";
  const CUSTOM_CATEGORY_MAX_LENGTH = 30;
  const CUSTOM_CATEGORY_MAX_COUNT = 40;
  const customCategoriesOf = async (): Promise<string[]> => {
    const saved = await readSetting<unknown>(CUSTOM_CATEGORIES_KEY, []);
    return Array.isArray(saved) ? saved.filter((c): c is string => typeof c === "string") : [];
  };
  const isUploadCategory = async (category: string) => UPLOAD_CATEGORIES.includes(category) || (category.startsWith(CUSTOM_CATEGORY_PREFIX) && (await customCategoriesOf()).includes(category));
  const LEDGER_CATEGORY: Record<string, string> = { rent: "rental", electricity: "utilities", water: "utilities", internet: "utilities", salary: "salary" }; // what Accounting already groups by; the rest is "other"
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  const MONTH_RE = /^\d{4}-\d{2}$/;
  const readSetting = async <T,>(key: string, fallback: T): Promise<T> => {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, key));
    try { return row?.value ? JSON.parse(row.value) as T : fallback; } catch { return fallback; }
  };
  const writeSetting = async (key: string, value: unknown) => {
    const text = JSON.stringify(value);
    await db.insert(appSettings).values({ key, value: text, updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value: text, updatedAt: new Date() } });
  };
  const monthlyPayrollSalary = async (cid: number): Promise<number> => {
    const result = await db.execute(sql`SELECT COALESCE(SUM(p.base_salary::numeric),0) AS total FROM bridge_staff_profiles p JOIN bridge_company_members m ON m.user_id=p.user_id AND m.company_id=p.company_id WHERE p.company_id=${cid} AND p.pay_type='salary'`);
    return Number(((result as any).rows || result)[0]?.total) || 0;
  };
  // The share of a sale that is left after the cost of goods, from the last 30 days of paid bills (item cost as it is now): what turns "cost per day" into "sales per day".
  const recentMargin = async (cid: number): Promise<number | null> => {
    const result = await db.execute(sql`SELECT COALESCE(SUM(i.line_total::numeric),0) AS revenue, COALESCE(SUM(i.qty * COALESCE(p.cost::numeric,0)),0) AS cost FROM pos_ticket_items i JOIN pos_tickets t ON t.id=i.order_id LEFT JOIN pos_products p ON p.id=i.product_id WHERE t.company_id=${cid} AND t.status='paid' AND t.paid_at >= now() - ${`${MARGIN_LOOKBACK_DAYS} days`}::interval AND i.status NOT IN ('rejected','lost')`);
    const row = ((result as any).rows || result)[0];
    const revenue = Number(row?.revenue) || 0;
    return revenue > 0 ? (revenue - (Number(row?.cost) || 0)) / revenue : null;
  };
  const payrollLine = (monthly: number, month: string) => ({ id: PAYROLL_COST_ID, name: "Payroll", category: "salary" as const, daily: Math.round((monthly / daysInMonth(month)) * 100) / 100, isPending: false, isActual: false });

  app.get("/api/reborn/manager/daily-target", requireManager(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const day = DAY_RE.test(String(req.query.day || "")) ? String(req.query.day) : (await ensureVenueSession()).day;
    const month = day.slice(0, 7);
    const costs = cleanFixedCosts(await readSetting<unknown>(FIXED_COSTS_KEY, []));
    const actuals = await readSetting<MonthlyActuals>(FIXED_ACTUALS_KEY, {});
    const payrollMonthly = (await readSetting<boolean>(SALARY_FROM_PAYROLL_KEY, false)) ? await monthlyPayrollSalary(cid) : 0;
    const costsToday = dailyCosts(costs, month, actuals, payrollMonthly / daysInMonth(month));
    const margin = await recentMargin(cid);
    const totals = (await buildDailyClosingReport(day)).totals;
    const salesToday = totals.salesNet;
    const profitToday = salesToday - totals.cost;
    const needSales = breakEvenSales(costsToday.perDay, margin);
    res.json({
      day, month, perDay: costsToday.perDay, lines: payrollMonthly > 0 ? [...costsToday.lines, payrollLine(payrollMonthly, month)] : costsToday.lines, pending: costsToday.pending,
      margin, needSales, needProfit: costsToday.perDay, salesToday, costToday: totals.cost, profitToday,
      isCovered: costsToday.perDay > 0 && profitToday >= costsToday.perDay,
    });
  }));
  app.get("/api/reborn/admin/fixed-costs", requireAdmin(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const month = (await ensureVenueSession()).day.slice(0, 7);
    const salaryFromPayroll = await readSetting<boolean>(SALARY_FROM_PAYROLL_KEY, false);
    const paid = await db.select({ id: expenseUploads.fixedCostId, total: sql<string>`COALESCE(SUM(${expenseUploads.amount}),0)` }).from(expenseUploads)
      .where(and(eq(expenseUploads.status, "active"), sql`${expenseUploads.spentOn} LIKE ${`${month}%`}`, isNotNull(expenseUploads.fixedCostId))).groupBy(expenseUploads.fixedCostId);
    res.json({
      month, costs: cleanFixedCosts(await readSetting<unknown>(FIXED_COSTS_KEY, [])), actuals: await readSetting<MonthlyActuals>(FIXED_ACTUALS_KEY, {}),
      salaryFromPayroll, payrollMonthly: await monthlyPayrollSalary(cid), paidThisMonth: Object.fromEntries(paid.map((row) => [row.id, Number(row.total)])),
    });
  }));
  app.put("/api/reborn/admin/fixed-costs", requireAdmin(async (req, res) => {
    const costs = cleanFixedCosts(req.body?.costs);
    await writeSetting(FIXED_COSTS_KEY, costs);
    if (req.body?.salaryFromPayroll !== undefined) await writeSetting(SALARY_FROM_PAYROLL_KEY, !!req.body.salaryFromPayroll);
    await logAdmin(req, { targetType: "settings", targetId: FIXED_COSTS_KEY, action: "fixed_costs", entityType: "accounting", description: `Running costs saved: ${costs.map((cost) => `${cost.name} ${cost.amount ?? "?"}/${cost.period}`).join(", ") || "none"}` });
    res.json({ costs });
  }));
  // The real amount of a month's bill (electricity, water ...): from then on that month counts with it.
  app.put("/api/reborn/admin/fixed-costs/actual", requireAdmin(async (req, res) => {
    const month = String(req.body?.month || "");
    const id = String(req.body?.id || "");
    if (!MONTH_RE.test(month) || !id) return res.status(400).json({ message: tr(req, { en: "Pick a month and a cost", zh: "请选择月份和费用", id: "Pilih bulan dan biaya" }) });
    const actuals = await readSetting<MonthlyActuals>(FIXED_ACTUALS_KEY, {});
    const amount = req.body?.amount === null || req.body?.amount === "" ? null : Number(req.body?.amount);
    if (amount !== null && !(Number.isFinite(amount) && amount >= 0)) return res.status(400).json({ message: tr(req, { en: "Enter the amount of the bill", zh: "请输入账单金额", id: "Masukkan jumlah tagihan" }) });
    const forMonth = { ...(actuals[month] || {}) };
    if (amount === null) delete forMonth[id]; else forMonth[id] = amount;
    const next = { ...actuals, [month]: forMonth };
    if (!Object.keys(forMonth).length) delete next[month];
    await writeSetting(FIXED_ACTUALS_KEY, next);
    await logAdmin(req, { targetType: "settings", targetId: id, action: "fixed_cost_actual", entityType: "accounting", description: `Bill for ${month} (${id}): ${amount === null ? "cleared" : amount}` });
    res.json({ actuals: next });
  }));

  const requireExpenses = (handler: (req: Request, res: Response) => Promise<any>) => async (req: Request, res: Response) => {
    const userId = getUserId(req);
    if (!canUseExpenses(await adminRole(userId), userId ? (await readTabAccess())[userId] ?? null : null)) return res.status(403).json({ message: tr(req, { en: "The Expenses screen has not been switched on for you", zh: "你尚未获得“支出”页面的权限", id: "Layar Pengeluaran belum diaktifkan untuk kamu" }) });
    return handler(req, res);
  };
  // A monthly cost that an uploaded expense settles takes the month's total of those uploads as its real amount.
  const syncActualFromUploads = async (fixedCostId: string, spentOn: string) => {
    const month = spentOn.slice(0, 7);
    const cost = cleanFixedCosts(await readSetting<unknown>(FIXED_COSTS_KEY, [])).find((item) => item.id === fixedCostId);
    if (!cost || cost.period !== "monthly") return;
    const [row] = await db.select({ total: sql<string>`COALESCE(SUM(${expenseUploads.amount}),0)` }).from(expenseUploads)
      .where(and(eq(expenseUploads.fixedCostId, fixedCostId), eq(expenseUploads.status, "active"), sql`${expenseUploads.spentOn} LIKE ${`${month}%`}`));
    const actuals = await readSetting<MonthlyActuals>(FIXED_ACTUALS_KEY, {});
    const forMonth = { ...(actuals[month] || {}) };
    if (Number(row?.total) > 0) forMonth[fixedCostId] = Number(row.total); else delete forMonth[fixedCostId];
    const next = { ...actuals, [month]: forMonth };
    if (!Object.keys(forMonth).length) delete next[month];
    await writeSetting(FIXED_ACTUALS_KEY, next);
  };
  const expenseItemsOf = (raw: unknown): { name: string; qty: number; unitCost: number }[] => {
    const lines: { name: string; qty: number; unitCost: number }[] = [];
    for (const it of Array.isArray(raw) ? raw : []) {
      const name = String((it as any)?.name || "").replace(/\s+/g, " ").trim().slice(0, 120);
      const qty = Number((it as any)?.qty);
      const unitCost = Number((it as any)?.unitCost);
      if (!name) continue;
      lines.push({ name, qty: Number.isFinite(qty) && qty > 0 ? qty : 1, unitCost: Number.isFinite(unitCost) && unitCost > 0 ? unitCost : 0 });
      if (lines.length >= EXPENSE_MAX_LINES) break;
    }
    return lines;
  };
  const expenseView = (row: typeof expenseUploads.$inferSelect) => {
    let items: unknown = [];
    try { items = row.items ? JSON.parse(row.items) : []; } catch { /* a row saved with no readable lines */ }
    return { ...row, photoUrl: undefined, hasPhoto: !!row.photoUrl, items };
  };

  app.get("/api/reborn/expenses", requireExpenses(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const month = MONTH_RE.test(String(req.query.month || "")) ? String(req.query.month) : (await ensureVenueSession()).day.slice(0, 7);
    const role = await adminRole(getUserId(req));
    const mine = role === "admin" || role === "manager" ? undefined : eq(expenseUploads.uploadedBy, getUserId(req)!); // staff see only what they uploaded
    // Search and dates look through every month (an item or a supplier is usually looked for in the past), not only the month on screen.
    const needle = String(req.query.q || "").trim().slice(0, 80);
    const pattern = `%${needle.replace(/[\\%_]/g, "\\$&")}%`;
    const hasText = needle.length >= 2;
    const fromDay = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from || "")) ? String(req.query.from) : "";
    const toDay = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to || "")) ? String(req.query.to) : "";
    const searching = hasText || !!fromDay || !!toDay;
    const SEARCH_LINES_MAX = 300;
    const uploadText = hasText ? or(ilike(expenseUploads.payee, pattern), ilike(expenseUploads.invoiceNo, pattern), ilike(expenseUploads.note, pattern), ilike(expenseUploads.category, pattern), ilike(expenseUploads.items, pattern), ilike(expenseUploads.payeePhone, pattern), ilike(expenseUploads.uploadedByName, pattern), sql`${expenseUploads.amount}::text ILIKE ${pattern}`) : undefined;
    const rows = await db.select(UPLOAD_LIGHT).from(expenseUploads).where(and(eq(expenseUploads.companyId, cid), searching ? undefined : sql`${expenseUploads.spentOn} LIKE ${`${month}%`}`, uploadText, fromDay ? sql`${expenseUploads.spentOn} >= ${fromDay}` : undefined, toDay ? sql`${expenseUploads.spentOn} <= ${toDay}` : undefined, mine)).orderBy(desc(expenseUploads.spentOn), desc(expenseUploads.id)).limit(searching ? SEARCH_LINES_MAX : 100_000);
    // What was uploaded in the last week with a receipt date in another month (an older bill keyed in today) and the stock deliveries ("Food & drinks"),
    // which are not expense uploads: the list of the chosen month alone made them look as if they had not been saved.
    const RECENT_DAYS = 7;
    const since = new Date(Date.now() - RECENT_DAYS * 24 * 3_600_000);
    const recentRows = searching ? [] : await db.select(UPLOAD_LIGHT).from(expenseUploads).where(and(eq(expenseUploads.companyId, cid), gte(expenseUploads.createdAt, since), sql`${expenseUploads.spentOn} NOT LIKE ${`${month}%`}`, mine)).orderBy(desc(expenseUploads.id)).limit(50);
    const stockDeliveries = (await db.select({ id: ledgerEntries.id, amount: ledgerEntries.amount, note: ledgerEntries.note, createdAt: ledgerEntries.createdAt, userId: ledgerEntries.userId, hasPhoto: sql<boolean>`${ledgerEntries.photoUrl} IS NOT NULL` }).from(ledgerEntries)
      .where(and(searching ? inArray(ledgerEntries.refType, ["receipt", "stock_movement"]) : eq(ledgerEntries.refType, "receipt"), searching ? undefined : gte(ledgerEntries.createdAt, since),
        hasText ? or(ilike(ledgerEntries.note, pattern), sql`${ledgerEntries.amount}::text ILIKE ${pattern}`) : undefined,
        fromDay ? gte(ledgerEntries.createdAt, new Date(`${fromDay}T08:00:00+07:00`)) : undefined, // a venue day runs 08:00 to 08:00
        toDay ? sql`${ledgerEntries.createdAt} < ${new Date(new Date(`${toDay}T08:00:00+07:00`).getTime() + 24 * 3_600_000)}` : undefined,
        role === "admin" || role === "manager" ? undefined : eq(ledgerEntries.userId, getUserId(req)!))).orderBy(desc(ledgerEntries.createdAt), desc(ledgerEntries.id)).limit(searching ? SEARCH_LINES_MAX : 50));
    const totals: Record<string, number> = {};
    for (const row of rows) if (row.status === "active") totals[row.category] = (totals[row.category] || 0) + Number(row.amount);
    const userId = getUserId(req)!;
    const ledgerIds = [...rows.map((r) => r.ledgerEntryId), ...recentRows.map((r) => r.ledgerEntryId), ...stockDeliveries.map((d) => d.id)].filter((id): id is number => !!id);
    const bills = ledgerIds.length ? await db.select().from(supplierPayables).where(and(eq(supplierPayables.companyId, cid), inArray(supplierPayables.ledgerEntryId, ledgerIds))) : [];
    const billOf = new Map(bills.map((b) => [b.ledgerEntryId, { id: b.id, status: b.status, dueDate: b.dueDate, payMethod: b.payMethod, paidOn: b.paidOn }]));
    // The recent list needs the same Edit flag and bill as the month list: without them an upload keyed in under another month showed no Edit button.
    const listOf = (list: typeof rows) => list.map((row) => ({ ...expenseView(row), canEdit: row.status === "active" && canEditExpense(role, userId, row), bill: billOf.get(row.ledgerEntryId ?? -1) ?? null }));
    const listed = listOf(rows);
    const recent = listOf(recentRows);
    res.json({ month, expenses: listed, recent, stockDeliveries: stockDeliveries.map((delivery) => ({ ...delivery, ...parseReceiptHead(delivery.note), items: payableItemsOf({ kind: "stock", note: delivery.note }, null).map((line) => ({ name: line.name, qty: line.qty })), canEdit: canEditExpense(role, userId, { uploadedBy: delivery.userId, createdAt: delivery.createdAt }), bill: billOf.get(delivery.id) ?? null })), totals, byStaff: spendByStaff(listed as any[]), total: Object.values(totals).reduce((sum, value) => sum + value, 0), canVoid: role === "admin" || role === "manager", categories: [...UPLOAD_CATEGORIES, ...(await customCategoriesOf())], runningCosts: cleanFixedCosts(await readSetting<unknown>(FIXED_COSTS_KEY, [])).filter((cost) => cost.period === "monthly").map((cost) => ({ id: cost.id, name: cost.name })) });
  }));
  // A mistake in an upload is corrected in place (the ledger line and the unpaid bill follow): managers and the main admin for any upload, the uploader for the first 24 hours. Who edited and how often is kept on the row and in the admin log.
  const EXPENSE_EDIT_WINDOW_MS = 24 * 3_600_000;
  const canEditExpense = (role: string, userId: string, row: { uploadedBy: string | null; createdAt: Date | null }) =>
    role === "admin" || role === "manager" || (row.uploadedBy === userId && !!row.createdAt && Date.now() - new Date(row.createdAt).getTime() < EXPENSE_EDIT_WINDOW_MS);
  // Bills not paid yet (credit terms): staff see their own, managers and the main admin see all and mark them paid.
  app.get("/api/reborn/expenses/payables", requireExpenses(async (req, res) => {
    const userId = getUserId(req)!;
    const role = await adminRole(userId);
    const canPay = role === "admin" || role === "manager";
    const listed = await db.select().from(supplierPayables)
      .where(and(eq(supplierPayables.companyId, await rebornCompanyId(req)), eq(supplierPayables.status, "unpaid"), canPay ? undefined : eq(supplierPayables.createdBy, userId)))
      .orderBy(sql`${supplierPayables.dueDate} NULLS LAST`, asc(supplierPayables.id));
    // A bill whose accounting line was deleted (before the delete also voided its bill) has nothing behind it any more: close it for good instead of listing it.
    const listedLedgerIds = listed.map((r) => r.ledgerEntryId).filter((id): id is number => !!id);
    const stillBooked = new Set(listedLedgerIds.length ? (await db.select({ id: ledgerEntries.id }).from(ledgerEntries).where(inArray(ledgerEntries.id, listedLedgerIds))).map((line) => line.id) : []);
    const orphanIds = listed.filter((r) => r.ledgerEntryId && !stillBooked.has(r.ledgerEntryId)).map((r) => r.id);
    if (orphanIds.length) await db.update(supplierPayables).set({ status: "void" }).where(inArray(supplierPayables.id, orphanIds));
    const rows = listed.filter((r) => !orphanIds.includes(r.id));
    const today = (await ensureVenueSession()).day;
    const ledgerIds = rows.map((r) => r.ledgerEntryId).filter((id): id is number => !!id);
    const uploads = ledgerIds.length ? await db.select({ ledgerEntryId: expenseUploads.ledgerEntryId, items: expenseUploads.items }).from(expenseUploads).where(inArray(expenseUploads.ledgerEntryId, ledgerIds)) : [];
    const uploadItems = new Map(uploads.map((u) => [u.ledgerEntryId, u.items]));
    const withPhoto = new Set<number>();
    if (ledgerIds.length) {
      for (const line of await db.select({ id: ledgerEntries.id }).from(ledgerEntries).where(and(inArray(ledgerEntries.id, ledgerIds), isNotNull(ledgerEntries.photoUrl)))) withPhoto.add(line.id);
      for (const upload of await db.select({ id: expenseUploads.ledgerEntryId }).from(expenseUploads).where(and(inArray(expenseUploads.ledgerEntryId, ledgerIds), isNotNull(expenseUploads.photoUrl)))) if (upload.id) withPhoto.add(upload.id);
    }
    res.json({ canPay, today, total: rows.reduce((sum, r) => sum + Number(r.amount), 0), payables: rows.map((r) => ({ ...r, hasPhoto: withPhoto.has(r.ledgerEntryId ?? -1), isOverdue: !!r.dueDate && r.dueDate < today, dupKey: payableDupKey(r), items: payableItemsOf(r, uploadItems.get(r.ledgerEntryId ?? -1)) })) });
  }));
  // Staff sometimes key the same bill in twice. The manager keeps one and removes the others: an expense is voided, a stock receipt has its extra stock and purchase taken back out.
  app.post("/api/reborn/expenses/payables/merge", requireExpenses(async (req, res) => {
    const userId = getUserId(req)!;
    const role = await adminRole(userId);
    if (role !== "admin" && role !== "manager") return res.status(403).json({ message: tr(req, { en: "Only a manager or the main admin can merge bills", zh: "只有经理或主管理员可以合并账单", id: "Hanya manajer atau admin utama yang bisa menggabungkan tagihan" }) });
    const cid = await rebornCompanyId(req);
    const keepId = Number(req.body?.keepId);
    const removeIds: number[] = Array.isArray(req.body?.removeIds) ? req.body.removeIds.map(Number).filter((id: number) => Number.isInteger(id) && id !== keepId) : [];
    const [keep] = await db.select().from(supplierPayables).where(and(eq(supplierPayables.id, keepId), eq(supplierPayables.companyId, cid), eq(supplierPayables.status, "unpaid")));
    const dupes = removeIds.length ? await db.select().from(supplierPayables).where(and(inArray(supplierPayables.id, removeIds), eq(supplierPayables.companyId, cid), eq(supplierPayables.status, "unpaid"))) : [];
    const notSame = tr(req, { en: "Those bills are not exact duplicates", zh: "这些账单并非完全重复", id: "Tagihan itu bukan duplikat yang persis" });
    if (!keep || !dupes.length || dupes.length !== removeIds.length || dupes.some((d) => payableDupKey(d) !== payableDupKey(keep))) return res.status(400).json({ message: notSame });
    for (const dupe of dupes) {
      if (!dupe.ledgerEntryId) { await db.update(supplierPayables).set({ status: "void" }).where(eq(supplierPayables.id, dupe.id)); continue; }
      if (dupe.kind === "expense") {
        const [upload] = await db.select().from(expenseUploads).where(eq(expenseUploads.ledgerEntryId, dupe.ledgerEntryId));
        if (upload && upload.status !== "voided") await voidExpenseUpload(upload, `Duplicate of bill #${keep.id}`, userId);
        else await db.update(supplierPayables).set({ status: "void" }).where(eq(supplierPayables.id, dupe.id));
        continue;
      }
      const head = (dupe.note || "").split(": ")[0];
      const likeHead = `${head.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      const sameReceipts = await db.select({ id: ledgerEntries.id }).from(ledgerEntries).where(and(eq(ledgerEntries.refType, "receipt"), sql`${ledgerEntries.note} LIKE ${`${head.replace(/[\\%_]/g, (c) => `\\${c}`)}:%`}`));
      const moves = await db.select().from(stockMovements).where(and(eq(stockMovements.companyId, cid), eq(stockMovements.reason, "stock_in"), sql`${stockMovements.note} LIKE ${likeHead}`)).orderBy(asc(stockMovements.id));
      const copies = sameReceipts.length;
      if (!head || copies < 2 || moves.length % copies !== 0) return res.status(400).json({ message: notSame });
      const perCopy = moves.length / copies;
      const shape = (list: typeof moves) => list.map((m) => `${m.productId}:${m.delta}`).sort().join(",");
      const extra = moves.slice(-perCopy);
      if (shape(extra) !== shape(moves.slice(0, perCopy))) return res.status(400).json({ message: notSame });
      await db.transaction(async (tx) => {
        for (const move of extra) {
          await tx.update(posProducts).set({ stock: sql`${posProducts.stock} - ${move.delta}` }).where(eq(posProducts.id, move.productId));
          await tx.delete(stockMovements).where(eq(stockMovements.id, move.id));
        }
        await tx.update(supplierPayables).set({ status: "void" }).where(eq(supplierPayables.id, dupe.id));
        await tx.delete(ledgerEntries).where(eq(ledgerEntries.id, dupe.ledgerEntryId!));
      });
    }
    await logAdmin(req, { targetType: "payable", targetId: String(keep.id), action: "payable_merge", entityType: "accounting", description: `Merged duplicate supplier bills ${removeIds.join(", ")} into #${keep.id}: ${keep.supplier || ""} ${keep.invoiceNo || ""} RP ${keep.amount}` });
    res.json({ message: tr(req, { en: "Duplicate bill removed", zh: "已删除重复账单", id: "Tagihan ganda dihapus" }) });
  }));
  app.post("/api/reborn/expenses/payables/:id/pay", requireExpenses(async (req, res) => {
    const userId = getUserId(req)!;
    const role = await adminRole(userId);
    if (role !== "admin" && role !== "manager") return res.status(403).json({ message: tr(req, { en: "Only a manager or the main admin can mark a bill as paid", zh: "只有经理或主管理员可以将账单标记为已付", id: "Hanya manajer atau admin utama yang bisa menandai tagihan sebagai dibayar" }) });
    const method = payMethodOf(req.body?.method);
    if (!method) return res.status(400).json({ message: needPayMethod(req) });
    const today = (await ensureVenueSession()).day;
    const paidOn = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.paidOn || "")) && String(req.body.paidOn) <= today ? String(req.body.paidOn) : today;
    const [row] = await db.update(supplierPayables).set({ status: "paid", paidOn, paidBy: userId, paidByName: await userNameOf(userId), payMethod: method })
      .where(and(eq(supplierPayables.id, Number(req.params.id)), eq(supplierPayables.companyId, await rebornCompanyId(req)), eq(supplierPayables.status, "unpaid"))).returning();
    if (!row) return res.status(404).json({ message: tr(req, { en: "That bill is not waiting for payment", zh: "该账单不在待付款中", id: "Tagihan itu tidak sedang menunggu pembayaran" }) });
    await logAdmin(req, { targetType: "payable", targetId: String(row.id), action: "payable_paid", entityType: "accounting", description: `Supplier bill paid (${method}): ${row.supplier || ""} ${row.invoiceNo || ""} RP ${row.amount} on ${paidOn}` });
    res.json({ message: tr(req, { en: "Marked as paid", zh: "已标记为已付", id: "Ditandai sudah dibayar" }), payable: row });
  }));
  // A bill that is not paid yet can still be corrected: who it is from, the invoice, the due day, the amount and (for a stock receipt) the lines. A changed line
  // moves the stock by the difference, so what is in the stock list stays right.
  const PAYABLE_MAX_LINES = 100;
  const PAYABLE_MAX_UNITS = 100000;
  const DATE_TEXT_RE = /^\d{4}-\d{2}-\d{2}$/;
  // qty/unitCost are single units (what stock and costing use); boxes/unitsInOne keep the line as keyed in ("14 boxes of 24 at 480,000 a box")
  // so the edit box shows it that way again instead of flattened to 336 × 1 × 20,000.
  type ReceiptLines = Map<string, { name: string; qty: number; unitCost?: number; isInUnits?: boolean; boxes?: number; unitsInOne?: number }>;
  const readReceiptLines = (req: Request, raw: unknown[]): { lines: ReceiptLines } | { error: string } => {
    const lines: ReceiptLines = new Map();
    for (const item of raw.slice(0, PAYABLE_MAX_LINES) as any[]) {
      const name = String(item?.name || "").replace(/\s+/g, " ").trim().slice(0, 120);
      const enteredQty = Math.floor(Number(item?.qty));
      if (!name) continue;
      if (!(enteredQty >= 1 && enteredQty <= PAYABLE_MAX_UNITS)) return { error: tr(req, { en: "Every line needs a quantity of 1 or more", zh: "每一行的数量至少为 1", id: "Setiap baris perlu jumlah minimal 1" }) };
      const key = name.toLowerCase();
      const price = Number(item?.unitCost);
      const enteredPrice = Number.isFinite(price) && price > 0 && price <= MAX_EXPENSE_AMOUNT ? price : undefined;
      // Keyed in by the box: qty is boxes and the price is a box; stock still moves in single units at the price of one.
      const unitsInOne = item?.isInUnits === true ? 1 : Math.max(1, Math.min(1000, Math.floor(Number(item?.unitsInOne)) || 1));
      const inUnits = unitsInOne > 1 ? toUnits(enteredQty, unitsInOne, enteredPrice) : { qty: enteredQty, unitCost: enteredPrice };
      if (inUnits.qty > PAYABLE_MAX_UNITS) return { error: tr(req, { en: "Every line needs a quantity of 1 or more", zh: "每一行的数量至少为 1", id: "Setiap baris perlu jumlah minimal 1" }) };
      const unitCost = inUnits.unitCost ?? lines.get(key)?.unitCost;
      const before = lines.get(key);
      const boxes = unitsInOne > 1 && (!before || before.unitsInOne === unitsInOne) ? (before?.boxes || 0) + enteredQty : undefined;
      lines.set(key, { name, qty: (before?.qty || 0) + inUnits.qty, ...(unitCost ? { unitCost } : {}), isInUnits: item?.isInUnits === true || unitsInOne > 1, ...(boxes ? { boxes, unitsInOne } : {}) });
    }
    if (!lines.size) return { error: tr(req, { en: "A stock bill needs at least one item", zh: "进货账单至少需要一个品项", id: "Tagihan stok butuh minimal satu item" }) };
    return { lines };
  };
  // Puts a stock receipt's lines right: the stock moves by the difference between the old lines (read from the receipt note) and the new ones. Returns the new receipt note.
  // The stock deliveries of one receipt: its heading exactly, or followed by "· boxes × units". Never a longer heading that only starts the same
  // ("Receipt" alone would otherwise take every receipt's stock records).
  const escapeLike = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);
  const movesOfReceipt = (head: string) => sql`(${stockMovements.note} = ${head} OR ${stockMovements.note} LIKE ${`${escapeLike(head)} · %`})`;
  // Two receipts with the same heading share their stock records: then neither can be told apart.
  const receiptsHeaded = async (tx: any, head: string): Promise<number> => (head ? (await tx.select({ id: ledgerEntries.id }).from(ledgerEntries).where(and(eq(ledgerEntries.refType, "receipt"), sql`${ledgerEntries.note} LIKE ${`${escapeLike(head)}:%`}`))).length : 0);
  // A line put on a pack item ("24 x Beer") is moved to the single item it is made of: only that holds stock.
  const inSingleItems = (lines: ReceiptLines, products: { id: number; name: string; bundleItemId: number | null; bundleQty: number | null }[]): ReceiptLines => {
    const result: ReceiptLines = new Map();
    for (const [key, line] of Array.from(lines.entries())) {
      const pack = products.find((product) => product.name.trim().toLowerCase() === key);
      const units = unitsOfPack(pack);
      const single = units ? products.find((product) => product.id === pack!.bundleItemId) : undefined;
      const moved = single ? { ...line, name: single.name, ...(line.isInUnits ? {} : toUnits(line.qty, units, line.unitCost)) } : line;
      const target = single ? single.name.trim().toLowerCase() : key;
      const already = result.get(target);
      result.set(target, already ? { ...moved, qty: already.qty + moved.qty, unitCost: moved.unitCost ?? already.unitCost, ...(already.unitsInOne && already.unitsInOne === moved.unitsInOne ? { boxes: (already.boxes || 0) + (moved.boxes || 0), unitsInOne: already.unitsInOne } : { boxes: undefined, unitsInOne: undefined }) } : moved);
    }
    return result;
  };
  const rewriteReceiptLines = async (tx: any, p: { cid: number; userId: string; ledgerNote: string | null; supplier: string; invoiceNo: string; date: string; lines: ReceiptLines; label: string }): Promise<string> => {
    const { body: oldNote, suffix: paidSuffix } = splitPaidSuffix(p.ledgerNote);
    const oldHead = oldNote.split(": ")[0];
    const before = new Map<string, number>();
    for (const line of payableItemsOf({ kind: "stock", note: oldNote }, null)) {
      const key = line.name.trim().toLowerCase();
      before.set(key, (before.get(key) || 0) + Math.round(line.qty));
    }
    const products = await tx.select({ id: posProducts.id, name: posProducts.name, stock: posProducts.stock, cost: posProducts.cost, bundleItemId: posProducts.bundleItemId, bundleQty: posProducts.bundleQty }).from(posProducts).where(eq(posProducts.companyId, p.cid));
    const productByName = new Map<string, { id: number; name: string; stock: number }>(products.map((product: any) => [product.name.trim().toLowerCase(), product]));
    const wanted = inSingleItems(p.lines, products);
    const newHead = `Receipt${p.invoiceNo ? ` ${p.invoiceNo}` : ""}${p.supplier ? ` from ${p.supplier}` : ""}${p.date ? ` (${p.date})` : ""}`;
    const copies = await receiptsHeaded(tx, oldHead);
    const oldMoves = oldHead && copies <= 1 ? await tx.select().from(stockMovements).where(and(eq(stockMovements.companyId, p.cid), eq(stockMovements.reason, "stock_in"), movesOfReceipt(oldHead))) : [];
    const hasMoves = oldMoves.length > 0;
    if (hasMoves) { // what the receipt really added, under the names the items have now (one may have been renamed or merged since)
      before.clear();
      const nameById = new Map<number, string>(products.map((product: any) => [product.id, product.name.trim().toLowerCase()]));
      for (const move of oldMoves) { const key = nameById.get(move.productId); if (key) before.set(key, (before.get(key) || 0) + move.delta); }
    }
    if (hasMoves) await tx.delete(stockMovements).where(inArray(stockMovements.id, oldMoves.map((move: any) => move.id)));
    const saved: { name: string; qty: number }[] = [];
    for (const [key, line] of Array.from(wanted.entries())) {
      let product = productByName.get(key);
      if (!product) {
        const [made] = await tx.insert(posProducts).values({ companyId: p.cid, name: line.name, category: "General", price: "0", cost: "0", stock: 0, supplierName: p.supplier || null, active: true, posVisible: false }).returning();
        product = { id: made.id, name: made.name, stock: made.stock };
        productByName.set(key, product);
      }
      const delta = line.qty - (before.get(key) || 0);
      if (delta !== 0) await tx.update(posProducts).set({ stock: sql`${posProducts.stock} + ${delta}` }).where(eq(posProducts.id, product.id));
      // The delivery keeps its day and what one cost (oldest-first costing reads both), unless the price was corrected.
      const old = oldMoves.find((move: any) => move.productId === product!.id);
      const unitCost = line.unitCost ? String(line.unitCost) : old?.unitCost ?? null;
      if (line.unitCost && hasMoves && Number((product as any).cost ?? 0) === Number(old?.unitCost ?? 0)) await tx.update(posProducts).set({ cost: String(line.unitCost) }).where(eq(posProducts.id, product.id));
      const oldSplit = old && old.delta === line.qty ? parseBoxSuffix(old.note) : null;
      const split = line.boxes && line.unitsInOne ? boxSuffix(line.boxes, line.unitsInOne) : oldSplit ? boxSuffix(oldSplit.boxes, oldSplit.unitsInOne) : "";
      if (hasMoves) await tx.insert(stockMovements).values({ companyId: p.cid, productId: product.id, delta: line.qty, reason: "stock_in", supplier: p.supplier || null, unitCost, note: `${newHead}${split}`.slice(0, 200), userId: p.userId, createdAt: (old ?? oldMoves[0]).createdAt });
      else if (delta !== 0) await tx.insert(stockMovements).values({ companyId: p.cid, productId: product.id, delta, reason: "adjustment", note: p.label.slice(0, 200), userId: p.userId });
      saved.push({ name: product.name, qty: line.qty });
    }
    for (const [key, units] of Array.from(before.entries())) { // an item taken off the receipt: its units go back out of the stock
      if (wanted.has(key)) continue;
      const product = productByName.get(key);
      if (!product) continue;
      await tx.update(posProducts).set({ stock: sql`GREATEST(0, ${posProducts.stock} - ${units})` }).where(eq(posProducts.id, product.id));
      if (!hasMoves) await tx.insert(stockMovements).values({ companyId: p.cid, productId: product.id, delta: -units, reason: "adjustment", note: p.label.slice(0, 200), userId: p.userId });
    }
    return `${receiptNote({ supplier: p.supplier, invoiceNo: p.invoiceNo, date: p.date }, saved)}${paidSuffix}`;
  };
  // A receipt photo sent with an edit: it is added to a line that has none, or replaces the old one. "" = no photo sent.
  const receiptPhotoOf = (value: unknown) => (typeof value === "string" && value.startsWith("data:image/") && value.length <= MAX_EXPENSE_PHOTO_LENGTH ? value : "");
  // The Expenses list shows an upload's own copy of the photo, so both are changed together.
  const setLinePhoto = async (tx: any, cid: number, line: typeof ledgerEntries.$inferSelect, photoUrl: string) => {
    await tx.update(ledgerEntries).set({ photoUrl }).where(eq(ledgerEntries.id, line.id));
    if (line.refType === "expense_upload" && Number(line.refId) > 0) await tx.update(expenseUploads).set({ photoUrl }).where(and(eq(expenseUploads.id, Number(line.refId)), eq(expenseUploads.companyId, cid)));
  };
  app.post("/api/reborn/expenses/payables/:id/edit", requireExpenses(async (req, res) => {
    const userId = getUserId(req)!;
    const role = await adminRole(userId);
    if (role !== "admin" && role !== "manager") return res.status(403).json({ message: tr(req, { en: "Only a manager or the main admin can edit a bill", zh: "只有经理或主管理员可以修改账单", id: "Hanya manajer atau admin utama yang bisa mengubah tagihan" }) });
    const cid = await rebornCompanyId(req);
    const [bill] = await db.select().from(supplierPayables).where(and(eq(supplierPayables.id, Number(req.params.id)), eq(supplierPayables.companyId, cid), eq(supplierPayables.status, "unpaid")));
    if (!bill) return res.status(404).json({ message: tr(req, { en: "That bill is not waiting for payment", zh: "该账单不在待付款中", id: "Tagihan itu tidak sedang menunggu pembayaran" }) });
    const supplier = String(req.body?.supplier ?? bill.supplier ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
    const invoiceNo = String(req.body?.invoiceNo ?? bill.invoiceNo ?? "").trim().slice(0, 60);
    const dueDate = req.body?.dueDate === undefined ? bill.dueDate : DATE_TEXT_RE.test(String(req.body.dueDate)) ? String(req.body.dueDate) : null;
    const amount = req.body?.amount === undefined ? Number(bill.amount) : roundMoney(Number(req.body.amount));
    if (!(Number.isFinite(amount) && amount > 0 && amount <= MAX_EXPENSE_AMOUNT)) return res.status(400).json({ message: tr(req, { en: "Enter the amount", zh: "请输入金额", id: "Masukkan jumlah" }) });
    const [ledger] = bill.ledgerEntryId ? await db.select().from(ledgerEntries).where(eq(ledgerEntries.id, bill.ledgerEntryId)) : [];
    const wantsLines = bill.kind === "stock" && Array.isArray(req.body?.items);
    const parsed = wantsLines ? readReceiptLines(req, req.body.items) : null;
    if (parsed && "error" in parsed) return res.status(400).json({ message: parsed.error });
    const lines: ReceiptLines = parsed && "lines" in parsed ? parsed.lines : new Map();
    if (wantsLines && !ledger) return res.status(400).json({ message: tr(req, { en: "The receipt of this bill could not be found, so its items cannot be changed", zh: "找不到该账单的入库单，无法修改品项", id: "Struk tagihan ini tidak ditemukan, jadi item tidak bisa diubah" }) });
    await db.transaction(async (tx) => {
      let note = bill.note;
      if (wantsLines && ledger) {
        note = await rewriteReceiptLines(tx, { cid, userId, ledgerNote: ledger.note, supplier, invoiceNo, date: bill.spentOn || "", lines, label: `Bill #${bill.id} edited` });
        await tx.update(ledgerEntries).set({ note, amount: String(amount) }).where(eq(ledgerEntries.id, ledger.id));
      } else if (ledger) {
        await tx.update(ledgerEntries).set({ amount: String(amount) }).where(eq(ledgerEntries.id, ledger.id));
      }
      const photoUrl = receiptPhotoOf(req.body?.photoUrl);
      if (ledger && photoUrl) await setLinePhoto(tx, cid, ledger, photoUrl);
      await tx.update(supplierPayables).set({ supplier: supplier || null, invoiceNo: invoiceNo || null, amount: String(amount), dueDate, note }).where(eq(supplierPayables.id, bill.id));
    });
    await logAdmin(req, { targetType: "payable", targetId: String(bill.id), action: "payable_edit", entityType: "accounting", oldValues: { supplier: bill.supplier, invoiceNo: bill.invoiceNo, amount: bill.amount, dueDate: bill.dueDate }, newValues: { supplier, invoiceNo, amount, dueDate }, description: `Unpaid bill #${bill.id} edited${wantsLines ? ` (${lines.size} item lines)` : ""}` });
    res.json({ message: tr(req, { en: "Bill updated", zh: "账单已更新", id: "Tagihan diperbarui" }) });
  }));
  app.get("/api/reborn/expenses/vendors", requireExpenses(async (req, res) => {
    const rows = await db.select().from(expenseVendors).where(eq(expenseVendors.companyId, await rebornCompanyId(req))).orderBy(desc(expenseVendors.uses), asc(expenseVendors.name));
    res.json({ vendors: rows.map(vendorView) });
  }));
  // The receipt photo behind a stock delivery or an unpaid bill (a ledger line). An expense upload keeps its photo on the upload.
  app.get("/api/reborn/expenses/ledger/:id/photo", requireExpenses(async (req, res) => {
    const userId = getUserId(req)!;
    const role = await adminRole(userId);
    const [row] = await db.select().from(ledgerEntries).where(eq(ledgerEntries.id, Number(req.params.id)));
    if (!row || (role !== "admin" && role !== "manager" && row.userId !== userId)) return res.json({ photoUrl: null });
    let photoUrl = row.photoUrl;
    if (!photoUrl && row.refType === "expense_upload") {
      const [upload] = await db.select({ photoUrl: expenseUploads.photoUrl }).from(expenseUploads).where(and(eq(expenseUploads.id, Number(row.refId)), eq(expenseUploads.companyId, await rebornCompanyId(req))));
      photoUrl = upload?.photoUrl ?? null;
    }
    res.json({ photoUrl: photoUrl || null });
  }));
  app.get("/api/reborn/expenses/:id/photo", requireExpenses(async (req, res) => {
    const role = await adminRole(getUserId(req));
    const mine = role === "admin" || role === "manager" ? undefined : eq(expenseUploads.uploadedBy, getUserId(req)!);
    const [row] = await db.select({ photoUrl: expenseUploads.photoUrl }).from(expenseUploads).where(and(eq(expenseUploads.id, Number(req.params.id)), eq(expenseUploads.companyId, await rebornCompanyId(req)), mine));
    res.json({ photoUrl: row?.photoUrl || null });
  }));
  // The main admin adds a kind of expense of his own (renovation, entertainment ...). It is listed in the Expenses form and counted under Company expenses.
  app.post("/api/reborn/admin/expense-categories", requireAdmin(async (req, res) => {
    const name = String(req.body?.name || "").trim().replace(/\s+/g, " ").slice(0, CUSTOM_CATEGORY_MAX_LENGTH);
    if (!name) return res.status(400).json({ message: tr(req, { en: "Type a name for the new kind", zh: "请输入新类别的名称", id: "Ketik nama jenis baru" }) });
    const existing = await customCategoriesOf();
    const key = `${CUSTOM_CATEGORY_PREFIX}${name}`;
    if (existing.some((c) => c.toLowerCase() === key.toLowerCase())) return res.status(400).json({ message: tr(req, { en: "That kind already exists", zh: "该类别已存在", id: "Jenis itu sudah ada" }) });
    if (existing.length >= CUSTOM_CATEGORY_MAX_COUNT) return res.status(400).json({ message: tr(req, { en: "Too many kinds; remove one first", zh: "类别太多，请先删除一个", id: "Terlalu banyak jenis; hapus satu dulu" }) });
    await writeSetting(CUSTOM_CATEGORIES_KEY, [...existing, key]);
    await logAdmin(req, { targetType: "expense_category", targetId: name, action: "expense_category_add", entityType: "accounting", description: `Added expense kind "${name}"` });
    res.json({ category: key, message: tr(req, { en: "Kind added", zh: "类别已添加", id: "Jenis ditambahkan" }) });
  }));
  app.post("/api/reborn/admin/expense-categories/remove", requireAdmin(async (req, res) => {
    const key = String(req.body?.category || "");
    const existing = await customCategoriesOf();
    if (!existing.includes(key)) return res.status(404).json({ message: tr(req, { en: "Kind not found", zh: "找不到该类别", id: "Jenis tidak ditemukan" }) });
    const [inUse] = await db.select({ id: expenseUploads.id }).from(expenseUploads).where(and(eq(expenseUploads.companyId, await rebornCompanyId(req)), eq(expenseUploads.category, key))).limit(1);
    if (inUse) return res.status(400).json({ message: tr(req, { en: "Expenses already use this kind, so it stays", zh: "已有支出使用该类别，无法删除", id: "Sudah dipakai pengeluaran, jadi tidak bisa dihapus" }) });
    await writeSetting(CUSTOM_CATEGORIES_KEY, existing.filter((c) => c !== key));
    await logAdmin(req, { targetType: "expense_category", targetId: key, action: "expense_category_remove", entityType: "accounting", description: `Removed expense kind "${key.slice(CUSTOM_CATEGORY_PREFIX.length)}"` });
    res.json({ message: tr(req, { en: "Kind removed", zh: "类别已删除", id: "Jenis dihapus" }) });
  }));
  app.post("/api/reborn/expenses", requireExpenses(async (req, res) => {
    const b = req.body || {};
    const category = String(b.category || "");
    const amount = Number(b.amount);
    const spentOn = String(b.spentOn || "");
    const note = String(b.note || "").trim().slice(0, EXPENSE_NOTE_MAX);
    const photoUrl = typeof b.photoUrl === "string" && b.photoUrl.startsWith("data:image/") && b.photoUrl.length <= MAX_EXPENSE_PHOTO_LENGTH ? b.photoUrl : "";
    if (!(await isUploadCategory(category))) return res.status(400).json({ message: tr(req, { en: "Choose what the expense is for", zh: "请选择支出类别", id: "Pilih jenis pengeluaran" }) });
    if (!(Number.isFinite(amount) && amount > 0 && amount <= MAX_EXPENSE_AMOUNT)) return res.status(400).json({ message: tr(req, { en: "Enter the amount", zh: "请输入金额", id: "Masukkan jumlah" }) });
    if (!DAY_RE.test(spentOn) || Number.isNaN(new Date(`${spentOn}T12:00:00+07:00`).getTime()) || new Date(`${spentOn}T00:00:00+07:00`).getTime() > Date.now() + 24 * 3_600_000) return res.status(400).json({ message: tr(req, { en: "Enter the date on the receipt (not in the future)", zh: "请输入收据上的日期（不能是未来）", id: "Masukkan tanggal di struk (bukan masa depan)" }) });
    if (!photoUrl && !note) return res.status(400).json({ message: tr(req, { en: "Add a photo of the receipt or write a note", zh: "请附上收据照片或填写备注", id: "Tambahkan foto struk atau tulis catatan" }) });
    const payMethod = payMethodOf(b.payMethod);
    if (b.paid !== false && !payMethod) return res.status(400).json({ message: needPayMethod(req) });
    const userId = getUserId(req)!;
    const [uploader] = await db.select().from(users).where(eq(users.id, userId));
    const uploaderName = [uploader?.firstName, uploader?.lastName].filter(Boolean).join(" ") || uploader?.username || uploader?.email || "";
    const payee = String(b.payee || "").trim().slice(0, EXPENSE_PAYEE_MAX);
    const payeeAddress = String(b.payeeAddress || "").trim().slice(0, EXPENSE_ADDRESS_MAX) || null;
    const payeePhone = String(b.payeePhone || "").trim().slice(0, 40) || null;
    const invoiceNo = String(b.invoiceNo || "").trim().slice(0, 60) || null;
    const spentTime = TIME_RE.test(String(b.spentTime || "")) ? String(b.spentTime) : null;
    const itemLines = expenseItemsOf(b.items);
    const fixedCostId = String(b.fixedCostId || "").trim().slice(0, 24) || null;
    const cid = await rebornCompanyId(req);
    const saved = await db.transaction(async (tx) => {
      const [entry] = await tx.insert(ledgerEntries).values({ kind: "expense", category: LEDGER_CATEGORY[category] || "other", amount: String(amount), note: `Expense · ${category.replace(CUSTOM_CATEGORY_PREFIX, "")}${payee ? ` · ${payee}` : ""}${note ? ` — ${note}` : ""}${b.paid === false ? "" : ` · ${payMethod}`}`, photoUrl: photoUrl || null, refType: "expense_upload", userId, createdAt: new Date(`${spentOn}T12:00:00+07:00`) }).returning();
      const [row] = await tx.insert(expenseUploads).values({ companyId: cid, category, amount: String(amount), spentOn, payee: payee || null, payeeAddress, payeePhone, spentTime, invoiceNo, payMethod: b.paid === false ? null : payMethod, items: itemLines.length ? JSON.stringify(itemLines) : null, note: note || null, photoUrl: photoUrl || null, fixedCostId, ledgerEntryId: entry.id, uploadedBy: userId, uploadedByName: uploaderName }).returning();
      await tx.update(ledgerEntries).set({ refId: String(row.id) }).where(eq(ledgerEntries.id, entry.id));
      const unpaid = unpaidOf(b.paid, b.dueDate);
      if (unpaid) await recordPayable(tx, cid, { ledgerEntryId: entry.id, kind: "expense", supplier: payee || null, invoiceNo, amount, spentOn, dueDate: unpaid.dueDate, userId, note: note || category });
      return row;
    });
    if (fixedCostId) await syncActualFromUploads(fixedCostId, spentOn);
    if (payee || payeePhone) await rememberVendor(cid, { name: payee, address: payeeAddress, phone: payeePhone, category, items: itemLines }).catch(() => {});
    await logAdmin(req, { targetType: "expense", targetId: String(saved.id), action: "expense_upload", entityType: "accounting", description: `${uploaderName || userId} uploaded an expense: ${category} RP ${amount}${payee ? ` (${payee})` : ""} for ${spentOn}` });
    res.json({ message: tr(req, { en: "Expense saved", zh: "支出已保存", id: "Pengeluaran disimpan" }), expense: expenseView(saved) });
  }));
  app.post("/api/reborn/expenses/:id/edit", requireExpenses(async (req, res) => {
    const b = req.body || {};
    const userId = getUserId(req)!;
    const role = await adminRole(userId);
    const cid = await rebornCompanyId(req);
    const [row] = await db.select().from(expenseUploads).where(and(eq(expenseUploads.id, Number(req.params.id)), eq(expenseUploads.companyId, cid)));
    if (!row) return res.status(404).json({ message: tr(req, { en: "Expense not found", zh: "找不到该支出", id: "Pengeluaran tidak ditemukan" }) });
    if (row.status !== "active") return res.status(400).json({ message: tr(req, { en: "A voided expense cannot be edited", zh: "已作废的支出不能编辑", id: "Pengeluaran yang dibatalkan tidak bisa diubah" }) });
    if (!canEditExpense(role, userId, row)) return res.status(403).json({ message: tr(req, { en: "You can edit your own uploads for 24 hours; ask a manager after that", zh: "你只能在 24 小时内编辑自己的上传；之后请找经理", id: "Anda bisa mengubah unggahan sendiri selama 24 jam; setelah itu minta manajer" }) });
    const category = String(b.category || row.category);
    const amount = Number(b.amount ?? row.amount);
    const spentOn = String(b.spentOn || row.spentOn);
    const note = String(b.note ?? row.note ?? "").trim().slice(0, EXPENSE_NOTE_MAX);
    const newPhoto = typeof b.photoUrl === "string" && b.photoUrl.startsWith("data:image/") && b.photoUrl.length <= MAX_EXPENSE_PHOTO_LENGTH ? b.photoUrl : "";
    if (!(await isUploadCategory(category))) return res.status(400).json({ message: tr(req, { en: "Choose what the expense is for", zh: "请选择支出类别", id: "Pilih jenis pengeluaran" }) });
    if (!(Number.isFinite(amount) && amount > 0 && amount <= MAX_EXPENSE_AMOUNT)) return res.status(400).json({ message: tr(req, { en: "Enter the amount", zh: "请输入金额", id: "Masukkan jumlah" }) });
    if (!DAY_RE.test(spentOn) || Number.isNaN(new Date(`${spentOn}T12:00:00+07:00`).getTime()) || new Date(`${spentOn}T00:00:00+07:00`).getTime() > Date.now() + 24 * 3_600_000) return res.status(400).json({ message: tr(req, { en: "Enter the date on the receipt (not in the future)", zh: "请输入收据上的日期（不能是未来）", id: "Masukkan tanggal di struk (bukan masa depan)" }) });
    if (!newPhoto && !row.photoUrl && !note) return res.status(400).json({ message: tr(req, { en: "Add a photo of the receipt or write a note", zh: "请附上收据照片或填写备注", id: "Tambahkan foto struk atau tulis catatan" }) });
    const text = (value: unknown, fallback: string | null, max: number) => (value === undefined ? fallback : String(value || "").trim().slice(0, max) || null);
    const payee = text(b.payee, row.payee, EXPENSE_PAYEE_MAX);
    const payeeAddress = text(b.payeeAddress, row.payeeAddress, EXPENSE_ADDRESS_MAX);
    const payeePhone = text(b.payeePhone, row.payeePhone, 40);
    const invoiceNo = text(b.invoiceNo, row.invoiceNo, 60);
    const spentTime = b.spentTime === undefined ? row.spentTime : (TIME_RE.test(String(b.spentTime || "")) ? String(b.spentTime) : null);
    const itemLines = b.items === undefined ? null : expenseItemsOf(b.items);
    const finalMethod = b.payMethod === undefined ? row.payMethod : payMethodOf(b.payMethod);
    if (b.paid === true && !finalMethod) return res.status(400).json({ message: needPayMethod(req) });
    const fixedCostId = b.fixedCostId === undefined ? row.fixedCostId : (String(b.fixedCostId || "").trim().slice(0, 24) || null);
    const editorName = await userNameOf(userId);
    const updated = await db.transaction(async (tx) => {
      const [saved] = await tx.update(expenseUploads).set({
        category, amount: String(amount), spentOn, spentTime, payee, payeeAddress, payeePhone, invoiceNo, note: note || null, fixedCostId, payMethod: b.paid === false ? null : finalMethod,
        ...(itemLines ? { items: itemLines.length ? JSON.stringify(itemLines) : null } : {}), ...(newPhoto ? { photoUrl: newPhoto } : {}),
        editedAt: new Date(), editedByName: editorName, editCount: sql`${expenseUploads.editCount} + 1`,
      }).where(eq(expenseUploads.id, row.id)).returning();
      if (row.ledgerEntryId) {
        await tx.update(ledgerEntries).set({ category: LEDGER_CATEGORY[category] || "other", amount: String(amount), note: `Expense · ${category.replace(CUSTOM_CATEGORY_PREFIX, "")}${payee ? ` · ${payee}` : ""}${note ? ` — ${note}` : ""}${b.paid === false || !finalMethod ? "" : ` · ${finalMethod}`}`, createdAt: new Date(`${spentOn}T12:00:00+07:00`), ...(newPhoto ? { photoUrl: newPhoto } : {}) }).where(eq(ledgerEntries.id, row.ledgerEntryId));
        const [bill] = await tx.select().from(supplierPayables).where(and(eq(supplierPayables.ledgerEntryId, row.ledgerEntryId), inArray(supplierPayables.status, ["unpaid", "paid"])));
        if (bill && bill.status === "unpaid") {
          const today = (await ensureVenueSession()).day;
          const due = unpaidOf(false, b.dueDate)?.dueDate ?? bill.dueDate;
          await tx.update(supplierPayables).set(b.paid === true ? { status: "paid", paidOn: today, paidBy: userId, paidByName: editorName, payMethod: finalMethod, amount: String(amount), supplier: payee, invoiceNo, spentOn } : { amount: String(amount), supplier: payee, invoiceNo, spentOn, dueDate: due }).where(eq(supplierPayables.id, bill.id));
        } else if (!bill && b.paid === false) {
          await recordPayable(tx, cid, { ledgerEntryId: row.ledgerEntryId, kind: "expense", supplier: payee, invoiceNo, amount, spentOn, dueDate: unpaidOf(false, b.dueDate)?.dueDate ?? null, userId, note: note || category });
        }
      }
      return saved;
    });
    if (row.fixedCostId) await syncActualFromUploads(row.fixedCostId, row.spentOn);
    if (fixedCostId && (fixedCostId !== row.fixedCostId || spentOn !== row.spentOn)) await syncActualFromUploads(fixedCostId, spentOn);
    await logAdmin(req, { targetType: "expense", targetId: String(row.id), action: "expense_edit", entityType: "accounting", oldValues: { category: row.category, amount: row.amount, spentOn: row.spentOn, payee: row.payee }, newValues: { category, amount, spentOn, payee }, description: `${editorName || userId} edited expense #${row.id}: ${row.category} RP ${row.amount} → ${category} RP ${amount} (${spentOn})` });
    res.json({ message: tr(req, { en: "Expense updated", zh: "支出已更新", id: "Pengeluaran diperbarui" }), expense: expenseView(updated) });
  }));
  // A stock receipt (Food & drinks) is a "receipt" accounting line plus the stock-in movements it made. The movements are found by the
  // receipt's heading (the note up to ":"), so the note itself is never edited. Same people as an upload: managers/admin always, the uploader for 24 hours.
  const loadReceiptLine = async (req: Request, res: Response) => {
    const userId = getUserId(req)!;
    const [row] = await db.select().from(ledgerEntries).where(and(eq(ledgerEntries.id, Number(req.params.id)), eq(ledgerEntries.refType, "receipt")));
    if (!row) { res.status(404).json({ message: tr(req, { en: "Stock receipt not found", zh: "找不到该入库单", id: "Struk stok tidak ditemukan" }) }); return null; }
    if (!canEditExpense(await adminRole(userId), userId, { uploadedBy: row.userId, createdAt: row.createdAt })) {
      res.status(403).json({ message: tr(req, { en: "You can change your own receipts for 24 hours; ask a manager after that", zh: "你只能在 24 小时内更改自己的入库单；之后请找经理", id: "Anda bisa mengubah struk sendiri selama 24 jam; setelah itu minta manajer" }) });
      return null;
    }
    return row;
  };
  // One saved receipt, item by item, for its edit box: the quantities from its note, the price of one from the stock delivery.
  app.get("/api/reborn/expenses/receipts/:id", requireExpenses(async (req, res) => {
    const row = await loadReceiptLine(req, res); if (!row) return;
    const cid = await rebornCompanyId(req);
    const head = splitPaidSuffix(row.note).body.split(": ")[0];
    const moves = head && (await receiptsHeaded(db, head)) <= 1 ? await db.select({ name: posProducts.name, qty: stockMovements.delta, unitCost: stockMovements.unitCost, note: stockMovements.note, unitsPerPack: posProducts.unitsPerPack, packPrice: posProducts.packPrice }).from(stockMovements).innerJoin(posProducts, eq(posProducts.id, stockMovements.productId))
      .where(and(eq(posProducts.companyId, cid), eq(stockMovements.reason, "stock_in"), movesOfReceipt(head))).orderBy(stockMovements.id) : [];
    // Back as keyed in: 14 boxes of 24 at 480,000 a box, not flattened to 336 × 1 × 20,000 (stock/costing still use units).
    const items = new Map<string, { name: string; units: number; unitCost: number | null; note: string | null; unitsPerPack: number | null; packPrice: number | null }>();
    for (const move of moves) {
      const before = items.get(move.name);
      items.set(move.name, { name: move.name, units: (before?.units || 0) + move.qty, unitCost: move.unitCost === null ? before?.unitCost ?? null : Number(move.unitCost), note: before?.note && parseBoxSuffix(before.note) ? before.note : move.note, unitsPerPack: move.unitsPerPack, packPrice: move.packPrice === null ? null : Number(move.packPrice) });
    }
    const entered = Array.from(items.values()).map((item) => ({ name: item.name, ...enteredFromUnits(item) }));
    res.set("Cache-Control", "no-store").json({ ...parseReceiptHead(row.note), items: moves.length ? entered : payableItemsOf({ kind: "stock", note: row.note }, null).map((line) => ({ name: line.name, qty: line.qty, unitsInOne: 1, unitCost: null })) });
  }));
  app.post("/api/reborn/expenses/receipts/:id/edit", requireExpenses(async (req, res) => {
    const row = await loadReceiptLine(req, res); if (!row) return;
    const cid = await rebornCompanyId(req);
    const amount = roundMoney(Number(req.body?.amount));
    if (!(Number.isFinite(amount) && amount > 0 && amount <= MAX_EXPENSE_AMOUNT)) return res.status(400).json({ message: tr(req, { en: "Enter the amount", zh: "请输入金额", id: "Masukkan jumlah" }) });
    const head = parseReceiptHead(row.note);
    const supplier = String(req.body?.supplier ?? head.supplier).replace(/\s+/g, " ").trim().slice(0, 120);
    const invoiceNo = String(req.body?.invoiceNo ?? head.invoiceNo).trim().slice(0, 60);
    const parsed = Array.isArray(req.body?.items) ? readReceiptLines(req, req.body.items) : null;
    if (parsed && "error" in parsed) return res.status(400).json({ message: parsed.error });
    const userId = getUserId(req)!;
    await db.transaction(async (tx) => {
      const note = parsed && "lines" in parsed ? await rewriteReceiptLines(tx, { cid, userId, ledgerNote: row.note, supplier, invoiceNo, date: head.date, lines: parsed.lines, label: `Receipt #${row.id} edited` }) : row.note;
      const photoUrl = receiptPhotoOf(req.body?.photoUrl);
      await tx.update(ledgerEntries).set({ amount: String(amount), note, ...(photoUrl ? { photoUrl } : {}) }).where(eq(ledgerEntries.id, row.id));
      await tx.update(supplierPayables).set({ amount: String(amount) }).where(and(eq(supplierPayables.ledgerEntryId, row.id), eq(supplierPayables.status, "unpaid")));
      if (parsed) await tx.update(supplierPayables).set({ supplier: supplier || null, invoiceNo: invoiceNo || null, note }).where(and(eq(supplierPayables.ledgerEntryId, row.id), inArray(supplierPayables.status, ["unpaid", "paid"])));
    });
    await logAdmin(req, { targetType: "ledger", targetId: String(row.id), action: "receipt_edit", entityType: "accounting", oldValues: { amount: row.amount, note: row.note }, newValues: { amount, supplier, invoiceNo, items: parsed && "lines" in parsed ? parsed.lines.size : undefined }, description: `Stock receipt #${row.id} changed: RP ${amount}${parsed ? `, ${parsed.lines.size} item lines (stock moved by the difference)` : ""}` });
    res.json({ message: tr(req, { en: "Receipt updated", zh: "入库单已更新", id: "Struk diperbarui" }) });
  }));
  app.post("/api/reborn/expenses/receipts/:id/delete", requireExpenses(async (req, res) => {
    const row = await loadReceiptLine(req, res); if (!row) return;
    // "Money only": the receipt's purchase leaves the accounts (and its bill is voided) but the stock stays as it is.
    if (req.body?.keepStock === true) {
      await db.transaction(async (tx) => {
        await tx.update(supplierPayables).set({ status: "void" }).where(and(eq(supplierPayables.ledgerEntryId, row.id), inArray(supplierPayables.status, ["unpaid", "paid"])));
        await tx.delete(ledgerEntries).where(eq(ledgerEntries.id, row.id));
      });
      await logAdmin(req, { targetType: "ledger", targetId: String(row.id), action: "receipt_delete_money_only", entityType: "accounting", oldValues: { amount: row.amount, note: row.note }, description: `Stock receipt #${row.id} removed from the accounts only (stock kept): RP ${row.amount} - ${row.note ?? ""}`.slice(0, 500) });
      return res.json({ message: tr(req, { en: "Removed from the accounts. The stock was not changed.", zh: "已从账目中移除，库存未变。", id: "Dihapus dari pembukuan. Stok tidak diubah." }) });
    }
    const cid = await rebornCompanyId(req);
    const head = (row.note || "").split(": ")[0];
    const escape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
    const cannotFind = tr(req, { en: "The stock lines of this receipt could not be found, so it cannot be taken back safely", zh: "找不到该入库单的库存记录，无法安全撤回", id: "Baris stok struk ini tidak ditemukan, jadi tidak bisa ditarik kembali dengan aman" });
    const copies = head ? (await db.select({ id: ledgerEntries.id }).from(ledgerEntries).where(and(eq(ledgerEntries.refType, "receipt"), sql`${ledgerEntries.note} LIKE ${`${escape(head)}:%`}`))).length : 0;
    const moves = head ? await db.select().from(stockMovements).where(and(eq(stockMovements.companyId, cid), eq(stockMovements.reason, "stock_in"), sql`${stockMovements.note} LIKE ${`${escape(head)}%`}`)).orderBy(asc(stockMovements.id)) : [];
    const perCopy = copies && moves.length && moves.length % copies === 0 ? moves.length / copies : 0;
    const shape = (list: typeof moves) => list.map((m) => `${m.productId}:${m.delta}`).sort().join(",");
    const mine = perCopy ? moves.slice(-perCopy) : []; // a receipt keyed in twice has identical copies, so taking back the last one is the same as taking back this one
    const copiesDiffer = perCopy > 0 && copies > 1 && shape(mine) !== shape(moves.slice(0, perCopy));
    if (!perCopy || copiesDiffer) {
      // The stock-in records are not there (an old or imported receipt): the receipt's own lines ("24 × Bintang") say what came in, so take those units out by item name.
      const lines = payableItemsOf({ kind: "stock", note: row.note }, null);
      if (!lines.length) return res.status(400).json({ message: cannotFind });
      const stocked = await db.select({ id: posProducts.id, name: posProducts.name, stock: posProducts.stock }).from(posProducts).where(eq(posProducts.companyId, cid));
      const byName = new Map(stocked.map((product) => [product.name.trim().toLowerCase(), product]));
      const removed: string[] = []; const notFound: string[] = [];
      await db.transaction(async (tx) => {
        for (const line of lines) {
          const product = byName.get(line.name.trim().toLowerCase());
          if (!product) { notFound.push(line.name); continue; }
          const units = Math.min(Math.max(0, Number(product.stock) || 0), Math.round(line.qty));
          if (units > 0) {
            await tx.update(posProducts).set({ stock: sql`${posProducts.stock} - ${units}` }).where(eq(posProducts.id, product.id));
            await tx.insert(stockMovements).values({ companyId: cid, productId: product.id, delta: -units, reason: "adjustment", note: `Receipt #${row.id} deleted`.slice(0, 200), userId: getUserId(req)! });
          }
          removed.push(`${units} × ${product.name}`);
        }
        await tx.update(supplierPayables).set({ status: "void" }).where(and(eq(supplierPayables.ledgerEntryId, row.id), eq(supplierPayables.status, "unpaid")));
        await tx.delete(ledgerEntries).where(eq(ledgerEntries.id, row.id));
      });
      await logAdmin(req, { targetType: "ledger", targetId: String(row.id), action: "receipt_delete", entityType: "accounting", oldValues: { amount: row.amount, note: row.note }, description: `Stock receipt #${row.id} deleted from its lines (no stock-in records): took out ${removed.join(", ") || "nothing"}${notFound.length ? `; items not found: ${notFound.join(", ")}` : ""}; purchase RP ${row.amount} removed` });
      return res.json({ message: tr(req, { en: "Receipt deleted. Stock taken out: {removed}.{missing}", zh: "入库单已删除。已扣除库存：{removed}。{missing}", id: "Struk dihapus. Stok dikurangi: {removed}.{missing}" }, { removed: removed.join(", ") || "-", missing: notFound.length ? tr(req, { en: " Not found in the stock list: {items}.", zh: " 库存清单中找不到：{items}。", id: " Tidak ada di daftar stok: {items}." }, { items: notFound.join(", ") }) : "" }) });
    }
    const taken = new Map<number, number>();
    for (const move of mine) taken.set(move.productId, (taken.get(move.productId) || 0) + move.delta);
    const products = await db.select({ id: posProducts.id, name: posProducts.name, stock: posProducts.stock, category: posProducts.category, station: posProducts.station, isService: posProducts.isService, packageKind: posProducts.packageKind }).from(posProducts).where(inArray(posProducts.id, Array.from(taken.keys())));
    const used = products.filter((p) => Number(p.stock) < (taken.get(p.id) || 0)).map((p) => p.name);
    if (used.length) return res.status(400).json({ message: tr(req, { en: "Some of this stock is already sold or used: {items}. Take it back after fixing the stock count.", zh: "部分库存已售出或使用：{items}。请先更正库存数量再撤回。", id: "Sebagian stok ini sudah terjual atau terpakai: {items}. Tarik kembali setelah jumlah stok dibetulkan." }, { items: used.slice(0, 5).join(", ") }) });
    await db.transaction(async (tx) => {
      for (const move of mine) {
        await tx.update(posProducts).set({ stock: sql`${posProducts.stock} - ${move.delta}` }).where(eq(posProducts.id, move.productId));
        await tx.delete(stockMovements).where(eq(stockMovements.id, move.id));
      }
      await tx.update(supplierPayables).set({ status: "void" }).where(and(eq(supplierPayables.ledgerEntryId, row.id), eq(supplierPayables.status, "unpaid")));
      await tx.delete(ledgerEntries).where(eq(ledgerEntries.id, row.id));
    });
    await logAdmin(req, { targetType: "ledger", targetId: String(row.id), action: "receipt_delete", entityType: "accounting", oldValues: { amount: row.amount, note: row.note }, description: `Stock receipt #${row.id} deleted: ${mine.length} stock lines taken back, purchase RP ${row.amount} removed` });
    res.json({ message: tr(req, { en: "Receipt deleted: the stock and the purchase were taken back", zh: "入库单已删除：库存和采购已撤回", id: "Struk dihapus: stok dan pembelian ditarik kembali" }) });
  }));
  app.post("/api/reborn/expenses/:id/void", requireExpenses(async (req, res) => {
    const userId = getUserId(req)!;
    const role = await adminRole(userId);
    if (role !== "admin" && role !== "manager") return res.status(403).json({ message: tr(req, { en: "Only a manager or the main admin can void an expense", zh: "只有经理或主管理员可以作废支出", id: "Hanya manajer atau admin utama yang bisa membatalkan pengeluaran" }) });
    const reason = String(req.body?.reason || "").trim().slice(0, EXPENSE_NOTE_MAX);
    if (!reason) return res.status(400).json({ message: tr(req, { en: "A reason is required", zh: "请填写原因", id: "Alasan wajib diisi" }) });
    const [row] = await db.select().from(expenseUploads).where(and(eq(expenseUploads.id, Number(req.params.id)), eq(expenseUploads.companyId, await rebornCompanyId(req))));
    if (!row) return res.status(404).json({ message: tr(req, { en: "Expense not found", zh: "找不到该支出", id: "Pengeluaran tidak ditemukan" }) });
    if (row.status === "voided") return res.status(400).json({ message: tr(req, { en: "Already voided", zh: "已作废", id: "Sudah dibatalkan" }) });
    await voidExpenseUpload(row, reason, userId);
    await logAdmin(req, { targetType: "expense", targetId: String(row.id), action: "expense_void", entityType: "accounting", description: `Expense #${row.id} (${row.category} RP ${row.amount}) voided: ${reason}` });
    res.json({ message: tr(req, { en: "Expense voided", zh: "支出已作废", id: "Pengeluaran dibatalkan" }) });
  }));
  async function voidExpenseUpload(row: typeof expenseUploads.$inferSelect, reason: string, userId: string) {
    await db.transaction(async (tx) => {
      await tx.update(expenseUploads).set({ status: "voided", voidReason: reason, voidedBy: userId, voidedAt: new Date() }).where(eq(expenseUploads.id, row.id));
      if (row.ledgerEntryId) await tx.update(supplierPayables).set({ status: "void" }).where(and(eq(supplierPayables.ledgerEntryId, row.ledgerEntryId), eq(supplierPayables.status, "unpaid")));
      await tx.insert(ledgerEntries).values({ kind: "income", category: "expense_reversal", amount: row.amount, note: `Expense voided (${row.category}${row.payee ? ` · ${row.payee}` : ""}): ${reason}`, refType: "expense_void", refId: String(row.id), userId });
    });
    if (row.fixedCostId) await syncActualFromUploads(row.fixedCostId, row.spentOn);
  }
  // Moved to stock: the stock purchase now carries the money, so the upload's own accounting line leaves the accounts without a "voided" reversal line (the row stays, marked voided, as the record).
  async function retireMovedUpload(row: typeof expenseUploads.$inferSelect, userId: string) {
    await db.transaction(async (tx) => {
      await tx.update(expenseUploads).set({ status: "voided", voidReason: "Moved to stock (Food & drinks)", voidedBy: userId, voidedAt: new Date() }).where(eq(expenseUploads.id, row.id));
      if (row.ledgerEntryId) await tx.update(supplierPayables).set({ status: "void" }).where(and(eq(supplierPayables.ledgerEntryId, row.ledgerEntryId), eq(supplierPayables.status, "unpaid")));
      await tx.delete(ledgerEntries).where(and(inArray(ledgerEntries.refType, ["expense_upload", "expense_void"]), eq(ledgerEntries.refId, String(row.id))));
    });
    if (row.fixedCostId) await syncActualFromUploads(row.fixedCostId, row.spentOn);
  }
  // An upload that was really food or drinks for the shop: the lines go into the stock like a stock receipt (same save), then the expense upload is voided
  // (its accounting line is reversed) so the purchase is counted once. Who may: the same people as for an edit.
  const toStockHandler = requireExpenses(async (req, res) => {
    const userId = getUserId(req)!;
    const role = await adminRole(userId);
    const [row] = await db.select().from(expenseUploads).where(and(eq(expenseUploads.id, Number(req.params.id)), eq(expenseUploads.companyId, await rebornCompanyId(req))));
    if (!row) return res.status(404).json({ message: tr(req, { en: "Expense not found", zh: "找不到该支出", id: "Pengeluaran tidak ditemukan" }) });
    if (row.status !== "active") return res.status(400).json({ message: tr(req, { en: "A voided expense cannot be moved", zh: "已作废的支出不能转入库存", id: "Pengeluaran yang dibatalkan tidak bisa dipindahkan" }) });
    if (!canEditExpense(role, userId, row)) return res.status(403).json({ message: tr(req, { en: "You can change your own uploads for 24 hours; ask a manager after that", zh: "你只能在 24 小时内更改自己的上传；之后请找经理", id: "Anda bisa mengubah unggahan sendiri selama 24 jam; setelah itu minta manajer" }) });
    const sub: any = Object.create(req);
    sub.body = { ...req.body, kind: "goods", photoUrl: typeof req.body?.photoUrl === "string" && req.body.photoUrl.startsWith("data:image/") ? req.body.photoUrl : row.photoUrl };
    const outcome = await runHandler(saveReceipt, sub);
    if (outcome.status !== 200) return res.status(outcome.status).json(outcome.body);
    await retireMovedUpload(row, userId);
    await logAdmin(req, { targetType: "expense", targetId: String(row.id), action: "expense_to_stock", entityType: "accounting", description: `Expense #${row.id} (${row.category} RP ${row.amount}) moved to stock: ${outcome.body.lines} lines` });
    res.json({ ...outcome.body, message: tr(req, { en: "Moved to stock: {n} lines added to the inventory and the expense was replaced.", zh: "已转入库存：{n} 行已入库，原支出已替换。", id: "Dipindahkan ke stok: {n} baris masuk inventaris dan pengeluaran diganti." }, { n: String(outcome.body.lines) }) });
  });
  app.post("/api/reborn/expenses/:id/to-stock", toStockHandler);
  // One tap from the accounts: the upload's own lines, supplier, date and payment go into the stock, each line tied to the inventory item of the same name (else a new item).
  app.post("/api/reborn/expenses/:id/to-stock-auto", requireExpenses(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const [row] = await db.select().from(expenseUploads).where(and(eq(expenseUploads.id, Number(req.params.id)), eq(expenseUploads.companyId, cid)));
    if (!row) return res.status(404).json({ message: tr(req, { en: "Expense not found", zh: "找不到该支出", id: "Pengeluaran tidak ditemukan" }) });
    const readLines = expenseItemsOf((() => { try { return row.items ? JSON.parse(row.items) : []; } catch { return []; } })());
    // An upload with no item lines (just an amount) becomes one stock line named after what it was for, at its whole amount.
    const lines = readLines.length ? readLines : Number(row.amount) > 0 ? [{ name: (row.note || "").trim().slice(0, 80) || row.category.charAt(0).toUpperCase() + row.category.slice(1), qty: 1, unitCost: Number(row.amount) }] : [];
    const [bill] = row.ledgerEntryId ? await db.select().from(supplierPayables).where(and(eq(supplierPayables.ledgerEntryId, row.ledgerEntryId), eq(supplierPayables.status, "unpaid"))) : [];
    if (!lines.length) return res.status(400).json({ message: tr(req, { en: "This upload has no amount to move to stock.", zh: "该上传没有可转入库存的金额。", id: "Unggahan ini tidak punya jumlah untuk dipindahkan ke stok." }) });
    // No payment method saved on a paid upload: it was paid in cash.
    const byName = new Map<string, number>();
    for (const product of [...(await inventoryForReceipt(cid))].sort((a, b) => a.id - b.id)) if (!byName.has(product.name.trim().toLowerCase())) byName.set(product.name.trim().toLowerCase(), product.id);
    const sub: any = Object.create(req);
    sub.params = { id: String(row.id) };
    sub.body = { supplier: row.payee || "", supplierPhone: row.payeePhone || "", invoiceNo: row.invoiceNo || "", date: row.spentOn, paid: !bill, dueDate: bill?.dueDate ?? undefined, payMethod: bill ? undefined : payMethodOf(row.payMethod) ?? "cash",
      items: lines.map((line) => ({ productId: byName.get(line.name.trim().toLowerCase()) ?? null, name: line.name, qty: line.qty, unitCost: line.unitCost, packSize: 1 })) };
    const outcome = await runHandler(toStockHandler, sub);
    res.status(outcome.status).json(outcome.body);
  }));

  // ── Tax and service fee (Admin › Accounting › Tax and service fee): a change only reaches bills opened after it, every change is kept with who made it ──
  const TAX_FEE_HISTORY_KEY = "taxFeeHistory";
  const MAX_TAX_FEE_HISTORY = 30;
  app.get("/api/reborn/admin/tax-fees", requireAdmin(async (_req, res) => {
    const current = await getSettings();
    res.json({ taxPercent: current.taxPercent, serviceFeePercent: current.serviceFeePercent, taxKept: current.taxKept, serviceFeeKept: current.serviceFeeKept, posCanChangeFees: current.posCanChangeFees, history: await readSetting<unknown[]>(TAX_FEE_HISTORY_KEY, []) });
  }));
  app.put("/api/reborn/admin/tax-fees", requireAdmin(async (req, res) => {
    const taxPercent = cleanRate(req.body?.taxPercent);
    const serviceFeePercent = cleanRate(req.body?.serviceFeePercent);
    if (taxPercent === null || serviceFeePercent === null) return res.status(400).json({ message: tr(req, { en: "Enter the tax and the service fee as a percent from 0 to 100", zh: "请输入 0 到 100 的税率和服务费百分比", id: "Masukkan pajak dan biaya layanan sebagai persen 0 sampai 100" }) });
    const before = await getSettings();
    // Unticking tax (or the service fee) saves 0 but keeps the last % so ticking it again brings it back.
    const taxKept = taxPercent > 0 ? taxPercent : (cleanRate(req.body?.taxKept) ?? before.taxKept);
    const serviceFeeKept = serviceFeePercent > 0 ? serviceFeePercent : (cleanRate(req.body?.serviceFeeKept) ?? before.serviceFeeKept);
    const posCanChangeFees = typeof req.body?.posCanChangeFees === "boolean" ? req.body.posCanChangeFees : before.posCanChangeFees;
    const ratesChanged = before.taxPercent !== taxPercent || before.serviceFeePercent !== serviceFeePercent;
    if (!ratesChanged && taxKept === before.taxKept && serviceFeeKept === before.serviceFeeKept && posCanChangeFees === before.posCanChangeFees) return res.json({ taxPercent, serviceFeePercent, taxKept, serviceFeeKept, posCanChangeFees, unchanged: true });
    for (const [key, value] of [["taxPercent", taxPercent], ["serviceFeePercent", serviceFeePercent], ["taxKept", taxKept], ["serviceFeeKept", serviceFeeKept], ["posCanChangeFees", posCanChangeFees]] as const) {
      await db.insert(appSettings).values({ key, value: String(value), updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value: String(value), updatedAt: new Date() } });
    }
    const userId = getUserId(req)!;
    const [admin] = await db.select().from(users).where(eq(users.id, userId));
    const by = [admin?.firstName, admin?.lastName].filter(Boolean).join(" ") || admin?.username || admin?.email || userId;
    const earlier = await readSetting<unknown[]>(TAX_FEE_HISTORY_KEY, []);
    const history = ratesChanged ? [{ at: new Date().toISOString(), by, tax: taxPercent, service: serviceFeePercent, prevTax: before.taxPercent, prevService: before.serviceFeePercent }, ...earlier].slice(0, MAX_TAX_FEE_HISTORY) : earlier;
    if (ratesChanged) await writeSetting(TAX_FEE_HISTORY_KEY, history);
    await logAdmin(req, { targetType: "settings", targetId: "taxFees", action: "tax_fees", entityType: "settings", oldValues: { tax: before.taxPercent, service: before.serviceFeePercent }, newValues: { tax: taxPercent, service: serviceFeePercent }, description: `Tax ${before.taxPercent}% → ${taxPercent}%, service fee ${before.serviceFeePercent}% → ${serviceFeePercent}% (bills opened before keep their rates)` });
    res.json({ taxPercent, serviceFeePercent, taxKept, serviceFeeKept, posCanChangeFees, history });
  }));

  // ── Monthly and overall accounting reports (Admin › Accounting › Reports) ──
  const MONTH_START_OFFSET = "+07:00"; // the venue's clock, as receipts are booked
  const reportUploads = async (cid: number) => (await db.select({ id: expenseUploads.id, ledgerEntryId: expenseUploads.ledgerEntryId, category: expenseUploads.category }).from(expenseUploads).where(eq(expenseUploads.companyId, cid)));
  const monthBounds = (month: string) => {
    const [year, number] = month.split("-").map(Number);
    const next = number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, "0")}`;
    return { from: new Date(`${month}-01T00:00:00${MONTH_START_OFFSET}`), to: new Date(`${next}-01T00:00:00${MONTH_START_OFFSET}`) };
  };
  app.get("/api/reborn/admin/accounting/monthly", requireAdmin(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const month = MONTH_RE.test(String(req.query.month || "")) ? String(req.query.month) : (await ensureVenueSession()).day.slice(0, 7);
    const { from, to } = monthBounds(month);
    const lines = await db.select(LEDGER_LIGHT).from(ledgerEntries).where(and(sql`${ledgerEntries.createdAt} >= ${from}`, sql`${ledgerEntries.createdAt} < ${to}`, sql`${ledgerEntries.refType} IS DISTINCT FROM 'pos_closing'`));
    const costs = cleanFixedCosts(await readSetting<unknown>(FIXED_COSTS_KEY, []));
    const actuals = await readSetting<MonthlyActuals>(FIXED_ACTUALS_KEY, {});
    const payrollMonthly = (await readSetting<boolean>(SALARY_FROM_PAYROLL_KEY, false)) ? await monthlyPayrollSalary(cid) : 0;
    const days = daysInMonth(month);
    const planned = dailyCosts(costs, month, actuals, payrollMonthly / days);
    res.json({ month, report: periodReport(lines, await reportUploads(cid)), plannedRunningCosts: Math.round(planned.perDay * days * 100) / 100, pendingBills: planned.pending, prizePool: await getSpinPool() });
  }));
  // The last N days (the 7 / 30 / 90 day buttons at the top of Accounting), read the same way as a month.
  const sinceDays = (value: unknown) => new Date(Date.now() - Math.min(365, Math.max(1, Number(value) || 30)) * DAY_MS);
  // A chosen "from – to" (both days included, venue clock, YYYY-MM-DD) instead of the last N days; null when no valid pair is given.
  const MAX_RANGE_DAYS = 1830;
  const chosenRange = (query: Record<string, unknown>) => {
    const a = String(query.from || ""), b = String(query.to || "");
    if (!DAY_RE.test(a) || !DAY_RE.test(b)) return null;
    const [first, last] = a <= b ? [a, b] : [b, a];
    const from = new Date(`${first}T00:00:00${MONTH_START_OFFSET}`);
    const to = new Date(new Date(`${last}T00:00:00${MONTH_START_OFFSET}`).getTime() + DAY_MS);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to.getTime() - from.getTime() > MAX_RANGE_DAYS * DAY_MS) return null;
    return { from, to };
  };
  app.get("/api/reborn/admin/accounting/period", requireAdmin(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
    const range = chosenRange(req.query);
    const when = range ? sql`${ledgerEntries.createdAt} >= ${range.from} AND ${ledgerEntries.createdAt} < ${range.to}` : sql`${ledgerEntries.createdAt} >= ${sinceDays(days)}`;
    const lines = await db.select(LEDGER_LIGHT).from(ledgerEntries).where(and(when, sql`${ledgerEntries.refType} IS DISTINCT FROM 'pos_closing'`));
    res.json({ days, report: periodReport(lines, await reportUploads(cid)), prizePool: await getSpinPool(), taxFees: await taxFeesCollected(cid, days, range) });
  }));
  // What customers paid as service fee and tax on paid bills (refunded bills are left out): the chosen number of days, and each of the last 12 months by the day the bill was paid.
  const TAX_FEE_MONTHS = 12;
  const taxFeesCollected = async (cid: number, days: number, range: { from: Date; to: Date } | null = null) => {
    const zone = countryOf(companyCountry()).timezone;
    const sum = (rows: any) => ((rows.rows || rows) as any[]);
    const paidWhen = range ? sql`paid_at >= ${range.from} AND paid_at < ${range.to}` : sql`paid_at >= ${sinceDays(days)}`;
    const period = sum(await db.execute(sql`SELECT coalesce(sum(service_fee), 0)::float AS service_fee, coalesce(sum(tax), 0)::float AS tax, count(*)::int AS bills FROM pos_tickets WHERE company_id = ${cid} AND status = 'paid' AND ${paidWhen}`))[0];
    const months = sum(await db.execute(sql`SELECT to_char(paid_at AT TIME ZONE ${zone}, 'YYYY-MM') AS month, coalesce(sum(service_fee), 0)::float AS service_fee, coalesce(sum(tax), 0)::float AS tax, count(*)::int AS bills FROM pos_tickets WHERE company_id = ${cid} AND status = 'paid' AND paid_at >= ${sinceDays(TAX_FEE_MONTHS * 31)} GROUP BY 1 ORDER BY 1 DESC LIMIT ${TAX_FEE_MONTHS}`));
    return { serviceFee: roundMoney(Number(period?.service_fee) || 0), tax: roundMoney(Number(period?.tax) || 0), bills: Number(period?.bills) || 0, months: months.map((m: any) => ({ month: m.month, serviceFee: roundMoney(Number(m.service_fee) || 0), tax: roundMoney(Number(m.tax) || 0), bills: Number(m.bills) || 0 })) };
  };
  app.get("/api/reborn/admin/accounting/overall", requireAdmin(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const lines = await db.select(LEDGER_LIGHT).from(ledgerEntries).where(sql`${ledgerEntries.refType} IS DISTINCT FROM 'pos_closing'`);
    const uploads = await reportUploads(cid);
    res.json({ total: periodReport(lines, uploads), months: monthlyReports(lines, uploads), prizePool: await getSpinPool() });
  }));

  const payrollCommissions = async (cid: number): Promise<Map<string, number>> => {
    const result = await db.execute(sql`SELECT user_id, month, data FROM payslips WHERE company_id = ${cid}`);
    return new Map((((result as any).rows || result) as any[]).map((slip) => [`${slip.user_id}:${slip.month}`, Number(JSON.parse(slip.data || "{}").commission) || 0]));
  };

  // Food and drinks, item by item: sales, cost, promotion given and item commission paid, for a month, the last N days or everything (Reports › Food & drinks).
  const OFF_THE_BILL = ["rejected", "lost", "cancelled"];
  app.get("/api/reborn/admin/accounting/item-profit", requireAdmin(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const monthQuery = String(req.query.month || "");
    const range = chosenRange(req.query) ?? (MONTH_RE.test(monthQuery) ? monthBounds(monthQuery) : null);
    const since = req.query.days ? sinceDays(req.query.days) : null;
    const paidIn = range ? sql`${posTickets.paidAt} >= ${range.from} AND ${posTickets.paidAt} < ${range.to}` : since ? sql`${posTickets.paidAt} >= ${since}` : sql`TRUE`;
    const sold = await db.select({
      itemId: posTicketItems.id, billDiscount: posTickets.discount, billCommission: posTickets.commissionAmount, billReferral: posTickets.referralAmount, billBringer: posTickets.bringerAmount, salesStaffId: posTickets.salesStaffId, orderNo: posTickets.orderNo, customer: posTickets.memberName, onAccountCustomer: posTickets.onAccountCustomer, tableNumber: posTickets.tableNumber, billTotal: posTickets.total, orderedBy: posTicketItems.addedByName, productId: posTicketItems.productId, name: posTicketItems.name, qty: posTicketItems.qty, lineTotal: posTicketItems.lineTotal, station: posTicketItems.station, paidAt: posTickets.paidAt,
      category: posProducts.category, isService: posProducts.isService, packageKind: posProducts.packageKind, regularPrice: posProducts.price, unitCost: posProducts.cost,
      happyStart: posProducts.happyStart, happyEnd: posProducts.happyEnd, happyDays: posProducts.happyDays, bundleItemId: posProducts.bundleItemId, bundleQty: posProducts.bundleQty, addedAt: posTicketItems.addedAt,
    }).from(posTicketItems)
      .innerJoin(posTickets, eq(posTicketItems.orderId, posTickets.id))
      .leftJoin(posProducts, eq(posTicketItems.productId, posProducts.id))
      .where(and(eq(posTickets.companyId, cid), eq(posTickets.status, "paid"), paidIn, notInArray(posTicketItems.status, OFF_THE_BILL)));
    const itemIds = sold.map((row) => row.itemId);
    const commissionRows = itemIds.length ? await db.select({ itemId: staffItemCommissions.itemId, amount: sql<string>`sum(${staffItemCommissions.amount})` }).from(staffItemCommissions)
      .where(and(inArray(staffItemCommissions.itemId, itemIds), isNull(staffItemCommissions.voidedAt))).groupBy(staffItemCommissions.itemId) : [];
    const commissionOf = new Map(commissionRows.map((row) => [row.itemId, Number(row.amount) || 0]));
    // Cost from the deliveries the units came out of (oldest first), shared by the units each line took (a bundle takes its units from its base item); an item with no delivery history uses its own cost.
    const costLines = sold.map((row) => ({ productId: row.productId, qty: Number(row.qty) || 0, bundleItemId: row.bundleItemId, bundleQty: row.bundleQty }));
    const units = baseUnits(costLines);
    const times = sold.map((row) => row.paidAt?.getTime() ?? 0).filter(Boolean);
    const fifoCosts = times.length ? await fifoSaleCosts(units, new Date(Math.min(...times) - DAY_MS), new Date(Math.max(...times) + DAY_MS)) : new Map<number, number>();
    const timeZone = countryOf(companyCountry()).timezone;
    // The venue's happy hours are the windows set on its items: every drink ordered inside one of them is a happy hour sale, even a drink with no window of its own.
    const windows = await db.select({ happyStart: posProducts.happyStart, happyEnd: posProducts.happyEnd, happyDays: posProducts.happyDays }).from(posProducts)
      .where(and(eq(posProducts.companyId, cid), isNotNull(posProducts.happyStart)));
    // Taken off each line as well: its share of the bill's discount, of the commission given out on the bill (agent, referral) and of the
    // salesperson's commission for that venue day.
    const billKeys = sold.map((row) => ({ group: row.orderNo, weight: Number(row.lineTotal) || 0 }));
    const billAmounts = (amountOf: (row: (typeof sold)[number]) => unknown) => new Map(sold.map((row) => [row.orderNo, Number(amountOf(row)) || 0]));
    const discounts = shareOut(billKeys, billAmounts((row) => row.billDiscount));
    const givenOut = shareOut(billKeys, billAmounts((row) => (Number(row.billCommission) || 0) + (Number(row.billReferral) || 0) + (Number(row.billBringer) || 0)));
    const venueDayOf = (paidAt: Date | null) => new Date((paidAt?.getTime() ?? 0) - 3_600_000).toISOString().slice(0, 10);
    const sellerDays = sold.map((row) => ({ group: `${row.salesStaffId ?? ""}|${venueDayOf(row.paidAt)}`, weight: Number(row.lineTotal) || 0 }));
    const days = sold.map((row) => venueDayOf(row.paidAt)).sort();
    const tiers = days.length ? await dailyTierCommissions(days[0], nextDayOf(days[days.length - 1])) : new Map<string, { days: { day: string; amount: number }[] }>();
    const dayAmounts = new Map<string, number>(Array.from(tiers.entries()).flatMap(([userId, entry]) => entry.days.map((day) => [`${userId}|${day.day}`, day.amount] as [string, number])));
    const staffShares = shareOut(sellerDays, dayAmounts);
    const emptyByKind = () => ({ food: 0, drink: 0, other: 0, total: 0 });
    const deductions = { discount: emptyByKind(), staff: emptyByKind() };
    const lines: SoldLine[] = sold.map((row, index) => {
      const qty = costLines[index].qty;
      const kind = kindOf({ productId: row.productId, category: row.category, station: row.station, isService: !!row.isService, isPackage: !!row.packageKind });
      for (const [name, amount] of [["discount", discounts[index]], ["staff", staffShares[index]]] as const) { deductions[name][kind] += amount; deductions[name].total += amount; }
      const cost = costOfLine(costLines[index], units, fifoCosts) ?? (Number(row.unitCost) || 0) * qty;
      return {
        orderNo: row.orderNo, customer: row.customer || row.onAccountCustomer || "", table: row.tableNumber || "", billTotal: Number(row.billTotal) || 0, by: row.orderedBy || "", at: (row.addedAt ?? row.paidAt ?? new Date(0)).toISOString(),
        productId: row.productId, name: row.name, category: row.category, station: row.station, isService: !!row.isService, isPackage: !!row.packageKind,
        inHappyHour: !!row.addedAt && inHappyHours({ ...row, isDrink: kindOf({ productId: row.productId, category: row.category, station: row.station, isService: !!row.isService, isPackage: !!row.packageKind }) === "drink" }, windows, clockInZone(row.addedAt, timeZone)),
        qty, lineTotal: (Number(row.lineTotal) || 0) - discounts[index], regularPrice: Number(row.regularPrice) || 0, cost, commission: (commissionOf.get(row.itemId) || 0) + givenOut[index] + staffShares[index],
      };
    });
    const wasteIn = range ? sql`${posTicketItems.addedAt} >= ${range.from} AND ${posTicketItems.addedAt} < ${range.to}` : since ? sql`${posTicketItems.addedAt} >= ${since}` : sql`TRUE`;
    const lost = await db.select({
      orderNo: posTickets.orderNo, addedAt: posTicketItems.addedAt, productId: posTicketItems.productId, name: posTicketItems.name, station: posTicketItems.station, qty: posTicketItems.qty,
      reason: posTicketItems.rejectReason, by: posTicketItems.addedByName, category: posProducts.category, isService: posProducts.isService, packageKind: posProducts.packageKind, unitCost: posProducts.cost,
    }).from(posTicketItems)
      .innerJoin(posTickets, eq(posTicketItems.orderId, posTickets.id))
      .leftJoin(posProducts, eq(posTicketItems.productId, posProducts.id))
      .where(and(eq(posTickets.companyId, cid), eq(posTicketItems.status, "lost"), wasteIn));
    const wasteLines: WasteLine[] = lost.map((row) => ({
      orderNo: row.orderNo, at: (row.addedAt ?? new Date(0)).toISOString(), productId: row.productId, name: row.name, category: row.category, station: row.station, isService: !!row.isService,
      isPackage: !!row.packageKind, qty: Number(row.qty) || 0, unitCost: Number(row.unitCost) || 0, reason: row.reason || "", by: row.by || "",
    }));
    // Stock bought in the same dates (by the day each delivery came in), to set beside what was sold.
    const deliveredIn = range ? sql`${stockMovements.createdAt} >= ${range.from} AND ${stockMovements.createdAt} < ${range.to}` : since ? sql`${stockMovements.createdAt} >= ${since}` : sql`TRUE`;
    const delivered = await db.select({ productId: stockMovements.productId, category: posProducts.category, station: posProducts.station, units: stockMovements.delta, unitCost: stockMovements.unitCost })
      .from(stockMovements).innerJoin(posProducts, eq(posProducts.id, stockMovements.productId))
      .where(and(eq(posProducts.companyId, cid), eq(stockMovements.reason, "stock_in"), deliveredIn));
    const stockBought = stockBoughtByKind(delivered.map((row) => ({ ...row, unitCost: row.unitCost === null ? null : Number(row.unitCost) })));
    const bookedIn = range ? sql`${ledgerEntries.createdAt} >= ${range.from} AND ${ledgerEntries.createdAt} < ${range.to}` : since ? sql`${ledgerEntries.createdAt} >= ${since}` : sql`TRUE`;
    const booked = await db.select(LEDGER_LIGHT).from(ledgerEntries).where(and(bookedIn, sql`${ledgerEntries.refType} IS DISTINCT FROM 'pos_closing'`));
    const expenses = runningExpenses(booked, await reportUploads(cid), await payrollCommissions(cid));
    res.json({ ...itemProfitReport(lines), wastage: wastageReport(wasteLines), stockBought, deductions, expenses });
  }));

  // Hard liquor sold in total (Reports › Food & drinks card): spirits units + revenue by item, all time / this month / today.
  // Paid bills only, rejected/lost/cancelled lines left out, services and packages left out; a bundle counts its base item's units.
  app.get("/api/reborn/admin/accounting/hard-liquor", requireAdmin(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const sold = await db.select({
      productId: posTicketItems.productId, name: posTicketItems.name, qty: posTicketItems.qty, lineTotal: posTicketItems.lineTotal, paidAt: posTickets.paidAt,
      category: posProducts.category, isService: posProducts.isService, packageKind: posProducts.packageKind,
      bundleItemId: posProducts.bundleItemId, bundleQty: posProducts.bundleQty,
    }).from(posTicketItems)
      .innerJoin(posTickets, eq(posTicketItems.orderId, posTickets.id))
      .leftJoin(posProducts, eq(posTicketItems.productId, posProducts.id))
      .where(and(eq(posTickets.companyId, cid), eq(posTickets.status, "paid"), notInArray(posTicketItems.status, OFF_THE_BILL)));
    const baseIds = Array.from(new Set(sold.map((row) => row.bundleItemId).filter((id): id is number => !!id)));
    const bases = baseIds.length ? await db.select({ id: posProducts.id, name: posProducts.name, category: posProducts.category }).from(posProducts).where(inArray(posProducts.id, baseIds)) : [];
    const baseOf = new Map(bases.map((base) => [base.id, base]));
    const venueDayOf = (paidAt: Date | null) => new Date((paidAt?.getTime() ?? 0) - 3_600_000).toISOString().slice(0, 10);
    const lines = sold.filter((row) => !row.isService && !row.packageKind).map((row) => {
      const base = row.bundleItemId ? baseOf.get(row.bundleItemId) : undefined;
      return {
        name: base?.name ?? row.name, category: base?.category ?? row.category,
        qty: (Number(row.qty) || 0) * (base ? Math.max(1, Number(row.bundleQty) || 1) : 1),
        revenue: Number(row.lineTotal) || 0, day: venueDayOf(row.paidAt),
      };
    });
    res.json(hardLiquorReport(lines, venueDayOf(new Date())));
  }));

  // The lines behind one number of a report, each with where it came from: the POS bill, the expense upload (who, when, receipt), the stock delivery or the payroll entry.
  app.get("/api/reborn/admin/accounting/ledger/:id/photo", requireAdmin(async (req, res) => {
    const [row] = await db.select({ photoUrl: ledgerEntries.photoUrl }).from(ledgerEntries).where(eq(ledgerEntries.id, Number(req.params.id)));
    res.json({ photoUrl: row?.photoUrl || null });
  }));
  // Any accounting line can be corrected by the main admin (amount and note); only the day-close summary cannot.
  app.patch("/api/reborn/admin/accounting/ledger/:id", requireAdmin(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const [row] = await db.select().from(ledgerEntries).where(eq(ledgerEntries.id, Number(req.params.id)));
    if (!row) return res.status(404).json({ message: tr(req, { en: "Entry not found", zh: "找不到该记录", id: "Catatan tidak ditemukan" }) });
    if (row.refType === "pos_closing") return res.status(400).json({ message: tr(req, { en: "The day-close summary cannot be edited", zh: "日结汇总不能修改", id: "Ringkasan tutup hari tidak bisa diubah" }) });
    const patch: { amount?: string; note?: string | null; photoUrl?: string } = {};
    if (req.body?.amount !== undefined) {
      const amount = roundMoney(Number(req.body.amount));
      if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ message: tr(req, { en: "Enter an amount above 0", zh: "请输入大于 0 的金额", id: "Masukkan jumlah di atas 0" }) });
      patch.amount = String(amount);
    }
    if (typeof req.body?.note === "string") patch.note = req.body.note.trim().slice(0, 500) || null;
    if (typeof req.body?.photoUrl === "string" && req.body.photoUrl.startsWith("data:image/") && req.body.photoUrl.length <= MAX_EXPENSE_PHOTO_LENGTH) patch.photoUrl = req.body.photoUrl; // the invoice / receipt photo: added, or replacing the old one
    if (Object.keys(patch).length === 0) return res.status(400).json({ message: tr(req, { en: "Nothing to change", zh: "没有可修改的内容", id: "Tidak ada yang diubah" }) });
    await db.transaction(async (tx) => {
      await tx.update(ledgerEntries).set(patch).where(eq(ledgerEntries.id, row.id));
      if (patch.photoUrl) await setLinePhoto(tx, cid, row, patch.photoUrl);
      // An expense upload keeps the same amount as its line, so Expenses and the reports agree.
      if (row.refType === "expense_upload" && patch.amount !== undefined && Number(row.refId) > 0) await tx.update(expenseUploads).set({ amount: patch.amount }).where(and(eq(expenseUploads.id, Number(row.refId)), eq(expenseUploads.companyId, cid)));
    });
    await logAdmin(req, { targetType: "ledger", targetId: String(row.id), action: "edit_entry", entityType: "accounting", oldValues: { amount: row.amount, note: row.note }, newValues: { ...patch, ...(patch.photoUrl ? { photoUrl: "receipt photo added" } : {}) }, description: `Accounting line #${row.id} (${row.category}) changed: RP ${row.amount} → RP ${patch.amount ?? row.amount}` });
    res.json({ ok: true });
  }));
  // A manual line is removed as it is. A stock delivery typed in Inventory is removed with its stock: the units come off the shelf again (even when that leaves the count below 0), the delivery leaves the oldest-first costing and a bill that was not paid yet is voided.
  // Every other line follows its bill, upload or sale and is voided there.
  const STOCK_LINK_WINDOW_MS = 3 * 24 * 3_600_000; // the closest delivery of the same product and quantity within three days is the one this line booked
  const STOCK_IN_NOTE_RE = /^Stock in: (\d+) ×/;
  const deleteStockDelivery = async (req: Request, res: Response, row: typeof ledgerEntries.$inferSelect) => {
    const refuse = (en: string, zh: string, idText: string) => res.status(400).json({ message: tr(req, { en, zh, id: idText }) });
    if (req.query.keepStock === "1") { // money only: the line and its bill leave the accounts, the stock count and the delivery history stay
      await db.transaction(async (tx) => {
        await tx.update(supplierPayables).set({ status: "void" }).where(and(eq(supplierPayables.ledgerEntryId, row.id), inArray(supplierPayables.status, ["unpaid", "paid"])));
        await tx.delete(ledgerEntries).where(eq(ledgerEntries.id, row.id));
      });
      await logAdmin(req, { targetType: "ledger", targetId: String(row.id), action: "delete_stock_delivery_money_only", entityType: "accounting", oldValues: { category: row.category, amount: row.amount, note: row.note }, description: `Removed stock delivery #${row.id} from the accounts only (stock kept): ${row.note ?? ""}`.slice(0, 500) });
      return res.json({ ok: true });
    }
    const qty = Number(STOCK_IN_NOTE_RE.exec(row.note || "")?.[1]) || 0;
    const productId = Number(row.refId);
    const lineTime = new Date(row.createdAt ?? 0).getTime();
    const moves = qty > 0 && productId ? await db.select().from(stockMovements).where(and(eq(stockMovements.productId, productId), eq(stockMovements.reason, "stock_in"), eq(stockMovements.delta, qty))) : [];
    const move = moves.filter((m) => Math.abs(new Date(m.createdAt ?? 0).getTime() - lineTime) <= STOCK_LINK_WINDOW_MS).sort((a, b) => Math.abs(new Date(a.createdAt ?? 0).getTime() - lineTime) - Math.abs(new Date(b.createdAt ?? 0).getTime() - lineTime))[0];
    // No movement to remove (an old line): the quantity in its note comes off as one stock-out entry instead.
    if (!move && !(qty > 0 && productId)) return refuse("Could not find the stock this delivery added, so it cannot be removed here.", "找不到此送货增加的库存，不能在此删除。", "Stok yang ditambahkan pengiriman ini tidak ditemukan, jadi tidak bisa dihapus di sini.");
    const removedUnits = move?.delta ?? qty;
    const [payable] = await db.select().from(supplierPayables).where(eq(supplierPayables.ledgerEntryId, row.id));
    if (payable?.status === "paid") return refuse("This delivery's bill is already marked paid, so it cannot be removed here.", "此送货的账单已标记为已付，不能在此删除。", "Tagihan pengiriman ini sudah ditandai lunas, jadi tidak bisa dihapus di sini.");
    await db.transaction(async (tx) => {
      await tx.update(posProducts).set({ stock: sql`${posProducts.stock} - ${removedUnits}` }).where(eq(posProducts.id, productId));
      if (move) await tx.delete(stockMovements).where(eq(stockMovements.id, move.id));
      else await tx.insert(stockMovements).values({ productId, delta: -removedUnits, reason: "adjustment", note: `Delivery removed: ${row.note ?? ""}`.slice(0, 200), userId: getUserId(req) });
      if (payable) await tx.update(supplierPayables).set({ status: "void" }).where(eq(supplierPayables.id, payable.id));
      await tx.delete(ledgerEntries).where(eq(ledgerEntries.id, row.id));
    });
    await logAdmin(req, { targetType: "ledger", targetId: String(row.id), action: "delete_stock_delivery", entityType: "accounting", oldValues: { category: row.category, amount: row.amount, note: row.note }, description: `Deleted stock delivery #${row.id}: ${row.note ?? ""} (stock −${removedUnits})`.slice(0, 500) });
    res.json({ ok: true });
  };
  // A loss booked by taking stock out (damaged, expired ...) that was keyed by mistake: the units go back on the shelf, the loss leaves the accounts, and a charge to a staff member that is not settled yet is dropped.
  const STOCK_OUT_NOTE_RE = /^Stock out: (\d+) ×/;
  const deleteStockOutLoss = async (req: Request, res: Response, row: typeof ledgerEntries.$inferSelect) => {
    const refuse = (en: string, zh: string, idText: string) => res.status(400).json({ message: tr(req, { en, zh, id: idText }) });
    const qty = Number(STOCK_OUT_NOTE_RE.exec(row.note || "")?.[1]) || 0;
    const productId = Number(row.refId);
    if (!(qty > 0 && productId)) return refuse("Could not find the stock this loss took out, so it cannot be removed here.", "找不到此损耗扣除的库存，不能在此删除。", "Stok yang dikurangi kerugian ini tidak ditemukan, jadi tidak bisa dihapus di sini.");
    const lineTime = new Date(row.createdAt ?? 0).getTime();
    const gap = (when: Date | null) => Math.abs(new Date(when ?? 0).getTime() - lineTime);
    const moves = await db.select().from(stockMovements).where(and(eq(stockMovements.productId, productId), eq(stockMovements.reason, "adjustment"), eq(stockMovements.delta, -qty)));
    const move = moves.filter((m) => gap(m.createdAt) <= STOCK_LINK_WINDOW_MS).sort((a, b) => gap(a.createdAt) - gap(b.createdAt))[0];
    const charges = await db.select().from(staffCharges).where(and(eq(staffCharges.source, "stock_out"), eq(staffCharges.refId, String(productId)), eq(staffCharges.qty, qty)));
    const charge = charges.filter((c) => gap(c.createdAt) <= STOCK_LINK_WINDOW_MS).sort((a, b) => gap(a.createdAt) - gap(b.createdAt))[0];
    if (charge?.settledAt && charge.settledNote !== "Waived") return refuse("This loss was already charged to a staff member's pay, so it cannot be removed here.", "此损耗已从员工工资中扣除，不能在此删除。", "Kerugian ini sudah dibebankan ke gaji staf, jadi tidak bisa dihapus di sini.");
    await db.transaction(async (tx) => {
      await tx.update(posProducts).set({ stock: sql`${posProducts.stock} + ${qty}` }).where(eq(posProducts.id, productId));
      if (move) await tx.delete(stockMovements).where(eq(stockMovements.id, move.id));
      else await tx.insert(stockMovements).values({ productId, delta: qty, reason: "adjustment", note: `Loss removed: ${row.note ?? ""}`.slice(0, 200), userId: getUserId(req) });
      if (charge) await tx.delete(staffCharges).where(eq(staffCharges.id, charge.id));
      await tx.delete(ledgerEntries).where(eq(ledgerEntries.id, row.id));
    });
    await logAdmin(req, { targetType: "ledger", targetId: String(row.id), action: "delete_stock_loss", entityType: "accounting", oldValues: { category: row.category, amount: row.amount, note: row.note }, description: `Deleted stock loss #${row.id}: ${row.note ?? ""} (stock +${qty})`.slice(0, 500) });
    res.json({ ok: true });
  };
  app.delete("/api/reborn/admin/accounting/ledger/:id", requireAdmin(async (req, res) => {
    const [row] = await db.select().from(ledgerEntries).where(eq(ledgerEntries.id, Number(req.params.id)));
    if (!row) return res.status(404).json({ message: tr(req, { en: "Entry not found", zh: "找不到该记录", id: "Catatan tidak ditemukan" }) });
    if (row.refType === "stock_movement") return deleteStockDelivery(req, res, row);
    if (row.refType === "stock_out") return deleteStockOutLoss(req, res, row);
    if (row.refType === "receipt" || row.refType === "pos_closing") {
      // A receipt keeps its own delete route (it can also take the stock off); a day-close summary is not an accounting line.
      return res.status(400).json({ message: tr(req, { en: "Delete this line from its own screen", zh: "请在其所在页面删除此记录", id: "Hapus baris ini dari layarnya sendiri" }) });
    }
    if (row.refType !== null) {
      // Any other line (a bill, payroll, an expense upload ...): only the accounting line goes; its bill / stock / payroll record stays. An expense upload goes with its line, so it is not left behind as an active upload.
      const uploadId = row.refType === "expense_upload" || row.refType === "expense_void" ? Number(row.refId) : 0;
      const cid = await rebornCompanyId(req);
      await db.transaction(async (tx) => {
        await tx.update(supplierPayables).set({ status: "void" }).where(and(eq(supplierPayables.ledgerEntryId, row.id), inArray(supplierPayables.status, ["unpaid", "paid"])));
        if (uploadId > 0) {
          await tx.delete(ledgerEntries).where(and(inArray(ledgerEntries.refType, ["expense_upload", "expense_void"]), eq(ledgerEntries.refId, String(uploadId))));
          await tx.delete(expenseUploads).where(and(eq(expenseUploads.id, uploadId), eq(expenseUploads.companyId, cid)));
        }
        await tx.delete(ledgerEntries).where(eq(ledgerEntries.id, row.id));
      });
      await logAdmin(req, { targetType: "ledger", targetId: String(row.id), action: "delete_entry_any", entityType: "accounting", oldValues: { kind: row.kind, category: row.category, refType: row.refType, amount: row.amount, note: row.note }, description: `Deleted accounting line #${row.id} (${row.refType}, RP ${row.amount}): ${row.note ?? ""}`.slice(0, 500) });
      return res.json({ ok: true });
    }
    await db.delete(ledgerEntries).where(eq(ledgerEntries.id, row.id));
    await logAdmin(req, { targetType: "ledger", targetId: String(row.id), action: "delete_entry", entityType: "accounting", oldValues: { kind: row.kind, category: row.category, amount: row.amount, note: row.note }, description: `Deleted manual ${row.kind} line #${row.id} (RP ${row.amount})` });
    res.json({ ok: true });
  }));
  const MAX_DRILL_LINES = 500;
  app.get("/api/reborn/admin/accounting/report-lines", requireAdmin(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const group = String(req.query.group || "");
    if (group !== "income" && !(COST_SECTIONS as readonly string[]).includes(group)) return res.status(400).json({ message: tr(req, { en: "Choose a line of the report", zh: "请选择报表中的一项", id: "Pilih satu baris laporan" }) });
    const monthQuery = String(req.query.month || "");
    const range = chosenRange(req.query) ?? (MONTH_RE.test(monthQuery) ? monthBounds(monthQuery) : null);
    const since = req.query.days ? sinceDays(req.query.days) : null;
    const rows = await db.select(LEDGER_LIGHT).from(ledgerEntries).where(and(range ? sql`${ledgerEntries.createdAt} >= ${range.from} AND ${ledgerEntries.createdAt} < ${range.to}` : since ? sql`${ledgerEntries.createdAt} >= ${since}` : sql`TRUE`, sql`${ledgerEntries.refType} IS DISTINCT FROM 'pos_closing'`)).orderBy(desc(ledgerEntries.createdAt));
    const uploads = await reportUploads(cid);
    // Search (name, invoice, amount ...) and Paid / Not paid work on every line of the group, not only the newest ones that are shown. A line keeps its supplier bill (paid or not) so it can be paid right here.
    const q = String(req.query.q || "").trim().slice(0, 80);
    const payFilter = req.query.pay === "paid" || req.query.pay === "unpaid" ? String(req.query.pay) : "";
    const billRows = group === "income" ? [] : await db.select().from(supplierPayables).where(and(eq(supplierPayables.companyId, cid), inArray(supplierPayables.status, ["unpaid", "paid"])));
    const billOfLedger = new Map(billRows.filter((bill) => bill.ledgerEntryId).map((bill) => [bill.ledgerEntryId as number, bill]));
    // Item names inside each line (a sale's items, an upload's lines, a receipt's items), so
    // searching "Bintang" finds the sales containing it. Only loaded when searching.
    const itemNames = q ? await ledgerItemNames(rows) : new Map<number, string>();
    const matchesQ = (entry: { row: typeof ledgerEntries.$inferSelect; counted: { amount: number } }) => {
      const bill = billOfLedger.get(entry.row.id);
      return matchesAccountQuery([entry.row.note, entry.row.category, entry.row.refType, Math.abs(entry.counted.amount), bill?.supplier, bill?.invoiceNo, itemNames.get(entry.row.id)], q);
    };
    // "No receipt photo": lines that carry no photo of their own (an expense upload's photo lives on the upload).
    const noPhotoOnly = req.query.photo === "none";
    const uploadsWithPhoto = noPhotoOnly ? new Set((await db.select({ id: expenseUploads.id }).from(expenseUploads).where(and(eq(expenseUploads.companyId, cid), isNotNull(expenseUploads.photoUrl)))).map((upload) => String(upload.id))) : new Set<string>();
    const lacksPhoto = (row: typeof ledgerEntries.$inferSelect) => !row.photoUrl && !((row.refType === "expense_upload" || row.refType === "expense_void") && uploadsWithPhoto.has(String(row.refId)));
    const matched = rows.map((row) => ({ row, counted: classifyLine(row, uploads) })).filter((entry) => entry.counted.group === group)
      .filter((entry) => (!q || matchesQ(entry)) && (!payFilter || (billOfLedger.get(entry.row.id)?.status === "unpaid") === (payFilter === "unpaid")) && (!noPhotoOnly || lacksPhoto(entry.row)));
    const unpaidBills = matched.map((entry) => billOfLedger.get(entry.row.id)).filter((bill) => bill?.status === "unpaid");
    const shown = matched.slice(0, MAX_DRILL_LINES);
    const userIds = Array.from(new Set(shown.map((entry) => entry.row.userId).filter((id): id is string => !!id)));
    const people = userIds.length ? await db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, username: users.username, email: users.email }).from(users).where(inArray(users.id, userIds)) : [];
    const nameOf = new Map(people.map((person) => [person.id, [person.firstName, person.lastName].filter(Boolean).join(" ") || person.username || person.email || ""]));
    const ticketIds = Array.from(new Set(shown.filter((entry) => entry.row.refType === "pos_order" || entry.row.refType === "pos_refund" || entry.row.refType === "pos_commission" || entry.row.refType === "pos_commission_reversal").map((entry) => Number(entry.row.refId)).filter((id) => Number.isInteger(id) && id > 0)));
    const tickets = ticketIds.length ? await db.select({ id: posTickets.id, orderNo: posTickets.orderNo, tableNumber: posTickets.tableNumber, memberName: posTickets.memberName }).from(posTickets).where(inArray(posTickets.id, ticketIds)) : [];
    const ticketById = new Map(tickets.map((ticket) => [ticket.id, ticket]));
    const uploadIds = Array.from(new Set(shown.map((entry) => entry.row.refType === "expense_upload" || entry.row.refType === "expense_void" ? Number(entry.row.refId) : 0).filter((id) => id > 0)));
    const uploadRows = uploadIds.length ? await db.select(UPLOAD_LIGHT).from(expenseUploads).where(inArray(expenseUploads.id, uploadIds)) : [];
    const uploadRowById = new Map(uploadRows.map((upload) => [upload.id, upload]));
    res.json({
      group, count: matched.length, truncated: matched.length > shown.length, unpaidCount: unpaidBills.length, unpaidTotal: roundMoney(unpaidBills.reduce((sum, bill) => sum + Number(bill!.amount), 0)),
      total: Math.round(matched.reduce((sum, entry) => sum + entry.counted.amount, 0) * 100) / 100,
      lines: shown.map(({ row, counted }) => {
        const ticket = ticketById.get(Number(row.refId));
        const upload = uploadRowById.get(Number(row.refId));
        return {
          id: row.id, at: row.createdAt, amount: counted.amount, category: row.category, refType: row.refType, note: row.note, itemNames: itemNames.get(row.id) || "", canEdit: row.refType !== "pos_closing", canDelete: row.refType !== "pos_closing", by: row.userId ? nameOf.get(row.userId) || "" : "",
          hasPhoto: !!row.photoUrl || !!upload?.photoUrl,
          payable: billOfLedger.get(row.id) ? { id: billOfLedger.get(row.id)!.id, status: billOfLedger.get(row.id)!.status, dueDate: billOfLedger.get(row.id)!.dueDate, payMethod: billOfLedger.get(row.id)!.payMethod, paidOn: billOfLedger.get(row.id)!.paidOn, supplier: billOfLedger.get(row.id)!.supplier, invoiceNo: billOfLedger.get(row.id)!.invoiceNo } : null,
          bill: ticket ? { id: ticket.id, orderNo: ticket.orderNo, table: ticket.tableNumber, member: ticket.memberName } : null,
          upload: upload ? { id: upload.id, hasItems: !!upload.items, payee: upload.payee, uploadedBy: upload.uploadedByName, spentOn: upload.spentOn, status: upload.status, voidReason: upload.voidReason, hasPhoto: !!upload.photoUrl } : null,
        };
      }),
    });
  }));

  app.get("/api/reborn/industries", requireStaff(async (_req, res) => { res.json(await companyIndustries()); }));
  // Drops old industry names from the items (what the BridgeX admin removed from the list), keeping the ones still offered.
  app.post("/api/reborn/admin/industries/tidy", requireAdmin(async (req, res) => {
    const changed = await tidyProductIndustries();
    await logAdmin(req, { targetType: "inventory", action: "tidy_industries", entityType: "product", description: `Industries tidied on ${changed} item(s)` });
    res.json({ changed });
  }));
  app.get("/api/reborn/staff/feedback", requireStaff(async (_req, res) => {
    const reborn = (await db.select().from(bridgeCompanies).where(eq(bridgeCompanies.slug, homeCompanySlug())).limit(1))[0]; if (!reborn) return res.json([]);
    const result=await db.execute(sql`SELECT f.*, COALESCE(NULLIF(trim(concat(u.first_name,' ',u.last_name)),''),u.email) user_name, COALESCE(NULLIF(trim(concat(s.first_name,' ',s.last_name)),''),s.email) staff_name FROM bridge_feedback f LEFT JOIN users u ON u.id=f.user_id LEFT JOIN users s ON s.id=f.staff_user_id WHERE f.company_id=${reborn.id} ORDER BY f.id DESC LIMIT 300`); res.json(result.rows||result);
  }));
  const ROSTER_MAX_ROWS = 2000;
  app.get("/api/reborn/admin/attendance", requireAdmin(async (req, res) => {
    const status = String(req.query.status || "");
    const cid = await rebornCompanyId(req);
    const first = String(req.query.from || ""), last = String(req.query.to || "");
    const ranged = DAY_RE.test(first) && DAY_RE.test(last); // the roster asks for whole months
    const cond = and(eq(staffAttendance.companyId, cid), status ? eq(staffAttendance.status, status) : undefined, ranged ? sql`${staffAttendance.workDate} >= ${first} AND ${staffAttendance.workDate} <= ${last}` : undefined);
    const rows = await db.select().from(staffAttendance).where(cond).orderBy(desc(staffAttendance.id)).limit(ranged ? ROSTER_MAX_ROWS : 200);
    const ids = Array.from(new Set(rows.map((r) => r.userId)));
    const us = ids.length ? await db.select().from(users).where(inArray(users.id, ids)) : [];
    const map = new Map(us.map((u: any) => [u.id, nameOf(u)]));
    for (const [id, real] of await realNamesOf(cid, ids)) map.set(id, real);
    res.json(rows.map((r) => ({ ...r, staffName: map.get(r.userId) || r.userId })));
  }));
  // Delete a check-in photo to save storage (keeps the attendance record).
  app.delete("/api/reborn/admin/attendance/:id/photo", requireAdmin(async (req, res) => {
    await db.update(staffAttendance).set({ checkInPhoto: null }).where(eq(staffAttendance.id, Number(req.params.id)));
    res.json({ ok: true });
  }));
  app.post("/api/reborn/admin/attendance/:id/decide", requireAdmin(async (req, res) => {
    const approve = !!req.body?.approve;
    const [row] = await db.update(staffAttendance).set({ status: approve ? "approved" : "rejected", decidedBy: getUserId(req)!, decisionNote: req.body?.note || null }).where(eq(staffAttendance.id, Number(req.params.id))).returning();
    if (!row) return res.status(404).json({ message: tr(req, { en: "Not found", zh: "未找到", id: "Tidak ditemukan" }) });
    await notifyUserI18n(row.userId, "attendance_decision", (lang) => ({ title: row.status === "approved" ? pick(lang, { en: "Attendance approved", zh: "考勤已批准", id: "Absensi disetujui" }) : pick(lang, { en: "Attendance rejected", zh: "考勤被拒绝", id: "Absensi ditolak" }), body: `${row.workDate}${row.decisionNote ? ` · ${row.decisionNote}` : ""}` }), { path: "/staff", attendanceId: row.id });
    pushUserI18n(row.userId, (lang) => ({ title: approve ? pick(lang, { en: "✅ Attendance approved", zh: "✅ 考勤已批准", id: "✅ Absensi disetujui" }) : pick(lang, { en: "Attendance rejected", zh: "考勤被拒绝", id: "Absensi ditolak" }), body: `${row.workDate}${!approve && row.decisionNote ? ` — ${row.decisionNote}` : ""}`, url: "/reborn-admin", tag: `att-${row.id}` })).catch(() => {});
    res.json(row);
  }));
  app.get("/api/reborn/admin/shifts", requireManager(async (req, res) => {
    const from = String(req.query.from || ""), to = String(req.query.to || "");
    const cid = await rebornCompanyId(req);
    let rows;
    if (from && to) rows = await db.select().from(workerShifts).where(and(eq(workerShifts.companyId, cid), sql`${workerShifts.shiftDate} >= ${from}`, sql`${workerShifts.shiftDate} <= ${to}`)).orderBy(workerShifts.shiftDate);
    else rows = await db.select().from(workerShifts).where(eq(workerShifts.companyId, cid)).orderBy(desc(workerShifts.shiftDate)).limit(300);
    const ids = Array.from(new Set(rows.map((r) => r.userId)));
    const us = ids.length ? await db.select().from(users).where(inArray(users.id, ids)) : [];
    const map = new Map(us.map((u: any) => [u.id, nameOf(u)]));
    for (const [id, real] of await realNamesOf(cid, ids)) map.set(id, real);
    res.json(rows.map((r) => ({ ...r, staffName: map.get(r.userId) || r.userId })));
  }));
  // Put one or more people on the schedule for one or more dates at once (the calendar ticks several days). The same shift is never added twice.
  app.post("/api/reborn/admin/shifts", requireManager(async (req, res) => {
    const b = req.body || {};
    const userIds = Array.from(new Set((Array.isArray(b.userIds) ? b.userIds : [b.userId]).map((x: unknown) => String(x || "")).filter(Boolean)));
    // Each day has its own hours: `days` = [{ date, startTime, endTime }] (the old form — dates[] + one pair of times — still works).
    const rawDays: any[] = Array.isArray(b.days) ? b.days : (Array.isArray(b.dates) ? b.dates : [b.shiftDate]).map((date: unknown) => ({ date, startTime: b.startTime, endTime: b.endTime }));
    const byDate = new Map<string, { date: string; startTime: string; endTime: string }>();
    for (const day of rawDays) {
      const date = String(day?.date || ""), startTime = String(day?.startTime || ""), endTime = String(day?.endTime || "");
      if (/^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(startTime) && /^\d{2}:\d{2}$/.test(endTime)) byDate.set(date, { date, startTime, endTime });
    }
    const days = Array.from(byDate.values()).sort((x, y) => x.date.localeCompare(y.date));
    if (!userIds.length || !days.length) return res.status(400).json({ message: tr(req, { en: "Worker, date and times are required.", zh: "请填写员工、日期和时间。", id: "Pekerja, tanggal, dan jam wajib diisi." }) });
    if (userIds.length * days.length > MAX_SHIFTS_AT_ONCE) return res.status(400).json({ message: tr(req, { en: "That is too many shifts at once (at most {n}).", zh: "一次添加的班次太多（最多 {n} 个）。", id: "Terlalu banyak shift sekaligus (maksimal {n})." }, { n: MAX_SHIFTS_AT_ONCE }) });
    const cid = await rebornCompanyId(req);
    const team = await db.select({ id: bridgeCompanyMembers.userId }).from(bridgeCompanyMembers).where(and(eq(bridgeCompanyMembers.companyId, cid), inArray(bridgeCompanyMembers.userId, userIds)));
    if (team.length !== userIds.length) return res.status(404).json({ message: tr(req, { en: "Staff member not found", zh: "找不到该员工", id: "Staf tidak ditemukan" }) });
    const already = await db.select({ userId: workerShifts.userId, shiftDate: workerShifts.shiftDate, startTime: workerShifts.startTime, endTime: workerShifts.endTime }).from(workerShifts)
      .where(and(eq(workerShifts.companyId, cid), inArray(workerShifts.userId, userIds), inArray(workerShifts.shiftDate, days.map((d) => d.date))));
    const taken = new Set(already.map((row) => `${row.userId}|${row.shiftDate}|${row.startTime}|${row.endTime}`));
    const rows = userIds.flatMap((userId) => days.filter((d) => !taken.has(`${userId}|${d.date}|${d.startTime}|${d.endTime}`)).map((d) => ({ userId, companyId: cid, shiftDate: d.date, startTime: d.startTime, endTime: d.endTime, role: null, note: b.note || null, createdBy: getUserId(req)! })));
    const added = rows.length ? await db.insert(workerShifts).values(rows).returning() : [];
    for (const userId of userIds) {
      const mine = added.filter((row) => row.userId === userId).sort((x, y) => x.shiftDate.localeCompare(y.shiftDate));
      if (!mine.length) continue;
      const list = mine.slice(0, SHIFT_DATES_IN_NOTICE).map((row) => `${row.shiftDate} ${row.startTime}–${row.endTime}`).join(", ") + (mine.length > SHIFT_DATES_IN_NOTICE ? ` +${mine.length - SHIFT_DATES_IN_NOTICE}` : "");
      await notifyUserI18n(userId, "shift", (lang) => ({ title: pick(lang, { en: "New work shift", zh: "新的排班", id: "Jadwal kerja baru" }), body: list }), { path: "/staff" });
    }
    await logAdmin(req, { targetType: "shift", action: "add_shifts", entityType: "staff", description: `Scheduled ${added.length} shift(s) for ${userIds.length} person(s) on ${days.length} date(s)` });
    res.json({ added: added.length, skipped: userIds.length * days.length - added.length });
  }));
  app.patch("/api/reborn/admin/shifts/:id", requireManager(async (req, res) => {
    const b = req.body || {};
    const patch: Partial<typeof workerShifts.$inferInsert> = {};
    if (b.shiftDate !== undefined) { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.shiftDate))) return res.status(400).json({ message: tr(req, { en: "Choose a date", zh: "请选择日期", id: "Pilih tanggal" }) }); patch.shiftDate = String(b.shiftDate); }
    for (const key of ["startTime", "endTime"] as const) if (b[key] !== undefined) { if (!/^\d{2}:\d{2}$/.test(String(b[key]))) return res.status(400).json({ message: tr(req, { en: "Choose the times", zh: "请选择时间", id: "Pilih jamnya" }) }); patch[key] = String(b[key]); }
    if (!Object.keys(patch).length) return res.status(400).json({ message: tr(req, { en: "Nothing to change", zh: "没有可修改的内容", id: "Tidak ada yang diubah" }) });
    const [row] = await db.update(workerShifts).set(patch).where(and(eq(workerShifts.id, Number(req.params.id)), eq(workerShifts.companyId, await rebornCompanyId(req)))).returning();
    if (!row) return res.status(404).json({ message: tr(req, { en: "Shift not found", zh: "找不到该班次", id: "Shift tidak ditemukan" }) });
    await notifyUserI18n(row.userId, "shift", (lang) => ({ title: pick(lang, { en: "Your shift changed", zh: "您的班次已更改", id: "Shift Anda berubah" }), body: `${row.shiftDate} · ${row.startTime}–${row.endTime}` }), { path: "/staff" });
    await logAdmin(req, { targetUserId: row.userId, targetType: "shift", targetId: String(row.id), action: "edit_shift", entityType: "staff", description: `Shift changed to ${row.shiftDate} ${row.startTime}–${row.endTime}` });
    res.json(row);
  }));
  app.delete("/api/reborn/admin/shifts/:id", requireManager(async (req, res) => {
    await db.delete(workerShifts).where(and(eq(workerShifts.id, Number(req.params.id)), eq(workerShifts.companyId, await rebornCompanyId(req))));
    res.json({ ok: true });
  }));
  app.get("/api/reborn/admin/leave", requireAdmin(async (req, res) => {
    const status = String(req.query.status || "");
    const cid = await rebornCompanyId(req);
    const cond = status ? and(eq(leaveRequests.companyId, cid), eq(leaveRequests.status, status)) : eq(leaveRequests.companyId, cid);
    const rows = await db.select().from(leaveRequests).where(cond).orderBy(desc(leaveRequests.id)).limit(200);
    const ids = Array.from(new Set(rows.map((r) => r.userId)));
    const us = ids.length ? await db.select().from(users).where(inArray(users.id, ids)) : [];
    const map = new Map(us.map((u: any) => [u.id, nameOf(u)]));
    for (const [id, real] of await realNamesOf(cid, ids)) map.set(id, real);
    res.json(rows.map((r) => ({ ...r, staffName: map.get(r.userId) || r.userId })));
  }));
  app.post("/api/reborn/admin/leave/:id/decide", requireAdmin(async (req, res) => {
    const approve = !!req.body?.approve;
    const [row] = await db.update(leaveRequests).set({
      status: approve ? "approved" : "rejected",
      paid: approve ? !!req.body?.paid : null,
      decidedBy: getUserId(req)!, decisionNote: req.body?.note || null,
    }).where(eq(leaveRequests.id, Number(req.params.id))).returning();
    if (!row) return res.status(404).json({ message: tr(req, { en: "Not found", zh: "未找到", id: "Tidak ditemukan" }) });
    const leaveKind = (lang: Lang) => row.type === "mc" ? pick(lang, { en: "Medical leave", zh: "病假", id: "Cuti sakit" }) : pick(lang, { en: "Leave", zh: "请假", id: "Cuti" });
    await notifyUserI18n(row.userId, "leave_decision", (lang) => ({
      title: row.status === "approved"
        ? pick(lang, { en: "{kind} approved", zh: "{kind}已批准", id: "{kind} disetujui" }, { kind: leaveKind(lang) })
        : pick(lang, { en: "{kind} rejected", zh: "{kind}被拒绝", id: "{kind} ditolak" }, { kind: leaveKind(lang) }),
      body: `${pick(lang, { en: "{from} to {to}", zh: "{from} 至 {to}", id: "{from} sampai {to}" }, { from: row.startDate, to: row.endDate })}${row.decisionNote ? ` · ${row.decisionNote}` : ""}`,
    }), { path: "/staff", leaveId: row.id });
    pushUserI18n(row.userId, (lang) => approve
      ? { title: pick(lang, { en: "✅ Leave approved", zh: "✅ 请假已批准", id: "✅ Cuti disetujui" }), body: `${leaveKind(lang)} ${row.startDate}${row.endDate !== row.startDate ? `→${row.endDate}` : ""} — ${row.paid ? pick(lang, { en: "paid", zh: "带薪", id: "dibayar" }) : pick(lang, { en: "unpaid", zh: "无薪", id: "tidak dibayar" })}`, url: "/reborn-admin", tag: `leave-${row.id}` }
      : { title: pick(lang, { en: "Leave rejected", zh: "请假被拒绝", id: "Cuti ditolak" }), body: `${leaveKind(lang)} ${row.startDate}${row.decisionNote ? ` — ${row.decisionNote}` : ""}`, url: "/reborn-admin", tag: `leave-${row.id}` }).catch(() => {});
    res.json(row);
  }));

  // A still-pending booking whose date passed more than 3 days ago is dropped from
  // booking lists; upcoming ones always stay.
  const isStalePending = (r: { status: string; appointmentDate: Date | string }) =>
    (r.status === "pending" || r.status === "scheduled") && new Date(r.appointmentDate).getTime() < Date.now() - 3 * 86_400_000;

  // Booking info for members — enabled areas (each with its own hours/slots) + next 7 days.
  app.get("/api/reborn/booking/info", requireAuth, async (_req, res) => {
    const s = await getSettings();
    const days: any[] = [];
    const base = new Date();
    for (let i = 0; i < 7; i++) {
      const d = new Date(base); d.setDate(base.getDate() + i);
      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      days.push({ date: dateStr, weekday: d.getDay() });
    }
    // Strip the (large) inline image from the list; the app lazy-loads it per area.
    // Slots depend on the chosen date (per-weekday schedule) → fetched from /availability.
    const today = todayStr();
    const areas = enabledAreas(s.bookingAreas).map(({ image, ...a }) => ({
      ...a,
      hasImage: !!image,
      hours: areaHoursTextForDate(a as any, today),
    }));
    res.json({ note: s.bookingNote, hoursSummary: bookingHoursSummary(), areas, days, askHours: s.bookingAskHours, askSpecial: s.bookingAskSpecial, occasions: BOOKING_OCCASIONS.map((o) => o.id), tableDayLock: s.bookingTableDayLock });
  });
  // Serve one area's layout image (kept out of booking/info to keep that payload small).
  app.get("/api/reborn/booking/area-image/:areaId", requireAuth, async (req, res) => {
    const s = await getSettings();
    const area = enabledAreas(s.bookingAreas).find((a) => a.id === req.params.areaId);
    const m = area?.image && /^data:([^;]+);base64,(.+)$/.exec(area.image);
    if (!m) return res.sendStatus(404);
    res.setHeader("Content-Type", m[1]);
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.send(Buffer.from(m[2], "base64"));
  });
  const ADDRESS_NEEDED = { en: "Enter the full address where you want the service.", zh: "请输入需要上门服务的完整地址。", id: "Isi alamat lengkap tempat layanan dilakukan." };
  // Member creates a booking from the app.
  app.post("/api/reborn/booking", requireAuth, async (req, res) => {
    const userId = getUserId(req)!;
    const b = req.body || {};
    const date = String(b.date || todayStr());
    const s = await getSettings();
    const areas = enabledAreas(s.bookingAreas);
    const area = areas.find((a) => a.id === b.areaId || a.name === b.area);
    if (!area) return res.status(400).json({ message: tr(req, { en: "Pick an area", zh: "请选择区域", id: "Pilih area" }) });
    const slots = areaSlotsForDate(area, date);
    if (!slots.length) return res.status(400).json({ message: tr(req, { en: "Closed on that day — please pick another date.", zh: "当天不营业，请选择其他日期。", id: "Tutup pada hari itu — silakan pilih tanggal lain." }) });
    const slot = slots.includes(String(b.slot)) ? String(b.slot) : null;
    if (!slot) return res.status(400).json({ message: tr(req, { en: "Pick a valid time slot", zh: "请选择有效的时段", id: "Pilih jam yang valid" }) });
    const table = b.table && area.tables.includes(String(b.table)) ? String(b.table) : undefined;
    if (area.tables.length && !table) return res.status(400).json({ message: tr(req, { en: "Pick a table", zh: "请选择桌位", id: "Pilih meja" }) });
    const address = atCustomerPlace(area) ? serviceAddressFrom(b.address) : "";
    if (atCustomerPlace(area) && !address) return res.status(400).json({ message: tr(req, ADDRESS_NEEDED) });
    const whenDt = bookingWhen(areaOpenHourForDate(area, date), date, slot);
    if (await isAreaBlocked(area, whenDt)) return res.status(409).json({ message: tr(req, { en: "That time is not available. Please pick another.", zh: "该时段不可预订，请选择其他时间。", id: "Jam itu tidak tersedia. Silakan pilih yang lain." }) });
    // Prevent double-booking the same table/room at the same time.
    if (table && await isTableTaken(area, table, whenDt))
      return res.status(409).json({ message: tr(req, tableDayLockOn() ? { en: "{t} is already booked that day. Please pick another.", zh: "{t} 当天已被预订，请选择其他桌位。", id: "{t} sudah dipesan hari itu. Silakan pilih yang lain." } : { en: "{t} is already booked for that time. Please pick another.", zh: "{t} 该时段已被预订，请选择其他桌位。", id: "{t} sudah dipesan untuk jam itu. Silakan pilih yang lain." }, { t: table }) });
    const party = Math.max(1, Number(b.partySize) || 2);
    const cap = tableCap(area, table);
    if (party > cap) return res.status(400).json({ message: tr(req, { en: "{t} seats up to {n} pax. Please reduce the party size or pick a bigger spot.", zh: "{t} 最多容纳 {n} 人，请减少人数或选择更大的位置。", id: "{t} maksimal {n} orang. Kurangi jumlah orang atau pilih tempat yang lebih besar." }, { t: table || tr(req, { en: "This area", zh: "该区域", id: "Area ini" }), n: cap }) });
    const hours = s.bookingAskHours ? Math.max(2, Math.min(8, Number(b.hours) || 2)) : 2;
    const row = await createBooking({ userId, dateStr: date, slot, partySize: Number(b.partySize) || 2, hours, note: s.bookingAskSpecial ? specialRequestText(b.occasion, b.note, b.occasion === "birthday" || mentionsBirthday(String(b.note || "")) ? b.cake : undefined) : undefined, table, address: address || undefined, area: `${area.name} (${area.level})`, openHour: areaOpenHourForDate(area, date), companyId: await rebornCompanyId(req) });
    const label = areaSlotLabelsForDate(area, date)[slots.indexOf(slot)] || slot;
    const [u] = await db.select().from(users).where(eq(users.id, userId));
    await notifyAdmins(`New app booking #${row.id}: ${[u?.firstName, u?.lastName].filter(Boolean).join(" ") || u?.email} · ${date} ${label} · ${row.description} — confirm in the app.`);
    await notifyStaffI18n("new_booking", (lang) => ({ title: pick(lang, { en: "New booking request", zh: "新的预订请求", id: "Permintaan booking baru" }), body: `${[u?.firstName, u?.lastName].filter(Boolean).join(" ") || u?.email || pick(lang, { en: "Member", zh: "会员", id: "Member" })} · ${date} ${label}` }), { path: "/reborn-admin", bookingId: row.id });
    pushAdminsI18n((lang) => ({ title: pick(lang, { en: "New booking to confirm", zh: "有新预订待确认", id: "Booking baru perlu dikonfirmasi" }), body: `${[u?.firstName, u?.lastName].filter(Boolean).join(" ") || u?.email} · ${date} ${label}`, url: "/reborn-admin", tag: `newbk-${row.id}` })).catch(() => {});
    // WhatsApp the member a booking receipt (the address + map pin follow when staff confirm).
    const receiptPhone = await memberWaPhone(userId);
    if (receiptPhone) {
      const phone = receiptPhone;
      (async () => {
        const lang = await langForPhone(phone, userId);
        const msg = waText(lang, "appReceipt", { club: s.clubName || "Reborn Wave", area: area.name, day: fmtDMY(date, lang), time: timeText(lang, slot, label), table: table ? ` · ${table}` : "", n: String(party) });
        await sendToMember(phone, msg, userId);
      })().catch(() => {});
    }
    await logAdmin(req, { targetUserId: userId, targetType: "appointment", targetId: row.id, action: "book", entityType: "booking", description: `Booked ${date} ${label}` });
    res.json({ message: tr(req, { en: "Booked {d} at {tm}. We'll confirm shortly.", zh: "已预订 {d} {tm}，我们会尽快确认。", id: "Dipesan {d} jam {tm}. Kami akan segera konfirmasi." }, { d: date, tm: timeText(reqLang(req), slot, label) }), appointment: row });
  });
  // Which tables/rooms are already taken for an area on a date (to grey them out).
  app.get("/api/reborn/booking/availability", requireAuth, async (req, res) => {
    const s = await getSettings();
    const area = enabledAreas(s.bookingAreas).find((a) => a.id === req.query.areaId);
    if (!area) return res.json({ slots: [], taken: {}, hours: "", closed: true });
    const date = String(req.query.date || todayStr());
    const values = areaSlotsForDate(area, date);
    const labels = areaSlotLabelsForDate(area, date);
    const slots = values.map((v, i) => ({ value: v, label: labels[i] }));
    const taken = await takenTablesForDate(area, date);
    const fullyBooked = values.length > 0 && (await isDateFullyBooked(area, date));
    // Times where every table is taken (shown as "Full"), and — when the whole
    // area is full — the other areas that still have space that day.
    const open = new Set(values.length ? await availableSlotsForDate(area, date) : []);
    const fullSlots = values.filter((v) => !open.has(v));
    const otherAreas = fullyBooked ? (await areasWithSpace(enabledAreas(s.bookingAreas), date, area.id)).map((x) => ({ id: x.id, name: x.name, names: x.names, level: x.level })) : [];
    const caps: Record<string, number> = {};
    for (const t of area.tables) caps[t] = hasPaxLimit(tableCap(area, t)) ? tableCap(area, t) : 0; // 0 = no max
    res.json({ slots, hours: areaHoursTextForDate(area, date), closed: values.length === 0, fullyBooked, fullSlots, otherAreas, taken, caps, maxPax: area.maxPax && area.maxPax > 0 ? area.maxPax : 0 });
  });
  // A member's own bookings (includes ones made over WhatsApp — same account).
  app.get("/api/reborn/my-bookings", requireAuth, async (req, res) => {
    const userId = getUserId(req)!;
    const cid = await rebornCompanyId(req);
    const rows = await db.select().from(appointments).where(and(eq(appointments.companyId, cid), eq(appointments.userId, userId))).orderBy(desc(appointments.appointmentDate)).limit(50);
    res.json(rows.filter((r) => !isStalePending(r)));
  });
  app.post("/api/reborn/my-bookings/:id/cancel", requireAuth, async (req, res) => {
    const userId = getUserId(req)!;
    const id = Number(req.params.id);
    const [a] = await db.select().from(appointments).where(and(eq(appointments.id, id), eq(appointments.userId, userId)));
    if (!a) return res.status(404).json({ message: tr(req, { en: "Booking not found", zh: "找不到该预订", id: "Booking tidak ditemukan" }) });
    // Pending AND confirmed bookings can be cancelled by the member, up to the start time.
    if (!["pending", "scheduled", "confirmed"].includes(a.status)) return res.status(400).json({ message: tr(req, { en: "Can't cancel this booking", zh: "无法取消此预订", id: "Booking ini tidak bisa dibatalkan" }) });
    if (new Date(a.appointmentDate).getTime() <= Date.now()) return res.status(400).json({ message: tr(req, { en: "This booking has already started", zh: "此预订已开始", id: "Booking ini sudah dimulai" }) });
    const [row] = await db.update(appointments).set({ status: "cancelled", adminNote: "Cancelled by member (app)", updatedAt: new Date() }).where(eq(appointments.id, id)).returning();
    await notifyBookingCancelledByMember(row, "app");
    res.json({ message: tr(req, { en: "Booking cancelled", zh: "预订已取消", id: "Booking dibatalkan" }) });
  });
  // Admin — all bookings (recent + upcoming) with member name/phone.
  app.get("/api/reborn/admin/bookings", requireStaff(async (req, res) => {
    const cid = await rebornCompanyId(req);
    // Bookings saved before every path tagged the business (company_id null) belong to the main club.
    const mainId = (await rebornCompany())?.id;
    const scope = cid === mainId ? or(eq(appointments.companyId, cid), isNull(appointments.companyId)) : eq(appointments.companyId, cid);
    const rows = await db.select().from(appointments).where(scope).orderBy(desc(appointments.appointmentDate)).limit(300);
    const ids = Array.from(new Set(rows.map((r) => r.userId).filter(Boolean)));
    const us = ids.length ? await db.select().from(users).where(inArray(users.id, ids as string[])) : [];
    const umap = new Map(us.map((u) => [u.id, u]));
    const now = Date.now();
    const out = rows.filter((r) => !isStalePending(r)).map((r) => {
      const u: any = umap.get(r.userId);
      const start = new Date(r.appointmentDate).getTime();
      // "upcoming" keeps a booking listed until it ends, so staff can still mark the guest Arrived.
      return { ...r, memberName: u ? [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email : "—", memberPhone: u?.phoneNumber || "", upcoming: r.status === "seated" || start + (r.duration || 120) * 60_000 > now, started: start <= now, lateArrivalOk: isNoShowCancel(r) && bookingEnd(r) > now }; // seated guests stay listed until their bill is paid
    });
    res.json(out);
  }));
  app.post("/api/reborn/admin/bookings/:id/status", requireStaff(async (req, res) => {
    const id = Number(req.params.id);
    const status = ["confirmed", "cancelled", "completed", "pending", "seated"].includes(req.body?.status) ? req.body.status : null;
    if (!status) return res.status(400).json({ message: tr(req, { en: "Bad status", zh: "状态无效", id: "Status tidak valid" }) });
    const note = String(req.body?.note || "").trim() || undefined;
    // ✓ Arrived on a booking that was auto-cancelled as a no-show: the guests came late.
    const [cur] = await db.select().from(appointments).where(eq(appointments.id, id));
    const late = !!cur && status === "seated" && cur.status === "cancelled";
    if (late) {
      if (!isNoShowCancel(cur) || bookingEnd(cur) <= Date.now()) return res.status(400).json({ message: tr(req, { en: "This booking was cancelled — make a new booking for the guest.", zh: "此预订已取消——请为客人重新预订。", id: "Booking ini sudah dibatalkan — buat booking baru untuk tamu." }) });
      if (await tableTakenByOther(cur)) return res.status(409).json({ message: tr(req, { en: "This table has been booked by someone else since — seat the guest at another table.", zh: "此桌已被其他人预订——请安排客人到别的桌。", id: "Meja ini sudah dipesan orang lain — dudukkan tamu di meja lain." }) });
    }
    const [row] = await db.update(appointments).set({ status, ...(note ? { adminNote: note } : late ? { adminNote: null } : {}), updatedAt: new Date() }).where(eq(appointments.id, id)).returning();
    if (!row) return res.status(404).json({ message: tr(req, { en: "Not found", zh: "未找到", id: "Tidak ditemukan" }) });
    // A confirmed table booking checks the member in to KOS at that table (from 2h before).
    if ((status === "confirmed" || status === "seated") && row.userId) await autoCheckinFromBooking(row.userId).catch((e) => console.warn("auto check-in", e));
    // Guest marked Arrived → a welcome on WhatsApp (once: not when it was already arrived).
    if (status === "seated" && cur?.status !== "seated") void notifyArrived(row).catch((e) => console.warn("arrived WhatsApp", e));
    // Tell the member on WhatsApp when a booking is confirmed or rejected. `whatsapp` tells the
    // admin's screen whether it went out: sending | noPhone | offline (WhatsApp not linked).
    let whatsapp: "sending" | "noPhone" | "offline" | undefined;
    if ((status === "confirmed" || status === "cancelled") && row.userId) {
      const phone = await memberWaPhone(row.userId);
      whatsapp = !phone ? "noPhone" : (await chatAvailable(phone)) ? "sending" : "offline";
      if (whatsapp !== "sending") void import("./errorWatch").then((m) => m.recordError({ area: "booking", source: "whatsapp", method: "SEND", path: `/api/reborn/admin/bookings/${id}/status`, status: 0, message: `Booking #${id} ${status}: WhatsApp not sent (${whatsapp === "noPhone" ? "member has no phone number" : "WhatsApp is not connected"})` })).catch(() => {});
      const lang = await langForPhone(phone, row.userId);
      const when = fmtBookingWhen(row.appointmentDate, lang);
      const what = localizeBookingText(lang, row.title);
      if (whatsapp === "sending") {
        const msg = status === "confirmed"
          ? waText(lang, "staffConfirmed", { what, when })
          : waText(lang, "staffCancelled", { what, when, note: note ? `: ${note}.` : "." });
        // A confirmation carries the club's address + map pin (the booking reply doesn't).
        const full = status === "confirmed" ? `${msg}\n\n${await locationReply(lang)}` : msg;
        sendToMember(phone, full, row.userId).then((ok) => { if (!ok) console.warn(`[wa] booking #${id} ${status}: WhatsApp not delivered to ${phone}`); }).catch(() => {});
      } else console.warn(`[wa] booking #${id} ${status}: WhatsApp not sent (${whatsapp})`);
      sendPushToUser(row.userId, {
        title: waText(lang, status === "confirmed" ? "pushConfirmedTitle" : "pushCancelledTitle"),
        body: status === "confirmed" ? `${what} — ${when}` : `${what}${note ? ` — ${note}` : ""}. ${waText(lang, "tapRebook")}`,
        url: "/bookings", tag: `booking-${id}`,
      }).catch(() => {});
    }
    await logAdmin(req, { targetUserId: row.userId, targetType: "appointment", targetId: id, action: status, entityType: "booking", description: `Booking #${id} → ${status}${note ? ` (${note})` : ""}` });
    const nLang = await langForPhone("", row.userId);
    await sendRebornUserNotification(row.userId, { type: "booking_status", title: waText(nLang, `status.${status}`), body: `${localizeBookingText(nLang, row.title)}${note ? ` · ${note}` : ""}`, data: { path: "/bookings", bookingId: row.id, status } });
    res.json({ ...row, whatsapp });
  }));
  // Admin blocks a date/time (whole area, or one table/room) so guests can't book it.
  app.post("/api/reborn/admin/bookings/block", requireStaff(async (req, res) => {
    const b = req.body || {};
    const s = await getSettings();
    const area = enabledAreas(s.bookingAreas).find((a) => a.id === b.areaId);
    if (!area) return res.status(400).json({ message: tr(req, { en: "Pick an area", zh: "请选择区域", id: "Pilih area" }) });
    const date = String(b.date || todayStr());
    const slots = areaSlotsForDate(area, date);
    const slot = slots.includes(String(b.slot)) ? String(b.slot) : null;
    if (!slot) return res.status(400).json({ message: tr(req, { en: "Pick a valid time slot", zh: "请选择有效的时段", id: "Pilih jam yang valid" }) });
    const table = b.table && area.tables.includes(String(b.table)) ? String(b.table) : BLOCK_ALL;
    const when = bookingWhen(areaOpenHourForDate(area, date), date, slot);
    const [row] = await db.insert(appointments).values({
      userId: getUserId(req)!, companyId: await rebornCompanyId(req), title: "BLOCKED", service: `${area.name} (${area.level})`,
      description: `Blocked by admin${b.reason ? `: ${b.reason}` : ""}`, notes: `${area.name} (${area.level}) / ${table}`,
      appointmentDate: when, duration: 120, cost: "0", status: "blocked", adminNote: b.reason || null,
    }).returning();
    await logAdmin(req, { targetType: "appointment", targetId: row.id, action: "block", entityType: "booking", description: `Blocked ${area.name} ${b.date} ${slot} (${table})` });
    res.json({ message: tr(req, { en: "Blocked {area} on {d} {slot}{t}.", zh: "已封锁 {area}：{d} {slot}{t}。", id: "{area} diblokir pada {d} {slot}{t}." }, { area: area.name, d: String(b.date || ""), slot, t: table !== BLOCK_ALL ? " · " + table : tr(req, { en: " (whole area)", zh: "（整个区域）", id: " (seluruh area)" }) }), appointment: row });
  }));
  // Admin books on behalf of a member (auto-confirmed).
  app.post("/api/reborn/admin/bookings/manual", requireStaff(async (req, res) => {
    const b = req.body || {};
    const u = await findMemberByCode(b.memberCode || "");
    if (!u) return res.status(404).json({ message: tr(req, { en: "Member not found (code / card / username / email)", zh: "找不到该会员（会员码 / 卡号 / 用户名 / 邮箱）", id: "Member tidak ditemukan (kode / kartu / nama pengguna / email)" }) });
    const s = await getSettings();
    const area = enabledAreas(s.bookingAreas).find((a) => a.id === b.areaId);
    if (!area) return res.status(400).json({ message: tr(req, { en: "Pick an area", zh: "请选择区域", id: "Pilih area" }) });
    const date = String(b.date || todayStr());
    const slots = areaSlotsForDate(area, date);
    if (!slots.length) return res.status(400).json({ message: tr(req, { en: "Closed on that day", zh: "当天不营业", id: "Tutup pada hari itu" }) });
    const slot = slots.includes(String(b.slot)) ? String(b.slot) : null;
    if (!slot) return res.status(400).json({ message: tr(req, { en: "Pick a valid time slot", zh: "请选择有效的时段", id: "Pilih jam yang valid" }) });
    const table = b.table && area.tables.includes(String(b.table)) ? String(b.table) : undefined;
    if (area.tables.length && !table) return res.status(400).json({ message: tr(req, { en: "Pick a table", zh: "请选择桌位", id: "Pilih meja" }) });
    const address = atCustomerPlace(area) ? serviceAddressFrom(b.address) : "";
    if (atCustomerPlace(area) && !address) return res.status(400).json({ message: tr(req, ADDRESS_NEEDED) });
    const when = bookingWhen(areaOpenHourForDate(area, date), date, slot);
    if (await isAreaBlocked(area, when)) return res.status(409).json({ message: tr(req, { en: "That time is blocked", zh: "该时段已被封锁", id: "Jam itu sudah diblokir" }) });
    if (table && await isTableTaken(area, table, when)) return res.status(409).json({ message: tr(req, { en: "{t} is already booked for that time", zh: "{t} 该时段已被预订", id: "{t} sudah dipesan untuk jam itu" }, { t: table }) });
    const manualParty = Math.max(1, Number(b.partySize) || 2);
    if (manualParty > tableCap(area, table)) return res.status(400).json({ message: tr(req, { en: "{t} seats up to {n} pax.", zh: "{t} 最多容纳 {n} 人。", id: "{t} maksimal {n} orang." }, { t: table || tr(req, { en: "This area", zh: "该区域", id: "Area ini" }), n: tableCap(area, table) }) });
    const hours = Math.max(2, Math.min(8, Number(b.hours) || 2));
    const row = await createBooking({ userId: u.id, dateStr: date, slot, partySize: manualParty, hours, table, address: address || undefined, area: `${area.name} (${area.level})`, openHour: areaOpenHourForDate(area, date), companyId: await rebornCompanyId(req) });
    await db.update(appointments).set({ status: "confirmed" }).where(eq(appointments.id, row.id)); // admin booking = confirmed
    const label = areaSlotLabelsForDate(area, date)[slots.indexOf(slot)] || slot;
    const name = [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email;
    const memberPhone = await memberWaPhone(u.id);
    const mLang = await langForPhone(memberPhone, u.id);
    const whenTxt = fmtBookingWhen(when, mLang);
    if (memberPhone) {
      const phone = memberPhone;
      locationReply(mLang)
        .then((loc) => sendToMember(phone, `${waText(mLang, "staffBooked", { club: s.clubName || "Reborn Wave", area: area.name, when: whenTxt, table: table ? ` · ${table}` : "" })}\n\n${loc}`, u.id))
        .catch(() => {});
    }
    sendPushToUser(u.id, { title: waText(mLang, "pushBookedTitle"), body: `${area.name} — ${whenTxt}${table ? ` · ${table}` : ""}`, url: "/bookings", tag: `booking-${row.id}` }).catch(() => {});
    await logAdmin(req, { targetUserId: u.id, targetType: "appointment", targetId: row.id, action: "manual_book", entityType: "booking", description: `Booked ${name} · ${area.name} ${date} ${label}` });
    res.json({ message: tr(req, { en: "Booked {name} · {area} {d} {l}", zh: "已为 {name} 预订 · {area} {d} {l}", id: "Booking untuk {name} · {area} {d} {l}" }, { name: String(name || ""), area: area.name, d: date, l: label }), appointment: row });
  }));

  // Inventory report — stock levels, valuation and low-stock alerts, grouped by category.
  // Inventory from a spreadsheet: items are matched by name — a new name is created, an existing one is updated, and a
  // stock figure becomes the new count (the difference is written as a stock movement).
  app.post("/api/reborn/admin/inventory/import", requireManager(async (req, res) => {
    const { rows, skipped } = cleanImportRows(req.body?.rows);
    const offered = await companyIndustries();
    const isDelivery = req.body?.mode === "delivery"; // new deliveries are added to the stock; otherwise a stock figure is the new count
    const department = cleanIndustries(req.body?.industries).filter((name) => offered.includes(name)).join(",") || null;
    if (!rows.length) return res.status(400).json({ message: tr(req, { en: "No items found in the file", zh: "文件中没有找到商品", id: "Tidak ada item di file" }) });
    const cid = await rebornCompanyId(req);
    const actor = getUserId(req)!;
    const existing = await db.select().from(posProducts).where(and(eq(posProducts.companyId, cid), eq(posProducts.archived, false), isNull(posProducts.packageKind)));
    const byName = new Map(existing.map((product) => [matchKey(product.name), product]));
    let created = 0, updated = 0;
    const importLog: Array<{ id: number; name: string; from: number; to: number }> = [];
    await db.transaction(async (tx) => {
      for (const row of rows) {
        const known = byName.get(matchKey(row.name));
        if (known) {
          const patch: Record<string, unknown> = { category: row.category };
          if (department) patch.department = department;
          if (row.price !== null) patch.price = String(row.price);
          if (row.cost !== null) patch.cost = String(row.cost);
          if (row.supplier) patch.supplierName = row.supplier;
          if (row.phone) patch.supplierPhone = row.phone;
          const delta = row.stock === null ? 0 : isDelivery ? row.stock : row.stock - known.stock;
          if (delta !== 0) importLog.push({ id: known.id, name: known.name, from: known.stock, to: known.stock + delta });
          if (row.stock !== null) patch.stock = known.stock + delta;
          await tx.update(posProducts).set(patch).where(eq(posProducts.id, known.id));
          if (delta !== 0) await tx.insert(stockMovements).values({ companyId: cid, productId: known.id, delta, reason: delta > 0 ? "stock_in" : "adjustment", supplier: row.supplier || null, unitCost: delta > 0 && row.cost !== null ? String(row.cost) : null, note: isDelivery ? "Excel import (delivery)" : "Excel import", userId: actor });
          updated++;
        } else {
          const [made] = await tx.insert(posProducts).values({ companyId: cid, name: row.name, category: row.category, price: String(row.price ?? 0), cost: String(row.cost ?? 0), stock: row.stock ?? 0, supplierName: row.supplier || null, supplierPhone: row.phone || null, department }).returning();
          byName.set(matchKey(row.name), made);
          if ((row.stock ?? 0) > 0) await tx.insert(stockMovements).values({ companyId: cid, productId: made.id, delta: row.stock!, reason: "stock_in", supplier: row.supplier || null, unitCost: row.cost !== null ? String(row.cost) : null, note: "Excel import", userId: actor });
          created++;
        }
      }
    });
    for (const item of importLog.slice(0, 200)) await logAdmin(req, { targetType: "pos_product", targetId: String(item.id), action: "stock_count", entityType: "stock", oldValues: { stock: item.from }, newValues: { stock: item.to }, description: `Stock of "${item.name}": ${item.from} → ${item.to} (Excel import)` });
    await logAdmin(req, { targetType: "inventory", action: "import_inventory", entityType: "stock", description: `Excel import: ${created} new, ${updated} updated, ${skipped} skipped` });
    res.json({ created, updated, skipped, message: tr(req, { en: "Imported: {created} new, {updated} updated", zh: "已导入：新增 {created}，更新 {updated}", id: "Diimpor: {created} baru, {updated} diperbarui" }, { created: String(created), updated: String(updated) }) });
  }));
  // Stock counts changed in Admin › Inventory: only saved after the admin confirms. Each change must start from the number the
  // admin saw (a sale in between makes the save stop), is written to the stock history, and is logged — who, from what to what.
  app.post("/api/reborn/admin/inventory/counts", requireManager(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const actor = getUserId(req)!;
    const note = String(req.body?.note || "").trim().slice(0, 200);
    const asked: Array<{ productId: number; from: number; to: number }> = (Array.isArray(req.body?.changes) ? req.body.changes : []).slice(0, 200)
      .map((c: any) => ({ productId: Number(c?.productId), from: Math.floor(Number(c?.from)), to: Math.floor(Number(c?.to)) }))
      .filter((c: { productId: number; from: number; to: number }) => c.productId > 0 && Number.isFinite(c.from) && Number.isFinite(c.to) && c.to >= 0 && c.to !== c.from);
    if (!asked.length) return res.status(400).json({ message: tr(req, { en: "No changes to save", zh: "没有需要保存的更改", id: "Tidak ada perubahan untuk disimpan" }) });
    const applied: Array<{ id: number; name: string; from: number; to: number }> = [];
    const conflicts: Array<{ id: number; name: string; actual: number }> = [];
    await db.transaction(async (tx) => {
      for (const change of asked) {
        const locked = await tx.execute(sql`SELECT id, name, stock FROM pos_products WHERE id = ${change.productId} AND company_id = ${cid} AND package_kind IS NULL FOR UPDATE`);
        const row = (locked.rows || locked as any[])[0] as { id: number; name: string; stock: number } | undefined;
        if (!row) continue;
        if (Number(row.stock) !== change.from) { conflicts.push({ id: row.id, name: row.name, actual: Number(row.stock) }); continue; }
        await tx.update(posProducts).set({ stock: change.to }).where(eq(posProducts.id, row.id));
        await tx.insert(stockMovements).values({ companyId: cid, productId: row.id, delta: change.to - change.from, reason: "adjustment", note: `Count changed ${change.from} → ${change.to}${note ? `: ${note}` : ""}`, userId: actor });
        applied.push({ id: row.id, name: row.name, from: change.from, to: change.to });
      }
      if (conflicts.length) { applied.length = 0; throw new Error("conflict"); }
    }).catch((error) => { if (error?.message !== "conflict") throw error; });
    if (conflicts.length) return res.status(409).json({ conflicts, message: tr(req, { en: "Stock changed meanwhile (a sale or another admin). Reload and try again.", zh: "库存在此期间已变化（有销售或其他管理员操作），请刷新后重试。", id: "Stok berubah di sela waktu (ada penjualan atau admin lain). Muat ulang dan coba lagi." }) });
    for (const item of applied) {
      await logAdmin(req, { targetType: "pos_product", targetId: String(item.id), action: "stock_count", entityType: "stock", oldValues: { stock: item.from }, newValues: { stock: item.to }, description: `Stock of "${item.name}": ${item.from} → ${item.to} (${item.to - item.from > 0 ? "+" : ""}${item.to - item.from})${note ? ` — ${note}` : ""}` });
    }
    res.json({ changed: applied.length });
  }));
  // Happy hour for many items at once (Admin › Inventory › Happy hour): the same window for every ticked item, a happy price that is a % off each item's own price
  // or one price for all, and optionally "only sold in these hours". `clear` takes happy hour off the ticked items. The per-item box still sets each item on its own.
  app.post("/api/reborn/admin/happy-hour", requireManager(async (req, res) => {
    const ids = (Array.isArray(req.body?.productIds) ? req.body.productIds : []).map((x: unknown) => Number(x)).filter((x: number) => Number.isInteger(x) && x > 0).slice(0, 500);
    if (!ids.length) return res.status(400).json({ message: tr(req, { en: "Tick at least one item", zh: "请至少勾选一件商品", id: "Pilih minimal satu item" }) });
    const cid = await rebornCompanyId(req);
    const clear = !!req.body?.clear;
    if (!clear && !(isValidClock(req.body?.start) && isValidClock(req.body?.end) && req.body.start !== req.body.end)) return res.status(400).json({ message: tr(req, { en: "Set the start and the end time of the happy hour", zh: "请设置欢乐时光的开始和结束时间", id: "Atur jam mulai dan jam selesai happy hour" }) });
    const percent = Math.min(100, Math.max(0, Number(req.body?.percent) || 0));
    const samePrice = Math.max(0, Number(req.body?.price) || 0);
    const rows = await db.select().from(posProducts).where(and(eq(posProducts.companyId, cid), inArray(posProducts.id, ids)));
    for (const row of rows) {
      const patch = clear
        ? { happyStart: null, happyEnd: null, happyPrice: null, happyOnly: false, happyDays: null, happyBuyQty: 0, happyFreeQty: 0 }
        : happyFieldsOf({ happyStart: req.body.start, happyEnd: req.body.end, happyOnly: !!req.body?.onlyDuring, happyDays: req.body?.days, happyBuyQty: req.body?.buyQty, happyFreeQty: req.body?.freeQty, happyPrice: percent > 0 ? roundMoney((Number(row.price) || 0) * (1 - percent / 100)) : samePrice > 0 ? samePrice : null });
      await db.update(posProducts).set(patch).where(eq(posProducts.id, row.id));
    }
    await logAdmin(req, { targetType: "pos_product", action: "happy_hour", entityType: "settings", description: clear ? `Happy hour taken off ${rows.length} item(s)` : `Happy hour ${req.body.start}-${req.body.end} on ${rows.length} item(s)${percent > 0 ? `, ${percent}% off` : samePrice > 0 ? `, RP ${samePrice}` : ""}${req.body?.onlyDuring ? ", only in these hours" : ""}` });
    res.json({ changed: rows.length });
  }));
  // The two per-item ticks (app-order discount, referral commission) set on many items at once; only the ticks that were sent change.
  app.post("/api/reborn/admin/sale-ticks", requireManager(async (req, res) => {
    const ids = (Array.isArray(req.body?.productIds) ? req.body.productIds : []).map(Number).filter((n: number) => Number.isInteger(n) && n > 0).slice(0, 2000);
    const patch = saleTicksOf(req.body);
    if (ids.length === 0 || Object.keys(patch).length === 0) return res.status(400).json({ message: tr(req, { en: "Tick the items and choose what to set", zh: "请勾选商品并选择要设置的内容", id: "Centang item dan pilih yang diatur" }) });
    const cid = await rebornCompanyId(req);
    const done = await db.update(posProducts).set(patch).where(and(eq(posProducts.companyId, cid), inArray(posProducts.id, ids))).returning({ id: posProducts.id });
    await logAdmin(req, { targetType: "pos_product", action: "sale_ticks", entityType: "settings", description: `App discount / referral tick set on ${done.length} item(s): ${JSON.stringify(patch)}` });
    res.json({ changed: done.length });
  }));
  // Happy hour item by item (Admin › Inventory › Happy hour › "Each item"): every item has its own happy price and its own hours. An item with no hours is taken off happy hour.
  app.post("/api/reborn/admin/happy-hour/items", requireManager(async (req, res) => {
    const list = (Array.isArray(req.body?.items) ? req.body.items : []).slice(0, 500);
    const cid = await rebornCompanyId(req);
    let changed = 0;
    for (const entry of list) {
      const id = Number(entry?.id);
      if (!Number.isInteger(id) || id <= 0) continue;
      const patch = happyFieldsOf({ happyStart: entry.happyStart, happyEnd: entry.happyEnd, happyPrice: entry.happyPrice, happyOnly: !!entry.happyOnly, happyDays: entry.happyDays, happyBuyQty: entry.happyBuyQty, happyFreeQty: entry.happyFreeQty });
      const done = await db.update(posProducts).set({ ...patch, ...saleTicksOf(entry) }).where(and(eq(posProducts.id, id), eq(posProducts.companyId, cid))).returning({ id: posProducts.id });
      changed += done.length;
    }
    await logAdmin(req, { targetType: "pos_product", action: "happy_hour_items", entityType: "settings", description: `Happy hour edited item by item on ${changed} item(s)` });
    res.json({ changed });
  }));
  // Sold / damaged / removed per item (Admin › Inventory). A venue day starts at 08:00, so the day and month follow that.
  app.get("/api/reborn/admin/inventory/movement", requireManager(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const period = String(req.query.period || "all");
    // Chosen dates (venue days, both included) win over the period.
    const dayOf = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) ? value : "");
    const from = dayOf(req.query.from);
    const to = dayOf(req.query.to) || from;
    const within = (column: any) => from ? sql`AND ${VENUE_DAY_OF(column)} BETWEEN ${from}::date AND ${to}::date` : period === "today" ? sql`AND ${VENUE_DAY_OF(column)} = ${VENUE_DAY_OF(sql`(now() AT TIME ZONE 'UTC')`)}`
      : period === "month" ? sql`AND date_trunc('month', ${VENUE_DAY_OF(column)}) = date_trunc('month', ${VENUE_DAY_OF(sql`(now() AT TIME ZONE 'UTC')`)})` : sql``;
    const rowsOf = (result: any) => (result.rows || result) as any[];
    const moves = rowsOf(await db.execute(sql`SELECT m.product_id AS "productId", m.delta, m.reason, m.note FROM stock_movements m JOIN pos_products p ON p.id = m.product_id
      WHERE p.company_id = ${cid} AND m.reason <> 'stock_in' ${within(sql`m.created_at`)}`));
    // Lost on a bill: a bundle counts as the single units it holds.
    const lost = rowsOf(await db.execute(sql`SELECT COALESCE(p.bundle_item_id, p.id) AS "productId", SUM(i.qty * COALESCE(p.bundle_qty, 1))::int AS units
      FROM pos_ticket_items i JOIN pos_tickets t ON t.id = i.order_id JOIN pos_products p ON p.id = i.product_id
      WHERE t.company_id = ${cid} AND i.status = 'lost' ${within(sql`COALESCE(i.added_at, t.created_at)`)} GROUP BY 1`));
    const summary: Record<string, Record<string, number>> = Object.fromEntries(summariseStock(moves, lost));
    if (from) { // what was left when the last chosen day ended: today's count with every later change undone
      const rows = rowsOf(await db.execute(sql`SELECT p.id, (p.stock - COALESCE(SUM(m.delta) FILTER (WHERE ${VENUE_DAY_OF(sql`m.created_at`)} > ${to}::date), 0))::int AS "leftThen"
        FROM pos_products p LEFT JOIN stock_movements m ON m.product_id = p.id WHERE p.company_id = ${cid} GROUP BY p.id`));
      for (const row of rows) summary[row.id] = { sold: 0, damaged: 0, removed: 0, ...summary[row.id], leftThen: row.leftThen };
    }
    res.set("Cache-Control", "no-store").json(summary);
  }));
  // Admin › Inventory › Stock out: what was sold and what was taken off the shelf, per item, for a From / To range of venue days (08:00 to 08:00).
  app.get("/api/reborn/admin/inventory/stock-out", requireManager(async (req, res) => {
    const cid = await rebornCompanyId(req);
    const dayStart = (ymd: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(ymd)) ? new Date(`${ymd}T08:00:00+07:00`) : null);
    const from = dayStart(req.query.from);
    const toDay = dayStart(req.query.to);
    const to = toDay ? new Date(toDay.getTime() + 24 * 3_600_000) : null;
    const moves = await db.select({ productId: stockMovements.productId, delta: stockMovements.delta, reason: stockMovements.reason, note: stockMovements.note, at: stockMovements.createdAt })
      .from(stockMovements)
      .innerJoin(posProducts, eq(posProducts.id, stockMovements.productId))
      .where(and(eq(posProducts.companyId, cid), inArray(stockMovements.reason, ["sale", "refund_undo", "refund", "order_reject", "order_cancel", "adjustment"]), from ? gte(stockMovements.createdAt, from) : undefined, to ? lt(stockMovements.createdAt, to) : undefined))
      .orderBy(desc(stockMovements.createdAt)).limit(50000);
    const prods = await db.select({ id: posProducts.id, name: posProducts.name, category: posProducts.category, cost: posProducts.cost }).from(posProducts).where(eq(posProducts.companyId, cid));
    const info = new Map(prods.map((p) => [p.id, { name: p.name, category: p.category || "", cost: Number(p.cost) || 0 }]));
    const summary = summarizeOut(moves, info);
    // The hand-made removals, newest first (damaged, expired, spilled ...), so each can be traced.
    const removed = moves.filter((m) => m.reason === "adjustment" && m.delta < 0 && !/^(Edit item|Removed item) #/.test(String(m.note || ""))).slice(0, 200).map((m) => ({ at: m.at, name: info.get(m.productId)?.name || "", qty: -m.delta, note: String(m.note || "").slice(0, 200) }));
    res.set("Cache-Control", "no-store").json({ ...summary, removed, from: req.query.from || null, to: req.query.to || null });
  }));
  app.get("/api/reborn/admin/inventory", requireManager(async (req, res) => {
    const lowAt = Math.max(0, Number(req.query.lowAt) || 5);
    const cid = await rebornCompanyId(req);
    const rows = await db.select().from(posProducts).where(and(eq(posProducts.companyId, cid), eq(posProducts.archived, false), isNull(posProducts.packageKind), eq(posProducts.isService, false), isNull(posProducts.bundleItemId))).orderBy(posProducts.category, posProducts.name); // packages and bundles hold no stock of their own
    // Distinct suppliers each product has been restocked from (one item, many suppliers).
    const supRows = await db.select({ productId: stockMovements.productId, supplier: stockMovements.supplier, unitCost: stockMovements.unitCost })
      .from(stockMovements).where(and(isNotNull(stockMovements.supplier), sql`${stockMovements.delta} > 0`)).orderBy(stockMovements.createdAt, stockMovements.id);
    const supByProduct = new Map<number, Set<string>>();
    // The last price each supplier charged for the item (rows are oldest first, so the newest delivery wins).
    const priceByProduct = new Map<number, Map<string, number>>();
    for (const r of supRows) {
      if (!r.supplier) continue;
      (supByProduct.get(r.productId) || supByProduct.set(r.productId, new Set()).get(r.productId)!).add(r.supplier);
      if (r.unitCost !== null && Number(r.unitCost) > 0) (priceByProduct.get(r.productId) || priceByProduct.set(r.productId, new Map()).get(r.productId)!).set(r.supplier, Number(r.unitCost));
    }
    const fifo = await loadFifo(rows);
    const items = rows.map((p) => {
      const stock = p.stock ?? 0;
      const run = fifo.get(p.id);
      const cost = run?.layers[0]?.unitCost ?? (Number(p.cost) || 0); // what the next unit sold cost: the oldest delivery left
      const price = Number(p.price) || 0;
      return {
        id: p.id, name: p.name, category: p.category, station: p.station || null, department: p.department || null, active: p.active, posVisible: p.posVisible,
        stock, cost, price, imageUrl: productImageLink(p), unitsPerPack: p.unitsPerPack ?? null, packPrice: p.packPrice === null || p.packPrice === undefined ? null : Number(p.packPrice),
        suppliers: Array.from(supByProduct.get(p.id) || (p.supplierName ? new Set([p.supplierName]) : new Set())),
        supplierPrices: Array.from(supByProduct.get(p.id) || new Set<string>()).map((name) => ({ supplier: name, unitCost: priceByProduct.get(p.id)?.get(name) ?? null })),
        stockValue: Math.round(run && run.layers.length ? run.layers.reduce((sum, layer) => sum + layer.qtyLeft * exactUnitCost(layer.unitCost, p.packPrice, p.unitsPerPack), 0) : stock * exactUnitCost(cost, p.packPrice, p.unitsPerPack)),
        retailValue: Math.round(stock * price),
        low: stock <= lowAt,
      };
    });
    const totals = items.reduce((a, it) => ({
      units: a.units + it.stock,
      cost: a.cost + it.stockValue,
      retail: a.retail + it.retailValue,
      low: a.low + (it.low ? 1 : 0),
    }), { units: 0, cost: 0, retail: 0, low: 0 });
    const byCategory: Record<string, { units: number; cost: number; retail: number }> = {};
    for (const it of items) {
      byCategory[it.category] ||= { units: 0, cost: 0, retail: 0 };
      byCategory[it.category].units += it.stock;
      byCategory[it.category].cost += it.stockValue;
      byCategory[it.category].retail += it.retailValue;
    }
    res.json({ lowAt, items, totals, byCategory });
  }));

  // CRM — WhatsApp/POS contacts captured by the bot.
  app.get("/api/reborn/admin/crm", requireAdmin(async (_req, res) => {
    const rows = await db.select().from(crmContacts).orderBy(desc(crmContacts.updatedAt)).limit(500);
    const stages: Record<string, number> = {};
    for (const c of rows) stages[c.stage] = (stages[c.stage] || 0) + 1;
    res.json({ contacts: rows, stages, count: rows.length });
  }));
  // One switch for the whole company: auto-reply on / off in every chat (the per-chat switch stays as it was).
  app.get("/api/reborn/admin/crm/auto-reply", requireAdmin(async (_req, res) => {
    res.json({ on: (await readSettingValue(AUTO_REPLY_OFF_KEY)) !== "1" });
  }));
  app.put("/api/reborn/admin/crm/auto-reply", requireAdmin(async (req, res) => {
    const on = req.body?.on !== false;
    await saveSettingValue(AUTO_REPLY_OFF_KEY, on ? "0" : "1");
    await logAdmin(req, { targetType: "settings", action: "crm_auto_reply", entityType: "settings", description: on ? "Chat auto-reply turned ON for every chat" : "Chat auto-reply turned OFF for every chat" });
    res.json({ on });
  }));
  // Conversation history for one contact.
  app.get("/api/reborn/admin/crm/:id/messages", requireAdmin(async (req, res) => {
    const id = Number(req.params.id);
    const rows = await db.select().from(crmMessages).where(eq(crmMessages.contactId, id)).orderBy(crmMessages.createdAt).limit(300);
    res.json(rows);
  }));
  // Admin replies to a contact over WhatsApp from the web.
  app.post("/api/reborn/admin/crm/:id/send", requireAdmin(async (req, res) => {
    const id = Number(req.params.id);
    const text = String(req.body?.text || "").trim();
    if (!text) return res.status(400).json({ message: tr(req, { en: "Message is empty", zh: "消息为空", id: "Pesan kosong" }) });
    const out = await sendAdminMessage(id, text);
    await logAdmin(req, { targetType: "crm_contact", targetId: id, action: "wa_reply", entityType: "crm", description: `Replied on WhatsApp: "${text.slice(0, 80)}"` });
    res.status(out.ok ? 200 : 202).json(out);
  }));
  // Edit a contact's profile.
  app.patch("/api/reborn/admin/crm/:id", requireAdmin(async (req, res) => {
    const id = Number(req.params.id);
    const b = req.body || {};
    const patch: any = { updatedAt: new Date() };
    if (typeof b.name === "string") patch.name = b.name.trim() || null;
    if (typeof b.email === "string") patch.email = b.email.trim().toLowerCase() || null;
    if (typeof b.notes === "string") patch.notes = b.notes;
    if (b.lang === "en" || b.lang === "zh" || b.lang === "id") patch.lang = b.lang;
    if (["new", "await_lang", "await_name", "await_email", "await_phone", "await_code", "active", "member"].includes(b.stage)) patch.stage = b.stage;
    if (typeof b.botPaused === "boolean") { patch.botPaused = b.botPaused; if (!b.botPaused) patch.waState = { flow: null }; }
    const [row] = await db.update(crmContacts).set(patch).where(eq(crmContacts.id, id)).returning();
    if (!row) return res.status(404).json({ message: tr(req, { en: "Contact not found", zh: "找不到该联系人", id: "Kontak tidak ditemukan" }) });
    await logAdmin(req, { targetType: "crm_contact", targetId: id, action: "edit", entityType: "crm", description: `Edited contact ${row.name || row.phone}` });
    res.json(row);
  }));
  // Delete a contact and its messages.
  app.delete("/api/reborn/admin/crm/:id", requireAdmin(async (req, res) => {
    const id = Number(req.params.id);
    const [row] = await db.select().from(crmContacts).where(eq(crmContacts.id, id));
    if (!row) return res.status(404).json({ message: tr(req, { en: "Contact not found", zh: "找不到该联系人", id: "Kontak tidak ditemukan" }) });
    await db.delete(crmMessages).where(eq(crmMessages.contactId, id));
    await db.delete(crmContacts).where(eq(crmContacts.id, id));
    await logAdmin(req, { targetType: "crm_contact", targetId: id, action: "delete", entityType: "crm", description: `Deleted contact ${row.name || row.phone}` });
    res.json({ message: tr(req, { en: "Contact deleted", zh: "联系人已删除", id: "Kontak dihapus" }) });
  }));

  // WhatsApp status + manual reminder trigger.
  app.get("/api/reborn/admin/whatsapp/status", requireAdmin(async (_req, res) => {
    await whatsappAvailable(); // loads this company's saved WhatsApp settings
    res.json({ configured: whatsappConfigured(), adminNumber: Boolean(process.env.WA_ADMIN_NUMBER), web: getWaWebStatus() });
  }));
  // This company's own WhatsApp Business number (Meta Cloud API): settings, save, test.
  app.get("/api/reborn/admin/whatsapp/cloud", requireAdmin(async (req, res) => {
    res.json(await getWhatsAppCloudSettings(`https://${req.hostname}`));
  }));
  app.post("/api/reborn/admin/whatsapp/cloud", requireAdmin(async (req, res) => {
    await saveWhatsAppCloudSettings({ phoneId: req.body?.phoneId, token: req.body?.token, adminNumber: req.body?.adminNumber });
    await logAdmin(req, { targetType: "whatsapp", action: "cloud_settings", entityType: "whatsapp", description: "Updated WhatsApp Business (Meta) settings" });
    res.json({ ...(await getWhatsAppCloudSettings(`https://${req.hostname}`)), test: await testWhatsAppCloud() });
  }));
  app.post("/api/reborn/admin/whatsapp/cloud/test", requireAdmin(async (_req, res) => {
    res.json(await testWhatsAppCloud());
  }));
  registerMetaConnect(app); // the Facebook login comes back to /api/meta/oauth/callback
  // Telegram bot: paste the token from @BotFather once and it links itself; customers scan its QR.
  app.get("/api/reborn/admin/telegram", requireAdmin(async (_req, res) => { res.json(await telegramStatus()); }));
  app.post("/api/reborn/admin/telegram", requireAdmin(async (req, res) => {
    const out = await connectTelegram(String(req.body?.token || ""), `https://${req.hostname}`);
    if (!out.ok) return res.status(400).json({ message: tr(req, { en: "Telegram didn't accept this token: {e}", zh: "Telegram 不接受此令牌：{e}", id: "Telegram tidak menerima token ini: {e}" }, { e: out.error || "" }) });
    await logAdmin(req, { targetType: "whatsapp", action: out.username ? "telegram_link" : "telegram_unlink", entityType: "whatsapp", description: out.username ? `Linked Telegram bot @${out.username}` : "Unlinked the Telegram bot" });
    res.json({ ...(await telegramStatus()), message: out.username
      ? tr(req, { en: "Telegram bot @{u} linked", zh: "已关联 Telegram 机器人 @{u}", id: "Bot Telegram @{u} terhubung" }, { u: out.username })
      : tr(req, { en: "Telegram bot unlinked", zh: "已取消关联 Telegram 机器人", id: "Bot Telegram dilepas" }) });
  }));
  // This company's Facebook Page (+ its linked Instagram account): Messenger and Instagram DMs
  // get the same bot. Same webhook address and verify token as WhatsApp (server/socialChat.ts).
  const metaView = async (req: Request) => {
    const wa = await getWhatsAppCloudSettings(`https://${req.hostname}`);
    return { ...(await getMetaSettings()), webhookUrl: wa.webhookUrl, verifyToken: wa.verifyToken };
  };
  app.get("/api/reborn/admin/meta", requireAdmin(async (req, res) => { res.json({ ...(await metaView(req)), connect: await metaConnectStatus() }); }));
  // "Connect with Meta": log in to Facebook once, the Page / Instagram / WhatsApp number are found and saved (server/metaConnect.ts).
  app.post("/api/reborn/admin/meta/connect", requireAdmin(async (req, res) => {
    if (!metaOAuthAvailable()) return res.status(400).json({ message: tr(req, { en: "One-tap connect isn't set up on this server yet — enter the details by hand below.", zh: "此服务器尚未设置一键连接——请在下方手动填写。", id: "Hubungkan sekali ketuk belum disiapkan di server ini — isi datanya secara manual di bawah." }) });
    res.json({ url: await metaConnectUrl(getUserId(req)!, `https://${req.hostname}`) });
  }));
  app.post("/api/reborn/admin/meta/pick", requireAdmin(async (req, res) => {
    const saved = await metaPick(req.body?.pageId ? String(req.body.pageId) : undefined, req.body?.phoneId ? String(req.body.phoneId) : undefined);
    if (!saved) return res.status(400).json({ message: tr(req, { en: "Please connect with Facebook again", zh: "请重新连接 Facebook", id: "Silakan hubungkan Facebook lagi" }) });
    await logAdmin(req, { targetType: "whatsapp", action: "meta_connect", entityType: "whatsapp", description: `Connected Meta: ${[saved.page, saved.instagram && "@" + saved.instagram, saved.whatsapp].filter(Boolean).join(" · ")}` });
    res.json({ ...saved, message: tr(req, { en: "Connected", zh: "已连接", id: "Terhubung" }) });
  }));
  app.post("/api/reborn/admin/meta", requireAdmin(async (req, res) => {
    await saveMetaSettings({ pageId: req.body?.pageId, token: req.body?.token });
    await logAdmin(req, { targetType: "whatsapp", action: "meta_settings", entityType: "whatsapp", description: "Updated Facebook Messenger / Instagram settings" });
    res.json({ ...(await metaView(req)), test: await testMeta() });
  }));
  // QR login (WhatsApp Web / Linked Devices).
  app.post("/api/reborn/admin/whatsapp/web/connect", requireAdmin(async (_req, res) => {
    await startWhatsAppWeb();
    res.json(getWaWebStatus());
  }));
  app.get("/api/reborn/admin/whatsapp/web/qr", requireAdmin(async (_req, res) => {
    res.json(getWaWebStatus());
  }));
  app.post("/api/reborn/admin/whatsapp/web/logout", requireAdmin(async (req, res) => {
    await logoutWhatsAppWeb();
    await logAdmin(req, { targetType: "whatsapp", action: "web_logout", entityType: "whatsapp", description: "Unlinked WhatsApp Web session" });
    res.json(getWaWebStatus());
  }));
  app.post("/api/reborn/admin/whatsapp/run-reminders", requireAdmin(async (req, res) => {
    const out = { ...(await runReminders()), packages: await runPackageReminders({ anyTime: true }) };
    await logAdmin(req, { targetType: "whatsapp", action: "run_reminders", entityType: "whatsapp", description: `Reminders: ${out.bottles} bottle, ${out.comeback} comeback, ${out.feedback} feedback, ${out.packages} package` });
    res.json({ ...out, configured: whatsappConfigured() });
  }));

  // TV screens (Admin › Lights & TV › TV): what each TV shows, fed to the pages that open /tv/<token>.
  const TV_SETUP_KEY = "tvSetup";
  registerTvRoutes(app, {
    requireAdmin,
    companyId: (req) => rebornCompanyId(req),
    tenantSlug: () => currentTenant()?.slug || "",
    songBoard: (cid) => songQueueBoard(cid),
    readSetting: async () => (await db.select().from(appSettings).where(eq(appSettings.key, TV_SETUP_KEY)))[0]?.value ?? null,
    writeSetting: async (value) => {
      await db.insert(appSettings).values({ key: TV_SETUP_KEY, value, updatedAt: new Date() })
        .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
    },
    giftTypes: async (companyId) => (await db.select().from(kosGiftTypes).where(and(eq(kosGiftTypes.companyId, companyId), eq(kosGiftTypes.active, true))).orderBy(kosGiftTypes.kgoldCost, kosGiftTypes.sortOrder, kosGiftTypes.id))
      .map((row) => ({ name: row.name, emoji: row.emoji || "", imageUrl: row.imageUrl || "", animation: row.animation || "", kgoldCost: row.kgoldCost || 0 })),
    readValue: async (key) => (await db.select().from(appSettings).where(eq(appSettings.key, key)))[0]?.value ?? null,
    writeValue: async (key, value) => {
      await db.insert(appSettings).values({ key, value, updatedAt: new Date() })
        .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
    },
    onAppChange: onLiveUpdate,
    karaokeLink: async (req) => ({ token: await venueBridgeToken(), cloudUrl: publicBase(req), tenantSlug: currentTenant()?.slug || "" }),
  });

  // Security tab (cameras + "Officer at the door" checks), for every company.
  const writeSettingValue = async (key: string, value: string) => {
    await db.insert(appSettings).values({ key, value, updatedAt: new Date() })
      .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
  };
  registerItemClaimRoutes(app, { requireStaff, publicBase, companyIdOf: rebornCompanyId, userNameOf: async (companyId, userId) => (await realNamesOf(companyId, [userId])).get(userId) || nameOf(await storage.getUser(userId)) });
  registerQuestRoutes(app, {
    requireStaff,
    requireAdmin,
    companyId: (req) => rebornCompanyId(req),
    isAdmin: (req) => isAdmin(getUserId(req)),
    isFeatureOff: async () => (await disabledFeatures()).includes("quests"),
    nameOf: (user) => nameOf(user),
    notifyMember: (userId, text, path) => notifyUserI18n(userId, "quest", text, { path }),
    notifyStaff: (text, path) => notifyStaffI18n("quest", text, { path }),
    log: (req, entry) => logAdmin(req, { ...entry, targetType: "quest", entityType: "quest" }),
  });
  registerTableSixRoutes(app, {
    requireStaff,
    requireAdmin,
    companyId: (req) => rebornCompanyId(req),
    nameOf: (user) => nameOf(user),
    notifyMember: (userId, text, path) => notifyUserI18n(userId, "table_six", text, { path }),
    notifyStaff: (text, path) => notifyStaffI18n("table_six", text, { path }),
    log: (req, entry) => logAdmin(req, { ...entry, targetType: "table_six", entityType: "table_six" }),
  });
  registerDrawerRoutes(app, {
    requireStaff,
    companyIdOf: rebornCompanyId,
    venueDay: async () => (await ensureVenueSession()).day,
    userNameOf: async (companyId, userId) => (await realNamesOf(companyId, [userId])).get(userId) || nameOf(await storage.getUser(userId)),
    log: (req, targetId, action, description) => logAdmin(req, { targetType: "cash_drawer", targetId: String(targetId), action, entityType: "accounting", description }),
  });
  registerSecurityRoutes(app, {
    requireStaff,
    requireAdmin,
    isAdmin: (req) => isAdmin(getUserId(req)),
    staffName: async (req) => {
      const user = await storage.getUser(getUserId(req) as string);
      return [user?.firstName, user?.lastName].filter(Boolean).join(" ") || user?.email || "Staff";
    },
    readSetting: async (key) => (await db.select().from(appSettings).where(eq(appSettings.key, key)))[0]?.value ?? null,
    writeSetting: writeSettingValue,
    isBridge: bridgeTokenOk,
    scope: () => currentTenant()?.slug || "",
    alert: async (phones, text, vars) => {
      if (!phones.length) return void (await notifyAdmins(pick("en", text, vars)));
      for (const phone of phones) await sendWhatsApp(phone, pick(await langForPhone(phone), text, vars));
    },
  });
  registerPayslipRoutes(app, payslipDeps);
  // Venue server (Admin › Settings › Venue server): on the cloud make / show the token and see the venue PC's last visit; on the venue PC see the state and send now.
  app.get("/api/reborn/admin/venue-sync", requireAdmin(async (_req, res) => {
    res.json(VENUE_MODE ? { isVenue: true, cloudUrl: CLOUD_URL, venue: venueSyncStatus() } : { isVenue: false, cloud: await cloudSyncStatus() });
  }));
  app.post("/api/reborn/admin/venue-sync/enable", requireAdmin(async (req, res) => {
    if (VENUE_MODE) return res.status(400).json({ message: "This is the venue PC" });
    const token = await enableVenueSync(!!req.body?.rotate);
    await logAdmin(req, { targetType: "settings", action: req.body?.rotate ? "venue_token_rotate" : "venue_token_show", entityType: "settings", description: req.body?.rotate ? "New venue server token made" : "Venue server token shown" });
    res.json({ token });
  }));
  app.post("/api/reborn/admin/venue-sync/now", requireAdmin(async (_req, res) => {
    if (!VENUE_MODE) return res.status(400).json({ message: "Only the venue PC sends" });
    res.json(await syncNow());
  }));
  registerStaffContractRoutes(app, {
    requireStaff,
    requireAdmin,
    userId: (req) => getUserId(req) as string,
    companyId: (req) => rebornCompanyId(req),
    companyName: async () => (await getSettings()).clubName || "Reborn Wave",
    letterhead: async () => {
      const settings = await getSettings();
      const [company] = await db.select({ logoUrl: bridgeCompanies.logoUrl }).from(bridgeCompanies).where(eq(bridgeCompanies.slug, currentTenant()?.slug || homeCompanySlug())).limit(1);
      return { name: settings.clubName || "Reborn Wave", address: settings.businessAddress || "", logoDataUrl: company?.logoUrl || settings.receiptLogoUrl || "" };
    },
    money: (n) => formatMoneyIn(companyMoney(), n),
    profile: async (userId) => {
      const u = await storage.getUser(userId);
      if (!u) return null;
      const company = (await db.select().from(bridgeCompanies).where(eq(bridgeCompanies.slug, homeCompanySlug())).limit(1))[0];
      const [p] = company ? await db.select().from(bridgeStaffProfiles).where(and(eq(bridgeStaffProfiles.companyId, company.id), eq(bridgeStaffProfiles.userId, userId))).limit(1) : [];
      return {
        name: p?.realName?.trim() || [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email || "Staff", email: u.email || null,
        employmentType: p?.employmentType || "full_time", payType: p?.payType || "salary", baseSalary: Number(p?.baseSalary) || 0, hourlyRate: Number(p?.hourlyRate) || 0,
        commissionRate: Number(p?.commissionRate) || 0, deposit: Number(p?.deposit) || 0, depositNote: p?.depositNote || "", salesTarget: Number(p?.salesTarget) || 0,
      };
    },
    notifyUser: (userId, type, text, data) => notifyUserI18n(userId, type, (lang) => ({ title: pick(lang, { en: "Employment", zh: "雇佣", id: "Pekerjaan" }), body: pick(lang, text) }), data),
    notifyAdmins: (type, text, data) => notifyStaffI18n(type, (lang) => ({ title: pick(lang, { en: "Employment", zh: "雇佣", id: "Pekerjaan" }), body: pick(lang, text) }), data, { adminsOnly: true }),
    adminEmail: async (req) => (await storage.getUser(getUserId(req) as string))?.email || null,
    adminName: async (req) => { const u = await storage.getUser(getUserId(req) as string); return [u?.firstName, u?.lastName].filter(Boolean).join(" ") || u?.email || "Admin"; },
    log: (req, entry) => logAdmin(req, { targetUserId: entry.targetUserId, targetType: "staff_contract", targetId: entry.targetUserId, action: entry.action, entityType: "staff", description: entry.description }),
  });
  registerStockLayers(app, {
    requireAdmin,
    requireManager,
    companyId: (req) => rebornCompanyId(req),
    logAdmin: (req, entry) => logAdmin(req, { targetType: "inventory", action: entry.action, entityType: "stock", description: entry.description }),
  });
  registerSupplierReorder(app, {
    requireAdmin,
    readSetting: async (key) => (await db.select().from(appSettings).where(eq(appSettings.key, key)))[0]?.value ?? null,
    writeSetting: writeSettingValue,
    listProducts: async () => {
      const cid = await rebornCompanyId();
      const rows = await db.select().from(posProducts).where(and(eq(posProducts.companyId, cid), isNull(posProducts.packageKind), eq(posProducts.isService, false), isNull(posProducts.bundleItemId), eq(posProducts.active, true), eq(posProducts.archived, false)));
      return rows.map((p) => ({ id: p.id, name: p.name, stock: p.stock, supplierName: p.supplierName || "", supplierPhone: p.supplierPhone || "", imageUrl: p.imageUrl }));
    },
    clubName: async () => (await getSettings()).clubName || "Reborn Wave",
    sendWhatsApp: (phone, text) => sendWhatsApp(waDigits(phone), text),
    notifyAdmins,
    logAdmin: (req, entry) => logAdmin(req, { targetType: "inventory", action: entry.action, entityType: "stock", description: entry.description }),
  });
  registerVenueScanRoutes(app, {
    requireStaff,
    requireAdmin,
    isAdmin: (req) => isAdmin(getUserId(req)),
    readSetting: async (key) => (await db.select().from(appSettings).where(eq(appSettings.key, key)))[0]?.value ?? null,
    writeSetting: writeSettingValue,
    companySlug: homeCompanySlug,
  });
}
