import { Router, Request, Response } from 'express';

const router = Router();

let cached: { visitors: number; pageviews: number; expiresAt: number } | null = null;
const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_CONTROL = 'public, s-maxage=300, stale-while-revalidate=600';

function toCount(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}

// Public endpoint: returns the global Vercel Web Analytics visitor count.
router.get('/', async (_req: Request, res: Response) => {
    const token = process.env.VERCEL_ACCESS_TOKEN;
    const projectId = process.env.VERCEL_PROJECT_ID || 'prj_l7s3TUnjMMzNRpEhcTajlw9TQhOs';
    const teamId = process.env.VERCEL_TEAM_ID || 'team_0iRcaRgA8XWuWLqA2udbaNsj';

    if (!token) {
        return res.json({ visitors: null, pageviews: null });
    }

    if (cached && Date.now() < cached.expiresAt) {
        res.setHeader('Cache-Control', CACHE_CONTROL);
        return res.json({ visitors: cached.visitors, pageviews: cached.pageviews });
    }

    try {
        const params = new URLSearchParams({ projectId, teamId });
        const response = await fetch(
            `https://api.vercel.com/v1/query/web-analytics/visits/count?${params.toString()}`,
            { headers: { Authorization: `Bearer ${token}` } }
        );

        if (!response.ok) {
            return res.json({ visitors: null, pageviews: null });
        }

        const body: any = await response.json();
        const payload = body?.data ?? body;
        const visitors = toCount(payload?.visitors);
        const pageviews = toCount(payload?.pageviews);

        if (visitors === null || pageviews === null) {
            return res.json({ visitors: null, pageviews: null });
        }

        cached = { visitors, pageviews, expiresAt: Date.now() + CACHE_TTL_MS };
        res.setHeader('Cache-Control', CACHE_CONTROL);
        return res.json({ visitors, pageviews });
    } catch {
        return res.json({ visitors: null, pageviews: null });
    }
});

export default router;
