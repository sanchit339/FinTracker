import { Router, Request, Response, NextFunction } from 'express';
import authenticateToken from '../middleware/auth.js';
import insightsService from '../services/insightsService.js';
import { isHybridInsightsEnabled } from '../config/features.js';

const router = Router();

router.use(authenticateToken);

router.use((req: Request, res: Response, next: NextFunction) => {
    if (!isHybridInsightsEnabled()) {
        return res.status(404).json({
            error: 'Insights feature is disabled'
        });
    }

    return next();
});

router.get('/status', async (req: Request, res: Response) => {
    try {
        const userId = req.user?.userId;
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const status = await insightsService.getStatus(userId);

        res.json(status);
    } catch (error) {
        console.error('Insights status error:', error);
        res.status(500).json({ error: 'Failed to fetch insights status' });
    }
});

router.get('/snapshot', async (req: Request, res: Response) => {
    try {
        const userId = req.user?.userId;
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const { month } = req.query;

        const snapshot = await insightsService.getSnapshotForMonth(userId, typeof month === 'string' ? month : null);
        res.json(snapshot);
    } catch (error: any) {
        console.error('Insights snapshot error:', error);

        if (error.message.includes('Invalid month')) {
            return res.status(400).json({ error: error.message });
        }

        res.status(500).json({ error: 'Failed to fetch insights snapshot' });
    }
});

router.post('/run', async (req: Request, res: Response) => {
    try {
        const userId = req.user?.userId;
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const { forceClusterRebuild = false, month } = req.body || {};

        const result = await insightsService.runHybridInsightsForUser(userId, {
            triggerSource: 'manual',
            forceClusterRebuild: forceClusterRebuild === true,
            month: typeof month === 'string' ? month : null
        });

        res.json(result);
    } catch (error: any) {
        console.error('Insights manual run error:', error);

        if (error.message.includes('Invalid month')) {
            return res.status(400).json({ error: error.message });
        }

        res.status(500).json({ error: 'Failed to run insights computation' });
    }
});

export default router;
