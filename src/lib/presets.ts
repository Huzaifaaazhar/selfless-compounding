import { TONE } from './palette';
import type { Bucket } from './types';

/**
 * Ready-made ways to divide a salary. Each bucket says which categories count
 * toward it. When a category matches several buckets, the most specific match
 * wins: a category id beats its parent, and either beats a whole 50/30/20 group.
 */
export interface AllocationPreset {
  id: string;
  name: string;
  summary: string;
  description: string;
  buckets: Omit<Bucket, 'id'>[];
}

const SHORT_TERM = ['cat:saving', 'cat:saving:short-term-savings', 'cat:saving:savings-deposit', 'cat:saving:committee-bc'];
const INVEST = ['cat:saving:stocks', 'cat:saving:mutual-funds', 'cat:saving:gold', 'cat:saving:crypto'];

const BLUE = TONE.steel;
const ORANGE = TONE.coral;
const GREEN = TONE.jade;
const PURPLE = TONE.plum;
const TEAL = TONE.teal;
const PINK = TONE.rose;
const YELLOW = TONE.bronze;
const GREY = TONE.slate;

export const ALLOCATION_PRESETS: AllocationPreset[] = [
  {
    id: 'essentials-first',
    name: 'Essentials first',
    summary: '55 · 5 · 10 · 15 · 15',
    description: 'Essentials 55%, guilt-free 5%, emergency fund 10%, short term 15%, investment 15%.',
    buckets: [
      { name: 'Essentials', percent: 55, icon: 'home', color: BLUE, kind: 'spend', groups: ['need'], categoryIds: ['cat:debt'] },
      { name: 'Guilt free', percent: 5, icon: 'party-popper', color: ORANGE, kind: 'spend', groups: ['want'] },
      { name: 'Emergency fund', percent: 10, icon: 'shield-check', color: GREEN, kind: 'save', categoryIds: ['cat:saving:emergency-fund'] },
      { name: 'Short term', percent: 15, icon: 'timer-sand', color: PURPLE, kind: 'save', categoryIds: SHORT_TERM },
      { name: 'Investment', percent: 15, icon: 'chart-line', color: TEAL, kind: 'save', categoryIds: INVEST },
    ],
  },
  {
    id: '50-30-20',
    name: '50 / 30 / 20',
    summary: '50 · 30 · 20',
    description: 'The classic rule of thumb: needs, wants, then savings and debt repayment.',
    buckets: [
      { name: 'Needs', percent: 50, icon: 'home', color: BLUE, kind: 'spend', groups: ['need'] },
      { name: 'Wants', percent: 30, icon: 'shopping', color: ORANGE, kind: 'spend', groups: ['want'] },
      { name: 'Savings & debt', percent: 20, icon: 'piggy-bank', color: GREEN, kind: 'save', groups: ['savings'] },
    ],
  },
  {
    id: '70-20-10',
    name: '70 / 20 / 10',
    summary: '70 · 20 · 10',
    description: 'Live on 70%, save and invest 20%, and use 10% for debt and giving.',
    buckets: [
      { name: 'Living', percent: 70, icon: 'home', color: BLUE, kind: 'spend', groups: ['need', 'want'] },
      { name: 'Savings & investing', percent: 20, icon: 'piggy-bank', color: GREEN, kind: 'save', groups: ['savings'] },
      { name: 'Debt & giving', percent: 10, icon: 'hand-heart', color: PINK, kind: 'save', categoryIds: ['cat:debt', 'cat:giving'] },
    ],
  },
  {
    id: '80-20',
    name: 'Pay yourself first',
    summary: '80 · 20',
    description: 'Move 20% to savings on payday, spend the other 80% without worrying.',
    buckets: [
      { name: 'Spending', percent: 80, icon: 'cart', color: BLUE, kind: 'spend', groups: ['need', 'want'] },
      { name: 'Savings', percent: 20, icon: 'piggy-bank', color: GREEN, kind: 'save', groups: ['savings'] },
    ],
  },
  {
    id: 'jars',
    name: '6 jars',
    summary: '55 · 10 · 10 · 10 · 10 · 5',
    description: 'Necessities, long-term savings, education, play, financial freedom and giving.',
    buckets: [
      { name: 'Necessities', percent: 55, icon: 'home', color: BLUE, kind: 'spend', groups: ['need'] },
      { name: 'Long-term savings', percent: 10, icon: 'piggy-bank', color: GREEN, kind: 'save', categoryIds: [...SHORT_TERM, 'cat:saving:emergency-fund'] },
      { name: 'Education', percent: 10, icon: 'school', color: YELLOW, kind: 'spend', categoryIds: ['cat:education'] },
      { name: 'Play', percent: 10, icon: 'party-popper', color: ORANGE, kind: 'spend', groups: ['want'] },
      { name: 'Financial freedom', percent: 10, icon: 'chart-line', color: TEAL, kind: 'save', categoryIds: INVEST },
      { name: 'Give', percent: 5, icon: 'hand-heart', color: PINK, kind: 'spend', categoryIds: ['cat:giving'] },
    ],
  },
  {
    id: 'needs-wants-save-give',
    name: 'With giving',
    summary: '50 · 20 · 20 · 10',
    description: 'Needs 50%, wants 20%, savings 20% and 10% for charity such as Zakat and Sadqah.',
    buckets: [
      { name: 'Needs', percent: 50, icon: 'home', color: BLUE, kind: 'spend', groups: ['need'] },
      { name: 'Wants', percent: 20, icon: 'shopping', color: ORANGE, kind: 'spend', groups: ['want'] },
      { name: 'Savings', percent: 20, icon: 'piggy-bank', color: GREEN, kind: 'save', groups: ['savings'] },
      { name: 'Giving', percent: 10, icon: 'hand-heart', color: PINK, kind: 'spend', categoryIds: ['cat:giving'] },
    ],
  },
  {
    id: 'aggressive',
    name: 'Aggressive saver',
    summary: '50 · 10 · 40',
    description: 'Cover needs, keep wants small and put 40% into savings and investments.',
    buckets: [
      { name: 'Needs', percent: 50, icon: 'home', color: BLUE, kind: 'spend', groups: ['need'] },
      { name: 'Wants', percent: 10, icon: 'shopping', color: ORANGE, kind: 'spend', groups: ['want'] },
      { name: 'Save & invest', percent: 40, icon: 'chart-line', color: GREEN, kind: 'save', groups: ['savings'] },
    ],
  },
  {
    id: 'debt-crusher',
    name: 'Debt crusher',
    summary: '50 · 20 · 30',
    description: 'Needs 50%, wants 20%, and 30% thrown at loans and credit cards.',
    buckets: [
      { name: 'Needs', percent: 50, icon: 'home', color: BLUE, kind: 'spend', groups: ['need'] },
      { name: 'Wants', percent: 20, icon: 'shopping', color: ORANGE, kind: 'spend', groups: ['want'] },
      { name: 'Debt repayment', percent: 30, icon: 'credit-card-clock', color: GREY, kind: 'save', categoryIds: ['cat:debt'] },
    ],
  },
];
