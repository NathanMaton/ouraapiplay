"use client";

import { useState } from "react";
import {
  Activity,
  ArrowUpRight,
  CalendarDays,
  Check,
  Moon,
  Wind,
} from "lucide-react";
import { SAMPLE_MORNINGS } from "@/lib/sample-data";
import { trackFunnel } from "@/lib/funnel-events";

export function SampleDashboard({
  interactive = false,
}: {
  interactive?: boolean;
}) {
  const [index, setIndex] = useState(2);
  const day = SAMPLE_MORNINGS[index];
  const metrics = [
    {
      label: "CPAP usage",
      value: day.usage.toFixed(1),
      unit: "hours",
      icon: Wind,
      points: "0,31 20,39 40,22 60,28 80,14 100,18 120,8",
    },
    {
      label: "AHI",
      value: day.ahi.toFixed(1),
      unit: "events / h",
      icon: Moon,
      points: "0,8 20,15 40,11 60,29 80,23 100,35 120,39",
    },
    {
      label: "WHOOP recovery",
      value: day.recovery ?? "—",
      unit: day.recovery === null ? "No reading" : "%",
      icon: Activity,
      points: "0,39 20,29 40,35 60,17 80,23 100,9 120,3",
    },
  ];
  return (
    <div className={`sample-dashboard ${interactive ? "is-interactive" : ""}`}>
      <div className="sample-topbar">
        <span className="sample-brand">
          <Activity size={17} /> Lab of One
        </span>
        <span className="sample-badge">Sample data</span>
      </div>
      <div className="sample-body">
        <div className="sample-heading">
          <div>
            <div className="sample-overline">YOUR MORNING, IN CONTEXT</div>
            <h3>One night. The full picture.</h3>
          </div>
          <CalendarDays size={19} />
        </div>
        {interactive ? (
          <div
            className="sample-dates"
            role="group"
            aria-label="Select sample wake date"
          >
            {SAMPLE_MORNINGS.map((d, i) => (
              <button
                key={d.date}
                aria-pressed={i === index}
                onClick={() => {
                  setIndex(i);
                  trackFunnel("sample_interaction");
                }}
              >
                {d.date}
              </button>
            ))}
          </div>
        ) : (
          <div className="sample-date">
            <span className="sample-live-dot" /> Wake date · {day.fullDate}
          </div>
        )}
        <div aria-live="polite" aria-atomic="true">
          <div className="sample-metrics">
            {metrics.map(({ label, value, unit, icon: Icon, points }) => (
              <div className="sample-metric" key={label}>
                <span className="metric-label">
                  <Icon size={14} />
                  {label}
                </span>
                <div className="metric-value">
                  {value}
                  <small>{unit}</small>
                </div>
                <svg
                  viewBox="0 0 120 48"
                  role="img"
                  aria-label={`${label}: ${value} ${unit}. ${value === "—" ? "Reading unavailable." : "Illustrative trend."}`}
                >
                  <path d="M0 47 H120" stroke="#293747" fill="none" />
                  {value !== "—" && (
                    <polyline
                      points={points}
                      fill="none"
                      stroke="#75d9bc"
                      strokeWidth="2"
                    />
                  )}
                </svg>
              </div>
            ))}
          </div>
          <div className="sample-details">
            <div>
              <span>Mask leak · 95th percentile</span>
              <strong>
                {day.leak.toFixed(1)} <small>L/min</small>
              </strong>
            </div>
            <div>
              <span>Heart rate variability</span>
              <strong>
                {day.hrv === null ? "No reading" : `${day.hrv} ms`}
              </strong>
            </div>
            <div>
              <span>Your energy check-in</span>
              <strong>
                {day.energy}
                <small> / 10</small>
              </strong>
            </div>
          </div>
          <div className="sample-note">
            <span className="sample-note-icon">
              <Check size={16} />
            </span>
            <p>
              <strong>Everything lines up with your wake date.</strong>
              <br />
              CPAP, recovery, and how you feel — together, not in separate apps.
            </p>
            <ArrowUpRight size={18} />
          </div>
          {interactive && (
            <details className="sample-table">
              <summary>View readings as a table</summary>
              <table>
                <caption>Wake date: {day.fullDate} · synthetic sample</caption>
                <thead>
                  <tr>
                    <th>Reading</th>
                    <th>Value</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ...metrics.map((m) => [m.label, `${m.value} ${m.unit}`]),
                    ["Mask leak (95th percentile)", `${day.leak} L/min`],
                    ["HRV", day.hrv === null ? "No reading" : `${day.hrv} ms`],
                    ["Energy", `${day.energy}/10`],
                  ].map(([label, value]) => (
                    <tr key={label}>
                      <th scope="row">{label}</th>
                      <td>{value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
        </div>
      </div>
      <div className="sample-footer">
        <span>
          <span className="sample-live-dot" /> ResMed CPAP
        </span>
        <span>
          <span className="sample-live-dot" /> WHOOP
        </span>
        <span>Illustrative data, not a health assessment</span>
      </div>
    </div>
  );
}
