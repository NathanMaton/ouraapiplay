import type { HealthTrackerDay } from '@/lib/health-tracker';
import { formatTrackerWeight, formatTrackerWorkout } from '@/lib/health-tracker-summary';

export function HealthTrackerActivity({ days }: { days: HealthTrackerDay[] | null }) {
  return (
    <section aria-labelledby="health-tracker-title" className="rounded-2xl bg-[#11161f] border border-[#242e40] p-5">
      <h2 id="health-tracker-title" className="text-sm font-semibold text-white">Health Tracker</h2>
      <p className="mt-1 text-xs text-slate-400">Recent workouts and exercise weights · Pacific dates</p>
      {days === null ? (
        <p className="mt-3 text-sm text-slate-400">Health Tracker is temporarily unavailable. Refresh to try again.</p>
      ) : days.length === 0 ? (
        <p className="mt-3 text-sm text-slate-400">No workouts or exercise weights logged in Health Tracker yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-[#242e40] max-h-72 overflow-auto" aria-label="Recent Health Tracker activity" tabIndex={0}>
          {days.map((day) => (
            <li key={day.date} className="py-3 text-xs text-slate-300 space-y-1">
              <time dateTime={day.date} className="font-semibold text-white">{day.date}</time>
              {day.workout && <p>{formatTrackerWorkout(day.workout)}</p>}
              {day.completedExercises.length > 0 && <p>Completed: {day.completedExercises.join(', ')}</p>}
              {day.weights.length > 0 && <p>Exercise weights: {day.weights.map(formatTrackerWeight).join(' · ')}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
