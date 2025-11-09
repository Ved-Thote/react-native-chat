// config/supabase.js
import { createClient } from '@supabase/supabase-js';

// Replace these with env vars in production
const SUPABASE_URL = 'https://utjodjoucwrrsqwttfem.supabase.co';
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InV0am9kam91Y3dycnNxd3R0ZmVtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDU0NzUsImV4cCI6MjA3NTE4MTQ3NX0.mz2sKyKE6fQNk_uZkGWz1kK1d41KaSfSazrqWM1sTjk';

export const SUPABASE_BUCKET = 'chat-files'; // change if you created a different bucket

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
