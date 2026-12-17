/**
 * Data model. Everything the user records lives in one `AppData` document that
 * is stored on the device and (optionally) mirrored to the user's own Google
 * Drive app-data folder. Every entity carries `updatedAt` and a `deleted`
 * tombstone so two phones can be merged record-by-record without losing edits.
 */

export type ID = string;
/** ISO calendar date, `YYYY-MM-DD` (local time, no timezone). */
export type ISODate = string;
/** ISO 4217 code (or a crypto ticker), upper-case, e.g. `PKR`, `USD`, `BTC`. */
export type CurrencyCode = string;

export interface Entity {
  id: ID;
  createdAt: number;
  updatedAt: number;
  deleted?: boolean;
}

export type AccountType = 'cash' | 'bank' | 'card' | 'wallet' | 'savings' | 'other';

export interface Account extends Entity {
  name: string;
  type: AccountType;
  currency: CurrencyCode;
  openingBalance: number;
  color: string;
  archived?: boolean;
  /** Credit cards only: the spending limit, and the days of the month the statement closes and payment is due. */
  creditLimit?: number;
  statementDay?: number;
  dueDay?: number;
}

export type CategoryKind = 'expense' | 'income';
/** Bucket used by the 50/30/20 rule. */
export type BudgetGroup = 'need' | 'want' | 'savings';

export type Unit = 'g' | 'kg' | 'ml' | 'l' | 'pcs' | 'dozen' | 'pack';

/**
 * A category or a sub-category. Sub-categories (e.g. "Milk" under "Food")
 * have `parentId` set and inherit kind/group/colour from their parent in
 * reports.
 */
export interface Category extends Entity {
  name: string;
  kind: CategoryKind;
  icon: string;
  color: string;
  group: BudgetGroup;
  parentId?: ID;
  /** Suggested unit when the user records a quantity (e.g. kg for chicken). */
  defaultUnit?: Unit;
  sort?: number;
}

export type TransactionKind = 'expense' | 'income' | 'transfer';

export interface Transaction extends Entity {
  kind: TransactionKind;
  amount: number;
  currency: CurrencyCode;
  date: ISODate;
  accountId?: ID;
  /** Destination account for transfers. */
  toAccountId?: ID;
  /** Amount that arrives in the destination account (for cross-currency transfers). */
  toAmount?: number;
  /** Category or sub-category id. */
  categoryId?: ID;
  note?: string;
  quantity?: number;
  unit?: Unit;
  /** Set when this transaction was created from a recurring rule. */
  recurringId?: ID;
}

export type Frequency = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface Recurring extends Entity {
  kind: 'expense' | 'income';
  name: string;
  amount: number;
  currency: CurrencyCode;
  accountId?: ID;
  categoryId?: ID;
  frequency: Frequency;
  startDate: ISODate;
  /** Next date for which a transaction has not yet been created. */
  nextDate: ISODate;
  endDate?: ISODate;
  paused?: boolean;
  /** Shown in the Subscriptions section (a recurring expense charged to an account or card). */
  subscription?: boolean;
  note?: string;
}

export interface Budget extends Entity {
  /** Top-level category id. */
  categoryId: ID;
  /** Monthly limit, in the app's base currency. */
  amount: number;
}

export type GoalPriority = 'must' | 'want' | 'dream';

/**
 * A goal with an amount needed in a given year (travel, a party, Umrah, a
 * laptop…). Everything above the cost of simply surviving is a "plus", and
 * goals are what the plus is for.
 */
export interface Goal extends Entity {
  name: string;
  /** Money needed for this goal in `year`. */
  target: number;
  saved: number;
  /** What you plan to put toward it each month (goal currency). Drives the projection. */
  monthly?: number;
  currency: CurrencyCode;
  deadline?: ISODate;
  color: string;
  /** Calendar year the money is needed in. Defaults to the deadline's year, else the current year. */
  year?: number;
  icon?: string;
  priority?: GoalPriority;
}

/* ------------------------------------------------------------------ */
/* Salary split ("buckets") and the year budget grid                   */
/* ------------------------------------------------------------------ */

export type BucketKind = 'spend' | 'save';

/** Where a bucket's monthly amount comes from. */
export type BucketSource =
  | 'percent' // a share of the salary
  | 'amount' // a fixed amount every month
  | 'grid' // the month's total in the year expense grid (e.g. all living costs)
  | 'goal'; // the monthly contribution set on a goal

/**
 * One slice of income, e.g. "Emergency fund 10%". What counts toward it is
 * defined by 50/30/20-style groups, specific categories, and/or accounts that
 * money is transferred into.
 */
