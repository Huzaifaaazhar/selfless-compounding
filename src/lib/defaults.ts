/**
 * Starter data for a fresh install. Category ids are deterministic
 * (`cat:food`, `cat:food:milk`) so two phones that both start fresh and are
 * later synced end up with one copy of each default category, not two.
 */
import { TONE } from './palette';
import type { Account, AllocationPlan, AppData, BudgetGroup, Category, CategoryKind, CurrencyCode, Settings, Unit } from './types';

type SubSpec = string | [name: string, unit?: Unit];

interface CatSpec {
  key: string;
  name: string;
  icon: string;
  color: string;
  group: BudgetGroup;
  kind?: CategoryKind;
  subs: SubSpec[];
}

/** Icons are MaterialCommunityIcons names. */
export const DEFAULT_CATEGORY_SPECS: CatSpec[] = [
  {
    key: 'food',
    name: 'Food',
    icon: 'food-apple',
    color: TONE.coral,
    group: 'need',
    subs: [
      ['Bananas', 'dozen'],
      ['Milk', 'l'],
      ['Milk shake', 'pcs'],
      ['Protein shake', 'pcs'],
      ['Dates', 'kg'],
      ['Peanut butter', 'g'],
      ['Chicken', 'kg'],
      ['Beef', 'kg'],
      ['Mutton', 'kg'],
      ['Fish', 'kg'],
      ['Eggs', 'dozen'],
      ['Oats', 'kg'],
      ['Roti', 'pcs'],
      ['Chapati', 'pcs'],
      ['Paratha', 'pcs'],
      ['Naan', 'pcs'],
      ['Bread', 'pcs'],
      ['Rice', 'kg'],
      ['Flour (Atta)', 'kg'],
      ['Lentils (Daal)', 'kg'],
      ['Vegetables', 'kg'],
      ['Fruits', 'kg'],
      ['Yogurt (Dahi)', 'kg'],
      ['Cheese', 'g'],
      ['Butter', 'g'],
      ['Honey', 'g'],
      ['Nuts & dry fruits', 'g'],
      ['Cooking oil', 'l'],
      ['Sugar', 'kg'],
      ['Tea', 'g'],
      ['Coffee', 'g'],
      ['Water', 'l'],
      ['Juice', 'l'],
      ['Soft drinks', 'l'],
      ['Snacks', 'pack'],
      ['Spices', 'g'],
      ['Breakfast'],
      ['Lunch'],
      ['Dinner'],
      ['Restaurant'],
      ['Fast food'],
      ['Food delivery'],
      ['Groceries (other)'],
    ],
  },
  {
    key: 'travel',
    name: 'Travel',
    icon: 'car',
    color: TONE.steel,
    group: 'need',
    subs: ['Bykea', 'inDrive', 'Uber', 'Careem', 'Yango', 'Rickshaw', 'Bus', 'Metro', 'Train', 'Car', 'Airplane', ['Fuel', 'l'], 'Parking', 'Tolls', 'Hotel'],
  },
  {
    key: 'fitness',
    name: 'Fitness',
    icon: 'dumbbell',
    color: TONE.brick,
    group: 'want',
    subs: ['Gym fees', 'Gym accessories', ['Supplements', 'g'], 'Sports gear', 'Classes & coaching', 'Sports bookings'],
  },
  {
    key: 'internet',
    name: 'Internet',
    icon: 'wifi',
    color: TONE.teal,
    group: 'need',
    subs: ['Internet fees', 'Mobile data package', 'Mobile balance'],
  },
  {
    key: 'apps',
    name: 'Apps',
    icon: 'apps',
    color: TONE.plum,
    group: 'want',
    subs: [
      'Netflix',
      'Amazon Prime',
      'Spotify',
      'F1 TV',
      'YouTube Premium',
      'Disney+',
      'Apple Music',
      'iCloud',
      'Google One',
      'ChatGPT',
      'Claude',
      'Canva',
      'Xbox Game Pass',
      'PlayStation Plus',
      'Other subscriptions',
    ],
  },
  {
    key: 'bills',
    name: 'Bills & Utilities',
    icon: 'flash',
    color: TONE.gold,
    group: 'need',
    subs: ['Electricity', 'Gas', 'Water bill', 'Phone bill', 'TV / Cable'],
  },
  {
    key: 'home',
    name: 'Home',
    icon: 'home',
    color: TONE.sand,
    group: 'need',
    subs: ['Rent', 'Maintenance', 'Repairs', 'Furniture', 'Appliances', 'Cleaning supplies', 'Household help'],
  },
  {
    key: 'vehicle',
    name: 'Vehicle',
    icon: 'motorbike',
    color: TONE.slate,
    group: 'need',
    subs: ['Service & repairs', 'Tyres', 'Insurance', 'Token tax / registration', 'Car wash'],
  },
  {
    key: 'health',
    name: 'Health',
    icon: 'medical-bag',
    color: TONE.rose,
    group: 'need',
    subs: ['Doctor', 'Medicine', 'Lab tests', 'Dental', 'Eye care', 'Health insurance'],
  },
  {
    key: 'shopping',
    name: 'Shopping',
    icon: 'shopping',
    color: TONE.orchid,
    group: 'want',
    subs: ['Clothes', 'Shoes', 'Electronics', 'Accessories', 'Gadgets', 'Online orders'],
  },
  {
    key: 'personal',
    name: 'Personal Care',
    icon: 'face-man-shimmer',
    color: TONE.clay,
    group: 'want',
    subs: ['Haircut', 'Toiletries', 'Skincare', 'Laundry', 'Perfume'],
  },
  {
    key: 'education',
    name: 'Education',
    icon: 'school',
    color: TONE.sage,
    group: 'need',
    subs: ['Tuition / fees', 'Books', 'Online courses', 'Stationery', 'Exams'],
  },
  {
    key: 'entertainment',
    name: 'Entertainment',
    icon: 'movie-open',
    color: TONE.mauve,
    group: 'want',
    subs: ['Movies', 'Games', 'Events & concerts', 'Outings', 'Hobbies'],
  },
  {
    key: 'family',
    name: 'Family & Gifts',
    icon: 'gift',
    color: TONE.peach,
    group: 'want',
    subs: ['Gifts', 'Eidi', 'Weddings', 'Family support', 'Kids'],
  },
  {
    key: 'giving',
    name: 'Charity',
    icon: 'hand-heart',
    color: TONE.sky,
    group: 'need',
    subs: ['Zakat', 'Sadqah', 'Donations'],
  },
  {
    key: 'debt',
    name: 'Debt & Loans',
    icon: 'credit-card-clock',
    color: TONE.graphite,
    group: 'savings',
    subs: ['Loan repayment', 'Credit card bill', 'Installments'],
  },
  {
    key: 'saving',
    name: 'Savings & Investing',
    icon: 'piggy-bank',
    color: TONE.jade,
    group: 'savings',
    subs: ['Savings deposit', 'Short-term savings', 'Committee (BC)', 'Stocks', 'Mutual funds', ['Gold', 'g'], 'Crypto', 'Emergency fund'],
  },
  {
    key: 'fees',
    name: 'Fees & Charges',
    icon: 'bank',
    color: TONE.dusk,
    group: 'need',
    subs: ['Bank charges', 'Taxes', 'Fines', 'Government fees'],
  },
  { key: 'other', name: 'Other', icon: 'dots-horizontal-circle', color: TONE.stone, group: 'want', subs: [] },

  // Income
  {
    key: 'salary',
    name: 'Salary',
    icon: 'briefcase',
    color: TONE.jade,
    group: 'need',
    kind: 'income',
    subs: ['Monthly salary', 'Bonus', 'Overtime'],
  },
  { key: 'freelance', name: 'Freelance', icon: 'laptop', color: TONE.steel, group: 'need', kind: 'income', subs: ['Upwork', 'Fiverr', 'Direct clients'] },
  { key: 'business', name: 'Business', icon: 'store', color: TONE.plum, group: 'need', kind: 'income', subs: ['Sales', 'Services'] },
  {
    key: 'investment-income',
    name: 'Investment Income',
    icon: 'chart-line',
    color: TONE.teal,
    group: 'need',
    kind: 'income',
    subs: ['Profit / interest', 'Dividends', 'Capital gains'],
  },
  { key: 'gifts-in', name: 'Gifts Received', icon: 'gift-open', color: TONE.peach, group: 'need', kind: 'income', subs: ['Eidi received', 'Gifts'] },
  { key: 'refunds', name: 'Refunds', icon: 'cash-refund', color: TONE.slate, group: 'need', kind: 'income', subs: [] },
  { key: 'other-income', name: 'Other Income', icon: 'cash-plus', color: TONE.stone, group: 'need', kind: 'income', subs: ['Sold something', 'Allowance'] },
];

