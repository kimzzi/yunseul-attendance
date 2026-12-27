import { createClient } from '@supabase/supabase-js';
import { canConnect } from './config';

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

export const supabase = canConnect(url, key) ? createClient(url, key) : null;
