// transactions.transaction_date is TIMESTAMP WITHOUT TIME ZONE.
// The email parser builds a real instant (IST wall time with +05:30), and
// node-postgres writes that Date into a timestamp column using the process
// time zone. Production (Vercel) runs in UTC, so the stored wall clock is UTC.
//
// timestamp AT TIME ZONE 'UTC' yields the true timestamptz instant.
// That instant AT TIME ZONE 'Asia/Kolkata' yields the IST wall clock.
// Do not use AT TIME ZONE 'Asia/Kolkata' alone: on a timestamp without time
// zone that treats the stored UTC clock as if it were already IST.

export const IST_OFFSET_MS = 330 * 60 * 1000;

/** True instant of a stored UTC timestamp. Use when the value is read into JS. */
export const STORED_UTC_INSTANT_SQL = "(t.transaction_date AT TIME ZONE 'UTC')";

/** IST wall-clock timestamp of a stored UTC timestamp. Use for calendar buckets. */
export const STORED_IST_SQL = "((t.transaction_date AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')";

export function istCalendarDate(instant: Date): string {
    return new Date(instant.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function istMonthKey(instant: Date = new Date()): string {
    return istCalendarDate(instant).slice(0, 7);
}

export function istMonthRange(monthKey: string): { start: string; endExclusive: string } {
    const [year, month] = monthKey.split('-').map((value) => parseInt(value, 10));
    const nextYear = month === 12 ? year + 1 : year;
    const nextMonth = month === 12 ? 1 : month + 1;
    const pad = (value: number) => String(value).padStart(2, '0');
    return {
        start: `${year}-${pad(month)}-01`,
        endExclusive: `${nextYear}-${pad(nextMonth)}-01`
    };
}
