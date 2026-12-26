import {
  pgTable,
  text,
  varchar,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
  serial,
  integer,
  bigint,
  decimal,
  boolean,
  primaryKey,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Session storage table (mandatory for Replit Auth)
export const sessions = pgTable(
  "sessions",
  {
    sid: varchar("sid").primaryKey(),
    sess: jsonb("sess").notNull(),
    expire: timestamp("expire").notNull(),
  },
  (table) => [index("IDX_session_expire").on(table.expire)],
);

// User storage table (supports both Replit Auth and email/password)
export const users = pgTable("users", {
  id: varchar("id").primaryKey().notNull(),
  email: varchar("email").unique(),
  username: varchar("username").unique(), // Username for display in KOS system
  password: varchar("password"), // For email/password authentication
  mustChangePassword: boolean("must_change_password").default(false).notNull(), // force reset on first login (bot-created accounts)
  authProvider: varchar("auth_provider").default("replit").notNull(), // 'replit' | 'email' | 'google' | 'apple'
  googleId: varchar("google_id").unique(),
  appleId: varchar("apple_id").unique(),
  firstName: varchar("first_name"),
  lastName: varchar("last_name"),
  phoneNumber: varchar("phone_number"),
  profileImageUrl: varchar("profile_image_url"),
  gender: varchar("gender"),
  dateOfBirth: timestamp("date_of_birth"),
  address: text("address"),
  country: varchar("country"),
  preferredLanguage: varchar("preferred_language").default("en"), // 'en' | 'zh' | 'id'
  role: varchar("role").default("user").notNull(), // 'user' | 'admin'
  credits: decimal("credits", { precision: 16, scale: 2 }).default("0.00").notNull(),
  loyaltyPoints: integer("loyalty_points").default(0).notNull(),
  lifetimePoints: integer("lifetime_points").default(0).notNull(),
  tokens: integer("tokens").default(0).notNull(), // Physical tokens that can be claimed
  kgold: bigint("kgold", { mode: "number" }).default(0).notNull(), // KOS gifting currency (100 KGOLD = 1 RP)
  level: integer("level").default(1).notNull(),
  referralCode: varchar("referral_code").unique().notNull(),
  referredById: varchar("referred_by_id"),
  introducerId: varchar("introducer_id"), // User who introduced this person
  referralEarnings: decimal("referral_earnings", { precision: 10, scale: 2 }).default("0.00").notNull(),
  bankAccountNumber: varchar("bank_account_number"),
  bankName: varchar("bank_name"),
  accountHolderName: varchar("account_holder_name"),
  membershipCardNumber: varchar("membership_card_number"),
  mpoint: integer("mpoint").default(0).notNull(),
  passwordResetToken: varchar("password_reset_token"),
  passwordResetExpiry: timestamp("password_reset_expiry"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// BridgeXPOS multi-tenant platform -------------------------------------------------
export const bridgeCompanies = pgTable("bridge_companies", {
  id: serial("id").primaryKey(),
  slug: varchar("slug").notNull().unique(),
  name: varchar("name").notNull(),
  appName: varchar("app_name").notNull(),
  industry: varchar("industry").notNull().default("other"),
  logoUrl: text("logo_url"),
  websiteDomain: varchar("website_domain").unique(),
  appIconUrl: text("app_icon_url"),
  androidPackage: varchar("android_package").unique(),
  iosBundleId: varchar("ios_bundle_id").unique(),
  theme: jsonb("theme").notNull().default({}),
  status: varchar("status").notNull().default("active"), // active | suspended | trial
  subscriptionPlan: varchar("subscription_plan").notNull().default("starter"),
  billingModel: varchar("billing_model").notNull().default("subscription"), // subscription | one_time
  billingCycle: varchar("billing_cycle").notNull().default("monthly"), // monthly | yearly | one_time
  price: decimal("price", { precision: 14, scale: 2 }).default("0").notNull(),
  currency: varchar("currency").notNull().default("IDR"), // what BridgeX bills the company in
  // Where the company is: sets its money (localCurrency, shared/countries.ts) and its
  // staff's statutory payroll contributions (CPF in Singapore, BPJS in Indonesia…).
  country: varchar("country").notNull().default("ID"),
  localCurrency: varchar("local_currency").notNull().default("IDR"),
  subscriptionStatus: varchar("subscription_status").notNull().default("trialing"),
  trialEndsAt: timestamp("trial_ends_at"),
  // Where the company's member-app data lives: "shared" (platform tables, legacy),
  // "schema" (own data space on this server, dbSchema) or "dedicated" (own server, serverUrl).
  dataMode: varchar("data_mode").notNull().default("shared"),
  dbSchema: varchar("db_schema"),
  serverUrl: text("server_url"),
  createdBy: varchar("created_by"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const bridgeBranches = pgTable("bridge_branches", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").notNull(),
  name: varchar("name").notNull(),
  code: varchar("code").notNull(),
  address: text("address"),
  timezone: varchar("timezone").notNull().default("Asia/Jakarta"),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [uniqueIndex("bridge_branch_company_code").on(table.companyId, table.code)]);

export const bridgeCompanyModules = pgTable("bridge_company_modules", {
  companyId: integer("company_id").notNull(),
  moduleKey: varchar("module_key").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  config: jsonb("config").notNull().default({}),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [primaryKey({ columns: [table.companyId, table.moduleKey] })]);

export const bridgeMerchantApplications = pgTable("bridge_merchant_applications", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").notNull(),
  applicantUserId: varchar("applicant_user_id").notNull(),
  contactName: varchar("contact_name").notNull(),
  contactEmail: varchar("contact_email").notNull(),
  contactPhone: varchar("contact_phone"),
  requirements: jsonb("requirements").notNull().default({}),
  status: varchar("status").notNull().default("submitted"), // submitted | reviewing | approved | rejected
  reviewNote: text("review_note"),
  reviewedBy: varchar("reviewed_by"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const bridgePositions = pgTable("bridge_positions", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").notNull(),
  name: varchar("name").notNull(),
  code: varchar("code").notNull(),
  permissions: jsonb("permissions").notNull().default([]),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [uniqueIndex("bridge_position_company_code").on(table.companyId, table.code)]);

export const bridgeCompanyMembers = pgTable("bridge_company_members", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").notNull(),
  userId: varchar("user_id").notNull(),
  branchId: integer("branch_id"),
  positionId: integer("position_id"),
  role: varchar("role").notNull().default("staff"), // owner | admin | manager | staff | member
  status: varchar("status").notNull().default("active"),
  joinedAt: timestamp("joined_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [uniqueIndex("bridge_member_company_user").on(table.companyId, table.userId)]);

export const bridgeStaffProfiles = pgTable("bridge_staff_profiles", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").notNull(),
  userId: varchar("user_id").notNull(),
  branchId: integer("branch_id"),
  positionId: integer("position_id"),
  employmentType: varchar("employment_type").notNull().default("full_time"), // full_time | part_time | contract
  payType: varchar("pay_type").notNull().default("salary"), // salary | hourly
  baseSalary: decimal("base_salary", { precision: 14, scale: 2 }).default("0").notNull(),
  hourlyRate: decimal("hourly_rate", { precision: 14, scale: 2 }).default("0").notNull(),
  commissionRate: decimal("commission_rate", { precision: 6, scale: 2 }).default("0").notNull(),
  salesTarget: decimal("sales_target", { precision: 14, scale: 2 }).default("0").notNull(),
  hireDate: varchar("hire_date"),
  // Statutory contributions (shared/payrollRules.ts): age band from the birth date,
  // residency for Singapore CPF (citizen | pr1 | pr2 | foreigner), or off for this person.
  birthDate: varchar("birth_date"),
  residency: varchar("residency").notNull().default("citizen"),
  statutoryOn: boolean("statutory_on").notNull().default(true),
  deposit: decimal("deposit", { precision: 14, scale: 2 }).default("0").notNull(), // money the staff member left with the company
  depositNote: text("deposit_note"),
  bankName: varchar("bank_name"), // where the salary is paid: typed by the staff member (App › Profile › My employment) or by the admin (Payroll)
  bankAccountNumber: varchar("bank_account_number"),
  bankAccountHolder: varchar("bank_account_holder"),
  bankUpdatedAt: timestamp("bank_updated_at"), // the admin sees when it last changed, so a changed number is noticed before a payment
  realName: varchar("real_name"), // set by the admin: the real name of a person whose account uses another name
  staffKind: varchar("staff_kind").notNull().default("staff"), // staff | guard (a security guard works fixed hours and needs no attendance)
  shiftStart: varchar("shift_start"), // "HH:MM" — a guard's fixed shift, e.g. 18:00 to 06:00 (past midnight is fine)
  shiftEnd: varchar("shift_end"),
  needsAttendance: boolean("needs_attendance").notNull().default(true), // false = no check-in; never counted absent
  noCommission: boolean("no_commission").notNull().default(false), // true = earns no commission of any kind (sales %, item commission, daily tiers)
  status: varchar("status").notNull().default("active"),
  rankingScore: decimal("ranking_score", { precision: 10, scale: 2 }).default("0").notNull(),
  starGrade: decimal("star_grade", { precision: 3, scale: 2 }).default("0").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [uniqueIndex("bridge_staff_company_user").on(table.companyId, table.userId)]);

export const bridgeStaffReviews = pgTable("bridge_staff_reviews", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").notNull(),
  branchId: integer("branch_id"),
  staffUserId: varchar("staff_user_id").notNull(),
  customerUserId: varchar("customer_user_id"),
  rating: integer("rating").notNull(),
  note: text("note"),
  sentiment: varchar("sentiment").notNull().default("neutral"),
  visible: boolean("visible").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const bridgeStaffNotes = pgTable("bridge_staff_notes", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").notNull(),
  staffUserId: varchar("staff_user_id").notNull(),
  authorUserId: varchar("author_user_id").notNull(),
  note: text("note").notNull(),
  visibility: varchar("visibility").notNull().default("management"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const bridgeMeetings = pgTable("bridge_meetings", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").notNull(),
  branchId: integer("branch_id"),
  title: varchar("title").notNull(),
  agenda: text("agenda"),
  startsAt: timestamp("starts_at").notNull(),
  location: varchar("location"),
  status: varchar("status").notNull().default("scheduled"),
  createdBy: varchar("created_by").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const bridgeDeviceTokens = pgTable("bridge_device_tokens", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  companyId: integer("company_id"),
  expoPushToken: text("expo_push_token").notNull().unique(),
  platform: varchar("platform").notNull(),
  deviceId: varchar("device_id"),
  active: boolean("active").notNull().default(true),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const bridgeNotifications = pgTable("bridge_notifications", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  userId: varchar("user_id").notNull(),
  type: varchar("type").notNull(),
  title: varchar("title").notNull(),
  body: text("body").notNull(),
  data: jsonb("data").notNull().default({}),
  pushStatus: varchar("push_status").notNull().default("pending"),
  readAt: timestamp("read_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const venueCheckins = pgTable("venue_checkins", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  userId: varchar("user_id").notNull(),
  venueDay: varchar("venue_day").notNull(),
  sessionCode: varchar("session_code").notNull(),
  tableLabel: varchar("table_label"), // table scanned (table QR) or from a confirmed booking
  checkedInAt: timestamp("checked_in_at").defaultNow().notNull(),
  checkedOutAt: timestamp("checked_out_at"),
}, (table) => [
  uniqueIndex("venue_checkin_day_user").on(table.venueDay, table.userId),
  index("venue_checkin_session_active").on(table.venueDay, table.sessionCode, table.checkedOutAt),
]);

export const memberWalletTransactions = pgTable("member_wallet_transactions", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  type: varchar("type").notNull(),
  rpAmount: decimal("rp_amount", { precision: 14, scale: 2 }).default("0").notNull(),
  kgoldAmount: bigint("kgold_amount", { mode: "number" }).default(0).notNull(),
  description: text("description").notNull(),
  referenceType: varchar("reference_type"),
  referenceId: varchar("reference_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [index("member_wallet_user_created").on(table.userId, table.createdAt)]);

// Referrals tracking table
export const referrals = pgTable("referrals", {
  id: serial("id").primaryKey(),
  referrerId: varchar("referrer_id").notNull(),
  referredId: varchar("referred_id").notNull(),
  level: integer("level").notNull(), // 1, 2, or 3
  commissionRate: decimal("commission_rate", { precision: 5, scale: 2 }).notNull(),
  totalEarnings: decimal("total_earnings", { precision: 10, scale: 2 }).default("0.00").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

// Appointments table
export const appointments = pgTable("appointments", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"), // owning business (multi-tenant)
  branchId: integer("branch_id"),
  userId: varchar("user_id").notNull(),
  title: varchar("title").notNull(),
  service: varchar("service").notNull(),
  description: text("description"),
  notes: text("notes"),
  appointmentDate: timestamp("appointment_date").notNull(),
  duration: integer("duration").default(60).notNull(), // minutes
  cost: decimal("cost", { precision: 10, scale: 2 }).notNull(),
  status: varchar("status").default("pending").notNull(), // 'pending' | 'scheduled' | 'confirmed' | 'completed' | 'cancelled' | 'blocked'
  adminNote: text("admin_note"), // admin comment (e.g. reason for rejection)
  serviceAddress: text("service_address"), // where staff go, for a service done at the customer's place
  remindersSent: varchar("reminders_sent").default(""), // WhatsApp reminders already sent: e.g. "3h,1h,10m"
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Transactions table
export const transactions = pgTable("transactions", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  type: varchar("type").notNull(), // 'credit_purchase' | 'appointment_payment' | 'referral_bonus' | 'toy_sale' | 'toy_purchase' | 'cashout'
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  description: text("description").notNull(),
  referenceId: varchar("reference_id"), // appointment_id, toy_id, etc.
  pointsEarned: integer("points_earned").default(0),
  status: varchar("status").default("completed").notNull(), // 'completed' | 'pending' | 'failed'
  createdAt: timestamp("created_at").defaultNow(),
});

// Seasonal collections table
export const seasons = pgTable("seasons", {
  id: serial("id").primaryKey(),
  name: varchar("name").notNull(), // 'Spring', 'Summer', 'Autumn', 'Winter', 'Holiday', 'Limited Edition'
  displayName: varchar("display_name").notNull(),
  description: text("description"),
  iconUrl: varchar("icon_url"),
  backgroundColor: varchar("background_color").default("#3B82F6"), // Hex color for season theme
  price: decimal("price", { precision: 10, scale: 2 }).default("1000000.00"), // Price in IDR for random toy from season
  showInMarketplace: boolean("show_in_marketplace").default(true), // Toggle to show/hide season in marketplace
  startDate: timestamp("start_date"),
  endDate: timestamp("end_date"),
  isActive: boolean("is_active").default(true),
  displayOrder: integer("display_order").default(0),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Collection series for organizing toys within seasons
export const collectionSeries = pgTable("collection_series", {
  id: serial("id").primaryKey(),
  seasonId: integer("season_id").notNull(),
  name: varchar("name").notNull(), // 'Rare Finds', 'Daily Discoveries', 'Event Exclusives'
  displayName: varchar("display_name").notNull(),
  description: text("description"),
  iconSymbol: varchar("icon_symbol"), // Emoji or symbol
  backgroundColor: varchar("background_color").default("#F3F4F6"),
  unlockCondition: varchar("unlock_condition"), // 'level_5', 'toys_10', 'points_500'
  isUnlocked: boolean("is_unlocked").default(true),
  displayOrder: integer("display_order").default(0),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Toy templates table - design blueprints for creating actual toys
export const toyTemplates = pgTable("toy_templates", {
  id: serial("id").primaryKey(),
  name: varchar("name").notNull(),
  seasonId: integer("season_id"), // Link to seasonal collection
  rarity: varchar("rarity").notNull(), // 'common' | 'rare' | 'epic' | 'legendary' | 'secret'
  color: varchar("color"), // Design color
  gender: varchar("gender").default("male").notNull(), // 'male' | 'female'
  imageUrl: varchar("image_url"),
  basePrice: decimal("base_price", { precision: 10, scale: 2 }).default("0.00"),
  description: text("description"),
  isActive: boolean("is_active").default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Actual toys table - collectible items created from templates
export const toys = pgTable("toys", {
  id: serial("id").primaryKey(),
  name: varchar("name").notNull(),
  series: varchar("series"), // Made nullable since series functionality was removed
  seasonId: integer("season_id"), // Link to seasonal collection
  seriesId: integer("series_id"), // Link to collection series - kept for backward compatibility
  rarity: varchar("rarity").notNull(), // 'common' | 'rare' | 'ultra_rare' | 'secret'
  color: varchar("color"), // 'red' | 'blue' | 'green' | 'yellow' | 'purple' | 'orange' | 'pink'
  gender: varchar("gender").default("male").notNull(), // 'male' | 'female'
  qrCode: varchar("qr_code").unique().notNull(),
  imageUrl: varchar("image_url"),
  originalPrice: decimal("original_price", { precision: 10, scale: 2 }),
  ownerId: varchar("owner_id"), // null = available for discovery, set = owned by user
  isActivated: boolean("is_activated").default(false),
  purchasedBy: varchar("purchased_by"),
  isForSale: boolean("is_for_sale").default(false),
  templateId: integer("template_id"), // References the template this toy was created from
  salePrice: decimal("sale_price", { precision: 10, scale: 2 }),
  collectionProgress: integer("collection_progress").default(0), // Progress towards collection completion
  isSeasonalExclusive: boolean("is_seasonal_exclusive").default(false),
  releaseDate: timestamp("release_date"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// User collection progress tracking
export const userCollectionProgress = pgTable("user_collection_progress", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  seasonId: integer("season_id").notNull(),
  sectorId: integer("sector_id"),
  totalItems: integer("total_items").default(0), // Total items in this collection
  collectedItems: integer("collected_items").default(0), // Items user has collected
  completionPercentage: integer("completion_percentage").default(0), // 0-100
  lastUpdated: timestamp("last_updated").defaultNow(),
  isCompleted: boolean("is_completed").default(false),
  completedAt: timestamp("completed_at"),
}, (table) => [
  index("idx_user_season_progress").on(table.userId, table.seasonId)
]);

// Marketplace listings table
export const listings = pgTable("listings", {
  id: serial("id").primaryKey(),
  toyId: integer("toy_id").notNull(),
  sellerId: varchar("seller_id").notNull(),
  price: decimal("price", { precision: 10, scale: 2 }).notNull(),
  description: text("description"),
  status: varchar("status").default("active").notNull(), // 'active' | 'sold' | 'cancelled'
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Messages for marketplace chat
export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  listingId: integer("listing_id").notNull(),
  senderId: varchar("sender_id").notNull(),
  receiverId: varchar("receiver_id").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

// Point redemptions table
export const pointRedemptions = pgTable("point_redemptions", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  pointsUsed: integer("points_used").notNull(),
  rewardType: varchar("reward_type").notNull(), // 'discount' | 'product' | 'service'
  rewardDescription: text("reward_description").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

// Cash-out transactions table
export const cashOutTransactions = pgTable("cash_out_transactions", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  bankName: varchar("bank_name").notNull(),
  accountNumber: varchar("account_number").notNull(),
  accountHolderName: varchar("account_holder_name").notNull(),
  status: varchar("status").default("pending").notNull(), // 'pending' | 'processing' | 'completed' | 'failed'
  transactionId: varchar("transaction_id"),
  adminNotes: text("admin_notes"),
  requestedAt: timestamp("requested_at").defaultNow(),
  processedAt: timestamp("processed_at"),
});

// Marketplace earnings tracking table - for admin revenue insights
export const marketplaceEarnings = pgTable("marketplace_earnings", {
  id: serial("id").primaryKey(),
  transactionType: varchar("transaction_type").notNull(), // 'sale_commission' | 'listing_fee' | 'premium_feature'
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  description: text("description").notNull(),
  relatedListingId: integer("related_listing_id"),
  relatedToyId: integer("related_toy_id"),
  relatedUserId: varchar("related_user_id"),
  salePrice: decimal("sale_price", { precision: 10, scale: 2 }),
  commissionRate: decimal("commission_rate", { precision: 5, scale: 2 }).default("10.00"), // Default 10% commission
  status: varchar("status").default("confirmed").notNull(), // 'pending' | 'confirmed' | 'refunded'
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Pending purchases table - for purchase confirmation flow
export const pendingPurchases = pgTable("pending_purchases", {
  id: serial("id").primaryKey(),
  listingId: integer("listing_id").notNull(),
  buyerId: varchar("buyer_id").notNull(),
  sellerId: varchar("seller_id").notNull(),
  toyId: integer("toy_id").notNull(),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  adminFee: decimal("admin_fee", { precision: 10, scale: 2 }).default("0.00"),
  sellerAmount: decimal("seller_amount", { precision: 10, scale: 2 }).notNull(),
  pointsEarned: integer("points_earned").default(0),
  status: varchar("status").default("pending_seller_confirmation").notNull(), // 'pending_seller_confirmation' | 'pending_buyer_confirmation' | 'completed' | 'cancelled'
  createdAt: timestamp("created_at").defaultNow(),
  sellerConfirmedAt: timestamp("seller_confirmed_at"),
  confirmedAt: timestamp("confirmed_at"),
});

// Credit history table - track all credit transactions
export const creditHistory = pgTable("credit_history", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  type: varchar("type").notNull(), // 'purchase' | 'sale' | 'refund' | 'topup' | 'cashout' | 'referral_commission'
  description: text("description").notNull(),
  status: varchar("status").default("completed"), // 'pending' | 'completed' | 'failed'
  referenceId: varchar("reference_id"), // Reference to verification, purchase, etc.
  relatedId: integer("related_id"), // Reference to purchase, listing, etc.
  pointsEarned: integer("points_earned"), // Points earned from this transaction
  createdAt: timestamp("created_at").defaultNow(),
});

// Points history table - track all points transactions
export const pointsHistory = pgTable("points_history", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  points: integer("points").notNull(),
  type: varchar("type").notNull(), // 'earned' | 'redeemed'
  description: text("description").notNull(),
  relatedId: integer("related_id"), // Reference to purchase, redemption, etc.
  createdAt: timestamp("created_at").defaultNow(),
});

// Token transactions table - separate from RP transactions
export const tokenTransactions = pgTable("token_transactions", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  tokens: integer("tokens").notNull(), // positive for earning, negative for spending
  type: varchar("type").notNull(), // 'earned' | 'spent' | 'refund' | 'daily_reward'
  description: text("description").notNull(),
  relatedId: integer("related_id"), // Reference to pet, purchase, etc.
  status: varchar("status").default("completed"), // 'pending' | 'completed' | 'failed'
  createdAt: timestamp("created_at").defaultNow(),
});

// Daily token rewards table - track 24-hour token distribution
export const dailyTokenRewards = pgTable("daily_token_rewards", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  rewardDate: varchar("reward_date").notNull(), // YYYY-MM-DD format
  tokensAwarded: integer("tokens_awarded").default(1),
  allPetsHealthy: boolean("all_pets_healthy").default(true), // All pets have stats > 0%
  petCount: integer("pet_count").default(0), // Number of pets checked
  createdAt: timestamp("created_at").defaultNow(),
});

// Promotion banners table
export const promotionBanners = pgTable("promotion_banners", {
  id: serial("id").primaryKey(),
  title: varchar("title").notNull(),
  description: text("description"),
  imageUrl: varchar("image_url"),
  ctaText: varchar("cta_text"),
  ctaUrl: varchar("cta_url"),
  type: varchar("type").notNull().default("banner"), // hero, promotion, announcement, banner
  backgroundColor: varchar("background_color").default("blue"), // blue, green, orange, purple, red, gray
  iconSymbol: varchar("icon_symbol"), // emoji or symbol for the banner
  isActive: boolean("is_active").default(true),
  displayOrder: integer("display_order").default(0),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Appointment events table
export const appointmentEvents = pgTable("appointment_events", {
  id: serial("id").primaryKey(),
  category: varchar("category").notNull(), // 'beauty', 'entertainment', 'restaurant'
  title: varchar("title").notNull(),
  description: text("description"),
  baseCost: varchar("base_cost").notNull(),
  duration: integer("duration").default(60), // in minutes
  isActive: boolean("is_active").default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Payment verification table
export const paymentVerifications = pgTable("payment_verifications", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  description: text("description"),
  paymentMethod: varchar("payment_method").default("cash").notNull(), // 'cash' | 'credit'
  receiptImageUrl: varchar("receipt_image_url"), // Optional for credit payments
  status: varchar("status").default("pending").notNull(), // 'pending' | 'approved' | 'rejected'
  adminId: varchar("admin_id"), // ID of admin who processed the verification
  adminNotes: text("admin_notes"), // Admin comments on approval/rejection
  pointsAwarded: integer("points_awarded"), // Points given for verified purchase
  processedAt: timestamp("processed_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Commission history table - dedicated tracking for referral commissions
export const commissionHistory = pgTable("commission_history", {
  id: serial("id").primaryKey(),
  introducerId: varchar("introducer_id").notNull(), // User who receives the commission
  referredUserId: varchar("referred_user_id").notNull(), // User who made the purchase
  transactionAmount: decimal("transaction_amount", { precision: 10, scale: 2 }).notNull(), // Original purchase amount
  commissionAmount: decimal("commission_amount", { precision: 10, scale: 2 }).notNull(), // 10% commission in RP
  commissionRate: decimal("commission_rate", { precision: 3, scale: 2 }).default("0.10"), // 10% = 0.10
  description: text("description").notNull(),
  relatedId: integer("related_id"), // Reference to payment verification ID
  relatedType: varchar("related_type").default("payment_verification"), // 'payment_verification' | 'purchase' | 'transaction'
  status: varchar("status").default("completed").notNull(), // 'pending' | 'completed' | 'failed'
  createdAt: timestamp("created_at").defaultNow(),
});

// Reward items table
export const rewardItems = pgTable("reward_items", {
  id: serial("id").primaryKey(),
  name: varchar("name").notNull(),
  description: text("description"),
  pointsCost: integer("points_cost").notNull(),
  type: varchar("type"), // 'item', 'service', 'discount', 'voucher', 'credit'
  creditAmount: varchar("credit_amount"), // Amount in RP for credit rewards
  imageUrl: varchar("image_url"),
  isActive: boolean("is_active").default(true),
  stockQuantity: integer("stock_quantity"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Pet care system tables
export const pets = pgTable("pets", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  toyId: integer("toy_id").notNull(),
  name: varchar("name").notNull(),
  species: varchar("species").default("Doluruu"),
  type: varchar("type").notNull(), // 'virtual' | 'dragon'
  gender: varchar("gender").default("male").notNull(), // 'male' | 'female'
  birthDate: timestamp("birth_date").defaultNow(),
  currentAge: integer("current_age").default(0), // days since birth
  growthStage: varchar("growth_stage").default("baby"), // baby, child, teen, adult, elder
  evolutionPoints: integer("evolution_points").default(0), // Points needed for evolution
  happiness: integer("happiness").default(50), // 0-100
  hunger: integer("hunger").default(50), // 0-100 (100 = full)
  cleanliness: integer("cleanliness").default(50), // 0-100
  energy: integer("energy").default(50), // 0-100
  isActive: boolean("is_active").default(true),
  lastCareDate: timestamp("last_care_date"),
  lastFedAt: timestamp("last_fed_at"),
  isSleeping: boolean("issleeping").default(false),
  sleepStartTime: timestamp("sleepstarttime"),
  sleepDuration: integer("sleepduration").default(360), // 6 hours in minutes
  totalTokensEarned: integer("total_tokens_earned").default(0),
  dailyTokensAvailable: integer("daily_tokens_available").default(1),
  lastTokenAwardTime: timestamp("last_token_award_time"),
  lastTokenClaim: timestamp("last_token_claim"),
  lastDecayTime: timestamp("last_decay_time"),
  lastEnergyUpdate: timestamp("last_energy_update"),
  // Reborn Wave pet lifecycle (2026 redesign)
  activatedAt: timestamp("activated_at"),
  expiresAt: timestamp("expires_at"), // activatedAt + 15 days; token window end
  lifeStatus: varchar("life_status").default("active"), // active | sick | dead
  feedsToday: integer("feeds_today").default(0),
  lastFeedDay: varchar("last_feed_day"), // YYYY-MM-DD to reset feedsToday
  isEgg: boolean("is_egg").default(false),
  hatchAt: timestamp("hatch_at"), // for eggs: when it becomes a pet
  pillsUsed: integer("pills_used").default(0),
  exp: integer("exp").default(0).notNull(), // pet level EXP from spending (1 per 1000 RP); the level is worked out from it (shared/puzzleEggs.ts)
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// ── Spending eggs + puzzle prizes (server/puzzleEggs.ts, rules in shared/puzzleEggs.ts) ──
// One row per paid bill that can be claimed with its receipt QR. `status`: open | claimed | void.
export const eggClaims = pgTable("egg_claims", {
  id: serial("id").primaryKey(),
  ticketId: integer("ticket_id").notNull().unique(), // one egg per bill
  orderNo: varchar("order_no"),
  memberId: varchar("member_id"), // the member tagged on the bill; empty = whoever scans first
  tier: varchar("tier"), // bronze | silver | gold | rainbow, empty when the bill earns EXP only
  amount: integer("amount").default(0).notNull(), // what the bill counted for
  exp: integer("exp").default(0).notNull(), // the EXP this bill is worth
  expPetId: integer("exp_pet_id"), // the pet the EXP was given to (so a refund takes it back from the same one)
  status: varchar("status").default("open").notNull(),
  claimedBy: varchar("claimed_by"),
  claimedAt: timestamp("claimed_at"),
  expiresAt: timestamp("expires_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

// An egg a member earned: it hatches at `hatchAt`; opening it gives one puzzle piece.
export const petEggs = pgTable("pet_eggs", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  claimId: integer("claim_id"),
  tier: varchar("tier").notNull(),
  startedAt: timestamp("started_at").defaultNow().notNull(),
  hatchAt: timestamp("hatch_at").notNull(),
  openedAt: timestamp("opened_at"),
  prizeId: integer("prize_id"),
  slot: integer("slot"), // which of the 4 pieces came out
  won: boolean("won").default(false), // that piece finished a prize
}, (table) => [index("idx_pet_eggs_user").on(table.userId)]);

// What an egg can hatch into (the admin sets prizes, picture and chances).
export const puzzlePrizes = pgTable("puzzle_prizes", {
  id: serial("id").primaryKey(),
  tier: varchar("tier").notNull(), // the egg kind that can drop it
  name: varchar("name").notNull(),
  imageUrl: text("image_url"),
  emoji: varchar("emoji"),
  pieceCount: integer("piece_count").default(4).notNull(), // how many pieces the picture is cut into
  weight: integer("weight").default(10).notNull(), // relative chance within its egg kind
  stockLimit: integer("stock_limit"), // empty = no limit; the most that can ever be won
  wonCount: integer("won_count").default(0).notNull(),
  homeItemId: varchar("home_item_id"), // a pet-home furniture / costume id given straight to the winner (no staff needed)
  productId: integer("product_id"), // an inventory item taken out of stock when staff hand it over
  active: boolean("active").default(true).notNull(),
  sortOrder: integer("sort_order").default(0),
  createdAt: timestamp("created_at").defaultNow(),
});

// How many of each of the 4 pieces of a prize a member holds (a repeat piece waits for the next copy).
export const puzzlePieces = pgTable("puzzle_pieces", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  prizeId: integer("prize_id").notNull(),
  p1: integer("p1").default(0).notNull(),
  p2: integer("p2").default(0).notNull(),
  p3: integer("p3").default(0).notNull(),
  p4: integer("p4").default(0).notNull(),
  counts: text("counts"), // JSON list of every piece's count; used instead of p1..p4 once set (puzzles with more than 4 pieces)
  setsWon: integer("sets_won").default(0).notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [uniqueIndex("puzzle_pieces_user_prize").on(table.userId, table.prizeId)]);

// A finished puzzle. `status`: pending (waits for staff) | redeemed.
export const puzzleWins = pgTable("puzzle_wins", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  prizeId: integer("prize_id").notNull(),
  prizeName: varchar("prize_name"),
  status: varchar("status").default("pending").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  redeemedAt: timestamp("redeemed_at"),
  adminId: varchar("admin_id"),
  photoUrl: text("photo_url"), // the photo staff took when handing the prize over: shown in the winners album
}, (table) => [index("idx_puzzle_wins_user").on(table.userId)]);

// Email templates for admin-created campaigns
export const emailTemplates = pgTable("email_templates", {
  id: serial("id").primaryKey(),
  name: varchar("name").notNull(), // Template name for admin reference
  subject: varchar("subject").notNull(),
  htmlContent: text("html_content").notNull(),
  textContent: text("text_content"),
  templateType: varchar("template_type").notNull().default("custom"), // 'welcome', 'newsletter', 'custom'
  isActive: boolean("is_active").default(true),
  createdBy: varchar("created_by").notNull(), // Admin user ID
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Evolution images for different pet stages
export const petEvolutionImages = pgTable("pet_evolution_images", {
  id: serial("id").primaryKey(),
  species: varchar("species").notNull(), // "Doluruu", "Dragon", etc.
  growthStage: varchar("growth_stage").notNull(), // baby, child, teen, adult, elder
  imageUrl: varchar("image_url").notNull(),
  isDefault: boolean("is_default").default(false),
  createdAt: timestamp("created_at").defaultNow(),
});

export const petCareActivities = pgTable("pet_care_activities", {
  id: serial("id").primaryKey(),
  petId: integer("pet_id").notNull(),
  userId: varchar("user_id").notNull(),
  activityType: varchar("activity_type").notNull(), // 'feed', 'bathe', 'sleep', 'clean'
  completedAt: timestamp("completed_at").defaultNow(),
  pointsEarned: integer("points_earned").default(0),
});

export const dailyCareStatus = pgTable("daily_care_status", {
  id: serial("id").primaryKey(),
  petId: integer("pet_id").notNull(),
  userId: varchar("user_id").notNull(),
  careDate: varchar("care_date").notNull(), // YYYY-MM-DD format
  fed: boolean("fed").default(false),
  bathed: boolean("bathed").default(false),
  slept: boolean("slept").default(false),
  cleaned: boolean("cleaned").default(false),
  allCareCompleted: boolean("all_care_completed").default(false),
  tokenEarned: boolean("token_earned").default(false),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("idx_pet_care_date").on(table.petId, table.careDate)
]);

// ── Reborn Wave: pet package activation codes ──────────────────────────────
export const activationCodes = pgTable("activation_codes", {
  id: serial("id").primaryKey(),
  code: varchar("code").notNull().unique(),
  petGender: varchar("pet_gender").default("male"), // male | female
  petName: varchar("pet_name").default("Doluruu"),
  used: boolean("used").default(false),
  usedByUserId: varchar("used_by_user_id"),
  usedAt: timestamp("used_at"),
  createdBy: varchar("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Pills granted by admin (after a 300,000 RP visit) to revive/extend a pet
export const petPills = pgTable("pet_pills", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  status: varchar("status").default("available"), // available | used
  grantedBy: varchar("granted_by"),
  note: text("note"),
  grantedAt: timestamp("granted_at").defaultNow(),
  usedAt: timestamp("used_at"),
});

// Spin-the-wheel prize configuration (admin editable)
export const spinPrizes = pgTable("spin_prizes", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"), // owning business (multi-tenant wheel)
  label: varchar("label").notNull(),
  description: text("description"),
  // voucher_percent | voucher_amount | item | egg | free_spin | nothing
  prizeType: varchar("prize_type").default("item"),
  value: integer("value").default(0), // percent (10,50) or RP amount (50000)
  costRp: integer("cost_rp").default(0), // RP cost drawn from the prize pool when won (0 = free outcome)
  weight: integer("weight").default(10), // relative probability
  colorHex: varchar("color_hex").default("#c9a84c"),
  active: boolean("active").default(true),
  sortOrder: integer("sort_order").default(0),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Every spin result; prizes (except free_spin/nothing) await admin redemption
export const spinResults = pgTable("spin_results", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"), // business the spin happened at
  userId: varchar("user_id").notNull(),
  prizeId: integer("prize_id"),
  prizeLabel: varchar("prize_label"),
  prizeType: varchar("prize_type"),
  tokensSpent: integer("tokens_spent").default(1),
  // won | pending | redeemed | rejected  (won->pending for redeemable prizes)
  status: varchar("status").default("won"),
  createdAt: timestamp("created_at").defaultNow(),
  redeemedAt: timestamp("redeemed_at"),
  adminId: varchar("admin_id"),
});

// Daily check-in (server/dailyCheckin.ts): one row per member per WIB day; `streak` is the
// day of the 30-day cycle it counted as, `rewards` what it gave.
export const dailyCheckins = pgTable("daily_checkins", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  day: varchar("day", { length: 10 }).notNull(), // YYYY-MM-DD (WIB)
  streak: integer("streak").notNull(),
  rewards: jsonb("rewards"),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [uniqueIndex("daily_checkins_user_day").on(table.userId, table.day)]);

// Simple key/value store for admin-configurable settings (gift fee %, mins…)
export const appSettings = pgTable("app_settings", {
  key: varchar("key").primaryKey(),
  value: text("value"),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Admin-managed KOS gift catalog (name, KGOLD cost, image, animation)
export const kosGiftTypes = pgTable("kos_gift_types", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  name: varchar("name").notNull(),
  emoji: varchar("emoji").default("🎁"),
  imageUrl: varchar("image_url"),
  animation: varchar("animation").default("pop"), // pop | float | rain | zoom
  kgoldCost: bigint("kgold_cost", { mode: "number" }).default(100),
  active: boolean("active").default(true),
  sortOrder: integer("sort_order").default(0),
  createdAt: timestamp("created_at").defaultNow(),
});

// KOS (Kings of Singers) — KGOLD gifting between members
export const kosGifts = pgTable("kos_gifts", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  fromUserId: varchar("from_user_id").notNull(),
  toUserId: varchar("to_user_id").notNull(),
  giftTypeId: integer("gift_type_id"),
  giftName: varchar("gift_name").default("Gift"),
  kgoldCost: bigint("kgold_cost", { mode: "number" }).default(0),      // charged to sender
  recipientKgold: bigint("recipient_kgold", { mode: "number" }).default(0), // credited to recipient (after fee)
  seen: boolean("seen").default(false),             // notification read?
  createdAt: timestamp("created_at").defaultNow(),
});

// Song library (hit songs + previously requested), shown as a Top 500 list
export const songs = pgTable("songs", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  title: varchar("title").notNull(), // song name (Chinese characters)
  titlePinyin: varchar("title_pinyin").default(""), // song name in pinyin for search
  artist: varchar("artist").default(""), // singer (Chinese characters)
  artistPinyin: varchar("artist_pinyin").default(""), // singer in pinyin for search
  spotifyUrl: varchar("spotify_url"),
  artistPhoto: varchar("artist_photo"),
  isHit: boolean("is_hit").default(false),
  requestCount: integer("request_count").default(0),
  createdBy: varchar("created_by"),
  karaokeCode: varchar("karaoke_code"), // the song's number in the club's karaoke system (bridge import)
  createdAt: timestamp("created_at").defaultNow(),
});

// A member's request to sing a song; admin confirms → member sees a tick
export const songRequests = pgTable("song_requests", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"), // which venue the request is for (admin lists filter on it)
  userId: varchar("user_id").notNull(),
  songId: integer("song_id"),
  title: varchar("title").notNull(),
  artist: varchar("artist").default(""),
  performanceMode: varchar("performance_mode").default("self").notNull(), // self | singer
  tableLabel: varchar("table_label"), // requester's table (table-turn song queue)
  status: varchar("status").default("pending"), // pending (queued) | playing | confirmed (sung) | skipped | rejected / cancelled
  adminNote: text("admin_note"), // optional note/comment from admin (e.g. reason for reject)
  createdAt: timestamp("created_at").defaultNow(),
  confirmedAt: timestamp("confirmed_at"),
  adminId: varchar("admin_id"),
  bumpedAt: timestamp("bumped_at"), // admin pressed "Play next": goes ahead of the fair queue
  vocal: varchar("vocal").default("karaoke").notNull(), // 'original' = the singer's own voice on (analog) | 'karaoke' = accompaniment only
  repeatCount: integer("repeat_count").default(0).notNull(), // times the singer pressed Repeat while the song was on
});

// Admin-posted events shown on the homepage / at login
export const events = pgTable("events", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  branchId: integer("branch_id"),
  title: varchar("title").notNull(),
  body: text("body"),
  imageUrl: varchar("image_url"),
  showOnLogin: boolean("show_on_login").default(true),
  startDate: varchar("start_date"), // YYYY-MM-DD the event happens (empty = ongoing announcement)
  endDate: varchar("end_date"),     // last day (empty = same as startDate); hidden after it ends
  active: boolean("active").default(true),
  sortOrder: integer("sort_order").default(0),
  createdBy: varchar("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
});

// POS / inventory
export const posProducts = pgTable("pos_products", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  branchId: integer("branch_id"),
  name: varchar("name").notNull(),
  category: varchar("category").default("General").notNull(),
  price: decimal("price", { precision: 10, scale: 2 }).default("0").notNull(),
  cost: decimal("cost", { precision: 10, scale: 2 }).default("0").notNull(), // unit cost for accounting
  stock: integer("stock").default(0).notNull(),
  imageUrl: varchar("image_url"),
  supplierName: varchar("supplier_name"),
  supplierAddress: text("supplier_address"),
  supplierPhone: varchar("supplier_phone"),
  active: boolean("active").default(true).notNull(),
  bundleItemId: integer("bundle_item_id"), // a bundle ("6 beers" sold in one go): the item it is made of ...
  bundleQty: integer("bundle_qty"),         // ... and how many of it one bundle holds; selling one takes that many off the item's stock
  recommended: boolean("recommended").default(false).notNull(), // set by the admin: shown first, with a star, in the POS and the member order page
  posVisible: boolean("pos_visible").default(true).notNull(), // false = tracked in inventory but not sellable in POS (e.g. raw meat)
  station: varchar("station"), // KDS routing override: 'kitchen' | 'bar' | 'dessert' (else derived from category)
  department: varchar("department"), // industry/section this product belongs to (KTV, Beauty, Restaurant, Retail…) — for per-industry data
  stallId: integer("stall_id"), // food-court stall this product belongs to
  sortOrder: integer("sort_order").default(0),
  // Packages sold at the POS (server/memberPackages.ts): 'uses' = N visits (e.g. spa ×10),
  // 'credit' = prepaid credit (pay 5,000,000 → 10,000,000 credit). null = a normal product.
  packageKind: varchar("package_kind"),
  packageUses: integer("package_uses"),
  packageCredit: decimal("package_credit", { precision: 14, scale: 2 }),
  packageValidDays: integer("package_valid_days"),            // null = never expires
  perkPercent: decimal("perk_percent", { precision: 5, scale: 2 }), // credit used up → member discount %
  perkDays: integer("perk_days"),                              // how long the perk lasts; null = lifetime
  creditOk: boolean("credit_ok").default(true).notNull(),      // can be paid with package credit
  happyPrice: decimal("happy_price", { precision: 14, scale: 2 }), // price inside the happy-hour window; null = same price
  happyStart: varchar("happy_start"),                           // "HH:MM" on the venue clock
  happyEnd: varchar("happy_end"),
  happyDays: varchar("happy_days"),                             // weekdays it runs on "1,2,5" (0 = Sunday); empty = every day
  happyOnly: boolean("happy_only").default(false).notNull(),
  staffCommissionKind: varchar("staff_commission_kind"),        // ladies drink etc.: "percent" | "fixed" | empty = none
  staffCommissionStaffIds: text("staff_commission_staff_ids"),  // JSON list of the staff who may earn it; empty = any staff member
  staffCommissionValue: decimal("staff_commission_value", { precision: 14, scale: 2 }).default("0").notNull(),
  appDiscountOk: boolean("app_discount_ok").default(true).notNull(), // false = the app-order discount never applies to this item
  noExpenseCost: boolean("no_expense_cost").default(false).notNull(), // true = this item's raw cost is already keyed in the expenses: stock-in books no purchase expense for it (the cost stays as a note)
  claimQr: boolean("claim_qr").default(false).notNull(),   // true = a paid bill prints one claim-later QR per unit sold; staff scan it once to hand the item over
  noDiscount: boolean("no_discount").default(false).notNull(),   // true = never discounted: no happy-hour price or free units, no app-order discount, no member perk, no bill discount
  referralOk: boolean("referral_ok").default(true).notNull(),   // false = a referrer never earns commission on this item
  salesCommissionOk: boolean("sales_commission_ok").default(true).notNull(),   // false = the daily tier commission of the salesperson is not paid on this item
  happyBuyQty: integer("happy_buy_qty").default(0).notNull(),   // "buy X get Y free" inside the window; 0 = no deal
  freeDrinkQty: integer("free_drink_qty").default(0).notNull(), // free drinks one unit gives (e.g. a bottle → 4 soft drinks); 0 = none. Scales with qty ordered
  freeDrinkItemIds: text("free_drink_item_ids"),                // JSON array of product ids the guest may choose those free drinks from (mixing allowed)
  happyFreeQty: integer("happy_free_qty").default(0).notNull(),
  isService: boolean("is_service").default(false).notNull(),     // a service (corkage, room fee): no stock, no cost, never sold out, not in Inventory    // only sold (shown to order) inside the window
  unitsPerPack: integer("units_per_pack"),                    // sold by the pack too: how many units in one pack (24 cans)
  packPrice: decimal("pack_price", { precision: 14, scale: 2 }), // the price of one whole pack; the unit price = this ÷ units per pack
  packageItemIds: text("package_item_ids"),                  // a visits package of items (6 beers): JSON array of the products it can be redeemed for
  archived: boolean("archived").default(false).notNull(),      // "deleted" but sold before: gone from every list, kept for the sales history
  createdAt: timestamp("created_at").defaultNow(),
});

// A package a member bought (their inventory, like kept bottles).
export const memberPackages = pgTable("member_packages", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  userId: varchar("user_id").notNull(),
  memberName: varchar("member_name"),
  memberCode: varchar("member_code"),
  productId: integer("product_id"),
  ticketId: integer("ticket_id"),                 // the bill it was bought on
  kind: varchar("kind").notNull(),                // 'uses' | 'credit'
  itemIds: text("item_ids"),                      // JSON array of product ids a visits package can be redeemed for (null = a plain visit)
  name: varchar("name").notNull(),
  usesTotal: integer("uses_total").default(0).notNull(),
  usesLeft: integer("uses_left").default(0).notNull(),
  creditTotal: decimal("credit_total", { precision: 14, scale: 2 }).default("0").notNull(),
  creditLeft: decimal("credit_left", { precision: 14, scale: 2 }).default("0").notNull(),
  pricePaid: decimal("price_paid", { precision: 14, scale: 2 }).default("0").notNull(),
  perkPercent: decimal("perk_percent", { precision: 5, scale: 2 }).default("0").notNull(),
  perkDays: integer("perk_days"),
  perkFrom: timestamp("perk_from"),               // set when the credit is used up
  perkUntil: timestamp("perk_until"),             // null with perkFrom set = lifetime
  status: varchar("status").default("active").notNull(), // 'active' | 'used' | 'refunded'
  fullPriceOnly: boolean("full_price_only").default(false).notNull(), // credit given with a top-up bill: pays only items at their full price (no bundle, no happy-hour / discounted line)
  expiresAt: timestamp("expires_at"),
  usedUpAt: timestamp("used_up_at"),
  lastReminderAt: timestamp("last_reminder_at"), // last "you still have … left" reminder (push + WhatsApp)
  createdAt: timestamp("created_at").defaultNow(),
});
// Every use of a package: uses taken or credit spent (negative = given back on a refund).
export const memberPackageUses = pgTable("member_package_uses", {
  id: serial("id").primaryKey(),
  packageId: integer("package_id").notNull(),
  userId: varchar("user_id").notNull(),
  ticketId: integer("ticket_id"),
  uses: integer("uses").default(0).notNull(),
  credit: decimal("credit", { precision: 14, scale: 2 }).default("0").notNull(),
  staffId: varchar("staff_id"),
  note: text("note"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Reborn POS tickets (separate from the legacy posOrders table above)
// Suppliers seen on Expenses uploads and stock receipts: the next receipt from the same name (or phone) fills in the address, phone, kind of expense and usual lines.
export const expenseVendors = pgTable("expense_vendors", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  vendorKey: varchar("vendor_key").notNull(),
  name: varchar("name"),
  address: varchar("address"),
  phone: varchar("phone"),
  category: varchar("category"),
  items: text("items"),
  uses: integer("uses").default(1).notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [uniqueIndex("expense_vendors_key").on(table.companyId, table.vendorKey)]);

// Quests (shared/quests.ts): one screenshot per member per quest, checked by staff. A rejected one may be sent again.
export const questClaims = pgTable("quest_claims", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").notNull(),
  userId: varchar("user_id").notNull(),
  questKey: varchar("quest_key").notNull(),
  status: varchar("status").default("pending").notNull(),
  proof: text("proof"),
  reason: varchar("reason"),
  reviewedBy: varchar("reviewed_by"),
  reviewedAt: timestamp("reviewed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [uniqueIndex("quest_claims_one").on(table.companyId, table.userId, table.questKey).where(sql`status <> 'rejected'`)]);

// Bills from suppliers that are not paid yet (credit terms, e.g. 30 days): booked in the accounts when the goods / bill came, listed here until someone marks them paid.
export const supplierPayables = pgTable("supplier_payables", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  ledgerEntryId: integer("ledger_entry_id"),
  kind: varchar("kind").default("expense").notNull(),   // stock | expense
  supplier: varchar("supplier"),
  invoiceNo: varchar("invoice_no"),
  amount: decimal("amount", { precision: 16, scale: 2 }).notNull(),
  spentOn: varchar("spent_on"),                         // the day on the receipt
  dueDate: varchar("due_date"),                         // YYYY-MM-DD, the end of the credit terms
  status: varchar("status").default("unpaid").notNull(), // unpaid | paid | void
  paidOn: varchar("paid_on"),
  paidBy: varchar("paid_by"),
  paidByName: varchar("paid_by_name"),
  payMethod: varchar("pay_method"),                      // cash | card, set when it is paid
  createdBy: varchar("created_by"),
  createdByName: varchar("created_by_name"),
  note: text("note"),
  createdAt: timestamp("created_at").defaultNow(),
});

// The POS cash drawer count (server/drawerRoutes.ts): one row from the starting count to the closing count; only one is open per company.
// One claim-later QR per unit sold of an item with `claim_qr` on. `code` is what the QR holds; `open` -> `claimed` once, `void` after a refund.
export const itemClaims = pgTable("item_claims", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").notNull(),
  ticketId: integer("ticket_id").notNull(),
  ticketItemId: integer("ticket_item_id").notNull(),
  orderNo: varchar("order_no"),
  productId: integer("product_id"),
  productName: varchar("product_name").notNull(),
  code: varchar("code").notNull().unique(),
  status: varchar("status").default("open").notNull(),
  claimedBy: varchar("claimed_by"),
  claimedByName: varchar("claimed_by_name"),
  claimedAt: timestamp("claimed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const cashDrawerSessions = pgTable("cash_drawer_sessions", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").notNull(),
  day: varchar("day").notNull(),                         // venue day it was started
  openingAmount: decimal("opening_amount", { precision: 16, scale: 2 }).notNull(),
  openingNote: text("opening_note"),
  previousCounted: decimal("previous_counted", { precision: 16, scale: 2 }), // what the last closing counted, to see what left the drawer in between
  openedBy: varchar("opened_by"),
  openedByName: varchar("opened_by_name"),
  openedAt: timestamp("opened_at").notNull(),
  closedAt: timestamp("closed_at"),
  closedBy: varchar("closed_by"),
  closedByName: varchar("closed_by_name"),
  cashSales: decimal("cash_sales", { precision: 16, scale: 2 }),
  cashRefunds: decimal("cash_refunds", { precision: 16, scale: 2 }),
  cashAdded: decimal("cash_added", { precision: 16, scale: 2 }),
  cashTakenOut: decimal("cash_taken_out", { precision: 16, scale: 2 }),
  expected: decimal("expected", { precision: 16, scale: 2 }),
  counted: decimal("counted", { precision: 16, scale: 2 }),
  difference: decimal("difference", { precision: 16, scale: 2 }),
  closingNote: text("closing_note"),
});

// What the receipt reader has learned from receipts the admin saved: per supplier, which item a printed line is and its pack size;
// a row with an empty lineKey is the supplier itself (goods or an expense category).
export const receiptMemory = pgTable("receipt_memory", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  supplierKey: varchar("supplier_key").notNull(),
  lineKey: varchar("line_key").default("").notNull(),
  productId: integer("product_id"),
  packSize: integer("pack_size").default(1).notNull(),
  kind: varchar("kind"),
  category: varchar("category"),
  uses: integer("uses").default(1).notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [uniqueIndex("receipt_memory_key").on(table.companyId, table.supplierKey, table.lineKey)]);

// Damage / waste a staff member pays for: at the item's cost (no tax, no service fee). Taken from the pay in Admin › Payroll, then marked settled.
// Commission a staff member earned on an item of a paid bill (a ladies drink): kept until the payroll of that month is recorded.
export const staffItemCommissions = pgTable("staff_item_commissions", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  userId: varchar("user_id").notNull(),
  ticketId: integer("ticket_id").notNull(),
  itemId: integer("item_id").notNull(),
  name: varchar("name").notNull(),
  qty: integer("qty").default(1).notNull(),
  base: decimal("base", { precision: 14, scale: 2 }).notNull(),
  amount: decimal("amount", { precision: 14, scale: 2 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  voidedAt: timestamp("voided_at"),
  settledAt: timestamp("settled_at"),
  paidLedgerId: integer("paid_ledger_id"), // set when paid in cash from Accounting › Commission list (not through payroll)
});

export const staffCharges = pgTable("staff_charges", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  userId: varchar("user_id").notNull(),
  productId: integer("product_id"),
  name: varchar("name").notNull(),
  qty: integer("qty").default(1).notNull(),
  amount: decimal("amount", { precision: 14, scale: 2 }).notNull(),
  reason: varchar("reason"),
  source: varchar("source").notNull(),
  refId: varchar("ref_id"),
  createdBy: varchar("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
  settledAt: timestamp("settled_at"),
  settledNote: varchar("settled_note"),
});

// Early pay: money a staff member took before payday. Given -> booked as a salary expense at once; taken off the pay at payday (repaid_at), or cancelled by mistake (voided_at).
export const staffAdvances = pgTable("staff_advances", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  userId: varchar("user_id").notNull(),
  amount: decimal("amount", { precision: 14, scale: 2 }).notNull(),
  note: varchar("note"),
  givenBy: varchar("given_by"),
  givenAt: timestamp("given_at").defaultNow().notNull(),
  repaidAt: timestamp("repaid_at"),
  repaidMonth: varchar("repaid_month"),
  voidedAt: timestamp("voided_at"),
  voidedBy: varchar("voided_by"),
});

export const posTickets = pgTable("pos_tickets", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  branchId: integer("branch_id"),
  orderNo: varchar("order_no").notNull(),
  offlineId: varchar("offline_id"), // a quick sale made offline is sent with its own id so it is never counted twice
  source: varchar("source").default("pos").notNull(), // 'pos' | 'app'
  status: varchar("status").default("open").notNull(), // 'open' | 'paid' | 'cancelled'
  memberId: varchar("member_id"),
  memberCode: varchar("member_code"),
  memberName: varchar("member_name"),
  tableNumber: varchar("table_number"),
  subtotal: decimal("subtotal", { precision: 10, scale: 2 }).default("0").notNull(),
  discount: decimal("discount", { precision: 10, scale: 2 }).default("0").notNull(),
  discountReason: varchar("discount_reason"),
  staffPriceUserId: varchar("staff_price_user_id"),
  staffPriceMode: varchar("staff_price_mode"),
  serviceFee: decimal("service_fee", { precision: 10, scale: 2 }).default("0").notNull(),
  tax: decimal("tax", { precision: 10, scale: 2 }).default("0").notNull(),
  total: decimal("total", { precision: 10, scale: 2 }).default("0").notNull(),
  orderMode: varchar("order_mode").default("dine_in"), // 'dine_in' | 'take_away'
  paymentMethod: varchar("payment_method"), // 'cash' | 'card'
  paymentReference: varchar("payment_reference"), // card approval / terminal receipt number
  cashReceived: decimal("cash_received", { precision: 10, scale: 2 }),
  changeGiven: decimal("change_given", { precision: 10, scale: 2 }),
  adjustmentReason: text("adjustment_reason"),
  refundReason: text("refund_reason"),
  refundedBy: varchar("refunded_by"),
  refundedAt: timestamp("refunded_at"),
  pointsEarned: integer("points_earned").default(0).notNull(),
  tip: decimal("tip", { precision: 10, scale: 2 }).default("0").notNull(),
  paidTotal: decimal("paid_total", { precision: 10, scale: 2 }).default("0").notNull(),
  customerId: integer("customer_id"),           // links to bridge_customers (CRM)
  voidReason: text("void_reason"),
  voidedBy: varchar("voided_by"),
  voidedAt: timestamp("voided_at"),
  staffId: varchar("staff_id"),
  salesStaffId: varchar("sales_staff_id"),   // staff credited with the sale (commission)
  salesStaffName: varchar("sales_staff_name"),
  commissionLabel: varchar("commission_label"),   // a commission paid out of this sale (an agent, a driver ...): our own cost, never on the customer's receipt
  commissionPayee: varchar("commission_payee"),
  commissionAmount: decimal("commission_amount", { precision: 10, scale: 2 }).default("0").notNull(),
  commissionBase: decimal("commission_base", { precision: 14, scale: 2 }),       // the part of the bill the commission was worked out on (shared/agencyCommission.ts)
  bringerId: varchar("bringer_id"),              // the PR / staff who brought the agency: an extra % on the same base, paid like item commission
  bringerName: varchar("bringer_name"),
  bringerPercent: decimal("bringer_percent", { precision: 5, scale: 2 }).default("0").notNull(),
  bringerAmount: decimal("bringer_amount", { precision: 14, scale: 2 }).default("0").notNull(),
  taxPercent: decimal("tax_percent", { precision: 5, scale: 2 }),                 // the rates this bill was opened with: changing the rates later only changes new bills
  serviceFeePercent: decimal("service_fee_percent", { precision: 5, scale: 2 }),
  appDiscountRemoved: boolean("app_discount_removed").default(false).notNull(), // the cashier left the app-order discount off this bill; it stays off when the bill is opened again
  topupCash: decimal("topup_cash", { precision: 14, scale: 2 }).default("0").notNull(),     // paid on top of this bill and kept as the member's RP credits (not a sale)
  topupCredit: decimal("topup_credit", { precision: 14, scale: 2 }).default("0").notNull(),   // spending credit given with it (full-price items only, see member_packages.full_price_only)
  extraMoney: decimal("extra_money", { precision: 14, scale: 2 }).default("0").notNull(), // cash we hand the customer against their card (card-to-cash exchange): added to what they pay, never our revenue, tax or service fee
  onAccount: boolean("on_account").default(false).notNull(), // the customer has not paid: the bill is kept open "on account" (printed, table freed) until it is paid
  onAccountAt: timestamp("on_account_at"),
  onAccountBy: varchar("on_account_by"),
  onAccountByName: varchar("on_account_by_name"),
  onAccountCustomer: varchar("on_account_customer"),
  onAccountPhone: varchar("on_account_phone"),
  onAccountNote: text("on_account_note"),
  onAccountDay: varchar("on_account_day"),             // the venue day it was put on account
  paymentSplit: text("payment_split"),             // JSON [{method, amount, reference?}] when a bill was paid with several methods together (payment_method is then "split")
  referralPayee: varchar("referral_payee"),       // the referrer paid RP credits for this bill (see server/referralCommission.ts)
  referralBase: decimal("referral_base", { precision: 14, scale: 2 }).default("0").notNull(),     // the part of the bill that earns commission (promo / flagged items left out)
  referralPercent: decimal("referral_percent", { precision: 5, scale: 2 }).default("0").notNull(),
  referralAmount: decimal("referral_amount", { precision: 14, scale: 2 }).default("0").notNull(),
  referralNote: varchar("referral_note"),          // the items that did not earn commission, for the sales copy of the receipt
  note: text("note"),
  packageCreditUsed: decimal("package_credit_used", { precision: 14, scale: 2 }).default("0").notNull(), // part of the total paid with package credit
  createdAt: timestamp("created_at").defaultNow(),
  paidAt: timestamp("paid_at"),
});

export const posTicketItems = pgTable("pos_ticket_items", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull(),
  productId: integer("product_id"),
  name: varchar("name").notNull(),
  price: decimal("price", { precision: 10, scale: 2 }).notNull(),
  qty: integer("qty").default(1).notNull(),
  lineTotal: decimal("line_total", { precision: 10, scale: 2 }).notNull(),
  status: varchar("status").default("accepted").notNull(), // 'pending' | 'accepted' | 'rejected' | 'served' | 'new' | 'preparing' | 'ready'
  rejectReason: varchar("reject_reason"),
  source: varchar("source").default("pos"), // 'pos' | 'app' | 'qr'
  station: varchar("station").default("kitchen").notNull(), // KDS routing: 'kitchen' | 'bar' | 'dessert'
  servedAt: timestamp("served_at"),
  printedAt: timestamp("printed_at"), // when the kitchen / bar printer got this item's docket (null = still to print)
  addedBy: varchar("added_by"),         // the staff member (or app member) who ordered this line
  commissionStaffId: varchar("commission_staff_id"),   // who earns the item staff commission (the person who ordered it unless someone else was picked)
  commissionStaffName: varchar("commission_staff_name"),
  commissionPercent: decimal("commission_percent", { precision: 5, scale: 2 }),   // the % this line pays its commission person, set on the POS (starts from the item's default %)
  commissionSplit: text("commission_split"),   // JSON [{ staffId, name, qty }]: units of this line sold by different staff (see splitPartsOf)
  addedByName: varchar("added_by_name"), // their name at that time ("Name (app)" for an order from the member app)
  addedAt: timestamp("added_at").defaultNow(),
  readyByName: varchar("ready_by_name"),   // who tapped Ready (kitchen / bar)
  readyAt: timestamp("ready_at"),
  servedByName: varchar("served_by_name"), // who collected / served it
  isFree: boolean("is_free").default(false).notNull(),          // a free drink that came with another item (price 0, stock still deducted)
  freeParentProductId: integer("free_parent_product_id"),       // the product whose free-drink allowance this line came from
});

// BridgeX POS payments — one row per tender (supports split & partial payments and refunds)
export const bridgePayments = pgTable("bridge_payments", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").notNull(),
  ticketId: integer("ticket_id").notNull(),
  method: varchar("method").notNull(), // cash | card | qr | transfer | ewallet
  amount: decimal("amount", { precision: 14, scale: 2 }).notNull(),
  reference: varchar("reference"),
  isRefund: boolean("is_refund").default(false).notNull(),
  createdBy: varchar("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Bottle keep — members leave unfinished bottles; staff store them (beer count / whisky photo of level), 1-month keep
export const bottleKeeps = pgTable("bottle_keeps", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id"),
  memberName: varchar("member_name"),
  memberCode: varchar("member_code"),
  type: varchar("type").default("beer").notNull(), // 'beer' | 'wine' | 'whisky' | 'other'
  name: varchar("name").notNull(),
  quantity: integer("quantity").default(1).notNull(), // bottles left
  photoUrl: varchar("photo_url"),                     // whisky: photo of remaining level
  note: text("note"),
  storedByStaffId: varchar("stored_by_staff_id"),
  status: varchar("status").default("kept").notNull(), // 'kept' | 'collected' | 'expired'
  storedAt: timestamp("stored_at").defaultNow(),
  expiresAt: timestamp("expires_at"),
  collectedAt: timestamp("collected_at"),
  lastReminderAt: timestamp("last_reminder_at"), // last WhatsApp "come finish your drink" nudge
});

// WhatsApp CRM — contacts captured by the bot / POS, and their conversation state.
export const crmContacts = pgTable("crm_contacts", {
  id: serial("id").primaryKey(),
  phone: varchar("phone").notNull().unique(),   // digits only, e.g. 6281336361314
  name: varchar("name"),
  email: varchar("email"),
  userId: varchar("user_id"),                   // linked member account once created
  source: varchar("source").default("whatsapp"),
  stage: varchar("stage").default("new").notNull(), // new | await_lang | await_name | await_email | active | member
  lang: varchar("lang").default("en").notNull(),    // preferred language: en | zh | id
  botReplies: integer("bot_replies").default(0).notNull(), // auto-replies sent; bot stops after 10 / once a member
  unclearCount: integer("unclear_count").default(0).notNull(), // messages in a row the bot did not understand; the 2nd hands the chat to staff
  botPaused: boolean("bot_paused").default(false).notNull(), // handed to staff: the bot stays silent until an admin turns it back on
  waState: jsonb("wa_state"),                   // bot scratchpad (pending booking, etc.)
  notes: text("notes"),
  lastVisitAt: timestamp("last_visit_at"),
  lastInboundAt: timestamp("last_inbound_at"),
  lastComebackReminderAt: timestamp("last_comeback_reminder_at"),
  lastFeedbackReminderAt: timestamp("last_feedback_reminder_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// WhatsApp conversation history, so admins can read and reply from the web.
export const crmMessages = pgTable("crm_messages", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id").notNull(),
  phone: varchar("phone").notNull(),
  direction: varchar("direction").notNull(), // 'in' (from customer) | 'out' (to customer)
  body: text("body").notNull(),
  viaBot: boolean("via_bot").default(false).notNull(), // true = auto-reply, false = human/admin
  createdAt: timestamp("created_at").defaultNow(),
});

export const stockMovements = pgTable("stock_movements", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  branchId: integer("branch_id"),
  productId: integer("product_id").notNull(),
  delta: integer("delta").notNull(), // + in, - out
  reason: varchar("reason").notNull(), // 'stock_in' | 'sale' | 'adjustment' | 'order_cancel'
  supplier: varchar("supplier"), // supplier this batch came from (same product can restock from many)
  unitCost: decimal("unit_cost", { precision: 10, scale: 2 }), // per-unit cost for this batch
  note: text("note"),
  userId: varchar("user_id"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const ledgerEntries = pgTable("ledger_entries", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  branchId: integer("branch_id"),
  kind: varchar("kind").notNull(), // 'income' | 'expense'
  category: varchar("category").notNull(), // 'product_sale' | 'service' | 'topup' | 'purchase' | 'other'
  amount: decimal("amount", { precision: 16, scale: 2 }).notNull(),
  note: text("note"),
  photoUrl: text("photo_url"), // snapped invoice/receipt for outside payments
  refType: varchar("ref_type"), // 'pos_order' | 'topup' | 'stock_movement'
  refId: varchar("ref_id"),
  userId: varchar("user_id"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Daily expenses uploaded by the accounts staff (Admin › Expenses): rent, electricity, salary ... each with who uploaded it and the receipt photo.
// It books one ledger expense; a mistake is voided (with a reason), never deleted, and the void books a reversal.
export const expenseUploads = pgTable("expense_uploads", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  category: varchar("category").notNull(),        // rent | electricity | water | internet | salary | security | supplies | other
  amount: decimal("amount", { precision: 16, scale: 2 }).notNull(),
  spentOn: varchar("spent_on").notNull(),         // "YYYY-MM-DD", the day on the receipt
  payee: varchar("payee"),
  payeeAddress: varchar("payee_address"),
  payeePhone: varchar("payee_phone"),
  spentTime: varchar("spent_time"),         // "HH:MM" on the receipt, or when it was uploaded
  invoiceNo: varchar("invoice_no"),
  items: text("items"),                      // JSON [{name, qty, unitCost}] read from the receipt
  note: text("note"),
  photoUrl: text("photo_url"),
  fixedCostId: varchar("fixed_cost_id"),          // the running cost (Fixed costs list) this settles, if any
  payMethod: varchar("pay_method"),               // cash | card (empty while the bill is not paid yet)
  editedAt: timestamp("edited_at"),
  editedByName: varchar("edited_by_name"),
  editCount: integer("edit_count").default(0).notNull(),
  status: varchar("status").default("active").notNull(), // active | voided
  voidReason: text("void_reason"),
  voidedBy: varchar("voided_by"),
  voidedAt: timestamp("voided_at"),
  ledgerEntryId: integer("ledger_entry_id"),
  uploadedBy: varchar("uploaded_by"),
  uploadedByName: varchar("uploaded_by_name"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Career rank stars for the games ladder (Mobile-Legends style).
export const gameRanks = pgTable("game_ranks", {
  userId: varchar("user_id").primaryKey(),
  userName: varchar("user_name"),
  stars: integer("stars").default(0).notNull(),      // career stars this season
  peakStars: integer("peak_stars").default(0).notNull(),
  season: integer("season").default(1).notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Live PvP mini-games — persisted results for per-game leaderboards.
export const pvpScores = pgTable("pvp_game_scores", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),          // business the game was played at
  game: varchar("game").notNull(),           // 'rps' | 'tap' | 'cards'
  userId: varchar("user_id").notNull(),
  userName: varchar("user_name"),
  score: integer("score").default(0).notNull(), // taps, wins, coins…
  result: varchar("result"),                 // 'win' | 'lose'
  roomCode: varchar("room_code"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Web Push subscriptions (one row per device/browser a member enabled push on)
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at").defaultNow(),
});

// HR — worker attendance (check-in/out, needs admin/manager approval)
export const staffAttendance = pgTable("staff_attendance", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  branchId: integer("branch_id"),
  userId: varchar("user_id").notNull(),
  workDate: varchar("work_date").notNull(), // YYYY-MM-DD (local)
  checkInAt: timestamp("check_in_at").defaultNow(),
  checkOutAt: timestamp("check_out_at"),
  checkInPhoto: text("check_in_photo"), // webp data URL: date-on-hand + shop background proof
  onBreak: boolean("on_break").default(false).notNull(),
  breakStartedAt: timestamp("break_started_at"),
  breakSeconds: integer("break_seconds").default(0).notNull(), // accumulated break time
  overtimeSeconds: integer("overtime_seconds").default(0).notNull(), // past scheduled shift end
  status: varchar("status").notNull().default("present"), // present (auto) — no approval needed
  decidedBy: varchar("decided_by"),
  decisionNote: text("decision_note"),
  lateMinutes: integer("late_minutes").default(0).notNull(), // minutes after the shift's start at check-in (0 = on time or no shift)
  lateReason: text("late_reason"), // why, typed by the staff member after a late check-in
  lateReasonAt: timestamp("late_reason_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

// HR — monthly worker schedule (shifts set by admin/manager)
export const workerShifts = pgTable("worker_shifts", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  branchId: integer("branch_id"),
  userId: varchar("user_id").notNull(),
  shiftDate: varchar("shift_date").notNull(), // YYYY-MM-DD
  startTime: varchar("start_time").notNull(), // HH:mm
  endTime: varchar("end_time").notNull(), // HH:mm
  role: varchar("role"), // optional job/position label
  note: text("note"),
  createdBy: varchar("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
});

// HR — leave / MC requests
export const leaveRequests = pgTable("leave_requests", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  branchId: integer("branch_id"),
  userId: varchar("user_id").notNull(),
  type: varchar("type").notNull().default("leave"), // leave | mc
  startDate: varchar("start_date").notNull(), // YYYY-MM-DD
  endDate: varchar("end_date").notNull(), // YYYY-MM-DD
  reason: text("reason").notNull(),
  attachmentUrl: text("attachment_url"), // e.g. MC photo
  status: varchar("status").notNull().default("pending"), // pending | approved | rejected
  paid: boolean("paid"), // set by approver: true=paid leave, false=unpaid
  decidedBy: varchar("decided_by"),
  decisionNote: text("decision_note"),
  createdAt: timestamp("created_at").defaultNow(),
});

// FAQ / auto-reply knowledge base for Support
export const faqItems = pgTable("faq_items", {
  id: serial("id").primaryKey(),
  question: varchar("question").notNull(),
  answer: text("answer").notNull(),
  keywords: text("keywords"), // comma-separated, used for auto-reply matching
  i18n: jsonb("i18n"), // { zh: { question, answer }, id: { question, answer } } — translated FAQ
  sortOrder: integer("sort_order").default(0),
  active: boolean("active").default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// A picture or file attached to an FAQ answer (a menu, a price list, the app's apk ...): the bot sends it with the answer.
// `data` is the uploaded file (base64) and must never be read by a list; `url` is a link used instead of an upload.
export const faqFiles = pgTable("faq_files", {
  id: serial("id").primaryKey(),
  faqId: integer("faq_id").notNull(),
  token: varchar("token").notNull(),
  name: varchar("name").notNull(),
  mime: varchar("mime").notNull(),
  size: integer("size").default(0).notNull(),
  url: text("url"),
  data: text("data"),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [uniqueIndex("faq_files_token").on(table.token)]);

// Admin action logs table
export const adminActionLogs = pgTable("admin_action_logs", {
  id: serial("id").primaryKey(),
  adminId: varchar("admin_id").notNull(),
  targetUserId: varchar("target_user_id"),
  action: varchar("action").notNull(), // 'edit_membership_card', 'edit_mpoint', etc.
  previousValue: text("previous_value"),
  newValue: text("new_value"),
  field: varchar("field"), // 'membershipCardNumber', 'mpoint', etc.
  description: text("description"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Relations
export const usersRelations = relations(users, ({ many, one }) => ({
  referrals: many(referrals, { relationName: "referrer" }),
  referredUsers: many(referrals, { relationName: "referred" }),
  referredBy: one(users, {
    fields: [users.referredById],
    references: [users.id],
  }),
  appointments: many(appointments),
  transactions: many(transactions),
  toys: many(toys),
  listings: many(listings),
  sentMessages: many(messages, { relationName: "sender" }),
  receivedMessages: many(messages, { relationName: "receiver" }),
  pointRedemptions: many(pointRedemptions),
  cashOutTransactions: many(cashOutTransactions),
  pets: many(pets),
  petCareActivities: many(petCareActivities),
  dailyCareStatus: many(dailyCareStatus),
  collectionProgress: many(userCollectionProgress),
  adminActions: many(adminActionLogs, { relationName: "admin" }),
  targetOfAdminActions: many(adminActionLogs, { relationName: "target" }),
}));

export const referralsRelations = relations(referrals, ({ one }) => ({
  referrer: one(users, {
    fields: [referrals.referrerId],
    references: [users.id],
    relationName: "referrer",
  }),
  referred: one(users, {
    fields: [referrals.referredId],
    references: [users.id],
    relationName: "referred",
  }),
}));

export const appointmentsRelations = relations(appointments, ({ one }) => ({
  user: one(users, {
    fields: [appointments.userId],
    references: [users.id],
  }),
}));

export const transactionsRelations = relations(transactions, ({ one }) => ({
  user: one(users, {
    fields: [transactions.userId],
    references: [users.id],
  }),
}));

// Seasonal collections relations
export const seasonsRelations = relations(seasons, ({ many }) => ({
  series: many(collectionSeries),
  toys: many(toys),
  userProgress: many(userCollectionProgress),
}));

export const collectionSeriesRelations = relations(collectionSeries, ({ one, many }) => ({
  season: one(seasons, {
    fields: [collectionSeries.seasonId],
    references: [seasons.id],
  }),
  toys: many(toys),
  userProgress: many(userCollectionProgress),
}));

export const userCollectionProgressRelations = relations(userCollectionProgress, ({ one }) => ({
  user: one(users, {
    fields: [userCollectionProgress.userId],
    references: [users.id],
  }),
  season: one(seasons, {
    fields: [userCollectionProgress.seasonId],
    references: [seasons.id],
  }),
  series: one(collectionSeries, {
    fields: [userCollectionProgress.sectorId],
    references: [collectionSeries.id],
  }),
}));

export const toysRelations = relations(toys, ({ one, many }) => ({
  owner: one(users, {
    fields: [toys.ownerId],
    references: [users.id],
  }),
  season: one(seasons, {
    fields: [toys.seasonId],
    references: [seasons.id],
  }),
  series: one(collectionSeries, {
    fields: [toys.seriesId],
    references: [collectionSeries.id],
  }),
  listings: many(listings),
}));

export const listingsRelations = relations(listings, ({ one, many }) => ({
  toy: one(toys, {
    fields: [listings.toyId],
    references: [toys.id],
  }),
  seller: one(users, {
    fields: [listings.sellerId],
    references: [users.id],
  }),
  messages: many(messages),
}));

export const messagesRelations = relations(messages, ({ one }) => ({
  listing: one(listings, {
    fields: [messages.listingId],
    references: [listings.id],
  }),
  sender: one(users, {
    fields: [messages.senderId],
    references: [users.id],
    relationName: "sender",
  }),
  receiver: one(users, {
    fields: [messages.receiverId],
    references: [users.id],
    relationName: "receiver",
  }),
}));

export const pointRedemptionsRelations = relations(pointRedemptions, ({ one }) => ({
  user: one(users, {
    fields: [pointRedemptions.userId],
    references: [users.id],
  }),
}));

export const cashOutTransactionsRelations = relations(cashOutTransactions, ({ one }) => ({
  user: one(users, {
    fields: [cashOutTransactions.userId],
    references: [users.id],
  }),
}));

export const pendingPurchasesRelations = relations(pendingPurchases, ({ one }) => ({
  buyer: one(users, {
    fields: [pendingPurchases.buyerId],
    references: [users.id],
    relationName: "buyer",
  }),
  seller: one(users, {
    fields: [pendingPurchases.sellerId],
    references: [users.id],
    relationName: "seller",
  }),
  listing: one(listings, {
    fields: [pendingPurchases.listingId],
    references: [listings.id],
  }),
  toy: one(toys, {
    fields: [pendingPurchases.toyId],
    references: [toys.id],
  }),
}));

export const creditHistoryRelations = relations(creditHistory, ({ one }) => ({
  user: one(users, {
    fields: [creditHistory.userId],
    references: [users.id],
  }),
}));

export const pointsHistoryRelations = relations(pointsHistory, ({ one }) => ({
  user: one(users, {
    fields: [pointsHistory.userId],
    references: [users.id],
  }),
}));

export const petsRelations = relations(pets, ({ one, many }) => ({
  user: one(users, {
    fields: [pets.userId],
    references: [users.id],
  }),
  toy: one(toys, {
    fields: [pets.toyId],
    references: [toys.id],
  }),
  careActivities: many(petCareActivities),
  dailyCareStatus: many(dailyCareStatus),
}));

export const petCareActivitiesRelations = relations(petCareActivities, ({ one }) => ({
  pet: one(pets, {
    fields: [petCareActivities.petId],
    references: [pets.id],
  }),
  user: one(users, {
    fields: [petCareActivities.userId],
    references: [users.id],
  }),
}));

export const dailyCareStatusRelations = relations(dailyCareStatus, ({ one }) => ({
  pet: one(pets, {
    fields: [dailyCareStatus.petId],
    references: [pets.id],
  }),
  user: one(users, {
    fields: [dailyCareStatus.userId],
    references: [users.id],
  }),
}));

export const dailyTokenRewardsRelations = relations(dailyTokenRewards, ({ one }) => ({
  user: one(users, {
    fields: [dailyTokenRewards.userId],
    references: [users.id],
  }),
}));

export const tokenTransactionsRelations = relations(tokenTransactions, ({ one }) => ({
  user: one(users, {
    fields: [tokenTransactions.userId],
    references: [users.id],
  }),
}));

export const adminActionLogsRelations = relations(adminActionLogs, ({ one }) => ({
  admin: one(users, {
    fields: [adminActionLogs.adminId],
    references: [users.id],
    relationName: "admin",
  }),
  targetUser: one(users, {
    fields: [adminActionLogs.targetUserId],
    references: [users.id],
    relationName: "target",
  }),
}));

// Schema types
export type UpsertUser = typeof users.$inferInsert;
export type User = typeof users.$inferSelect;

export const insertUserSchema = createInsertSchema(users).pick({
  email: true,
  firstName: true,
  lastName: true,
  profileImageUrl: true,
});

export const insertAppointmentSchema = createInsertSchema(appointments).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  appointmentDate: z.string().transform((str) => new Date(str)),
});

export const insertTransactionSchema = createInsertSchema(transactions).omit({
  id: true,
  createdAt: true,
});

export const insertToySchema = createInsertSchema(toys).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertListingSchema = createInsertSchema(listings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertMessageSchema = createInsertSchema(messages).omit({
  id: true,
  createdAt: true,
});

export const insertPointRedemptionSchema = createInsertSchema(pointRedemptions).omit({
  id: true,
  createdAt: true,
});

export const insertTokenTransactionSchema = createInsertSchema(tokenTransactions).omit({
  id: true,
  createdAt: true,
});

export const insertDailyTokenRewardSchema = createInsertSchema(dailyTokenRewards).omit({
  id: true,
  createdAt: true,
});

export const insertPaymentVerificationSchema = createInsertSchema(paymentVerifications).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  processedAt: true,
  userId: true,
  status: true,
  adminId: true,
  adminNotes: true,
  pointsAwarded: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type InsertAppointment = z.infer<typeof insertAppointmentSchema>;
export type InsertTransaction = z.infer<typeof insertTransactionSchema>;
export type InsertToy = z.infer<typeof insertToySchema>;
export type InsertListing = z.infer<typeof insertListingSchema>;
export type InsertMessage = z.infer<typeof insertMessageSchema>;
export type InsertPointRedemption = z.infer<typeof insertPointRedemptionSchema>;
export type InsertTokenTransaction = z.infer<typeof insertTokenTransactionSchema>;
export type InsertDailyTokenReward = z.infer<typeof insertDailyTokenRewardSchema>;
export type InsertPaymentVerification = z.infer<typeof insertPaymentVerificationSchema>;
export type TokenTransaction = typeof tokenTransactions.$inferSelect;
export type DailyTokenReward = typeof dailyTokenRewards.$inferSelect;
export type PaymentVerification = typeof paymentVerifications.$inferSelect;

// Cash-out transaction schemas
export const insertCashOutTransactionSchema = createInsertSchema(cashOutTransactions).omit({
  id: true,
  requestedAt: true,
  processedAt: true,
});

export type InsertCashOutTransaction = z.infer<typeof insertCashOutTransactionSchema>;

// Seasonal collection schemas
export const insertSeasonSchema = createInsertSchema(seasons).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertCollectionSeriesSchema = createInsertSchema(collectionSeries).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertUserCollectionProgressSchema = createInsertSchema(userCollectionProgress).omit({
  id: true,
  lastUpdated: true,
  completedAt: true,
});

export type InsertSeason = z.infer<typeof insertSeasonSchema>;
export type InsertCollectionSeries = z.infer<typeof insertCollectionSeriesSchema>;
export type InsertUserCollectionProgress = z.infer<typeof insertUserCollectionProgressSchema>;
export type Season = typeof seasons.$inferSelect;
export type CollectionSeries = typeof collectionSeries.$inferSelect;
export type UserCollectionProgress = typeof userCollectionProgress.$inferSelect;

// New table insert schemas
export const insertPendingPurchaseSchema = createInsertSchema(pendingPurchases).omit({
  id: true,
  createdAt: true,
  confirmedAt: true,
});

export const insertCreditHistorySchema = createInsertSchema(creditHistory).omit({
  id: true,
  createdAt: true,
});

export const insertPointsHistorySchema = createInsertSchema(pointsHistory).omit({
  id: true,
  createdAt: true,
});

export const insertMarketplaceEarningSchema = createInsertSchema(marketplaceEarnings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertPendingPurchase = z.infer<typeof insertPendingPurchaseSchema>;
export type InsertCreditHistory = z.infer<typeof insertCreditHistorySchema>;
export type InsertPointsHistory = z.infer<typeof insertPointsHistorySchema>;
export type InsertMarketplaceEarning = z.infer<typeof insertMarketplaceEarningSchema>;

// Email template schemas
export const insertEmailTemplateSchema = createInsertSchema(emailTemplates).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertEmailTemplate = z.infer<typeof insertEmailTemplateSchema>;
export type EmailTemplate = typeof emailTemplates.$inferSelect;

export type Appointment = typeof appointments.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type Toy = typeof toys.$inferSelect;
export type Listing = typeof listings.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type Referral = typeof referrals.$inferSelect;
export type PointRedemption = typeof pointRedemptions.$inferSelect;
export type CashOutTransaction = typeof cashOutTransactions.$inferSelect;
export type MarketplaceEarning = typeof marketplaceEarnings.$inferSelect;
export type PendingPurchase = typeof pendingPurchases.$inferSelect;
export type CreditHistory = typeof creditHistory.$inferSelect;
export type PointsHistory = typeof pointsHistory.$inferSelect;

// New table types
export type PromotionBanner = typeof promotionBanners.$inferSelect;
export type AppointmentEvent = typeof appointmentEvents.$inferSelect;
export type RewardItem = typeof rewardItems.$inferSelect;

// New table insert schemas
export const insertPromotionBannerSchema = createInsertSchema(promotionBanners).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertAppointmentEventSchema = createInsertSchema(appointmentEvents).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertRewardItemSchema = createInsertSchema(rewardItems).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertPromotionBanner = z.infer<typeof insertPromotionBannerSchema>;
export type InsertAppointmentEvent = z.infer<typeof insertAppointmentEventSchema>;
export type InsertRewardItem = z.infer<typeof insertRewardItemSchema>;

// Pet care table types
export type Pet = typeof pets.$inferSelect;
export type PetCareActivity = typeof petCareActivities.$inferSelect;
export type DailyCareStatus = typeof dailyCareStatus.$inferSelect;

// Pet care insert schemas
export const insertPetSchema = createInsertSchema(pets).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertPetCareActivitySchema = createInsertSchema(petCareActivities).omit({
  id: true,
});

export const insertDailyCareStatusSchema = createInsertSchema(dailyCareStatus).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertPet = z.infer<typeof insertPetSchema>;
export type InsertPetCareActivity = z.infer<typeof insertPetCareActivitySchema>;
export type InsertDailyCareStatus = z.infer<typeof insertDailyCareStatusSchema>;

// Admin logs table for tracking all administrative actions
export const adminLogs = pgTable("admin_logs", {
  id: serial("id").primaryKey(),
  adminUserId: varchar("admin_user_id").notNull().references(() => users.id),
  targetUserId: varchar("target_user_id").references(() => users.id), // User affected by the action
  targetType: varchar("target_type").notNull(), // 'user', 'pet', 'toy', 'season', 'banner', 'reward', etc.
  targetId: varchar("target_id"), // ID of the affected entity
  action: varchar("action").notNull(), // 'create', 'update', 'delete', 'approve', 'reject'
  entityType: varchar("entity_type").notNull(), // 'credits', 'loyalty_points', 'tokens', 'profile', 'payment_verification', etc.
  oldValues: jsonb("old_values"), // Previous values before change
  newValues: jsonb("new_values"), // New values after change
  description: text("description").notNull(), // Human-readable description
  ipAddress: varchar("ip_address"), // Admin's IP address
  userAgent: text("user_agent"), // Admin's browser/client info
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Admin logs relations
export const adminLogsRelations = relations(adminLogs, ({ one }) => ({
  admin: one(users, {
    fields: [adminLogs.adminUserId],
    references: [users.id],
    relationName: "adminLogsAdmin",
  }),
  targetUser: one(users, {
    fields: [adminLogs.targetUserId],
    references: [users.id],
    relationName: "adminLogsTargetUser",
  }),
}));

// Admin logs insert schema
export const insertAdminLogSchema = createInsertSchema(adminLogs).omit({
  id: true,
  createdAt: true,
});

export type AdminLog = typeof adminLogs.$inferSelect;
export type InsertAdminLog = z.infer<typeof insertAdminLogSchema>;

// Game scores table
export const gameScores = pgTable("game_scores", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id),
  petId: integer("pet_id").references(() => pets.id),
  score: integer("score").notNull(),
  tokensEarned: integer("tokens_earned").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export type GameScore = typeof gameScores.$inferSelect;
export const insertGameScoreSchema = createInsertSchema(gameScores).omit({
  id: true,
  createdAt: true,
});
export type InsertGameScore = z.infer<typeof insertGameScoreSchema>;

// Token claims table for physical token redemptions
export const tokenClaims = pgTable("token_claims", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  tokensRequested: integer("tokens_requested").notNull(),
  status: varchar("status").default("pending").notNull(), // 'pending', 'approved', 'rejected', 'shipped'
  adminNotes: text("admin_notes"),
  shippingAddress: text("shipping_address"),
  trackingNumber: varchar("tracking_number"),
  requestedAt: timestamp("requested_at").defaultNow(),
  processedAt: timestamp("processed_at"),
  processedBy: varchar("processed_by"), // Admin user ID
});

export type TokenClaim = typeof tokenClaims.$inferSelect;
export const insertTokenClaimSchema = createInsertSchema(tokenClaims).omit({
  id: true,
  requestedAt: true,
});
export type InsertTokenClaim = z.infer<typeof insertTokenClaimSchema>;

// Payment methods and top-up tables
export const paymentMethods = pgTable("payment_methods", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  type: varchar("type").notNull(), // 'bank_transfer', 'cash_deposit', 'paypal', 'stripe'
  details: jsonb("details").notNull(), // Store bank details, paypal email, etc.
  isDefault: boolean("is_default").default(false),
  isActive: boolean("is_active").default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const topUpRequests = pgTable("topup_requests", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  amount: decimal("amount", { precision: 16, scale: 2 }).notNull(),
  paymentMethod: varchar("payment_method").notNull(), // 'bank_transfer', 'cash_deposit', 'paypal'
  paymentProof: text("payment_proof"), // File path or URL to payment proof
  bankTransferDetails: jsonb("bank_transfer_details"), // Bank name, account number, reference number
  status: varchar("status").default("pending").notNull(), // pending, approved, rejected
  adminId: varchar("admin_id").references(() => users.id),
  adminNotes: text("admin_notes"),
  processedAt: timestamp("processed_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const paymentTransactions = pgTable("payment_transactions", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  currency: varchar("currency").default("USD").notNull(),
  paymentMethod: varchar("payment_method").notNull(), // 'paypal', 'stripe', 'bank_transfer', 'cash'
  transactionId: varchar("transaction_id"), // PayPal/Stripe transaction ID
  status: varchar("status").default("pending").notNull(), // pending, completed, failed, cancelled
  description: text("description").notNull(),
  metadata: jsonb("metadata"), // Additional payment details
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Investor app tables - separate from the member wallet/pet economy.
export const investorWallets = pgTable("investor_wallets", {
  userId: varchar("user_id").primaryKey().notNull().references(() => users.id),
  cashBalance: decimal("cash_balance", { precision: 14, scale: 2 }).default("0.00").notNull(),
  spendingBalance: decimal("spending_balance", { precision: 14, scale: 2 }).default("0.00").notNull(),
  connectedWallet: varchar("connected_wallet"),
  qrCode: varchar("qr_code").unique(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const investorSettings = pgTable("investor_settings", {
  key: varchar("key").primaryKey().notNull(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const investorPackages = pgTable("investor_packages", {
  id: serial("id").primaryKey(),
  name: varchar("name").notNull(),
  amountUsdt: decimal("amount_usdt", { precision: 14, scale: 2 }).notNull(),
  description: text("description"),
  isActive: boolean("is_active").default(true).notNull(),
  displayOrder: integer("display_order").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const investorProjects = pgTable("investor_projects", {
  code: varchar("code").primaryKey().notNull(),
  name: varchar("name").notNull(),
  description: text("description").notNull(),
  imageKey: varchar("image_key").notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  displayOrder: integer("display_order").default(0).notNull(),
});

export const investorTopups = pgTable("investor_topups", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  walletAddress: varchar("wallet_address").notNull(),
  txHash: varchar("tx_hash").unique().notNull(),
  amountUsdt: decimal("amount_usdt", { precision: 14, scale: 2 }).notNull(),
  status: varchar("status").default("confirmed").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  confirmedAt: timestamp("confirmed_at").defaultNow(),
});

export const investorPurchases = pgTable("investor_purchases", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  packageId: integer("package_id").notNull().references(() => investorPackages.id),
  amountUsdt: decimal("amount_usdt", { precision: 14, scale: 2 }).notNull(),
  units: integer("units").notNull(),
  status: varchar("status").default("completed").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const investorAllocations = pgTable("investor_allocations", {
  id: serial("id").primaryKey(),
  purchaseId: integer("purchase_id").notNull().references(() => investorPurchases.id),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectCode: varchar("project_code").notNull().references(() => investorProjects.code),
  units: integer("units").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const investorTokenBalances = pgTable("investor_token_balances", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectCode: varchar("project_code").notNull().references(() => investorProjects.code),
  activeTokens: decimal("active_tokens", { precision: 18, scale: 4 }).default("0.0000").notNull(),
  soldTokens: decimal("sold_tokens", { precision: 18, scale: 4 }).default("0.0000").notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const investorTokenLedger = pgTable("investor_token_ledger", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectCode: varchar("project_code").notNull().references(() => investorProjects.code),
  tokens: decimal("tokens", { precision: 18, scale: 4 }).notNull(),
  type: varchar("type").notNull(),
  description: text("description").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const investorDailyTokenClaims = pgTable("investor_daily_token_claims", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  claimDate: varchar("claim_date").notNull(),
  tokensAwarded: decimal("tokens_awarded", { precision: 18, scale: 4 }).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const investorPoolEvents = pgTable("investor_pool_events", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id),
  purchaseId: integer("purchase_id").references(() => investorPurchases.id),
  amountUsdt: decimal("amount_usdt", { precision: 14, scale: 2 }).notNull(),
  type: varchar("type").notNull(),
  description: text("description").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const investorReferralRewards = pgTable("investor_referral_rewards", {
  id: serial("id").primaryKey(),
  purchaseId: integer("purchase_id").notNull().references(() => investorPurchases.id),
  beneficiaryUserId: varchar("beneficiary_user_id").notNull().references(() => users.id),
  sourceUserId: varchar("source_user_id").notNull().references(() => users.id),
  level: integer("level").notNull(),
  walletType: varchar("wallet_type").notNull(),
  amountUsdt: decimal("amount_usdt", { precision: 14, scale: 2 }).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const investorWithdrawals = pgTable("investor_withdrawals", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  amountUsdt: decimal("amount_usdt", { precision: 14, scale: 2 }).notNull(),
  walletAddress: varchar("wallet_address").notNull(),
  status: varchar("status").default("pending").notNull(),
  adminNotes: text("admin_notes"),
  requestedAt: timestamp("requested_at").defaultNow(),
  processedAt: timestamp("processed_at"),
  processedBy: varchar("processed_by").references(() => users.id),
});

export const investorQrPayments = pgTable("investor_qr_payments", {
  id: serial("id").primaryKey(),
  investorUserId: varchar("investor_user_id").notNull().references(() => users.id),
  merchantUserId: varchar("merchant_user_id").references(() => users.id),
  amountUsdt: decimal("amount_usdt", { precision: 14, scale: 2 }).notNull(),
  description: text("description").notNull(),
  status: varchar("status").default("completed").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export type PaymentMethod = typeof paymentMethods.$inferSelect;
export const insertPaymentMethodSchema = createInsertSchema(paymentMethods).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertPaymentMethod = z.infer<typeof insertPaymentMethodSchema>;

export type TopUpRequest = typeof topUpRequests.$inferSelect;
export const insertTopUpRequestSchema = createInsertSchema(topUpRequests).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertTopUpRequest = z.infer<typeof insertTopUpRequestSchema>;

export type PaymentTransaction = typeof paymentTransactions.$inferSelect;
export const insertPaymentTransactionSchema = createInsertSchema(paymentTransactions).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertPaymentTransaction = z.infer<typeof insertPaymentTransactionSchema>;

export type InvestorWallet = typeof investorWallets.$inferSelect;
export type InvestorPackage = typeof investorPackages.$inferSelect;
export type InvestorProject = typeof investorProjects.$inferSelect;
export type InvestorTopup = typeof investorTopups.$inferSelect;
export type InvestorPurchase = typeof investorPurchases.$inferSelect;
export type InvestorAllocation = typeof investorAllocations.$inferSelect;
export type InvestorTokenBalance = typeof investorTokenBalances.$inferSelect;
export type InvestorPoolEvent = typeof investorPoolEvents.$inferSelect;
export type InvestorReferralReward = typeof investorReferralRewards.$inferSelect;
export type InvestorWithdrawal = typeof investorWithdrawals.$inferSelect;
export type InvestorQrPayment = typeof investorQrPayments.$inferSelect;

// Token history table - track all token transactions
export const tokenHistory = pgTable("token_history", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  tokens: integer("tokens").notNull(),
  type: varchar("type").notNull(), // 'earned' | 'spent'
  description: text("description").notNull(),
  relatedId: integer("related_id"), // Reference to pet, purchase, etc.
  createdAt: timestamp("created_at").defaultNow(),
});

export type TokenHistory = typeof tokenHistory.$inferSelect;
export const insertTokenHistorySchema = createInsertSchema(tokenHistory).omit({
  id: true,
  createdAt: true,
});
export type InsertTokenHistory = z.infer<typeof insertTokenHistorySchema>;

// Pet evolution image types (merged with existing pet types above)
export type PetEvolutionImage = typeof petEvolutionImages.$inferSelect;
export const insertPetEvolutionImageSchema = createInsertSchema(petEvolutionImages).omit({
  id: true,
  createdAt: true,
});
export type InsertPetEvolutionImage = z.infer<typeof insertPetEvolutionImageSchema>;

// Toy template types and schemas
export type ToyTemplate = typeof toyTemplates.$inferSelect;
export const insertToyTemplateSchema = createInsertSchema(toyTemplates).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertToyTemplate = z.infer<typeof insertToyTemplateSchema>;

// KOS (Kings Of Singers) Star System Tables

// User stars balance table - tracks total stars owned by each user
export const userStars = pgTable("user_stars", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  totalStars: integer("total_stars").default(0).notNull(),
  tournamentStars: integer("tournament_stars").default(0).notNull(), // Stars earned in tournaments (pending)
  individualStars: integer("individual_stars").default(0).notNull(), // Stars earned in individual mode (claimable)
  totalIndividualStarsReceived: integer("total_individual_stars_received").default(0).notNull(), // Cumulative individual stars received (for ranking)
  totalEarnings: decimal("total_earnings", { precision: 10, scale: 2 }).default("0.00").notNull(), // Total RP earned from stars
  influencerRank: varchar("influencer_rank").default("Newbie Spark").notNull(),
  influencerTier: integer("influencer_tier").default(1).notNull(),
  influencerPoints: integer("influencer_points").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Star purchases table - tracks when users buy stars
export const starPurchases = pgTable("star_purchases", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  starsAmount: integer("stars_amount").notNull(),
  rpCost: decimal("rp_cost", { precision: 10, scale: 2 }).notNull(), // 1000 RP per star
  paymentMethod: varchar("payment_method").notNull(), // 'rp_balance'
  status: varchar("status").default("completed").notNull(),
  transactionId: varchar("transaction_id"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Star transactions table - tracks all star movements (send/receive)
export const starTransactions = pgTable("star_transactions", {
  id: serial("id").primaryKey(),
  fromUserId: varchar("from_user_id").notNull().references(() => users.id),
  toUserId: varchar("to_user_id").notNull().references(() => users.id),
  starsAmount: integer("stars_amount").notNull(),
  type: varchar("type").notNull(), // 'tournament_vote' | 'individual_vote'
  tournamentId: integer("tournament_id"), // Reference to active tournament
  adminFee: decimal("admin_fee", { precision: 10, scale: 2 }).default("0.00").notNull(), // 30% platform fee
  userEarning: decimal("user_earning", { precision: 10, scale: 2 }).default("0.00").notNull(), // 70% to user
  status: varchar("status").default("completed").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

// Tournaments table - manages weekly tournaments
export const tournaments = pgTable("tournaments", {
  id: serial("id").primaryKey(),
  name: varchar("name").notNull(),
  type: varchar("type").default("weekly").notNull(), // 'weekly' | 'monthly' | 'special'
  status: varchar("status").default("active").notNull(), // 'active' | 'ended' | 'distributing'
  startDate: timestamp("start_date").defaultNow().notNull(),
  endDate: timestamp("end_date").notNull(),
  totalStarPool: integer("total_star_pool").default(0).notNull(),
  isDistributed: boolean("is_distributed").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Tournament participants table - tracks user rankings in tournaments
export const tournamentParticipants = pgTable("tournament_participants", {
  id: serial("id").primaryKey(),
  tournamentId: integer("tournament_id").notNull().references(() => tournaments.id),
  userId: varchar("user_id").notNull().references(() => users.id),
  starsReceived: integer("stars_received").default(0).notNull(),
  rank: integer("rank").default(0).notNull(),
  rewardPercentage: decimal("reward_percentage", { precision: 5, scale: 2 }).default("0.00").notNull(),
  rewardAmount: integer("reward_amount").default(0).notNull(),
  isRewarded: boolean("is_rewarded").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// User likes table - tracks free likes between users
export const userLikes = pgTable("user_likes", {
  id: serial("id").primaryKey(),
  fromUserId: varchar("from_user_id").notNull().references(() => users.id),
  toUserId: varchar("to_user_id").notNull().references(() => users.id),
  isLiked: boolean("is_liked").default(true).notNull(), // true = liked, false = unliked
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Star contributors table - tracks top contributors to each user
export const starContributors = pgTable("star_contributors", {
  id: serial("id").primaryKey(),
  recipientUserId: varchar("recipient_user_id").notNull().references(() => users.id),
  contributorUserId: varchar("contributor_user_id").notNull().references(() => users.id),
  individualStarsGiven: integer("individual_stars_given").default(0).notNull(),
  tournamentStarsGiven: integer("tournament_stars_given").default(0).notNull(),
  totalStarsGiven: integer("total_stars_given").default(0).notNull(), // Keep for backward compatibility
  lastContributionDate: timestamp("last_contribution_date").defaultNow(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Influencer ranks configuration table
export const influencerRanks = pgTable("influencer_ranks", {
  id: serial("id").primaryKey(),
  rankName: varchar("rank_name").notNull(),
  tier: integer("tier").notNull(),
  minPoints: integer("min_points").notNull(),
  maxPoints: integer("max_points").notNull(),
  minEarnings: decimal("min_earnings", { precision: 12, scale: 2 }).notNull(),
  maxEarnings: decimal("max_earnings", { precision: 12, scale: 2 }).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

// KOS Relations
export const userStarsRelations = relations(userStars, ({ one }) => ({
  user: one(users, {
    fields: [userStars.userId],
    references: [users.id],
  }),
}));

export const starPurchasesRelations = relations(starPurchases, ({ one }) => ({
  user: one(users, {
    fields: [starPurchases.userId],
    references: [users.id],
  }),
}));

export const starTransactionsRelations = relations(starTransactions, ({ one }) => ({
  fromUser: one(users, {
    fields: [starTransactions.fromUserId],
    references: [users.id],
    relationName: "starTransactionsFromUser",
  }),
  toUser: one(users, {
    fields: [starTransactions.toUserId],
    references: [users.id],
    relationName: "starTransactionsToUser",
  }),
  tournament: one(tournaments, {
    fields: [starTransactions.tournamentId],
    references: [tournaments.id],
  }),
}));

export const tournamentsRelations = relations(tournaments, ({ many }) => ({
  participants: many(tournamentParticipants),
  starTransactions: many(starTransactions),
}));

export const tournamentParticipantsRelations = relations(tournamentParticipants, ({ one }) => ({
  tournament: one(tournaments, {
    fields: [tournamentParticipants.tournamentId],
    references: [tournaments.id],
  }),
  user: one(users, {
    fields: [tournamentParticipants.userId],
    references: [users.id],
  }),
}));

export const userLikesRelations = relations(userLikes, ({ one }) => ({
  fromUser: one(users, {
    fields: [userLikes.fromUserId],
    references: [users.id],
    relationName: "userLikesFromUser",
  }),
  toUser: one(users, {
    fields: [userLikes.toUserId],
    references: [users.id],
    relationName: "userLikesToUser",
  }),
}));

export const starContributorsRelations = relations(starContributors, ({ one }) => ({
  recipient: one(users, {
    fields: [starContributors.recipientUserId],
    references: [users.id],
    relationName: "starContributorsRecipient",
  }),
  contributor: one(users, {
    fields: [starContributors.contributorUserId],
    references: [users.id],
    relationName: "starContributorsContributor",
  }),
}));

// KOS Types and Schemas
export type UserStars = typeof userStars.$inferSelect;
export type StarPurchase = typeof starPurchases.$inferSelect;
export type StarTransaction = typeof starTransactions.$inferSelect;
export type Tournament = typeof tournaments.$inferSelect;
export type TournamentParticipant = typeof tournamentParticipants.$inferSelect;
export type UserLike = typeof userLikes.$inferSelect;
export type StarContributor = typeof starContributors.$inferSelect;
export type InfluencerRank = typeof influencerRanks.$inferSelect;

export const insertUserStarsSchema = createInsertSchema(userStars).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertStarPurchaseSchema = createInsertSchema(starPurchases).omit({
  id: true,
  createdAt: true,
});

export const insertStarTransactionSchema = createInsertSchema(starTransactions).omit({
  id: true,
  createdAt: true,
});

export const insertTournamentSchema = createInsertSchema(tournaments).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertTournamentParticipantSchema = createInsertSchema(tournamentParticipants).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertUserLikeSchema = createInsertSchema(userLikes).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertStarContributorSchema = createInsertSchema(starContributors).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertInfluencerRankSchema = createInsertSchema(influencerRanks).omit({
  id: true,
  createdAt: true,
});

export type InsertUserStars = z.infer<typeof insertUserStarsSchema>;
export type InsertStarPurchase = z.infer<typeof insertStarPurchaseSchema>;
export type InsertStarTransaction = z.infer<typeof insertStarTransactionSchema>;
export type InsertTournament = z.infer<typeof insertTournamentSchema>;
export type InsertTournamentParticipant = z.infer<typeof insertTournamentParticipantSchema>;
export type InsertUserLike = z.infer<typeof insertUserLikeSchema>;
export type InsertStarContributor = z.infer<typeof insertStarContributorSchema>;
export type InsertInfluencerRank = z.infer<typeof insertInfluencerRankSchema>;

// ── SEO Pages ──────────────────────────────────────────────
export const seoPages = pgTable("seo_pages", {
  id: serial("id").primaryKey(),
  path: varchar("path", { length: 255 }).notNull().unique(), // e.g. "/" or "/marketplace"
  title: text("title").notNull(),
  description: text("description").notNull(),
  keywords: text("keywords"),
  ogTitle: text("og_title"),
  ogDescription: text("og_description"),
  ogImage: text("og_image"),
  updatedAt: timestamp("updated_at").defaultNow(),
  updatedBy: varchar("updated_by", { length: 100 }), // "telegram-bot" or admin email
});

export const insertSeoPageSchema = createInsertSchema(seoPages).omit({ id: true, updatedAt: true });
export type SeoPage = typeof seoPages.$inferSelect;
export type InsertSeoPage = z.infer<typeof insertSeoPageSchema>;

// ── POS System ────────────────────────────────────────────
export const posOrders = pgTable("pos_orders", {
  id: serial("id").primaryKey(),
  orderNumber: varchar("order_number").notNull().unique(), // e.g. RWG-20260001
  staffId: varchar("staff_id").notNull(), // Staff who created the order
  customerId: varchar("customer_id"), // Optional: linked RWG member
  customerName: varchar("customer_name"), // Walk-in name if no account
  serviceType: varchar("service_type").notNull(), // 'restaurant' | 'ktv' | 'dj' | 'beauty' | 'gamehouse'
  tableOrRoom: varchar("table_or_room"), // Table number / room name
  subtotal: decimal("subtotal", { precision: 10, scale: 2 }).notNull(),
  discount: decimal("discount", { precision: 10, scale: 2 }).default("0.00"),
  total: decimal("total", { precision: 10, scale: 2 }).notNull(),
  paymentMethod: varchar("payment_method"), // 'rwg_credits' | 'cash' | 'card' | 'qr_pending'
  paymentStatus: varchar("payment_status").default("pending").notNull(), // 'pending' | 'paid' | 'cancelled'
  status: varchar("status").default("open").notNull(), // 'open' | 'completed' | 'cancelled'
  pointsAwarded: integer("points_awarded").default(0),
  notes: text("notes"),
  paidAt: timestamp("paid_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const posOrderItems = pgTable("pos_order_items", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull(),
  itemName: varchar("item_name").notNull(),
  itemCategory: varchar("item_category").notNull(), // 'food' | 'drink' | 'service' | 'room' | 'package'
  quantity: integer("quantity").default(1).notNull(),
  unitPrice: decimal("unit_price", { precision: 10, scale: 2 }).notNull(),
  totalPrice: decimal("total_price", { precision: 10, scale: 2 }).notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertPosOrderSchema = createInsertSchema(posOrders).omit({ id: true, createdAt: true, updatedAt: true });
export const insertPosOrderItemSchema = createInsertSchema(posOrderItems).omit({ id: true, createdAt: true });
export type PosOrder = typeof posOrders.$inferSelect;
export type PosOrderItem = typeof posOrderItems.$inferSelect;
export type InsertPosOrder = z.infer<typeof insertPosOrderSchema>;
export type InsertPosOrderItem = z.infer<typeof insertPosOrderItemSchema>;

// ── Friends & Chat ────────────────────────────────────────
export const friendships = pgTable("friendships", {
  id: serial("id").primaryKey(),
  requesterId: varchar("requester_id").notNull(),
  addresseeId: varchar("addressee_id").notNull(),
  status: varchar("status").default("pending").notNull(), // 'pending' | 'accepted' | 'blocked'
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const chatMessages = pgTable("chat_messages", {
  id: serial("id").primaryKey(),
  senderId: varchar("sender_id").notNull(),
  receiverId: varchar("receiver_id").notNull(),
  content: text("content").notNull(),
  isRead: boolean("is_read").default(false),
  imageData: text("image_data"),                  // a photo, as a data URL (shrunk on the phone first)
  hiddenFor: jsonb("hidden_for").$type<string[]>().notNull().default([]), // user ids who deleted it for themselves
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertFriendshipSchema = createInsertSchema(friendships).omit({ id: true, createdAt: true, updatedAt: true });
export const insertChatMessageSchema = createInsertSchema(chatMessages).omit({ id: true, createdAt: true });
export type Friendship = typeof friendships.$inferSelect;
export type ChatMessage = typeof chatMessages.$inferSelect;
export type InsertFriendship = z.infer<typeof insertFriendshipSchema>;
export type InsertChatMessage = z.infer<typeof insertChatMessageSchema>;

// ── CS Support ────────────────────────────────────────────
export const supportTickets = pgTable("support_tickets", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  subject: varchar("subject").notNull(),
  category: varchar("category").notNull(), // 'general' | 'payment' | 'membership' | 'booking' | 'toy' | 'technical'
  status: varchar("status").default("open").notNull(), // 'open' | 'ai_replied' | 'escalated' | 'resolved' | 'closed'
  priority: varchar("priority").default("normal").notNull(), // 'low' | 'normal' | 'high' | 'urgent'
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  resolvedAt: timestamp("resolved_at"),
});

export const supportMessages = pgTable("support_messages", {
  id: serial("id").primaryKey(),
  ticketId: integer("ticket_id").notNull(),
  senderType: varchar("sender_type").notNull(), // 'user' | 'ai' | 'staff'
  senderId: varchar("sender_id"), // null for AI
  content: text("content").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertSupportTicketSchema = createInsertSchema(supportTickets).omit({ id: true, createdAt: true, updatedAt: true, resolvedAt: true });
export const insertSupportMessageSchema = createInsertSchema(supportMessages).omit({ id: true, createdAt: true });
export type SupportTicket = typeof supportTickets.$inferSelect;
export type SupportMessage = typeof supportMessages.$inferSelect;
export type InsertSupportTicket = z.infer<typeof insertSupportTicketSchema>;
export type InsertSupportMessage = z.infer<typeof insertSupportMessageSchema>;

// Error watcher (Admin › Errors): failed song requests, bookings, POS, orders, check-ins and WhatsApp.
export const appErrors = pgTable("app_errors", {
  id: serial("id").primaryKey(),
  area: varchar("area").notNull(),
  source: varchar("source").notNull().default("app"),
  method: varchar("method"),
  path: text("path"),
  status: integer("status").notNull().default(0),
  message: text("message").notNull().default(""),
  userId: varchar("user_id"),
  detail: text("detail"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Employment contract of a staff member (Admin › Payroll › Contract, app › Profile › My employment). The ID photo and the signature are
// kept here as data URLs (never in the public uploads folder) and are only read by the person themself and the admin.
export const staffContracts = pgTable("staff_contracts", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  userId: varchar("user_id").notNull(),
  status: varchar("status").notNull().default("awaiting_staff"), // awaiting_staff → awaiting_approval → approved
  lang: varchar("lang").notNull().default("en"),
  legalName: varchar("legal_name"),   // the real name the admin wrote into the letter
  address: text("address"),            // the person's address, written into the letter
  payBasis: varchar("pay_basis").notNull().default(""), // '' = by the job (Sales / PR are target-based), 'basic' | 'target'
  probationMonths: integer("probation_months").notNull().default(0), // 0 = confirmed full-time staff; more = months of probation from the start date
  kind: varchar("kind").notNull().default("contract"), // contract | appointment (letter of appointment, with the country's wording)
  jobTitle: varchar("job_title"),
  startDate: varchar("start_date"),
  extraTerms: text("extra_terms"),
  jobScope: text("job_scope"),           // what the admin typed as the duties; the contract carries the tidied list
  terms: text("terms"),                 // the letter as it was when it was sent (JSON of ContractText), so later pay changes don't rewrite it
  idImage: text("id_image"),
  idNumber: varchar("id_number"),
  idUploadedAt: timestamp("id_uploaded_at"),
  signature: text("signature"),
  signedName: varchar("signed_name"),
  signedAt: timestamp("signed_at"),
  approvedBy: varchar("approved_by"),
  approvedAt: timestamp("approved_at"),
  returnNote: text("return_note"),
  emailedAt: timestamp("emailed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