export interface Bucket {
  id: ID;
  name: string;
  /** Share of income, 0–100. Used when `source` is 'percent' (the default). */
  percent: number;
  source?: BucketSource;
  /** Fixed monthly amount (source 'amount'), in `amountCurrency` — the base currency if that is not set. */
  amount?: number;
  amountCurrency?: CurrencyCode;
  /** Goal whose monthly contribution this bucket follows (source 'goal'). */
  goalId?: ID;
  icon: string;
  color: string;
  /** spend: stay under the amount. save: reach the amount. */
  kind: BucketKind;
  groups?: BudgetGroup[];
  categoryIds?: ID[];
  /** Transfers into these accounts count as money put into the bucket. */
  accountIds?: ID[];
}

export interface AllocationPlan {
  updatedAt: number;
  presetId?: string;
  /** Split the fixed monthly salary, or whatever was actually received this month. */
  base: 'salary' | 'actual';
  /** Round each bucket to a multiple of this (0 = exact to the cent). */
  rounding: number;
  /** Let the largest bucket absorb rounding so the buckets add up to the income exactly. */
  absorb: boolean;
  buckets: Bucket[];
}

/** One planned expense row in the year budget grid: an amount for each month, Jan–Dec. */
export interface PlanLine extends Entity {
  year: number;
  name: string;
  categoryId?: ID;
  months: number[];
  sort?: number;
}

export type SurvivalMode = 'manual' | 'essentials' | 'all' | 'plan';

/* ------------------------------------------------------------------ */
/* Splitting                                                           */
/* ------------------------------------------------------------------ */

/** The device owner is always the person with this id. */
export const ME = 'me';

export interface Person extends Entity {
  name: string;
  phone?: string;
}

export interface Group extends Entity {
  name: string;
  memberIds: ID[];
  currency: CurrencyCode;
}

export type SplitMode = 'equal' | 'exact' | 'percent' | 'shares' | 'itemized';

export interface SplitItem {
  id: ID;
  name: string;
  price: number;
  quantity: number;
  /**
   * Who shares this item and in what proportion. `weight` is relative, so
   * `{a:1,b:1}` is 50/50 and `{a:70,b:30}` is 70/30.
   */
  sharedBy: { personId: ID; weight: number }[];
}

export type ChargeType = 'percent' | 'fixed';

export interface Charge {
  type: ChargeType;
  value: number;
}

export interface SplitCharges {
  discount?: Charge;
  tax?: Charge;
  /** Service charge, usually a % added by the restaurant. */
  service?: Charge;
  tip?: Charge;
  /** If true, service/tip % is computed on the amount after tax. */
  tipAfterTax?: boolean;
  /** Delivery or other flat fees. */
  fee?: number;
  /** Split flat fees equally rather than in proportion to what was ordered. */
  feeSplitEqually?: boolean;
  /**
   * The total printed on the bill. If set and it differs from the computed
   * total, the difference is spread in proportion to each person's share.
   */
  billTotal?: number;
}

export interface SplitExpense extends Entity {
  title: string;
  date: ISODate;
  currency: CurrencyCode;
  groupId?: ID;
  mode: SplitMode;
  /** People taking part in the split (always includes everyone with a share). */
  participantIds: ID[];
  /** For equal/exact/percent/shares modes: the pre-charge amount being split. */
  baseAmount?: number;
  /** For exact (amount), percent (%) and shares (weight) modes, keyed by person id. */
  values?: Record<ID, number>;
  items?: SplitItem[];
  charges?: SplitCharges;
  /** Who paid, and how much each paid. Must add up to the total. */
  payers: { personId: ID; amount: number }[];
  /** Category used for *my* share in personal spending reports. */
  categoryId?: ID;
  /** Account *I* paid from, if I was a payer. */
  accountId?: ID;
  note?: string;
}

export interface Settlement extends Entity {
  fromId: ID;
  toId: ID;
  amount: number;
  currency: CurrencyCode;
  date: ISODate;
  groupId?: ID;
  /** My account the money left from / arrived in, when I am involved. */
  accountId?: ID;
  note?: string;
}

/* ------------------------------------------------------------------ */
/* Settings + document                                                 */
/* ------------------------------------------------------------------ */

export type BudgetMethod = '50-30-20' | 'zero-based' | 'envelope' | 'pay-yourself-first';
export type ThemePref = 'system' | 'light' | 'dark';

