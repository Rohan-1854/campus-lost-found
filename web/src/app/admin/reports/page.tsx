"use client";

import { useEffect, useState } from "react";
import { api, type Role } from "@/lib/api";
import { useRequireUser } from "@/lib/useRequireUser";
import { duration, pct, type ReportData } from "@/lib/reports";
import { BarList, Heatmap, TrendChart } from "@/components/charts";
import { Notice, Panel, Spinner } from "@/components/ui";

const ADMIN: Role[] = ["admin"];
const RANGES = [30, 90, 365];

export default function ReportsPage() {
  const { ready } = useRequireUser(ADMIN);
  const [days, setDays] = useState(90);
  const [data, setData] = useState<ReportData | null>(null);
  const [error, setError] = useState("");
  const [showTable, setShowTable] = useState(false);

  useEffect(() => {
    if (!ready) return;
    setData(null);
    api<ReportData>(`/admin/reports?days=${days}`)
      .then(setData)
      .catch((e) => setError((e as Error).message));
  }, [ready, days]);

  if (error) return <Notice tone="warn">{error}</Notice>;
  if (!ready) return <Spinner />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-extrabold">Reports</h1>
          <p className="mt-1 text-muted">How well lost property gets back to its owners, and where it goes missing.</p>
        </div>
        <div className="neu-raised inline-flex rounded-full p-1" role="group" aria-label="Time range">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={days === r}
              onClick={() => setDays(r)}
              className={`rounded-full px-4 py-2 text-sm font-semibold ${days === r ? "clay bg-[#16213e] text-[#ffc72c]" : "text-muted"}`}
            >
              {r === 365 ? "1 year" : `${r} days`}
            </button>
          ))}
        </div>
      </div>

      {!data ? (
        <Spinner label="Crunching the numbers" />
      ) : (
        <>
          <dl className="bento">
            <div className="glass p-6 sm:col-span-2">
              <dt className="text-sm text-muted">Return rate</dt>
              <dd className="tabular font-display text-6xl font-extrabold">{pct(data.headline.returnRate)}</dd>
              <dd className="tabular text-muted">
                {data.headline.returned} returned of {data.headline.reported} reported
              </dd>
            </div>
            <div className="glass p-6">
              <dt className="text-sm text-muted">Median time to return</dt>
              <dd className="tabular font-display text-4xl font-extrabold">{duration(data.headline.medianHoursToReturn)}</dd>
            </div>
            <div className="glass p-6">
              <dt className="text-sm text-muted">Failed verifications</dt>
              <dd className="tabular font-display text-4xl font-extrabold">{pct(data.headline.verificationFailureRate)}</dd>
              <dd className="tabular text-sm text-muted">
                {data.headline.verificationFailures} of {data.headline.verifications} desk checks
              </dd>
            </div>
            <div className="neu-raised p-6">
              <dt className="text-sm text-muted">Lost reports with a match</dt>
              <dd className="tabular font-display text-3xl font-extrabold">
                {data.headline.lostReports ? pct(data.headline.lostReportsMatched / data.headline.lostReports) : "No data"}
              </dd>
              <dd className="tabular text-sm text-muted">{data.headline.lostReports} lost reports</dd>
            </div>
            <div className="neu-raised p-6">
              <dt className="text-sm text-muted">Missed visits</dt>
              <dd className="tabular font-display text-3xl font-extrabold">{data.headline.noShows}</dd>
            </div>
            <div className="neu-raised p-6">
              <dt className="text-sm text-muted">Unclaimed now</dt>
              <dd className="tabular font-display text-3xl font-extrabold">{data.outcomes.unclaimed}</dd>
            </div>
            <div className="neu-raised p-6">
              <dt className="text-sm text-muted">Disposed</dt>
              <dd className="tabular font-display text-3xl font-extrabold">{data.headline.disposed}</dd>
            </div>
          </dl>

          <Panel
            title="Reported and returned, by week"
            action={
              <button type="button" onClick={() => setShowTable((s) => !s)} className="text-sm font-semibold underline">
                {showTable ? "Show chart" : "Show as table"}
              </button>
            }
          >
            {showTable ? (
              <div className="relative overflow-x-auto">
                <table className="tabular w-full text-sm">
                  <thead>
                    <tr className="text-left text-muted">
                      <th className="py-1 font-normal">Week of</th>
                      <th className="py-1 font-normal">Reported</th>
                      <th className="py-1 font-normal">Returned</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.trend.map((t) => (
                      <tr key={t.week} className="border-t border-line">
                        <td className="py-1">{t.week}</td>
                        <td className="py-1">{t.reported}</td>
                        <td className="py-1">{t.returned}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <TrendChart data={data.trend} />
            )}
          </Panel>

          <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
            <Panel title="Where things are found">
              <BarList data={data.hotspots} />
            </Panel>
            <Panel title="What is found">
              <BarList data={data.categories} />
            </Panel>
          </div>

          <Panel title="When things are found">
            <Heatmap weekdays={data.heatmap.weekdays} grid={data.heatmap.grid} />
          </Panel>

          <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
            <Panel title="Where items are now">
              <BarList
                data={[
                  { name: "Returned to owner", count: data.outcomes.returned },
                  { name: "In storage", count: data.outcomes.inStorage },
                  { name: "Owner visiting", count: data.outcomes.beingClaimed },
                  { name: "Not yet handed in", count: data.outcomes.awaitingDropoff },
                  { name: "Unclaimed", count: data.outcomes.unclaimed },
                  { name: "Disposed", count: data.outcomes.disposed },
                ]}
              />
            </Panel>
            <Panel title="Stored at each security office">
              {data.inventory.length === 0 ? (
                <p className="text-muted">Nothing in storage.</p>
              ) : (
                <table className="tabular w-full text-sm">
                  <thead>
                    <tr className="text-left text-muted">
                      <th className="py-1 font-normal">Office</th>
                      <th className="py-1 text-right font-normal">In storage</th>
                      <th className="py-1 text-right font-normal">Owner visiting</th>
                      <th className="py-1 text-right font-normal">Unclaimed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.inventory.map((r) => (
                      <tr key={r.office} className="border-t border-line">
                        <td className="py-2 pr-2 font-semibold">{r.office}</td>
                        <td className="py-2 text-right">{r.inStorage}</td>
                        <td className="py-2 text-right">{r.beingClaimed}</td>
                        <td className="py-2 text-right">{r.unclaimed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
