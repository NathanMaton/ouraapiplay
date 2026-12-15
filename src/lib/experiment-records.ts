import type { SupabaseClient } from '@supabase/supabase-js';

export function getExperimentRecords(admin: SupabaseClient, userId: string) {
  return [
    admin.from('hl_observations').select('*').eq('user_id', userId)
      .order('recorded_date', { ascending: false }).order('id').limit(1500),
    admin.from('hl_experiment_logs').select('*').eq('user_id', userId)
      .order('log_date', { ascending: false }).order('created_at', { ascending: true }).order('id').limit(300),
  ] as const;
}