export interface Settings {
  baseCurrency: CurrencyCode;
  budgetMethod: BudgetMethod;
  theme: ThemePref;
  /** Percentage of income to save first (pay-yourself-first). */
  savingsTargetPct: number;
  /** Default tax/service % pre-filled on new itemized bills. */
  defaultTaxPct: number;
  defaultServicePct: number;
  myName: string;
  onboarded: boolean;
  /** Monthly salary / expected income, in the base currency. */
  monthlyIncome?: number;
  /** How the "cost of surviving" is worked out. */
  survivalMode?: SurvivalMode;
  survivalManual?: number;
  /** Your own exchange rates: `{ USD: 285 }` means 1 USD = 285 of the base currency. */
  customRates?: Record<string, number>;
  updatedAt: number;
}

export interface AppData {
  schemaVersion: 1;
  /** Random id for this data set; the same on every device after a restore. */
  datasetId: string;
  settings: Settings;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  recurring: Recurring[];
  budgets: Budget[];
  goals: Goal[];
  people: Person[];
  groups: Group[];
  splits: SplitExpense[];
  settlements: Settlement[];
  planLines: PlanLine[];
  loans: Loan[];
  loanPayments: LoanPayment[];
  investments: Investment[];
  investmentLogs: InvestmentLog[];
  committees: Committee[];
  committeePayments: CommitteePayment[];
  allocation?: AllocationPlan;
}

/* ---- Money tracking ------------------------------------------------ */

/** Money you lent to someone, or money you borrowed. */
export interface Loan extends Entity {
  direction: 'lent' | 'borrowed';
  /** Who the other side is (free text, e.g. "Ali" or "HBL"). */
  who: string;
  /** Optional label, e.g. "Car loan". */
  name?: string;
  currency: CurrencyCode;
  principal: number;
  date: ISODate;
  dueDate?: ISODate;
  /** The account the money left from (lent) or arrived in (borrowed). Leave empty to track without touching a balance. */
  accountId?: ID;
  note?: string;
  closed?: boolean;
}

/** A repayment: money coming back to you (lent) or going out from you (borrowed). */
export interface LoanPayment extends Entity {
  loanId: ID;
  date: ISODate;
  amount: number;
  accountId?: ID;
  note?: string;
}

export type InvestmentKind = 'stocks' | 'fund' | 'crypto' | 'gold' | 'property' | 'savings' | 'other';

export interface Investment extends Entity {
  name: string;
  kind: InvestmentKind;
  currency: CurrencyCode;
  note?: string;
  archived?: boolean;
}

/**
 * One line in an investment's history. `buy` and `sell` move money (and an
 * account, when one is chosen); `value` records what the whole holding is
 * worth on that date.
 */
export interface InvestmentLog extends Entity {
  investmentId: ID;
  date: ISODate;
  kind: 'buy' | 'sell' | 'value';
  amount: number;
  accountId?: ID;
  note?: string;
}

/** A committee (BC / kameti): everyone pays in each month and one member takes the pot. */
export interface Committee extends Entity {
  name: string;
  currency: CurrencyCode;
  /** What you pay each month. */
  installment: number;
  /** Number of members, which is also the number of months. */
  members: number;
  /** First month, as YYYY-MM. */
  startMonth: string;
  /** Which month you receive the pot, counted from 1. */
  myTurn: number;
  /** Day of the month the installment is due (1-28). */
  dueDay: number;
  /** Defaults to installment x members. */
  payout?: number;
  accountId?: ID;
  note?: string;
  closed?: boolean;
}

export interface CommitteePayment extends Entity {
  committeeId: ID;
  kind: 'paid' | 'received';
  /** The committee month this belongs to (YYYY-MM). */
  month: string;
  date: ISODate;
  amount: number;
  accountId?: ID;
}

export type CollectionName = Exclude<keyof AppData, 'schemaVersion' | 'datasetId' | 'settings' | 'allocation'>;

export const COLLECTIONS: CollectionName[] = [
  'accounts',
  'categories',
  'transactions',
  'recurring',
  'budgets',
  'goals',
  'people',
  'groups',
  'splits',
  'settlements',
  'planLines',
  'loans',
  'loanPayments',
  'investments',
  'investmentLogs',
  'committees',
  'committeePayments',
];

export type CollectionItem<C extends CollectionName> = AppData[C][number];

/** Exchange rates: units of each currency per 1 USD. Lower-case keys. */
export interface RatesSnapshot {
  date: string;
  /** When it was downloaded (0 for the rates that ship inside the app). */
  fetchedAt: number;
  source?: 'bundled' | 'online';
  perUsd: Record<string, number>;
}
