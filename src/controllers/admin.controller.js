import * as adminService from '../services/admin.service.js';

export async function listUsers(req, res) {
  res.json(await adminService.listUsers(req.validated.query));
}

export async function updateUser(req, res) {
  const user = await adminService.updateUser(req.user, req.validated.params.userId, req.body);
  res.json({ user });
}
