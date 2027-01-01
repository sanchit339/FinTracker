import { createHash } from 'node:crypto';
import { PoolClient } from 'pg';
import pool from '../config/database.js';
import { buildPatternFindings, Transaction, PatternFinding } from './patternEngine.js';
import { buildTransactionClusters, MIN_CLUSTER_DEBITS, TransactionCluster } from './clusterEngine.js';
import ensureInsightsSchema from './insightsSchema.js';
import { isRepaymentTransaction } from './creditCardRepayment.js';
import { STORED_IST_SQL, STORED_UTC_INSTANT_SQL } from './istTime.js';

const REPORT_VERSION = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const CLUSTER_REBUILD_INTERVAL_MS = 7 * DAY_MS;
const WINDOW_DAYS = 120;

const round = (value: number, digits: number = 2): number => {
    const factor = 10 ** digits;
    return Math.round((value + Number.EPSILON) * factor) / factor;
};

const toNumber = (value: any): number => {
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
};

const normalizeMerchantKey = (transaction: Transaction): string => {
    const raw = String(transaction.merchant || transaction.description || 'unknown')
        .toLowerCase()
        .replace(/payment to|payment from|upi|vpa|txn|transaction|received|debited|credited/g, ' ')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    if (!raw) {
        return 'unknown';
    }

    return raw.split(' ').slice(0, 4).join(' ');
};

interface IstParts {
    year: number;
    month: number;
    day: number;
}

const getIstParts = (date: Date = new Date()): IstParts => {
    const formatter = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    });

    const parts = formatter.formatToParts(date);
    const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));

    return {
        year: parseInt(lookup.year, 10),
        month: parseInt(lookup.month, 10),
        day: parseInt(lookup.day, 10)
    };
};

interface MonthBounds {
    monthKey: string;
    start: Date;
    end: Date;
}

const getMonthBounds = (monthValue: string | null): MonthBounds => {
    if (monthValue !== null && !/^\d{4}-\d{2}$/.test(monthValue)) {
        throw new Error('Invalid month. Expected YYYY-MM format');
    }

    let year: number;
    let month: number;

    if (monthValue) {
        const parts = monthValue.split('-').map((value) => parseInt(value, 10));
        year = parts[0];
        month = parts[1];
    } else {
        const today = getIstParts();
        year = today.year;
        month = today.month;
    }

    if (year < 1 || !Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
        throw new Error('Invalid month. Expected YYYY-MM format');
    }

    const nextYear = month === 12 ? year + 1 : year;
    const nextMonth = month === 12 ? 1 : month + 1;

    const start = new Date(`${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01T00:00:00+05:30`);
    const end = new Date(new Date(`${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-01T00:00:00+05:30`).getTime() - 1);

    return {
        monthKey: `${year}-${String(month).padStart(2, '0')}`,
        start,
        end
    };
};

const getPreviousMonthBounds = (monthBounds: MonthBounds): MonthBounds => {
    const [year, month] = monthBounds.monthKey.split('-').map((value) => parseInt(value, 10));

    const previousYear = month === 1 ? year - 1 : year;
    const previousMonth = month === 1 ? 12 : month - 1;

    return getMonthBounds(`${String(previousYear).padStart(4, '0')}-${String(previousMonth).padStart(2, '0')}`);
};

const parseMaybeJson = (value: any, fallback: any): any => {
    if (value === null || value === undefined) {
        return fallback;
    }

    if (typeof value === 'object') {
        return value;
    }

    try {
        return JSON.parse(value);
    } catch (error) {
        return fallback;
    }
};

const calendarDate = (instant: Date) =>
    new Date(instant.getTime() + 330 * 60000).toISOString().slice(0, 10);

