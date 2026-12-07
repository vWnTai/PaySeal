"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Shell } from "@/components/Shell";
import { Feedback } from "@/components/Feedback";
import { Icon } from "@/components/Icon";
import { LoadingButton } from "@/components/LoadingButton";
import { PeriodPicker } from "@/components/PeriodPicker";
import { StatusBadge } from "@/components/StatusBadge";
import { AlertCountRow, AlertList } from "@/components/AlertList";
import { useMembership } from "@/components/SessionProvider";
import { apiRequest, formatMoney } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import { periodError, periodLabel, periodQuery, presetPeriod, type Period } from "@/lib/period";
import type { PaymentReport, ReportPerson } from "@/types";

const dateTime = (value: string) =>
  new Date(value).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });

export default function Reports() {
  const { role, roleLabel, can } = useMembership();
  const [period, setPeriod] = useState<Period | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  useEffect(() => setPeriod(presetPeriod("thisMonth")), []);
  const allowed = can("exportReport");
  const valid = Boolean(period && !periodError(period));
  const { data, error, loading, reload } = useApiQuery<PaymentReport>(
    valid && allowed && period ? "/reports/payments?" + periodQuery(period) : null,
  );

  async function download() {
    if (!period || !valid) return;
    setDownloading(true);
    setDownloadError("");
    try {
      const response = await apiRequest("/reports/payments/pdf?" + periodQuery(period));
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `payseal-bao-cao-${period.from}-${period.to}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (reason) {
      setDownloadError(reason instanceof Error ? reason.message : "Không thể tải báo cáo.");
    } finally {
      setDownloading(false);
    }
  }

  if (role && !allowed)
    return (
      <Shell title="Báo cáo">
        <section className="card py-12 text-center">
          <Icon name="lock" size={32} className="mx-auto text-slate-400" />
          <h2 className="section-title mt-4">Mục này dành cho chủ doanh nghiệp và người duyệt</h2>
          <p className="muted mt-2">Vai trò {roleLabel} không xuất được báo cáo.</p>
        </section>
      </Shell>
    );

  const totals = data?.totals;
  const kpis = totals
    ? [
        { label: "Tổng giá trị", ...totals.all },
        { label: "Đã ký", ...totals.signed },
        { label: "Đang xử lý", ...totals.in_progress },
        { label: "Từ chối / thu hồi / hết hạn", ...totals.closed },
      ]
    : [];

  return (
    <Shell
      title="Báo cáo giao dịch"
      description="Chọn kỳ để xem các giao dịch được tạo trong kỳ, tổng giá trị, người yêu cầu và người phê duyệt."
      action={
        <LoadingButton
          type="button"
          busy={downloading}
          busyLabel="Đang tạo PDF..."
          className="btn-primary w-full sm:w-auto"
          disabled={!data || loading}
          onClick={download}
        >
          <Icon name="download" size={18} />
          Tải báo cáo PDF
        </LoadingButton>
      }
    >
      <div className="space-y-5">
        {period && <PeriodPicker value={period} onChange={setPeriod} />}
        {downloadError && (
          <div role="alert" className="alert-error">
            <Icon name="alert" size={20} />
            <span>{downloadError}</span>
          </div>
        )}
        <Feedback loading={loading} error={error} retry={reload} />

        {data && period && !loading && (
          <>
            <section
              className="stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4"
              aria-label="Tổng quan kỳ"
            >
              {kpis.map((kpi) => (
                <div key={kpi.label} className="card !p-5">
                  <p className="text-sm font-medium text-slate-500">{kpi.label}</p>
                  <p className="mt-3 text-xl font-bold tracking-tight text-slate-900 tabular-nums sm:text-2xl">
                    {formatMoney(kpi.amount_minor, "VND")}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{kpi.count} giao dịch</p>
                </div>
              ))}
            </section>

            <section className="card !p-0">
              <div className="flex flex-wrap items-end justify-between gap-2 p-5 sm:p-6">
                <div>
                  <h2 className="section-title">Giao dịch trong kỳ</h2>
                  <p className="muted mt-1">{periodLabel(period)} · tính theo ngày tạo yêu cầu</p>
                </div>
                <span className="text-sm font-semibold text-slate-700">
                  {data.payments.length} giao dịch
                </span>
              </div>
              {data.payments.length === 0 ? (
                <p className="border-t border-slate-100 px-6 py-10 text-center text-sm text-slate-500">
                  Không có giao dịch nào được tạo trong kỳ đã chọn.
                </p>
              ) : (
                <div className="table-wrap border-t border-slate-100">
                  <table className="data-table !min-w-[1080px]">
                    <thead>
                      <tr>
                        <th>Ngày tạo</th>
                        <th>Mã hóa đơn</th>
                        <th>Người thụ hưởng</th>
                        <th className="text-right">Số tiền</th>
                        <th>Trạng thái</th>
                        <th>Người yêu cầu</th>
                        <th>Người phê duyệt</th>
                        <th>Người ký</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.payments.map((p) => (
                        <tr key={p.id}>
                          <td className="whitespace-nowrap text-slate-600">
                            {dateTime(p.created_at)}
                          </td>
                          <td>
                            <Link
                              href={"/payment-requests/" + p.id}
                              className="font-semibold text-teal-700 hover:underline"
                            >
                              {p.invoice_reference}
                            </Link>
                          </td>
                          <td>
                            <p className="font-medium text-slate-900">{p.beneficiary_name}</p>
                            <p className="text-xs text-slate-500">
                              {p.bank_code} · {p.account_masked}
                            </p>
                          </td>
                          <td className="whitespace-nowrap text-right font-bold tabular-nums">
                            {formatMoney(p.amount_minor, p.currency)}
                          </td>
                          <td>
                            <StatusBadge status={p.status} />
                          </td>
                          <td>
                            <Person person={p.maker} />
                          </td>
                          <td>
                            {p.approvals.length === 0 ? (
                              <span className="text-slate-400">—</span>
                            ) : (
                              <ul className="space-y-1.5">
                                {p.approvals.map((a, i) => (
                                  <li key={i}>
                                    <Person person={a.person} />
                                    <p
                                      className={
                                        "text-xs " +
                                        (a.decision === "REJECTED"
                                          ? "text-red-700"
                                          : "text-slate-500")
                                      }
                                    >
                                      {a.decision === "REJECTED" ? "Từ chối" : "Duyệt"} ·{" "}
                                      {dateTime(a.at)}
                                    </p>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </td>
                          <td>
                            {p.signed_by && p.signed_at ? (
                              <>
                                <Person person={p.signed_by} />
                                <p className="text-xs text-slate-500">{dateTime(p.signed_at)}</p>
                              </>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-50/70 font-bold">
                        <td colSpan={3} className="px-5 py-4">
                          Tổng cộng
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-right tabular-nums">
                          {formatMoney(data.totals.all.amount_minor, "VND")}
                        </td>
                        <td colSpan={4} className="px-5 py-4 text-sm font-medium text-slate-500">
                          {data.totals.all.count} giao dịch
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </section>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <PeopleCard title="Theo người yêu cầu" unit="yêu cầu" entries={data.by_maker} />
              <PeopleCard
                title="Theo người phê duyệt"
                unit="lượt duyệt"
                entries={data.by_approver}
              />
            </div>

            <section className="card">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="section-title">Cảnh báo trong kỳ</h2>
                  <p className="muted mt-1">Được in kèm trong file PDF.</p>
                </div>
                <AlertCountRow counts={data.alert_counts} />
              </div>
              {data.alerts.length === 0 ? (
                <p className="rounded-xl bg-slate-50 px-5 py-6 text-center text-sm text-slate-500">
                  Không phát hiện dấu hiệu bất thường trong kỳ.
                </p>
              ) : (
                <>
                  <AlertList alerts={data.alerts.slice(0, 5)} />
                  {data.alerts.length > 5 && (
                    <Link
                      href="/alerts"
                      className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-teal-700"
                    >
                      Xem tất cả {data.alerts.length} cảnh báo <Icon name="arrowRight" size={15} />
                    </Link>
                  )}
                </>
              )}
            </section>
          </>
        )}
      </div>
    </Shell>
  );
}

function Person({ person }: { person: ReportPerson | null }) {
  if (!person) return <span className="text-slate-400">—</span>;
  return <p className="font-medium text-slate-900">{person.name}</p>;
}

function PeopleCard({
  title,
  unit,
  entries,
}: {
  title: string;
  unit: string;
  entries: PaymentReport["by_maker"];
}) {
  return (
    <section className="card">
      <h2 className="section-title">{title}</h2>
      {entries.length === 0 ? (
        <p className="muted mt-3">Không có dữ liệu trong kỳ.</p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100">
          {entries.map((entry, i) => (
            <li
              key={entry.person?.id || i}
              className="flex items-center justify-between gap-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-900">{entry.person?.name || "—"}</p>
                <p className="truncate text-xs text-slate-500">{entry.person?.email}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-bold text-slate-900 tabular-nums">
                  {formatMoney(entry.amount_minor, "VND")}
                </p>
                <p className="text-xs text-slate-500">
                  {entry.count} {unit}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
