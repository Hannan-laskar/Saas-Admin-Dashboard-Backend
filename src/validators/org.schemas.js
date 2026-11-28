import { z } from 'zod';
import { ORG_ROLES } from '../models/membership.model.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const orgName = z.string().trim().min(1, 'Name is required').max(100);
const role = z.enum(ORG_ROLES);

export const orgParams = z.object({ orgId: objectId });
export const memberParams = z.object({ orgId: objectId, userId: objectId });

export const createOrgSchema = z.object({ name: orgName });

export const updateOrgSchema = z
  .object({ name: orgName.optional() })
  .refine((body) => Object.keys(body).length > 0, 'Nothing to update');

export const addMemberSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email({ error: 'Invalid email address' })),
  role: role.default('member'),
});

export const changeRoleSchema = z.object({ role });