// Analytics compares the stored TIMESTAMP against calendar dates. Keep those
// boundaries independent of the application server's local time zone.
export function reportWindow(month: string | null, now: Date) {
    const bounds = getMonthBounds(month);
    if (!Number.isFinite(bounds.end.getTime()) || bounds.monthKey < '1000-01' || bounds.start > now) throw new Error('Invalid month. Choose the current month or earlier.');
    // Match Analytics: the selected month includes the whole IST month,
    // including dates later in the current month.
    const through = calendarDate(bounds.end);
    const until = new Date(new Date(through + 'T00:00:00+05:30').getTime() + DAY_MS);
    const start = new Date(until.getTime() - WINDOW_DAYS * DAY_MS);
    return { bounds, start, until, through };
}

type ReportWindow = ReturnType<typeof reportWindow>;

async function loadInputs(userId: number, window: ReportWindow) {
    const { rows } = await pool.query<Transaction>(
        `SELECT t.id, t.amount, t.type, t.description, t.merchant,
                ${STORED_UTC_INSTANT_SQL} AS transaction_date,
                c.name AS category_name,
                (c.user_id IS NULL AND COALESCE(c.is_system, FALSE)) AS category_is_system
         FROM transactions t
         LEFT JOIN categories c ON t.category_id = c.id
         WHERE t.user_id = $1 AND ${STORED_IST_SQL} >= $2::timestamp AND ${STORED_IST_SQL} < $3::timestamp
         ORDER BY t.transaction_date, t.id`,
        [userId, calendarDate(window.start), calendarDate(window.until)]
    );
    // Edits and deletions don't necessarily advance the transaction ID cursor.
    const inputKey = createHash('sha256').update(JSON.stringify(rows)).digest('hex');
    return { rows, inputKey };
}

async function latestReport(userId: number, month: string) {
    const result = await pool.query(
        `SELECT s.summary, s.patterns, s.clusters, s.generated_at,
                r.id AS run_id, r.status AS run_status, r.trigger_source, r.completed_at
         FROM insight_snapshots s
         JOIN insight_runs r ON r.id = s.run_id AND r.user_id = s.user_id
         WHERE s.user_id = $1 AND s.summary->>'month' = $2 AND r.status = 'SUCCESS'
         ORDER BY s.generated_at DESC, s.id DESC LIMIT 1`,
        [userId, month]
    );
    return result.rows[0];
}

const isExpense = (t: Transaction) =>
    t.type === 'DEBIT' && t.category_name !== 'Investment' && !isRepaymentTransaction(t);

interface SummaryParams {
    transactions: Transaction[];
    monthBounds: MonthBounds;
    newTransactionsCount: number;
    generatedAt: Date;
}

