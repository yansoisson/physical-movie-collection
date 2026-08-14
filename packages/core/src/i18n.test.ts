import { describe, expect, it } from 'vitest';
import {
  createTranslator,
  detectLocale,
  en,
  missingTranslations,
  resolveLocale,
  translate,
} from './i18n/index';
import { dateInputToIso, formatDuration, toDateInputValue } from './i18n/format';

describe('catalogues', () => {
  it('translates every English key into German', () => {
    expect(missingTranslations('de')).toEqual([]);
  });

  it('keeps the same placeholders in both languages', () => {
    const placeholders = (value: string) =>
      [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    const german = createTranslator('de');

    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      const source = placeholders(en[key]);
      const target = placeholders(translate('de', key));
      expect({ key, target }).toEqual({ key, target: source });
      expect(german).toBeTypeOf('function');
    }
  });
});

describe('translate', () => {
  it('fills placeholders', () => {
    expect(translate('en', 'settings.signedInAs', { email: 'a@b.c' })).toBe('Signed in as a@b.c');
  });

  it('uses the singular for a count of one', () => {
    expect(translate('en', 'copy.discs', { count: 1 })).toBe('1 disc');
    expect(translate('en', 'copy.discs', { count: 2 })).toBe('2 discs');
    expect(translate('de', 'copy.discs', { count: 1 })).toBe('1 Disc');
    expect(translate('de', 'copy.discs', { count: 3 })).toBe('3 Discs');
  });

  it('leaves an unknown placeholder visible rather than blanking it', () => {
    expect(translate('en', 'settings.signedInAs', {})).toBe('Signed in as {email}');
  });
});

describe('detectLocale', () => {
  it('picks German only when it is the primary language', () => {
    expect(detectLocale(['de-DE', 'en-US'])).toBe('de');
    expect(detectLocale(['de'])).toBe('de');
    expect(detectLocale(['en-GB', 'de-DE'])).toBe('en');
    expect(detectLocale(['fr-FR'])).toBe('en');
    expect(detectLocale([])).toBe('en');
  });

  it('lets an explicit preference win over the system', () => {
    expect(resolveLocale('en', ['de-DE'])).toBe('en');
    expect(resolveLocale('de', ['en-US'])).toBe('de');
    expect(resolveLocale('system', ['de-AT'])).toBe('de');
  });
});

describe('formatDuration', () => {
  it('reads like a runtime on the back of a case', () => {
    const t = createTranslator('en');
    expect(formatDuration(45, t)).toBe('45 min');
    expect(formatDuration(120, t)).toBe('2 h');
    expect(formatDuration(137, t)).toBe('2 h 17 min');
  });

  it('uses German abbreviations', () => {
    const t = createTranslator('de');
    expect(formatDuration(137, t)).toBe('2 Std. 17 Min.');
  });
});

describe('date input helpers', () => {
  it('keeps the current time when the picked day is today', () => {
    const now = new Date(2026, 7, 14, 21, 30);
    const iso = dateInputToIso(toDateInputValue(now), now);
    expect(new Date(iso).getHours()).toBe(21);
    expect(new Date(iso).getMinutes()).toBe(30);
  });

  it('drops a backdated watch at a plausible evening hour', () => {
    const now = new Date(2026, 7, 14, 9, 0);
    const iso = dateInputToIso('2026-08-01', now);
    const parsed = new Date(iso);
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(7);
    expect(parsed.getDate()).toBe(1);
    expect(parsed.getHours()).toBe(20);
  });
});
