import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';
import authRoutes from './routes/auth.js';
import bankingRoutes from './routes/banking.js';
import dashboardRoutes from './routes/dashboard.js';
import gmailRoutes from './routes/gmail.js';
import analyticsRoutes from './routes/analytics.js';
import cronRoutes from './routes/cron.js';
import insightsRoutes from './routes/insights.js';
import visitorRoutes from './routes/visitors.js';
import { authenticateToken } from './middleware/auth.js';

dotenv.config();

const app = express();

// Behind Vercel/other reverse proxies in production, use the first forwarded IP.
if (process.env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
}

// Security middleware
app.use(helmet());
app.use(cors({
    origin: process.env.NODE_ENV === 'production'
        ? process.env.FRONTEND_URL
        : ['http://localhost:5173', 'http://frontend:5173'],
    credentials: true
}));

// Rate limiting - more permissive in development
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: process.env.NODE_ENV === 'production' ? 100 : 1000, // 1000 in dev, 100 in prod
    message: 'Too many requests from this IP, please try again later.'
});
app.use('/api/', limiter);

// Body parsing middleware with size limits to prevent DoS
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// Health check endpoint
app.get('/health', (req: Request, res: Response) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/dashboard', authenticateToken, dashboardRoutes);
app.use('/api/banking', authenticateToken, bankingRoutes);
app.use('/api/gmail', gmailRoutes); // Auth handled per-route (callback needs to be public)
app.use('/api/analytics', authenticateToken, analyticsRoutes);
app.use('/api/insights', insightsRoutes);
app.use('/api/visitors', visitorRoutes); // Public - global visitor count
app.use('/api/cron', cronRoutes); // No auth - protected by CRON_SECRET

// Error handling middleware
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    console.error('Error:', err);
    res.status(err.status || 500).json({
        error: {
            message: err.message || 'Internal server error',
            ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
        }
    });
});

// Start server only when running directly (not as a Vercel serverless function)
if (process.env.VERCEL !== '1') {
    const PORT = process.env.PORT || 3000;
    app.listen(PORT as number, '0.0.0.0', () => {
        console.log(`✅ Backend server running on port ${PORT}`);
        console.log(`📊 Environment: ${process.env.NODE_ENV || 'development'}`);
    });
}

export default app;
