import type { Metadata } from "next";
import { Activity, ArrowLeft } from "lucide-react";
import { SAMPLE_REPORT_NIGHTS } from "@/lib/sample-data";

export const metadata: Metadata = {
  title: "Sample 30-Day Clinician Summary — Lab of One",
  robots: { index: false },
};

export default function SampleReport() {
  const nights = SAMPLE_REPORT_NIGHTS;
  const recovery = nights.flatMap((n) =>
    n.recovery === null ? [] : [n.recovery],
  );
  const mean = (values: number[]) =>
    (values.reduce((a, b) => a + b, 0) / values.length).toFixed(1);
  return (
    <main className="marketing public-report">
      <div className="m-container">
        <a className="m-button text-button" href="/#product">
          <ArrowLeft size={16} /> Back to Lab of One
        </a>
        <article className="report-sheet">
          <div className="report-sheet-header">
            <a className="m-logo" href="/">
              <Activity size={20} />
              Lab of One.
            </a>
            <span>READ-ONLY · SYNTHETIC SAMPLE</span>
          </div>
          <h1>30-day clinician summary</h1>
          <p>Wake dates May 17 – June 15, 2026</p>
          <p className="report-warning">
            This is an illustrative report, not a real person’s record. It
            contains no account information and makes no authenticated requests.
            Not a medical device or treatment recommendation.
          </p>
          <h2>Sleep therapy & recovery</h2>
          <p>
            Readings are grouped by wake date. Averages are unweighted daily
            means; AHI is not a usage-weighted clinical index. Missing wearable
            readings are excluded, not counted as zero.
          </p>
          <table>
            <thead>
              <tr>
                <th>Reading</th>
                <th>Daily average</th>
                <th>Days with data</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">CPAP use</th>
                <td>{mean(nights.map((n) => n.usage))} hours</td>
                <td>30 / 30</td>
              </tr>
              <tr>
                <th scope="row">AHI</th>
                <td>{mean(nights.map((n) => n.ahi))} events/h</td>
                <td>30 / 30</td>
              </tr>
              <tr>
                <th scope="row">Mask leak (95th percentile)</th>
                <td>{mean(nights.map((n) => n.leak))} L/min</td>
                <td>30 / 30</td>
              </tr>
              <tr>
                <th scope="row">WHOOP recovery</th>
                <td>{mean(recovery)}%</td>
                <td>29 / 30</td>
              </tr>
            </tbody>
          </table>
          <h2>Experiment context</h2>
          <p>
            <strong>No caffeine after 1pm.</strong> A separate sample experiment
            compares 7 baseline days (59.1% average WHOOP recovery) with 7
            adhered days (79.6%): +20.4 percentage points. One missed day and
            one missing log are excluded from the adhered comparison.
            Observational, small sample; not evidence of causation.
          </p>
          <h2>Questions for an appointment</h2>
          <p>
            How should I interpret mask leak alongside AHI and usage? What other
            factors could affect my recovery? What would make a useful
            longer-term comparison?
          </p>
          <details>
            <summary className="m-button secondary">
              View all 30 wake dates
            </summary>
            <table>
              <caption>Daily readings · synthetic sample</caption>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Use (h)</th>
                  <th>AHI</th>
                  <th>Leak (L/min)</th>
                  <th>Recovery</th>
                </tr>
              </thead>
              <tbody>
                {nights.map((n) => (
                  <tr key={n.date}>
                    <th scope="row">{n.date}</th>
                    <td>{n.usage.toFixed(1)}</td>
                    <td>{n.ahi.toFixed(1)}</td>
                    <td>{n.leak.toFixed(1)}</td>
                    <td>
                      {n.recovery === null ? "No reading" : `${n.recovery}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
          <p className="report-warning">
            Discuss changes with your clinician. Do not use this report to
            change CPAP settings or prescribed treatment. In your own account,
            you can choose report sections, set an expiry, and revoke links.
          </p>
        </article>
      </div>
    </main>
  );
}
