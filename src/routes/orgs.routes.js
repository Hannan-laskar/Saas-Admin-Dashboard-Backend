import { Router } from 'express';
import * as orgs from '../controllers/org.controller.js';
import validate from '../middleware/validate.js';
import authenticate from '../middleware/authenticate.js';
import { loadMembership, requireOrgRole } from '../middleware/authorize.js';
import {
  orgParams,
  memberParams,
  createOrgSchema,
  updateOrgSchema,
  addMemberSchema,
  changeRoleSchema,
} from '../validators/org.schemas.js';

const router = Router();

router.use(authenticate);

router.get('/', orgs.listMyOrgs);
router.post('/', validate({ body: createOrgSchema }), orgs.createOrg);

// Per-org routes: validate → loadMembership (404 for non-members) → role check → handler.
router.get('/:orgId', validate({ params: orgParams }), loadMembership, orgs.getOrg);
router.patch(
  '/:orgId',
  validate({ params: orgParams, body: updateOrgSchema }),
  loadMembership,
  requireOrgRole('admin'),
  orgs.updateOrg,
);
router.delete(
  '/:orgId',
  validate({ params: orgParams }),
  loadMembership,
  requireOrgRole('owner'),
  orgs.deleteOrg,
);

router.get('/:orgId/members', validate({ params: orgParams }), loadMembership, orgs.listMembers);
router.post(
  '/:orgId/members',
  validate({ params: orgParams, body: addMemberSchema }),
  loadMembership,
  requireOrgRole('admin'),
  orgs.addMember,
);
router.patch(
  '/:orgId/members/:userId',
  validate({ params: memberParams, body: changeRoleSchema }),
  loadMembership,
  requireOrgRole('admin'),
  orgs.changeMemberRole,
);
// No role gate here: members may remove themselves (leave). The service checks the rest.
router.delete(
  '/:orgId/members/:userId',
  validate({ params: memberParams }),
  loadMembership,
  orgs.removeMember,
);

export default router;
