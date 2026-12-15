import type { HealthTrackerDay } from './health-tracker';

export function formatTrackerWorkout(workout: NonNullable<HealthTrackerDay['workout']>) {
  const type = workout.type;
  return [
    type === 'lift' ? 'Lifting' : type === 'bike' ? 'Biking' : type?.replace(/^custom:/, '') || 'Workout',
    workout.minutes === null ? null : `${workout.minutes} min`,
    workout.miles === null ? null : `${workout.miles} mi`,
  ].filter(Boolean).join(' · ');
}

export function formatTrackerWeight(weight: HealthTrackerDay['weights'][number]) {
  return `${weight.exercise}: ${weight.pounds} lb${weight.reps === null ? '' : ` × ${weight.reps} reps`}`;
}

export function summarizeTrackerForCoach(days: HealthTrackerDay[] | null, limit: number): string {
  if (days === null) return 'Health Tracker data is unavailable.';
  if (!days.length) return 'No Health Tracker workouts or exercise weights were found.';
  return [
    'Health Tracker (Pacific dates; these weights are exercise loads, not body weight):',
    ...days.slice(0, limit).map((day) => {
      const details = [
        day.workout ? formatTrackerWorkout(day.workout) : null,
        day.completedExercises.length ? `Completed exercises: ${day.completedExercises.join(', ')}` : null,
        day.weights.length ? `Exercise weights: ${day.weights.map(formatTrackerWeight).join('; ')}` : null,
      ];
      return `- ${day.date} | ${details.filter(Boolean).join(' | ')}`;
    }),
  ].join('\n');
}