export function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function buildDefaultCategories(now: number): Category[] {
  const out: Category[] = [];
  DEFAULT_CATEGORY_SPECS.forEach((spec, i) => {
    const parentId = `cat:${spec.key}`;
    const kind = spec.kind ?? 'expense';
    out.push({
      id: parentId,
      name: spec.name,
      kind,
      icon: spec.icon,
      color: spec.color,
      group: spec.group,
      sort: i,
      createdAt: now,
      updatedAt: now,
    });
    spec.subs.forEach((sub, j) => {
      const [name, unit] = typeof sub === 'string' ? [sub, undefined] : sub;
      out.push({
        id: `${parentId}:${slug(name)}`,
        name,
        kind,
        icon: spec.icon,
        color: spec.color,
        group: spec.group,
        parentId,
        defaultUnit: unit,
        sort: j,
        createdAt: now,
        updatedAt: now,
      });
    });
  });
  return out;
}

export const ACCOUNT_COLORS: string[] = [TONE.teal, TONE.steel, TONE.gold, TONE.coral, TONE.plum, TONE.sage, TONE.sky, TONE.slate];

export function defaultSettings(baseCurrency: CurrencyCode, now: number): Settings {
  return {
    baseCurrency,
    budgetMethod: '50-30-20',
    theme: 'light',
    savingsTargetPct: 20,
    defaultTaxPct: 0,
    defaultServicePct: 0,
    myName: 'Me',
    onboarded: false,
    updatedAt: now,
  };
}

