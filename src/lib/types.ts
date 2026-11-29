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
}

export interface Budget extends Entity {
  /** Top-level category id. */
  categoryId: ID;
  /** Monthly limit, in the app's base currency. */
  amount: number;
}

export interface Goal extends Entity {
  name: string;
  target: number;
  saved: number;
  currency: CurrencyCode;
  deadline?: ISODate;
  color: string;
}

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
}

export type CollectionName = Exclude<keyof AppData, 'schemaVersion' | 'datasetId' | 'settings'>;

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
];

export type CollectionItem<C extends CollectionName> = AppData[C][number];

/** Exchange rates: units of each currency per 1 USD. Lower-case keys. */
export interface RatesSnapshot {
  date: string;
  fetchedAt: number;
  perUsd: Record<string, number>;
}
