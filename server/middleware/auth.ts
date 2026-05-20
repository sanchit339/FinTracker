import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export const authenticateToken = (req: Request, res: Response, next: NextFunction) => {
    console.log('🔐 Auth middleware called for:', req.path);
    console.log('🔐 Authorization header:', req.headers['authorization'] ? 'Present' : 'MISSING');

    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

    if (!token) {
        console.log('❌ No token found in request');
        return res.status(401).json({ error: 'Authentication token required' });
    }

    console.log('🔐 Token extracted, length:', token.length);

    try {
        if (!process.env.JWT_SECRET) {
            throw new Error('JWT_SECRET env variable not set');
        }
        const decoded = jwt.verify(token, process.env.JWT_SECRET) as { userId: number; username: string };
        console.log('✅ Token valid for user:', decoded.userId);
        req.user = decoded;
        next();
    } catch (error: any) {
        console.log('❌ Token validation failed:', error.message);
        return res.status(403).json({ error: 'Invalid or expired token' });
    }
};

export default authenticateToken;
