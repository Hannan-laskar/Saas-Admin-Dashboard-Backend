import { z } from 'zod';

export const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Invalid email address' }));
export const passwordField = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128);
export const nameField = z.string().trim().min(1, 'Name is required').max(100);

export const registerSchema = z.object({
  email: emailField,
  password: passwordField,
  name: nameField,
  orgName: z.string().trim().min(1).max(100).optional(),
});

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, 'Password is required').max(128),
});
