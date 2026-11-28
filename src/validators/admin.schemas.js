import { z } from 'zod';
import { USER_STATUSES } from '../models/user.model.js';
import { emailField, passwordField, nameField } from './auth.schemas.js';

export const userParams = z.object({
  userId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id'),
});

export const listUsersQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().min(1).max(100).optional(),
  status: z.enum(USER_STATUSES).optional(),
});

// Strict: anything other than these two fields (email, passwordHash, ...) is a 400.
export const updateUserSchema = z
  .strictObject({
    status: z.enum(USER_STATUSES).optional(),
    isSuperAdmin: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, 'Nothing to update');

// Used by scripts/seed-superadmin.js. Password is only needed when creating a user.
export const seedSuperAdminSchema = z.object({
  email: emailField,
  password: passwordField.optional(),
  name: nameField.default('Super Admin'),
});
