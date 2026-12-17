import { describe, expect, it } from 'vitest';
import { DEFAULT_REMINDERS, type ReminderPrefs } from '../devicePrefs';
import { createInitialData } from '../defaults';
import { buildReminders, HORIZON_DAYS, MAX_REMINDERS } from '../reminders';
import type { AppData, Recurring } from '../types';

const T = 1_700_000_000_000;
const e = { createdAt: T, updatedAt: T };
const NOW = new Date(2026, 11, 17, 8, 0, 0).getTime(); // 17 Dec 2026, 08:00 local
const prefs = (o: Partial<ReminderPrefs> = {}): ReminderPrefs => ({ ...DEFAULT_REMINDERS, enabled: true, ...o });
const base = (): AppData => createInitialData('PKR', 'ds', T);
const sub = (o: Partial<Recurring> = {}): Recurring => ({
  id: 'netflix', kind: 'expense', name: 'Netflix', amount: 1000, currency: 'PKR', frequency: 'monthly', startDate: '2026-11-19', nextDate: '2026-12-19', subscription: true, ...e, ...o,
});
const hr = (ms: number) => new Date(ms).getHours();

describe('buildReminders', () => {
  it('makes nothing when switched off', () => {
    expect(buildReminders({ ...base(), recurring: [sub()] }, { prefs: prefs({ enabled: false }), now: NOW })).toEqual([]);
  });

  it('warns the day before a subscription is charged, at the chosen hour', () => {
    const r = buildReminders({ ...base(), recurring: [sub()] }, { prefs: prefs(), now: NOW }).filter((x) => x.kind === 'charge');
    expect(r[0].id).toBe('charge:netflix:2026-12-19');
    expect(new Date(r[0].at!).getDate()).toBe(18);
    expect(hr(r[0].at!)).toBe(9);
    expect(r[0].title).toBe('Netflix is charged tomorrow');
    expect(r[0].body).toContain('1,000');
    // monthly: the January charge falls inside the 45 day window too
    expect(r.map((x) => x.id)).toContain('charge:netflix:2027-01-19');
  });

  it('skips reminders whose time has already passed', () => {
    const r = buildReminders({ ...base(), recurring: [sub({ nextDate: '2026-12-17' })] }, { prefs: prefs(), now: NOW });
    expect(r.find((x) => x.id === 'charge:netflix:2026-12-17')).toBeUndefined();
  });

  it('supports reminding on the day itself', () => {
    const r = buildReminders({ ...base(), recurring: [sub()] }, { prefs: prefs({ daysBefore: 0 }), now: NOW })[0];
    expect(r.title).toBe('Netflix is charged today');
    expect(new Date(r.at!).getDate()).toBe(19);
  });

  it('ignores paused, income and ended items', () => {
    const d = { ...base(), recurring: [sub({ paused: true }), sub({ id: 'x', kind: 'income' }), sub({ id: 'y', endDate: '2026-12-01' })] };
    expect(buildReminders(d, { prefs: prefs(), now: NOW })).toEqual([]);
  });

  it('hides amounts when asked, for a locked phone', () => {
    const r = buildReminders({ ...base(), recurring: [sub()] }, { prefs: prefs(), hideAmounts: true, now: NOW })[0];
    expect(r.body).not.toMatch(/\d/);
  });

  it('reminds about a card only while money is owed', () => {
    const d = base();
    d.accounts.push({ id: 'card', name: 'HBL card', type: 'card', currency: 'PKR', openingBalance: -20000, color: '#000', dueDay: 25, ...e });
    const r = buildReminders(d, { prefs: prefs(), now: NOW }).filter((x) => x.kind === 'card');
    expect(r[0].id).toBe('card:card:2026-12-25');
    expect(r[0].body).toContain('20,000');
    d.accounts[1].openingBalance = 0;
    expect(buildReminders(d, { prefs: prefs(), now: NOW }).filter((x) => x.kind === 'card')).toEqual([]);
  });

  it('reminds about loans that are due and still open', () => {
    const d = base();
    d.loans = [
      { id: 'a', direction: 'lent', who: 'Ali', currency: 'PKR', principal: 5000, date: '2026-12-01', dueDate: '2026-12-24', ...e },
      { id: 'b', direction: 'borrowed', who: 'Sara', currency: 'PKR', principal: 5000, date: '2026-12-01', dueDate: '2026-12-26', closed: true, ...e },
    ];
    const r = buildReminders(d, { prefs: prefs(), now: NOW }).filter((x) => x.kind === 'loan');
    expect(r).toHaveLength(1);
    expect(r[0].title).toBe('Ali should pay you back tomorrow');
  });

  it('plans the next committee instalments and flags the payout month', () => {
    const d = base();
    d.committees = [{ id: 'c', name: 'Office BC', currency: 'PKR', installment: 10000, members: 6, startMonth: '2026-12', myTurn: 2, dueDay: 5, ...e }];
    const r = buildReminders(d, { prefs: prefs(), now: NOW }).filter((x) => x.kind === 'committee');
    expect(r.map((x) => x.id)).toEqual(['committee:c:2027-01']);
    expect(r[0].body).toContain('payout month');
  });

  it('adds repeating nudges after the dated ones', () => {
    const r = buildReminders(base(), { prefs: prefs({ daily: true, dailyHour: 20, dailyMinute: 30, weekly: true }), now: NOW });
    expect(r.map((x) => x.id)).toEqual(['daily', 'weekly']);
    expect(r[0].repeat).toEqual({ hour: 20, minute: 30 });
    expect(r[1].repeat?.weekday).toBe(1);
  });

  it('never plans more than the phone allows, keeping the repeating ones', () => {
    const many = Array.from({ length: 80 }, (_, i) => sub({ id: `s${i}`, frequency: 'weekly', nextDate: '2026-12-20' }));
    const r = buildReminders({ ...base(), recurring: many }, { prefs: prefs({ daily: true }), now: NOW });
    expect(r.length).toBeLessThanOrEqual(MAX_REMINDERS);
    expect(r.some((x) => x.id === 'daily')).toBe(true);
  });

  it('stays inside the planning window', () => {
    const r = buildReminders({ ...base(), recurring: [sub({ frequency: 'daily', nextDate: '2026-12-18' })] }, { prefs: prefs({ daysBefore: 0 }), now: NOW }).filter((x) => x.kind === 'charge');
    const last = new Date(r[r.length - 1].at!);
    expect((last.getTime() - NOW) / 86400000).toBeLessThanOrEqual(HORIZON_DAYS + 1);
  });

  it('gives the same ids for the same data', () => {
    const d = { ...base(), recurring: [sub()] };
    const ids = (x: ReturnType<typeof buildReminders>) => x.map((y) => y.id);
    expect(ids(buildReminders(d, { prefs: prefs(), now: NOW }))).toEqual(ids(buildReminders(d, { prefs: prefs(), now: NOW })));
  });
});
