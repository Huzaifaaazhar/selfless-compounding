/**
 * Personalised tips computed on-device from the user's own numbers, plus a
 * library of general money tips. Nothing here leaves the phone.
 */
import { TONE } from './palette';
import { pairwiseWithMe } from './balances';
import { allocationView } from './allocation';
import { addMonths, daysInMonth, diffDays, monthKey, parseISODate, today } from './dates';
import { categoryMap, live, monthlyEquivalent, rootCategory, type LedgerEntry, type MonthSummary } from './ledger';
import { convert, formatMoney } from './money';
import { ME, type AppData, type ID, type RatesSnapshot, type Unit } from './types';
import { buildYearPlan } from './yearplan';

export type TipTone = 'good' | 'warn' | 'alert' | 'info';

export interface Tip {
  id: string;
  tone: TipTone;
  title: string;
  body: string;
  icon: string;
}

const pct = (x: number) => `${Math.round(x)}%`;

export function personalTips(args: {
  data: AppData;
  entries: LedgerEntry[];
  month: string;
  thisMonth: MonthSummary;
  lastMonth: MonthSummary;
  rates: RatesSnapshot | null;
  now?: string;
}): Tip[] {
  const { data, entries, month, thisMonth, lastMonth, rates } = args;
  const base = data.settings.baseCurrency;
  const money = (v: number) => formatMoney(v, base, { compact: Math.abs(v) >= 100000 });
  const cats = categoryMap(data);
  const tips: Tip[] = [];
  const todayStr = args.now ?? today();
  const isCurrent = monthKey(todayStr) === month;
  const dayOfMonth = isCurrent ? parseISODate(todayStr).getDate() : daysInMonth(month);
  const dim = daysInMonth(month);

  // 1. Budgets
  for (const b of live(data.budgets)) {
    const cat = cats.get(b.categoryId);
    if (!cat || b.amount <= 0) continue;
    const spent = thisMonth.byCategory.get(b.categoryId) ?? 0;
    const used = (spent / b.amount) * 100;
    if (used >= 100) {
      tips.push({
        id: `budget-over-${b.id}`,
        tone: 'alert',
        icon: 'alert-octagon',
        title: `${cat.name} budget exceeded`,
        body: `You've spent ${money(spent)} of ${money(b.amount)} (${pct(used)}). Consider pausing ${cat.name.toLowerCase()} spending for the rest of the month.`,
      });
    } else if (used >= 80) {
      tips.push({
        id: `budget-warn-${b.id}`,
        tone: 'warn',
        icon: 'alert',
        title: `${cat.name} at ${pct(used)} of budget`,
        body: `${money(b.amount - spent)} left with ${dim - dayOfMonth} days to go — about ${money((b.amount - spent) / Math.max(1, dim - dayOfMonth))} a day.`,
      });
    } else if (isCurrent && dayOfMonth >= 5) {
      const projected = (spent / dayOfMonth) * dim;
      if (projected > b.amount * 1.1) {
        tips.push({
          id: `budget-pace-${b.id}`,
          tone: 'warn',
          icon: 'speedometer',
          title: `${cat.name} is on pace to go over`,
          body: `At this pace you'll spend about ${money(projected)} vs a budget of ${money(b.amount)}.`,
        });
      }
    }
  }

  // 2. Savings rate
  if (thisMonth.income > 0) {
    const rate = (thisMonth.net / thisMonth.income) * 100;
    const target = data.settings.savingsTargetPct;
    if (rate >= target) {
      tips.push({
        id: 'savings-good',
        tone: 'good',
        icon: 'trophy',
        title: `You're saving ${pct(rate)} of income`,
        body: `That beats your ${target}% target. Move the surplus to savings or a goal before it gets spent.`,
      });
    } else if (rate < 0) {
      tips.push({
        id: 'savings-negative',
        tone: 'alert',
        icon: 'trending-down',
        title: 'Spending more than you earn',
        body: `You're ${money(-thisMonth.net)} over your income this month. Look at the biggest category below for a quick win.`,
      });
    } else {
      const gap = (thisMonth.income * target) / 100 - thisMonth.net;
      tips.push({
        id: 'savings-low',
        tone: 'info',
        icon: 'piggy-bank',
        title: `Saving ${pct(rate)} — target is ${target}%`,
        body: `Another ${money(gap)} saved this month would hit your target. "Pay yourself first": move it to savings right after payday.`,
      });
    }
  } else if (isCurrent && dayOfMonth > 10 && thisMonth.expense > 0) {
    tips.push({
      id: 'no-income',
      tone: 'info',
      icon: 'cash-plus',
      title: 'No income recorded this month',
      body: 'Add your salary or other income so the dashboard can show your savings rate.',
    });
  }

  // 3. 50/30/20 check
  if (thisMonth.income > 0 && data.settings.budgetMethod === '50-30-20') {
    const wantPct = (thisMonth.byGroup.want / thisMonth.income) * 100;
    const needPct = (thisMonth.byGroup.need / thisMonth.income) * 100;
    if (wantPct > 30) {
      tips.push({
        id: '503020-wants',
        tone: 'warn',
        icon: 'scale-balance',
        title: `Wants are ${pct(wantPct)} of income`,
        body: 'The 50/30/20 rule suggests keeping wants (eating out, apps, shopping) near 30%.',
      });
    }
    if (needPct > 50) {
      tips.push({
        id: '503020-needs',
        tone: 'info',
        icon: 'scale-balance',
        title: `Needs are ${pct(needPct)} of income`,
        body: 'Needs above 50% are common when rent or transport is high — review fixed costs like internet and subscriptions once a year.',
      });
    }
  }

  // 4. Category jumps vs last month (compare at same point of the month)
  const scale = isCurrent ? dayOfMonth / dim : 1;
  for (const [catId, spent] of thisMonth.byCategory) {
    const prev = (lastMonth.byCategory.get(catId) ?? 0) * scale;
    if (prev <= 0 || spent < prev * 1.25 || spent - prev < thisMonth.expense * 0.05) continue;
    const cat = cats.get(catId);
    if (!cat) continue;
    tips.push({
      id: `jump-${catId}`,
      tone: 'warn',
      icon: 'trending-up',
      title: `${cat.name} up ${pct(((spent - prev) / prev) * 100)}`,
      body: `${money(spent)} so far vs ${money(prev)} by this point last month.`,
    });
  }

  // 5. Biggest category
  const top = [...thisMonth.byCategory.entries()].sort((a, b) => b[1] - a[1])[0];
  if (top && thisMonth.expense > 0) {
    const share = (top[1] / thisMonth.expense) * 100;
    if (share >= 35) {
      tips.push({
        id: 'top-cat',
        tone: 'info',
        icon: 'chart-donut',
        title: `${cats.get(top[0])?.name ?? 'One category'} is ${pct(share)} of spending`,
        body: 'Trimming your largest category by 10% usually saves more than cutting several small ones.',
      });
    }
  }

  // 6. Subscriptions (Apps category + recurring)
  const appsSpend = thisMonth.byCategory.get('cat:apps') ?? 0;
  const recurringMonthly = live(data.recurring)
    .filter((r) => r.kind === 'expense' && !r.paused)
    .reduce((a, r) => a + (convert(monthlyEquivalent(r), r.currency, base, rates) ?? 0), 0);
  if (appsSpend > 0 || recurringMonthly > 0) {
    tips.push({
      id: 'subs',
      tone: 'info',
      icon: 'repeat',
      title: 'Check your subscriptions',
      body: `${appsSpend > 0 ? `Apps cost ${money(appsSpend)} this month. ` : ''}${recurringMonthly > 0 ? `Recurring bills total about ${money(recurringMonthly)}/month (${money(recurringMonthly * 12)}/year). ` : ''}Cancel anything you haven't used in 30 days.`,
    });
  }

  // 7. Food delivery / eating out share of food
  const food = thisMonth.byCategory.get('cat:food') ?? 0;
  if (food > 0) {
    const eatingOutIds = new Set(['cat:food:restaurant', 'cat:food:fast-food', 'cat:food:food-delivery', 'cat:food:lunch', 'cat:food:dinner']);
    let out = 0;
    for (const e of entries) {
      if (e.kind !== 'expense' || monthKey(e.date) !== month || !e.categoryId || !eatingOutIds.has(e.categoryId)) continue;
      out += convert(e.amount, e.currency, base, rates) ?? 0;
    }
    if (out / food > 0.5 && out > 0) {
      tips.push({
        id: 'eating-out',
        tone: 'info',
        icon: 'silverware-fork-knife',
        title: `Eating out is ${pct((out / food) * 100)} of food spending`,
        body: `${money(out)} on meals out/delivery. Cooking two extra meals a week at home is an easy saving.`,
      });
    }
  }

  // 8. Unit prices — e.g. "Chicken: avg Rs 950/kg this month"
  const unitStats = new Map<string, { qty: number; spent: number; unit: Unit; name: string }>();
  for (const e of entries) {
    if (e.kind !== 'expense' || !e.quantity || !e.unit || monthKey(e.date) !== month || !e.categoryId) continue;
    const v = convert(e.amount, e.currency, base, rates);
    if (v == null) continue;
    const key = `${e.categoryId}|${e.unit}`;
    const s = unitStats.get(key) ?? { qty: 0, spent: 0, unit: e.unit, name: cats.get(e.categoryId)?.name ?? 'Item' };
    s.qty += e.quantity;
    s.spent += v;
    unitStats.set(key, s);
  }
  const topUnit = [...unitStats.values()].sort((a, b) => b.spent - a.spent)[0];
  if (topUnit && topUnit.qty > 0) {
    tips.push({
      id: 'unit-price',
      tone: 'info',
      icon: 'scale',
      title: `${topUnit.name}: ${topUnit.qty} ${topUnit.unit === 'l' ? 'L' : topUnit.unit} this month`,
      body: `Average price ${money(topUnit.spent / topUnit.qty)} per ${topUnit.unit === 'l' ? 'L' : topUnit.unit}. Buying in bulk or comparing shops can lower this.`,
    });
  }

  // 9. Money owed to me for a while
  const owed = pairwiseWithMe(live(data.splits), live(data.settlements), ME);
  const people = new Map(data.people.map((p) => [p.id, p]));
  for (const [friendId, byCur] of owed) {
    for (const [cur, amt] of byCur) {
      if (amt <= 0) continue;
      const lastSplit = live(data.splits)
        .filter((s) => s.participantIds.includes(friendId) && s.currency === cur)
        .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
      if (!lastSplit) continue;
      const age = diffDays(todayStr, lastSplit.date);
      if (age >= 14) {
        tips.push({
          id: `owed-${friendId}-${cur}`,
          tone: 'info',
          icon: 'account-cash',
          title: `${people.get(friendId)?.name ?? 'A friend'} owes you ${formatMoney(amt, cur)}`,
          body: `Last shared bill was ${age} days ago. A friendly reminder now is easier than later.`,
        });
      }
    }
  }

  // 10. Goals
  for (const g of live(data.goals)) {
    if (!g.deadline || g.saved >= g.target) continue;
    const months = Math.max(1, Math.ceil(diffDays(g.deadline, todayStr) / 30.44));
    const need = (g.target - g.saved) / months;
    tips.push({
      id: `goal-${g.id}`,
      tone: 'info',
      icon: 'flag-checkered',
      title: `${g.name}: save ${formatMoney(need, g.currency)}/month`,
      body: `That keeps you on track for ${formatMoney(g.target, g.currency)} by ${g.deadline}.`,
    });
  }

  // 11. Positive reinforcement
  if (lastMonth.expense > 0 && thisMonth.expense > 0 && !isCurrent && thisMonth.expense < lastMonth.expense * 0.9) {
    tips.push({
      id: 'spent-less',
      tone: 'good',
      icon: 'thumb-up',
      title: `Spent ${pct((1 - thisMonth.expense / lastMonth.expense) * 100)} less than ${addMonths(month, -1)}`,
      body: 'Nice work — keep the habit going.',
    });
  }

  // 12. Salary split buckets
  const view = allocationView(data, entries, month, rates, thisMonth.income);
  if (view) {
    for (const r of view.rows) {
      if (r.planned <= 0) continue;
      const name = r.bucket.name;
      if (r.bucket.kind === 'spend') {
        if (r.ratio >= 1) {
          tips.push({
            id: `alloc-over-${r.bucket.id}`,
            tone: 'alert',
            icon: 'alert-octagon',
            title: `${name} is used up`,
            body: `You've spent ${money(r.actual)} of the ${money(r.planned)} set aside for ${name.toLowerCase()} (${pct(r.ratio * 100)}).`,
          });
        } else if (r.ratio >= 0.8) {
          tips.push({
            id: `alloc-warn-${r.bucket.id}`,
            tone: 'warn',
            icon: 'alert',
            title: `${name} is at ${pct(r.ratio * 100)}`,
            body: `${money(r.planned - r.actual)} left of ${money(r.planned)} for the rest of the month.`,
          });
        }
      } else if (isCurrent && dayOfMonth >= 20 && r.ratio < 0.5) {
        tips.push({
          id: `alloc-behind-${r.bucket.id}`,
          tone: 'info',
          icon: 'piggy-bank',
          title: `${name} is behind`,
          body: `Only ${money(r.actual)} of ${money(r.planned)} has gone to ${name.toLowerCase()} this month. Move it before it gets spent.`,
        });
      }
    }
  }

  // 13. Year plan: does income cover living costs and the year's goals?
  if (isCurrent) {
    const year = Number(todayStr.slice(0, 4));
    const yp = buildYearPlan({ data, entries, rates, year, todayStr });
    if (yp.survival.yearly > 0 && yp.expectedYearly > 0) {
      if (!yp.survivalCovered) {
        tips.push({
          id: 'year-survival',
          tone: 'alert',
          icon: 'scale-unbalanced',
          title: "Income doesn't cover living costs",
          body: `A year of living costs is ${money(yp.survival.yearly)} but expected income is ${money(yp.expectedYearly)}.`,
        });
      } else if (yp.goals.length && yp.surplus < 0) {
        tips.push({
          id: 'year-goals',
          tone: 'warn',
          icon: 'flag-checkered',
          title: `Your ${year} goals need more than your income allows`,
          body: `${money(-yp.surplus)} short — about ${money(-yp.surplus / 12)} more a month, or trim or reprioritise a goal.`,
        });
      } else if (yp.goals.length) {
        tips.push({
          id: 'year-ok',
          tone: 'good',
          icon: 'flag-checkered',
          title: `Income covers living costs and all ${yp.goals.length} goals`,
          body: `${money(yp.surplus)} to spare across ${year}.`,
        });
      }
    }
  }

  const order: Record<TipTone, number> = { alert: 0, warn: 1, good: 2, info: 3 };
  return tips.sort((a, b) => order[a.tone] - order[b.tone]);
}

