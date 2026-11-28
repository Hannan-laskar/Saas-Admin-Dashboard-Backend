import { Router } from 'express';
import * as admin from '../controllers/admin.controller.js';
import validate from '../middleware/validate.js';
import authenticate from '../middleware/authenticate.js';
import { requireSuperAdmin } from '../middleware/authorize.js';
import { userParams, listUsersQuery, updateUserSchema } from '../validators/admin.schemas.js';

const router = Router();

// Platform administration: super admins only.
router.use(authenticate, requireSuperAdmin);

router.get('/users', validate({ query: listUsersQuery }), admin.listUsers);
router.patch(
  '/users/:userId',
  validate({ params: userParams, body: updateUserSchema }),
  admin.updateUser,
);

export default router;
