// Reset a user's password directly in Supabase.
// Usage (from the backend folder):  npm run reset:password
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env (same as the server).
import bcrypt from 'bcrypt';
import readline from 'readline/promises';
import { stdin as input, stdout as output } from 'process';
import { supabase } from '../config/supabase.js';

const rl = readline.createInterface({ input, output });

try {
  const email = (await rl.question('Email [admin@teamlogger.com]: ')).trim() || 'admin@teamlogger.com';
  const password = await rl.question('New password (min 8 chars): ');
  if (password.length < 8) throw new Error('Password must be at least 8 characters.');

  const password_hash = await bcrypt.hash(password, 10);
  const { data, error } = await supabase
    .from('users')
    .update({ password_hash })
    .eq('email', email)
    .select('id,email,role');

  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(`No user found with email ${email}.`);

  console.log(`Password updated for ${data[0].email} (role: ${data[0].role}).`);
  process.exitCode = 0;
} catch (err) {
  console.error('Reset failed:', err.message);
  process.exitCode = 1;
} finally {
  rl.close();
}