export const buildSummary = ({ transactions, monthBounds, newTransactionsCount, generatedAt }: SummaryParams) => {
    const periodTransactions = transactions.filter((transaction) => {
        const date = new Date(transaction.transaction_date);
        return date >= monthBounds.start && date <= monthBounds.end;
    });

    const financialTransactions = periodTransactions.filter((transaction) => !isRepaymentTransaction(transaction));
    const debitTransactions = periodTransactions.filter(isExpense);
    const creditTransactions = financialTransactions.filter((transaction) => transaction.type === 'CREDIT');

    const totalExpenses = debitTransactions.reduce((sum, transaction) => sum + toNumber(transaction.amount), 0);
    const totalIncome = creditTransactions.reduce((sum, transaction) => sum + toNumber(transaction.amount), 0);

    const daysWithSpend = new Set(
        debitTransactions.map((transaction) => {
            const date = new Date(transaction.transaction_date);
            return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
        })
    ).size;

    const categoryTotals = new Map<string, number>();
    const merchantTotals = new Map<string, number>();

    for (const transaction of debitTransactions) {
        const category = transaction.category_name || 'Uncategorized';
        categoryTotals.set(category, (categoryTotals.get(category) || 0) + toNumber(transaction.amount));

        const merchant = normalizeMerchantKey(transaction);
        merchantTotals.set(merchant, (merchantTotals.get(merchant) || 0) + toNumber(transaction.amount));
    }

    const topCategory = [...categoryTotals.entries()].sort((a, b) => b[1] - a[1])[0];
    const topMerchant = [...merchantTotals.entries()].sort((a, b) => b[1] - a[1])[0];

    const previousBounds = getPreviousMonthBounds(monthBounds);
    const previousMonthExpenses = transactions
        .filter(isExpense)
        .filter((transaction) => {
            const date = new Date(transaction.transaction_date);
            return date >= previousBounds.start && date <= previousBounds.end;
        })
        .reduce((sum, transaction) => sum + toNumber(transaction.amount), 0);

    const expenseTrendPct = previousMonthExpenses > 0
        ? ((totalExpenses - previousMonthExpenses) / previousMonthExpenses) * 100
        : null;

    return {
        month: monthBounds.monthKey,
        totalIncome: round(totalIncome, 2),
        totalExpenses: round(totalExpenses, 2),
        netSavings: round(totalIncome - totalExpenses, 2),
        transactionCount: financialTransactions.length,
        totalInvested: round(financialTransactions
            .filter(t => t.type === 'DEBIT' && t.category_name === 'Investment')
            .reduce((sum, t) => sum + toNumber(t.amount), 0), 2),
        debitTransactionCount: debitTransactions.length,
        creditTransactionCount: creditTransactions.length,
        avgDailySpend: round(daysWithSpend > 0 ? totalExpenses / daysWithSpend : 0, 2),
        daysWithSpend,
        topCategory: topCategory ? { name: topCategory[0], amount: round(topCategory[1], 2) } : null,
        topMerchant: topMerchant ? { name: topMerchant[0], amount: round(topMerchant[1], 2) } : null,
        expenseTrendPct: expenseTrendPct === null ? null : round(expenseTrendPct, 2),
        newTransactionsProcessed: newTransactionsCount,
        generatedAt: generatedAt.toISOString()
    };
};

