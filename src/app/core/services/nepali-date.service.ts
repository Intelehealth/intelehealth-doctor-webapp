import { Injectable } from '@angular/core';
import * as bikramSambat from 'bikram-sambat';
import * as moment from 'moment';

const INCOMING_DATE_FORMATS: (string | moment.MomentBuiltinFormat)[] = [
  moment.ISO_8601,
  'YYYY-MM-DDTHH:mm:ss.SSSZZ',
  'YYYY-MM-DDTHH:mm:ssZZ',
  'DD/MM/YYYY hh:mm A',
  'DD/MM/YYYY HH:mm',
  'DD/MM/YYYY'
];

/* Matches strings that carry an explicit zone (trailing Z, +05:45, +0545, ...). */
const EXPLICIT_OFFSET_REGEX = /(?:[zZ]|[+-]\d{2}:?\d{2})$/;

/* 'yyyy-MM-dd HH:mm:ss', 'yyyy-MM-ddTHH:mm:ss.SSS+0530', ... -> [date, time] ignoring any zone suffix. */
const SERVER_WALL_CLOCK_REGEX = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?)/;

export interface NepaliDate {
  year: number;
  month: number;
  day: number;
}

@Injectable({
  providedIn: 'root'
})
export class NepaliDateService {
  /*
   * BS month lengths for 2000-2090 BS: [days in year, Baisakh..Chaitra].
   * Copied from nepali-date-converter@3.4.0 (the library the eZazi mobile app uses)
   * so the web and the app always show the same BS date. Keep the two in sync.
   */
  private readonly BS_MONTHS_DATA: number[][] = [
    [365,30,32,31,32,31,30,30,30,29,30,29,31],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,31,32,32,31,30,30,29,30,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,29,30,31],
    [365,30,32,31,32,31,30,30,30,29,30,29,31],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,31,32,32,31,30,30,29,30,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,29,30,31],
    [365,31,31,31,32,31,31,29,30,30,29,29,31],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,31,32,32,31,30,30,29,30,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,29,30,31],
    [365,31,31,31,32,31,31,29,30,30,29,30,30],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,31,32,32,31,30,30,29,30,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,29,30,31],
    [365,31,31,31,32,31,31,29,30,30,29,30,30],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,32,31,32,31,30,30,29,30,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,30,29,31],
    [365,31,31,31,32,31,31,30,29,30,29,30,30],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,32,31,32,31,30,30,30,29,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,30,29,31],
    [365,31,31,31,32,31,31,30,29,30,29,30,30],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,29,30,31],
    [365,30,32,31,32,31,30,30,30,29,30,29,31],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,31,32,31,32,30,30,29,30,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,29,30,31],
    [365,30,32,31,32,31,30,30,30,29,30,29,31],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,31,32,32,31,30,30,29,30,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,29,30,31],
    [365,30,32,31,32,31,31,29,30,30,29,29,31],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,31,32,32,31,30,30,29,30,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,29,30,31],
    [365,31,31,31,32,31,31,29,30,30,29,30,30],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,31,32,32,31,30,30,29,30,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,29,30,31],
    [365,31,31,31,32,31,31,29,30,30,29,30,30],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,32,31,32,31,30,30,29,30,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,29,30,31],
    [365,31,31,31,32,31,31,30,29,30,29,30,30],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,32,31,32,31,30,30,30,29,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,30,29,31],
    [365,31,31,31,32,31,31,30,29,30,29,30,30],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,32,31,32,31,30,30,30,29,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,30,29,31],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,31,32,31,32,30,30,29,30,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,29,30,31],
    [365,30,32,31,32,31,30,30,30,29,30,29,31],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,31,32,32,31,30,30,29,30,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,29,30,31],
    [365,30,32,31,32,31,31,29,30,29,30,29,31],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,31,32,32,31,30,30,29,30,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,29,30,31],
    [365,31,31,31,32,31,31,29,30,30,29,29,31],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,31,32,32,31,30,30,29,30,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,29,30,31],
    [365,31,31,31,32,31,31,29,30,30,29,30,30],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,32,31,32,31,30,30,29,30,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,29,30,31],
    [365,31,31,31,32,31,31,30,29,30,29,30,30],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,32,31,32,31,30,30,30,29,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,30,29,31],
    [365,31,31,31,32,31,31,30,29,30,29,30,30],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,32,31,32,31,30,30,30,29,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,30,29,31],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [366,31,32,31,32,31,30,30,30,29,29,30,31],
    [365,30,32,31,32,31,30,30,30,29,30,29,31],
    [365,31,31,32,31,31,31,30,29,30,29,30,30],
    [366,31,31,32,31,31,31,30,30,29,30,30,30],
    [365,30,31,32,32,30,31,30,30,29,30,30,30],
    [365,30,32,31,32,31,30,30,30,29,30,30,30],
    [365,30,32,31,32,31,30,30,30,29,30,30,30]
  ];

  private readonly BS_YEAR_START = 2000;
  private readonly REF_AD_YEAR = 1943;
  private readonly REF_AD_MONTH_INDEX = 3;
  private readonly REF_AD_DAY = 14;

  readonly monthNames = [
    'Baisakh',
    'Jestha',
    'Ashadh',
    'Shrawan',
    'Bhadra',
    'Ashwin',
    'Kartik',
    'Mangsir',
    'Poush',
    'Magh',
    'Falgun',
    'Chaitra'
  ];

  /*
   * Parses an incoming date value into a moment in browser-local time, the same
   * way the mobile app shows times in the device's local time.
   * - Date objects and strings with an explicit offset are real instants.
   * - Strings without an offset (e.g. 'DD/MM/YYYY hh:mm A', '2024-05-01') are
   *   already wall-clock values and are returned unchanged.
   */
  toClientMoment(value: any, isNepalClient: boolean, extraFormats: string[] = []): moment.Moment | null {
    if (value === undefined || value === null || value === '') {
      return null;
    }

    if (value instanceof Date || moment.isMoment(value)) {
      const instant = moment(value);
      if (!instant.isValid()) {
        return null;
      }
      return instant.local();
    }

    const text = String(value).trim();
    let parsed = moment(text, [...INCOMING_DATE_FORMATS, ...extraFormats] as any, true);
    if (!parsed.isValid()) {
      const fallback = new Date(text);
      if (Number.isNaN(fallback.getTime())) {
        return null;
      }
      parsed = moment(fallback);
    }

    if (EXPLICIT_OFFSET_REGEX.test(text)) {
      return parsed.local();
    }

    return parsed;
  }

  /*
   * Encounter and obs times are pushed by the mobile app as UTC with no offset
   * ('yyyy-MM-dd HH:mm:ss', see apps/mobile/src/core/utils/datetime.ts), so the
   * database holds UTC wall-clock values. OpenMRS REST then labels them with the
   * server's own zone (e.g. '...T15:49:00.000+0530'), which made the web show UTC.
   * For Nepal, read the wall-clock digits as UTC and convert to browser-local time,
   * so the web shows the same time as the app (device-local time).
   */
  toServerMoment(value: any, isNepalClient: boolean): moment.Moment | null {
    if (!isNepalClient || value === undefined || value === null || value === '' || value instanceof Date) {
      return this.toClientMoment(value, isNepalClient);
    }

    const match = SERVER_WALL_CLOCK_REGEX.exec(String(value).trim());
    if (!match) {
      return this.toClientMoment(value, isNepalClient);
    }

    const utc = moment.utc(`${match[1]}T${match[2]}`, ['YYYY-MM-DDTHH:mm:ss.SSS', 'YYYY-MM-DDTHH:mm:ss', 'YYYY-MM-DDTHH:mm'], true);
    return utc.isValid() ? utc.local() : this.toClientMoment(value, isNepalClient);
  }

  /*
   * Rewrites a mobile-app obsDatetime (UTC digits labelled with the server zone)
   * as a real UTC ISO string, e.g. '2026-12-01T16:05:15.000+0530' becomes
   * '2026-12-01T16:05:15.000Z'. The date pipe and sorting then treat it as the
   * correct instant. Non-Nepal clients and unparseable values are returned as is.
   */
  serverUtcToIso(value: any, isNepalClient: boolean): any {
    if (!isNepalClient || value === undefined || value === null || value === '' || value instanceof Date) {
      return value;
    }
    const match = SERVER_WALL_CLOCK_REGEX.exec(String(value).trim());
    if (!match) {
      return value;
    }
    const utc = moment.utc(`${match[1]}T${match[2]}`, ['YYYY-MM-DDTHH:mm:ss.SSS', 'YYYY-MM-DDTHH:mm:ss', 'YYYY-MM-DDTHH:mm'], true);
    return utc.isValid() ? utc.toISOString() : value;
  }

  /* Formats a date as BS for Nepal, otherwise with the given Gregorian format. */
  formatClientDate(value: any, isNepalClient: boolean, gregorianFormat = 'YYYY/MM/DD'): string {
    return this.formatMomentDate(this.toClientMoment(value, isNepalClient), isNepalClient, gregorianFormat);
  }

  /* Formats the time part in browser-local time. */
  formatClientTime(value: any, isNepalClient: boolean, timeFormat = 'hh:mm a', extraFormats: string[] = []): string {
    const m = this.toClientMoment(value, isNepalClient, extraFormats);
    return m ? m.format(timeFormat) : '';
  }

  formatClientDateTime(value: any, isNepalClient: boolean, timeFormat = 'hh:mm a', gregorianFormat = 'YYYY/MM/DD'): string {
    return this.formatMomentDateTime(this.toClientMoment(value, isNepalClient), isNepalClient, timeFormat, gregorianFormat);
  }

  /* Original behaviour: BS of the browser-local date plus browser-local time, no Nepal conversion. */
  formatLocalDateTime(value: any, isNepalClient: boolean, timeFormat = 'hh:mm a', gregorianFormat = 'YYYY/MM/DD'): string {
    return this.formatMomentDateTime(this.toClientMoment(value, false), isNepalClient, timeFormat, gregorianFormat);
  }

  /* Same as the client formatters, for OpenMRS encounterDatetime / obsDatetime values. */
  formatServerDate(value: any, isNepalClient: boolean, gregorianFormat = 'YYYY/MM/DD'): string {
    return this.formatMomentDate(this.toServerMoment(value, isNepalClient), isNepalClient, gregorianFormat);
  }

  formatServerTime(value: any, isNepalClient: boolean, timeFormat = 'HH:mm'): string {
    const m = this.toServerMoment(value, isNepalClient);
    return m ? m.format(timeFormat) : '';
  }

  formatServerDateTime(value: any, isNepalClient: boolean, timeFormat = 'hh:mm a', gregorianFormat = 'YYYY/MM/DD'): string {
    return this.formatMomentDateTime(this.toServerMoment(value, isNepalClient), isNepalClient, timeFormat, gregorianFormat);
  }

  private formatMomentDate(m: moment.Moment | null, isNepalClient: boolean, gregorianFormat: string): string {
    if (!m) {
      return '';
    }

    if (isNepalClient) {
      const bsDate = this.gregorianToBs(new Date(m.year(), m.month(), m.date(), 12, 0, 0, 0));
      if (bsDate) {
        return this.formatBsDate(bsDate);
      }
    }

    return m.format(gregorianFormat);
  }

  private formatMomentDateTime(m: moment.Moment | null, isNepalClient: boolean, timeFormat: string, gregorianFormat: string): string {
    if (!m) {
      return '';
    }
    return `${this.formatMomentDate(m, isNepalClient, gregorianFormat)} ${m.format(timeFormat)}`.trim();
  }

  getTodayBs(): NepaliDate | null {
    return this.gregorianToBs(new Date());
  }

  getSupportedBsYears(maxYear?: number): number[] {
    const endYear = maxYear || (this.BS_YEAR_START + this.BS_MONTHS_DATA.length - 1);
    const years: number[] = [];

    for (let year = endYear; year >= this.BS_YEAR_START; year--) {
      years.push(year);
    }

    return years;
  }

  getDaysInBsMonth(bsYear: number, bsMonth: number): number {
    const yearIndex = bsYear - this.BS_YEAR_START;

    if (!this.BS_MONTHS_DATA[yearIndex] || bsMonth < 1 || bsMonth > 12) {
      return 30;
    }

    return this.BS_MONTHS_DATA[yearIndex][bsMonth];
  }

  bsToGregorian(bsYear: number, bsMonth: number, bsDay: number): Date | null {
    const yearIndex = bsYear - this.BS_YEAR_START;

    if (!this.BS_MONTHS_DATA[yearIndex] || bsMonth < 1 || bsMonth > 12) {
      return this.bsToGregorianFallback(bsYear, bsMonth, bsDay);
    }

    const daysInMonth = this.getDaysInBsMonth(bsYear, bsMonth);
    if (bsDay < 1 || bsDay > daysInMonth) {
      return null;
    }

    let totalDays = 0;

    for (let year = 0; year < yearIndex; year++) {
      totalDays += this.BS_MONTHS_DATA[year][0];
    }

    for (let month = 1; month < bsMonth; month++) {
      totalDays += this.BS_MONTHS_DATA[yearIndex][month];
    }

    totalDays += (bsDay - 1);

    const adDate = new Date(this.REF_AD_YEAR, this.REF_AD_MONTH_INDEX, this.REF_AD_DAY, 12, 0, 0, 0);
    adDate.setDate(adDate.getDate() + totalDays);
    adDate.setHours(12, 0, 0, 0);

    return adDate;
  }

  gregorianToBs(gregorianDate: Date | string): NepaliDate | null {
    const target = this.normalizeDate(gregorianDate);

    if (!target) {
      return null;
    }

    /*
     * Count calendar days in UTC. Using local times here loses a day in
     * Asia/Kathmandu, whose offset changed from +05:30 (1943) to +05:45.
     */
    const refDayUtc = Date.UTC(this.REF_AD_YEAR, this.REF_AD_MONTH_INDEX, this.REF_AD_DAY);
    const targetDayUtc = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate());
    const diffDays = Math.round((targetDayUtc - refDayUtc) / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      return null;
    }

    let remaining = diffDays;
    let yearIndex = 0;
    let bsYear = this.BS_YEAR_START;

    while (yearIndex < this.BS_MONTHS_DATA.length && remaining >= this.BS_MONTHS_DATA[yearIndex][0]) {
      remaining -= this.BS_MONTHS_DATA[yearIndex][0];
      bsYear += 1;
      yearIndex += 1;
    }

    if (yearIndex >= this.BS_MONTHS_DATA.length) {
      return this.gregorianToBsFallback(target);
    }

    let bsMonth = 1;
    let bsDay = 1;

    for (let month = 1; month <= 12; month++) {
      const daysInMonth = this.BS_MONTHS_DATA[yearIndex][month];
      if (remaining < daysInMonth) {
        bsMonth = month;
        bsDay = remaining + 1;
        break;
      }
      remaining -= daysInMonth;
    }

    return {
      year: bsYear,
      month: bsMonth,
      day: bsDay
    };
  }

  formatBsDate(date: NepaliDate | null): string {
    if (!date) {
      return '';
    }

    return `${this.pad(date.day)} ${this.monthNames[date.month - 1]} ${date.year} BS`;
  }

  toGregorianIsoString(date: Date | null): string | null {
    if (!date) {
      return null;
    }

    const year = date.getFullYear();
    const month = this.pad(date.getMonth() + 1);
    const day = this.pad(date.getDate());

    return `${year}-${month}-${day}`;
  }

  private normalizeDate(value: Date | string): Date | null {
    if (!value) {
      return null;
    }

    const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);

    if (Number.isNaN(date.getTime())) {
      return null;
    }

    date.setHours(12, 0, 0, 0);
    return date;
  }

  private gregorianToBsFallback(date: Date): NepaliDate | null {
    try {
      const adDateText = `${date.getFullYear()}-${this.pad(date.getMonth() + 1)}-${this.pad(date.getDate())}`;
      const converted = bikramSambat.toBik(adDateText);

      if (!converted || !converted.year || !converted.month || !converted.day) {
        return null;
      }

      return {
        year: converted.year,
        month: converted.month,
        day: converted.day
      };
    } catch {
      return null;
    }
  }

  private bsToGregorianFallback(bsYear: number, bsMonth: number, bsDay: number): Date | null {
    try {
      const converted = bikramSambat.toGreg(bsYear, bsMonth, bsDay);

      if (!converted || !converted.year || !converted.month || !converted.day) {
        return null;
      }

      return new Date(converted.year, converted.month - 1, converted.day, 12, 0, 0, 0);
    } catch {
      return null;
    }
  }

  private pad(value: number): string {
    return value.toString().padStart(2, '0');
  }
}