/** Cheap rough helper used by the dashboard header. */
export function topCategories(summary: MonthSummary, data: AppData, n = 5): { id: ID; name: string; color: string; icon: string; value: number }[] {
  const cats = categoryMap(data);
  return [...summary.byCategory.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([id, value]) => {
      const c = rootCategory(cats, id);
      return { id, name: c?.name ?? 'Uncategorised', color: c?.color ?? TONE.stone, icon: c?.icon ?? 'help-circle', value };
    });
}

/** General tips library, shown in rotation. */
export const GENERAL_TIPS: { title: string; body: string; icon: string }[] = [
  { icon: 'piggy-bank', title: 'Pay yourself first', body: 'Move a fixed % of income to savings the day you get paid, before any spending. What is left is your budget.' },
  { icon: 'scale-balance', title: 'The 50/30/20 rule', body: 'Aim for ~50% of income on needs, ~30% on wants and ~20% on savings and debt repayment. Adjust to your situation.' },
  { icon: 'shield-check', title: 'Build an emergency fund', body: 'Target 3–6 months of essential expenses in an account you do not touch for anything else.' },
  { icon: 'cart-off', title: 'The 48-hour rule', body: 'For any non-essential purchase, wait two days. If you still want it, buy it. Most impulse wants fade.' },
  { icon: 'repeat-off', title: 'Audit subscriptions', body: 'List every subscription. Cancel anything you have not used in the last month — you can always re-subscribe.' },
  {
    icon: 'credit-card-off',
    title: 'Kill high-interest debt first',
    body: 'Pay minimums on everything, then throw every extra rupee at the highest-interest debt (the avalanche method).',
  },
  { icon: 'food-variant', title: 'Plan meals, shop with a list', body: "Planning the week's meals cuts food waste and impulse buys. Never grocery shop hungry." },
  { icon: 'calendar-check', title: 'Weekly 10-minute review', body: 'Once a week, check this dashboard: what did you spend, what is coming up, are budgets on track?' },
  {
    icon: 'cash-multiple',
    title: 'Use envelopes for problem categories',
    body: 'Give categories you overspend in (eating out, shopping) a fixed monthly envelope. When it is empty, stop.',
  },
  {
    icon: 'trending-up',
    title: 'Small amounts compound',
    body: 'Saving even a small amount every month and investing it lets growth compound over years. Start early, stay consistent.',
  },
  { icon: 'account-group', title: 'Settle up quickly', body: 'Settle shared bills within a week. Small debts between friends are easy to forget and awkward to chase later.' },
  { icon: 'receipt', title: 'Check the bill', body: 'Before splitting, check the receipt for service charge already included — so you do not tip twice.' },
  {
    icon: 'lightning-bolt',
    title: 'Cut fixed costs once, save every month',
    body: 'Renegotiating internet, phone or insurance saves money every month without any ongoing willpower.',
  },
  { icon: 'gift', title: 'Plan for irregular expenses', body: 'Eid, weddings, birthdays and annual fees are predictable. Divide the yearly total by 12 and set it aside monthly.' },
  { icon: 'cash-lock', title: 'Avoid lifestyle creep', body: 'When income rises, raise your savings rate first. Increase spending with only part of the raise.' },
  { icon: 'scale', title: 'Compare unit prices', body: 'Recording quantity (kg, L, dozen) shows your true price per unit, making it easy to spot cheaper shops or pack sizes.' },
  {
    icon: 'calendar-clock',
    title: 'Automate bills',
    body: 'Recurring entries for rent, internet and apps mean nothing is forgotten — and the true monthly cost is always visible.',
  },
  { icon: 'target', title: 'Give savings a name', body: 'Goals with a name and date ("Umrah 2027", "New laptop") are far easier to stick to than a generic savings pot.' },
];

export function tipOfTheDay(date = today()): (typeof GENERAL_TIPS)[number] {
  const n = Number(date.replace(/-/g, ''));
  return GENERAL_TIPS[n % GENERAL_TIPS.length];
}
