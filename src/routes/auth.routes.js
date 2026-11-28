import { Router } from 'express';
import * as auth from '../controllers/auth.controller.js';
import validate from '../middleware/validate.js';
import authenticate from '../middleware/authenticate.js';
import { authRateLimiter, requireTrustedOrigin } from '../middleware/security.js';
import { registerSchema, loginSchema } from '../validators/auth.schemas.js';

const router = Router();

router.post('/register', authRateLimiter, validate({ body: registerSchema }), auth.register);
router.post('/login', authRateLimiter, validate({ body: loginSchema }), auth.login);
router.post('/refresh', requireTrustedOrigin, auth.refresh);
router.post('/logout', requireTrustedOrigin, auth.logout);
router.post('/logout-all', authenticate, auth.logoutAll);
router.get('/me', authenticate, auth.me);

export default router;