const insertPatternFindings = async (client: PoolClient, userId: number, runId: number, patterns: PatternFinding[]): Promise<void> => {
    for (const pattern of patterns) {
        await client.query(
            `INSERT INTO pattern_findings
                (user_id, run_id, pattern_type, title, description, confidence, impact_score, metadata)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
            [
                userId,
                runId,
                pattern.patternType,
                pattern.title,
                pattern.description,
                round(pattern.confidence, 2),
                round(pattern.impactScore || 0, 2),
                JSON.stringify(pattern.metadata || {})
            ]
        );
    }
};

const insertClusters = async (client: PoolClient, userId: number, runId: number, clusters: TransactionCluster[]): Promise<void> => {
    for (const cluster of clusters) {
        const clusterResult = await client.query(
            `INSERT INTO transaction_clusters
                (user_id, run_id, cluster_key, label, description, transaction_count, avg_amount, total_amount, metadata)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
             RETURNING id`,
            [
                userId,
                runId,
                cluster.key,
                cluster.label,
                cluster.description,
                cluster.transactionCount,
                cluster.avgAmount,
                cluster.totalAmount,
                JSON.stringify(cluster.metadata || {})
            ]
        );

        const clusterId = clusterResult.rows[0].id;

        for (const member of cluster.members || []) {
            await client.query(
                `INSERT INTO transaction_cluster_members
                    (user_id, run_id, cluster_id, transaction_id, distance)
                 VALUES ($1, $2, $3, $4, $5)`,
                [userId, runId, clusterId, member.transactionId, member.distance]
            );
        }
    }
};

export interface HybridInsightsOptions {
    triggerSource?: string;
    month?: string | null;
    forceClusterRebuild?: boolean;
}

class InsightsService {
    async runHybridInsightsForUser(userId: number, options: HybridInsightsOptions = {}) {
        const triggerSource = options.triggerSource || 'manual';
        const monthValue = options.month || null;
        const forceClusterRebuild = options.forceClusterRebuild === true;

        await ensureInsightsSchema();

        const now = new Date();
        const window = reportWindow(monthValue, now);
        const { bounds: monthBounds, start: windowStart } = window;

        let runId: number;
        const historical = monthBounds.end < now;
        let newTransactionsCount = 0;
        let maxTransactionId = 0;
        const startedAtMs = Date.now();

        const lockClient = await pool.connect();
        try {
            await lockClient.query('BEGIN');

            await lockClient.query(
                `INSERT INTO insight_user_state (user_id)
                 VALUES ($1)
                 ON CONFLICT (user_id) DO NOTHING`,
                [userId]
            );

            const stateResult = await lockClient.query(
                `SELECT last_processed_transaction_id
                 FROM insight_user_state
                 WHERE user_id = $1
                 FOR UPDATE`,
                [userId]
            );

            const state = stateResult.rows[0];

            const maxTransactionResult = await lockClient.query(
                `SELECT COALESCE(MAX(id), 0) AS max_id
                 FROM transactions
                 WHERE user_id = $1`,
                [userId]
            );

            maxTransactionId = parseInt(maxTransactionResult.rows[0].max_id, 10) || 0;

            const newTransactionsResult = await lockClient.query(
                `SELECT COUNT(*) AS count
                 FROM transactions
                 WHERE user_id = $1
                 AND id > $2`,
                [userId, parseInt(state.last_processed_transaction_id as any, 10) || 0]
            );

            // A historical report must not consume the next scheduled run's cursor.
            newTransactionsCount = historical ? 0 : parseInt(newTransactionsResult.rows[0].count, 10) || 0;

            const runResult = await lockClient.query(
                `INSERT INTO insight_runs
                    (user_id, trigger_source, window_start, window_end, new_transactions_count, status)
                 VALUES ($1, $2, $3, $4, $5, 'IN_PROGRESS')
                 RETURNING id`,
                [userId, triggerSource, calendarDate(windowStart), calendarDate(window.until), newTransactionsCount]
            );

            runId = runResult.rows[0].id;

            await lockClient.query('COMMIT');
        } catch (error) {
            await lockClient.query('ROLLBACK');
            throw error;
        } finally {
            lockClient.release();
        }

        try {
            const { rows: transactions, inputKey } = await loadInputs(userId, window);
            const debits = transactions.filter(isExpense);
            const patternFindings = buildPatternFindings(debits, window.until);
            const previous = forceClusterRebuild || debits.length < MIN_CLUSTER_DEBITS
                ? null : await latestReport(userId, monthBounds.monthKey);
            const cached = previous?.summary;
            const reuse = cached?.reportVersion === REPORT_VERSION && cached.inputKey === inputKey
                && now.getTime() - Date.parse(cached.clusterBuiltAt) < CLUSTER_REBUILD_INTERVAL_MS
                && Array.isArray(previous.clusters) && previous.clusters.length > 0;
            const clusterResult = reuse
                ? { clusters: previous.clusters, skipped: true, reason: 'Unchanged spending groups reused' }
                : buildTransactionClusters(debits);
            const clusters: TransactionCluster[] = clusterResult.clusters;
            const shouldRebuildClusters = !clusterResult.skipped;
            const summary = {
                ...buildSummary({ transactions, monthBounds, newTransactionsCount, generatedAt: now }),
                reportVersion: REPORT_VERSION,
                inputKey,
                windowStart: calendarDate(windowStart),
                windowThrough: window.through,
                windowDebitCount: debits.length,
                minimumDebits: MIN_CLUSTER_DEBITS,
                clusterBuiltAt: reuse ? cached.clusterBuiltAt : clusters.length ? now.toISOString() : null,
                clustersReused: reuse
            };

            const saveClient = await pool.connect();
            try {
                await saveClient.query('BEGIN');

                await insertPatternFindings(saveClient, userId, runId, patternFindings);

                if (shouldRebuildClusters && clusters.length > 0) {
                    await insertClusters(saveClient, userId, runId, clusters);
                }

                await saveClient.query(
                    `INSERT INTO insight_snapshots
                        (user_id, run_id, period_start, period_end, summary, patterns, clusters)
                     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb)`,
                    [
                        userId,
                        runId,
                        calendarDate(monthBounds.start),
                        calendarDate(monthBounds.end) + ' 23:59:59.999',
                        JSON.stringify(summary),
                        JSON.stringify(patternFindings),
                        JSON.stringify(clusters)
                    ]
                );

                await saveClient.query(
                    `UPDATE insight_user_state
                     SET last_processed_transaction_id = GREATEST(last_processed_transaction_id, $2),
                         last_run_at = $3,
                         last_cluster_rebuild_at = CASE WHEN $4 THEN $3 ELSE last_cluster_rebuild_at END,
                         updated_at = $3
                     WHERE user_id = $1`,
                    [userId, historical ? 0 : maxTransactionId, now, shouldRebuildClusters && !historical]
                );

                await saveClient.query(
                    `UPDATE insight_runs
                     SET status = 'SUCCESS',
                         completed_at = $2,
                         duration_ms = $3
                     WHERE id = $1`,
                    [runId, now, Date.now() - startedAtMs]
                );

                await saveClient.query('COMMIT');
            } catch (error) {
                await saveClient.query('ROLLBACK');
                throw error;
            } finally {
                saveClient.release();
            }

            return {
                success: true,
                runId,
                triggerSource,
                month: monthBounds.monthKey,
                newTransactionsCount,
                patternCount: patternFindings.length,
                clusterCount: clusters.length,
                clusterRebuilt: shouldRebuildClusters,
                clusterSkippedReason: clusterResult.reason || null,
                generatedAt: now.toISOString()
            };
        } catch (error: any) {
            await pool.query(
                `UPDATE insight_runs
                 SET status = 'FAILED',
                     error_message = $2,
                     completed_at = $3,
                     duration_ms = $4
                 WHERE id = $1`,
                [runId, error.message, new Date(), Date.now() - startedAtMs]
            );

            throw error;
        }
    }

    async getSnapshotForMonth(userId: number, monthValue: string | null) {
        await ensureInsightsSchema();

        const window = reportWindow(monthValue, new Date());
        const month = window.bounds.monthKey;
        const row = await latestReport(userId, month);
        if (!row) return { available: false, month };
        // Legacy reports included investments and could use a different month.
        if (row.summary?.reportVersion !== REPORT_VERSION) {
            return { available: false, month, needsRefresh: true };
        }
        const { inputKey: savedKey, ...summary } = row.summary;
        const stale = summary.windowThrough !== window.through
            || savedKey !== (await loadInputs(userId, window)).inputKey;
        return {
            available: true,
            month,
            stale,
            generatedAt: summary.generatedAt,
            run: {
                id: row.run_id,
                status: row.run_status,
                triggerSource: row.trigger_source,
                completedAt: row.completed_at
            },
            summary,
            patterns: parseMaybeJson(row.patterns, []),
            clusters: parseMaybeJson(row.clusters, [])
        };
    }

    async getStatus(userId: number) {
        await ensureInsightsSchema();

        const [runResult, stateResult, snapshotResult] = await Promise.all([
            pool.query(
                `SELECT id, status, trigger_source, new_transactions_count, started_at, completed_at, error_message
                 FROM insight_runs
                 WHERE user_id = $1
                 ORDER BY started_at DESC, id DESC
                 LIMIT 1`,
                [userId]
            ),
            pool.query(
                `SELECT last_processed_transaction_id, last_run_at, last_cluster_rebuild_at, updated_at
                 FROM insight_user_state
                 WHERE user_id = $1`,
                [userId]
            ),
            pool.query(
                `SELECT generated_at, period_start, period_end
                 FROM insight_snapshots
                 WHERE user_id = $1
                 ORDER BY generated_at DESC
                 LIMIT 1`,
                [userId]
            )
        ]);

        return {
            latestRun: runResult.rows[0] || null,
            state: stateResult.rows[0] || null,
            latestSnapshot: snapshotResult.rows[0] || null
        };
    }
}

export default new InsightsService();
