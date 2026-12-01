"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Shell } from "@/components/Shell";
import { Feedback } from "@/components/Feedback";
import { Icon } from "@/components/Icon";
import { PeriodPicker } from "@/components/PeriodPicker";
import { AlertList, groupLabels, severityMeta } from "@/components/AlertList";
import { useMembership } from "@/components/SessionProvider";
import { useApiQuery } from "@/lib/useApiQuery";
import { periodError, periodLabel, periodQuery, presetPeriod, type Period } from "@/lib/period";
import type { AlertSeverity, AlertsResponse } from "@/types";

type GroupFilter = "all" | keyof typeof groupLabels;

export default function Alerts() {
  const { role, roleLabel, can } = useMembership();
  const [period, setPeriod] = useState<Period | null>(null);
  const [severity, setSeverity] = useState<"all" | AlertSeverity>("all");
  const [group, setGroup] = useState<GroupFilter>("all");
  useEffect(() => setPeriod(presetPeriod("last30")), []);
  const allowed = can("viewAlerts");
  const ready = period && !periodError(period) && allowed;
  const { data, error, loading, reload } = useApiQuery<AlertsResponse>(
    ready ? "/alerts?" + periodQuery(period) : null,
  );

  if (role && !allowed)
    return (
      <Shell title="Cảnh báo">
        <section className="card py-12 text-center">
          <Icon name="lock" size={32} className="mx-auto text-slate-400" />
          <h2 className="section-title mt-4">
            Mục này dành cho chủ doanh nghiệp, người duyệt và kiểm toán
          </h2>
          <p className="muted mt-2">Vai trò {roleLabel} không xem được cảnh báo.</p>
        </section>
      </Shell>
    );

  const alerts = (data?.alerts || []).filter(
    (a) =>
      (severity === "all" || a.severity === severity) && (group === "all" || a.group === group),
  );

  return (
    <Shell
      title="Cảnh báo"
      description="Dấu hiệu bất thường trong quy trình duyệt chi và bảo mật tài khoản. Cảnh báo là tín hiệu cần xem lại, không phải kết luận vi phạm."
    >
      <div className="space-y-5">
        {period && <PeriodPicker value={period} onChange={setPeriod} />}

        {data && (
          <section className="grid grid-cols-3 gap-3" aria-label="Số cảnh báo theo mức">
            {(Object.keys(severityMeta) as AlertSeverity[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={severity === key}
                onClick={() => setSeverity(severity === key ? "all" : key)}
                className={
                  "interactive-card flex flex-col items-start gap-2 !p-4 text-left " +
                  (severity === key ? "!border-teal-600 ring-2 ring-teal-100" : "")
                }
              >
                <span className={"badge " + severityMeta[key].badge}>
                  <Icon name={severityMeta[key].icon} size={13} />
                  {severityMeta[key].label}
                </span>
                <span className="text-2xl font-bold text-slate-900 tabular-nums">
                  {data.counts[key]}
                </span>
              </button>
            ))}
          </section>
        )}

        <section className="card">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="section-title">Danh sách cảnh báo</h2>
              {period && <p className="muted mt-1">{periodLabel(period)}</p>}
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Lọc theo nhóm">
              {(["all", "PROCESS", "SECURITY"] as GroupFilter[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={group === key}
                  onClick={() => setGroup(key)}
                  className={
                    "rounded-full border px-3 py-1 text-xs font-semibold transition " +
                    (group === key
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50")
                  }
                >
                  {key === "all" ? "Tất cả nhóm" : groupLabels[key]}
                </button>
              ))}
            </div>
          </div>
          <Feedback
            loading={loading}
            error={error}
            retry={reload}
            empty={Boolean(data) && alerts.length === 0}
            emptyTitle="Không có cảnh báo"
            emptyMessage={
              severity !== "all" || group !== "all"
                ? "Không có cảnh báo khớp bộ lọc. Thử bỏ bớt bộ lọc."
                : "Không phát hiện dấu hiệu bất thường trong kỳ đã chọn."
            }
          />
          {!loading && alerts.length > 0 && <AlertList alerts={alerts} />}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
          <p className="font-semibold text-slate-900">Hệ thống đang theo dõi</p>
          <ul className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
            <li>• Duyệt trong vòng 60 giây sau khi yêu cầu được gửi</li>
            <li>• Một người duyệt từ 90% số yêu cầu trở lên (từ 5 lượt)</li>
            <li>• Một cặp lập – duyệt chiếm từ 80% số yêu cầu</li>
            <li>• Thao tác ngoài 7:00–20:00 hoặc vào cuối tuần</li>
            <li>• Chờ duyệt quá 48 giờ, chứng từ sắp hết hạn</li>
            <li>• Sai MFA từ 3 lần trong 24 giờ rồi duyệt khoản từ 10 triệu</li>
            <li>• Vừa được cấp quyền duyệt (trong 24 giờ) rồi duyệt khoản từ 10 triệu</li>
            <li>• Khóa ký bị xoay vòng, thu hồi hoặc đánh dấu lộ</li>
          </ul>
          {can("exportReport") && (
            <Link
              href="/reports"
              className="mt-3 inline-flex items-center gap-1 font-semibold text-teal-700"
            >
              Xuất báo cáo kèm cảnh báo <Icon name="arrowRight" size={15} />
            </Link>
          )}
        </section>
      </div>
    </Shell>
  );
}
