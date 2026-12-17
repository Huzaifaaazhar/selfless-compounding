/**
 * Starter data for a fresh install. Category ids are deterministic
 * (`cat:food`, `cat:food:milk`) so two phones that both start fresh and are
 * later synced end up with one copy of each default category, not two.
 */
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
    color: '#E8833A',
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
    color: '#3A86E8',
    group: 'need',
    subs: ['Bykea', 'inDrive', 'Uber', 'Careem', 'Yango', 'Rickshaw', 'Bus', 'Metro', 'Train', 'Car', 'Airplane', ['Fuel', 'l'], 'Parking', 'Tolls', 'Hotel'],
  },
  {
    key: 'fitness',
    name: 'Fitness',
    icon: 'dumbbell',
    color: '#D64545',
    group: 'want',
    subs: ['Gym fees', 'Gym accessories', ['Supplements', 'g'], 'Sports gear', 'Classes & coaching', 'Sports bookings'],
  },
  {
    key: 'internet',
    name: 'Internet',
    icon: 'wifi',
    color: '#2BA89A',
    group: 'need',
    subs: ['Internet fees', 'Mobile data package', 'Mobile balance'],
  },
  {
    key: 'apps',
    name: 'Apps',
    icon: 'apps',
    color: '#8E5BE8',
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
    color: '#E8C13A',
    group: 'need',
    subs: ['Electricity', 'Gas', 'Water bill', 'Phone bill', 'TV / Cable'],
  },
  {
    key: 'home',
    name: 'Home',
    icon: 'home',
    color: '#8A6E4B',
    group: 'need',
    subs: ['Rent', 'Maintenance', 'Repairs', 'Furniture', 'Appliances', 'Cleaning supplies', 'Household help'],
  },
  {
    key: 'vehicle',
    name: 'Vehicle',
    icon: 'motorbike',
    color: '#5B6C8A',
    group: 'need',
    subs: ['Service & repairs', 'Tyres', 'Insurance', 'Token tax / registration', 'Car wash'],
  },
  {
    key: 'health',
    name: 'Health',
    icon: 'medical-bag',
    color: '#E85A8B',
    group: 'need',
    subs: ['Doctor', 'Medicine', 'Lab tests', 'Dental', 'Eye care', 'Health insurance'],
  },
  {
    key: 'shopping',
    name: 'Shopping',
    icon: 'shopping',
    color: '#C25BE8',
    group: 'want',
    subs: ['Clothes', 'Shoes', 'Electronics', 'Accessories', 'Gadgets', 'Online orders'],
  },
  {
    key: 'personal',
    name: 'Personal Care',
    icon: 'face-man-shimmer',
    color: '#E89A5B',
    group: 'want',
    subs: ['Haircut', 'Toiletries', 'Skincare', 'Laundry', 'Perfume'],
  },
  {
    key: 'education',
    name: 'Education',
    icon: 'school',
    color: '#4B8A5B',
    group: 'need',
    subs: ['Tuition / fees', 'Books', 'Online courses', 'Stationery', 'Exams'],
  },
  {
    key: 'entertainment',
    name: 'Entertainment',
    icon: 'movie-open',
    color: '#E84A5F',
    group: 'want',
    subs: ['Movies', 'Games', 'Events & concerts', 'Outings', 'Hobbies'],
  },
  {
    key: 'family',
    name: 'Family & Gifts',
    icon: 'gift',
    color: '#E86A3A',
    group: 'want',
    subs: ['Gifts', 'Eidi', 'Weddings', 'Family support', 'Kids'],
  },
  {
    key: 'giving',
    name: 'Charity',
    icon: 'hand-heart',
    color: '#3AB0E8',
    group: 'need',
    subs: ['Zakat', 'Sadqah', 'Donations'],
  },
  {
    key: 'debt',
    name: 'Debt & Loans',
    icon: 'credit-card-clock',
    color: '#7A7A7A',
    group: 'savings',
    subs: ['Loan repayment', 'Credit card bill', 'Installments'],
  },
  {
    key: 'saving',
    name: 'Savings & Investing',
    icon: 'piggy-bank',
    color: '#2E9E5B',
    group: 'savings',
    subs: ['Savings deposit', 'Short-term savings', 'Committee (BC)', 'Stocks', 'Mutual funds', ['Gold', 'g'], 'Crypto', 'Emergency fund'],
  },
  {
    key: 'fees',
    name: 'Fees & Charges',
    icon: 'bank',
    color: '#6A6A9A',
    group: 'need',
    subs: ['Bank charges', 'Taxes', 'Fines', 'Government fees'],
  },
  { key: 'other', name: 'Other', icon: 'dots-horizontal-circle', color: '#9A9A9A', group: 'want', subs: [] },

  // Income
  {
    key: 'salary',
    name: 'Salary',
    icon: 'briefcase',
    color: '#2E9E5B',
    group: 'need',
    kind: 'income',
    subs: ['Monthly salary', 'Bonus', 'Overtime'],
  },
  { key: 'freelance', name: 'Freelance', icon: 'laptop', color: '#3A86E8', group: 'need', kind: 'income', subs: ['Upwork', 'Fiverr', 'Direct clients'] },
  { key: 'business', name: 'Business', icon: 'store', color: '#8E5BE8', group: 'need', kind: 'income', subs: ['Sales', 'Services'] },
  { key: 'investment-income', name: 'Investment Income', icon: 'chart-line', color: '#2BA89A', group: 'need', kind: 'income', subs: ['Profit / interest', 'Dividends', 'Capital gains'] },
  { key: 'gifts-in', name: 'Gifts Received', icon: 'gift-open', color: '#E86A3A', group: 'need', kind: 'income', subs: ['Eidi received', 'Gifts'] },
  { key: 'refunds', name: 'Refunds', icon: 'cash-refund', color: '#5B6C8A', group: 'need', kind: 'income', subs: [] },
  { key: 'other-income', name: 'Other Income', icon: 'cash-plus', color: '#9A9A9A', group: 'need', kind: 'income', subs: ['Sold something', 'Allowance'] },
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

export const ACCOUNT_COLORS = ['#2E9E5B', '#3A86E8', '#8E5BE8', '#E8833A', '#D64545', '#2BA89A', '#E8C13A', '#5B6C8A'];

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
