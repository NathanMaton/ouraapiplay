import type { SupabaseClient } from '@supabase/supabase-js';
import type { ExperimentLog, HealthObservation } from './types';

const PAGE_SIZE = 1000;
const MAX_PAGES = 25;

type PageResult<T> = {
  data: T[] | null;
  error: { message: string } | null;
};

export async function fetchAllPaginatedRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
  pageSize = PAGE_SIZE,
  maxPages = MAX_PAGES
): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const { data, error } = await fetchPage(from, to);
    if (error) {
      throw new Error(error.message || 'Failed to load records');
    }
    const batch = data || [];
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }
  return rows;
}

export async function fetchExperimentRecords(
  admin: SupabaseClient,
  userId: string
): Promise<[HealthObservation[], ExperimentLog[]]> {
  return Promise.all([
    fetchAllPaginatedRows<HealthObservation>((from, to) =>
      admin
        .from('hl_observations')
        .select('*')
        .eq('user_id', userId)
        .order('recorded_date', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to)
    ),
    fetchAllPaginatedRows<ExperimentLog>((from, to) =>
      admin
        .from('hl_experiment_logs')
        .select('*')
        .eq('user_id', userId)
        .order('log_date', { ascending: false })
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to)
    ),
  ]);
}