export function createInitialData(baseCurrency: CurrencyCode, datasetId: string, now = Date.now()): AppData {
  const cash: Account = {
    id: 'acct:cash',
    name: 'Cash',
    type: 'cash',
    currency: baseCurrency,
    openingBalance: 0,
    color: ACCOUNT_COLORS[0],
    createdAt: now,
    updatedAt: now,
  };
  return {
    schemaVersion: 1,
    datasetId,
    settings: defaultSettings(baseCurrency, now),
    accounts: [cash],
    categories: buildDefaultCategories(now),
    transactions: [],
    recurring: [],
    budgets: [],
    goals: [],
    people: [],
    groups: [],
    splits: [],
    settlements: [],
    planLines: [],
    loans: [],
    loanPayments: [],
    investments: [],
    investmentLogs: [],
    committees: [],
    committeePayments: [],
  };
}

export const UNITS: { value: Unit; label: string }[] = [
  { value: 'g', label: 'g' },
  { value: 'kg', label: 'kg' },
  { value: 'ml', label: 'ml' },
  { value: 'l', label: 'L' },
  { value: 'pcs', label: 'pcs' },
  { value: 'dozen', label: 'dozen' },
  { value: 'pack', label: 'pack' },
];

export function unitLabel(u?: Unit): string {
  return UNITS.find((x) => x.value === u)?.label ?? '';
}

/**
 * Adds any default categories that are missing (e.g. ones introduced by an app
 * update). They get `updatedAt: 0`, so a copy from another phone always wins,
 * and ones the user deleted (kept as tombstones) are never brought back.
 */
export function ensureDefaultCategories(data: AppData): AppData {
  const have = new Set(data.categories.map((c) => c.id));
  const missing = buildDefaultCategories(0).filter((c) => !have.has(c.id));
  return missing.length ? { ...data, categories: [...data.categories, ...missing] } : data;
}

export const DEFAULT_ALLOCATION: Omit<AllocationPlan, 'updatedAt'> = {
  base: 'salary',
  rounding: 1,
  absorb: true,
  buckets: [],
};
