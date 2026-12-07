"use client";

import Link from "next/link";
import { Shell } from "@/components/Shell";
import { Feedback } from "@/components/Feedback";
import { StatusBadge } from "@/components/StatusBadge";
import { Icon } from "@/components/Icon";
import { MeterRow, MonthlyChart, StatTile } from "@/components/DashboardCharts";
import { formatMoney } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import { useMembership } from "@/components/SessionProvider";
import { canDecide } from "@/lib/roles";
import { compactMoney, monthlyTotals, pipeline, summarize, tiers } from "@/lib/dashboard";
import type { Payment } from "@/types";

export default function Dashboard() {
  const { data, error, loading, reload } = useApiQuery<Payment[]>("/payment-requests");
  const { userId, role, can } = useMembership();
  const items = data || [];
  const now = new Date();
  const stats = summarize(items, now);
  const months = monthlyTotals(items, now);
  const stages = pipeline(items);
  const controls = tiers(items);
  const stageMax = Math.max(1, ...stages.map((s) => s.count));
  const tierTotal = Math.max(
    1,
    controls.reduce((sum, t) => sum + t.count, 0),
  );

  // Chỉ đếm những việc chính người đang xem được phép làm.
  const viewer = { userId, role };
  const todo = [
    {
      count: items.filter(
        (p) => p.status === "DRAFT" && (p.maker_id === userId || role === "OWNER"),
      ).length,
      label: "bản nháp cần gửi phê duyệt",
      href: "/payment-requests?status=DRAFT",
      show: can("createPayment"),
    },
    {
      count: items.filter((p) => canDecide(p, viewer)).length,
      label: "yêu cầu chờ bạn duyệt",
      href: "/approvals",
      show: can("decidePayment"),
    },
    {
      count: items.filter((p) => p.status === "APPROVED").length,
      label: "yêu cầu chờ ký",
      href: "/payment-requests?status=APPROVED",
      show: can("signPayment"),
    },
  ].filter((item) => item.show && item.count > 0);
  const myWaiting = items.filter(
    (p) => p.maker_id === userId && (p.status === "PENDING_APPROVAL" || p.status === "APPROVED"),
  ).length;

  return (
    <Shell
      title="Tổng quan"
      description="Theo dõi dòng chi, quy trình duyệt và những việc cần xử lý."
      action={
        can("createPayment") && (
          <Link className="btn-primary w-full sm:w-auto" href="/payment-requests/new">
            <Icon name="plus" size={18} />
            Tạo yêu cầu
          </Link>
        )
      }
    >
      <Feedback loading={loading} error={error} retry={reload} />
      {!loading && !error && (
        <div className="space-y-6">
          {todo.length > 0 ? (
            <section className="flex flex-col gap-4 rounded-2xl bg-[#102b29] p-5 text-white sm:p-6 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-200">
                  Việc của bạn
                </p>
                <p className="mt-1 text-lg font-bold">
                  {todo.reduce((sum, item) => sum + item.count, 0)} việc đang chờ bạn xử lý
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                {todo.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="inline-flex items-center justify-between gap-3 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold transition hover:bg-white/20"
                  >
                    <span>
                      <strong className="text-teal-200">{item.count}</strong> {item.label}
                    </span>
                    <Icon name="arrowRight" size={16} />
                  </Link>
                ))}
              </div>
            </section>
          ) : (
            myWaiting > 0 && (
              <section className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-5 text-slate-700">
                <Icon name="clock" size={20} className="mt-0.5 shrink-0 text-teal-700" />
                <p>
                  <strong>{myWaiting}</strong> yêu cầu bạn tạo đang chờ người duyệt xử lý. Bạn không
                  cần làm gì thêm lúc này.
                </p>
              </section>
            )
          )}

          <section
            className="stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4"
            aria-label="Chỉ số"
          >
            <StatTile
              label="Chứng từ đang hiệu lực"
              value={compactMoney(stats.activeValue)}
              icon="shield"
              href="/payment-requests?status=SIGNED"
            />
            <StatTile
              label="Chờ phê duyệt"
              value={String(stats.pendingCount)}
              icon="clock"
              href={
                can("decidePayment") ? "/approvals" : "/payment-requests?status=PENDING_APPROVAL"
              }
            />
            <StatTile
              label="Tạo trong tháng"
              value={String(stats.monthCount)}
              icon="file"
              href="/payment-requests"
            />
            <StatTile
              label="Đã thu hồi / từ chối"
              value={String(stats.closedCount)}
              icon="lock"
              href="/payment-requests?status=REVOKED"
            />
          </section>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
            <section className="card">
              <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="section-title">Giá trị yêu cầu theo tháng</h2>
                  <p className="muted mt-1">
                    6 tháng gần nhất, theo ngày tạo. Không tính yêu cầu đã thu hồi hoặc từ chối.
                  </p>
                </div>
              </div>
              <MonthlyChart data={months} />
            </section>

            <section className="card">
              <h2 className="section-title">Quy trình duyệt chi</h2>
              <p className="muted mt-1">Số yêu cầu đang ở từng bước.</p>
              <div className="mt-4 space-y-1">
                {stages.map((stage, index) => (
                  <MeterRow
                    key={stage.status}
                    href={"/payment-requests?status=" + stage.status}
                    badge={
                      <span className="grid h-8 w-8 place-items-center rounded-full bg-teal-50 text-xs font-bold text-teal-800">
                        {index + 1}
                      </span>
                    }
                    title={stage.label}
                    subtitle={stage.hint}
                    value={stage.count}
                    share={stage.count / stageMax}
                  />
                ))}
              </div>
            </section>
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.65fr)]">
            <section className="card">
              <h2 className="section-title">Theo mức kiểm soát</h2>
              <p className="muted mt-1">
                Hệ thống tự áp số người duyệt và MFA theo giá trị lệnh chi.
              </p>
              <div className="mt-4 space-y-1">
                {controls.map((tier) => (
                  <MeterRow
                    key={tier.level}
                    href="/payment-requests"
                    badge={
                      <span className="rounded-lg bg-slate-900 px-2 py-1 text-[11px] font-bold text-white">
                        {tier.title}
                      </span>
                    }
                    title={tier.rule}
                    subtitle={tier.control}
                    value={
                      <>
                        {tier.count}
                        <span className="block text-[11px] font-medium text-slate-500">
                          {compactMoney(tier.value)}
                        </span>
                      </>
                    }
                    share={tier.count / tierTotal}
                  />
                ))}
              </div>
            </section>

            <section className="card">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h2 className="section-title">Yêu cầu gần đây</h2>
                  <p className="muted mt-1">Các lệnh chi mới nhất trong tổ chức.</p>
                </div>
                <Link href="/payment-requests" className="btn-quiet shrink-0">
                  Xem tất cả <Icon name="arrowRight" size={17} />
                </Link>
              </div>
              {items.length === 0 ? (
                <div className="rounded-xl bg-slate-50 px-5 py-10 text-center">
                  <p className="font-semibold">Chưa có yêu cầu thanh toán</p>
                  {can("createPayment") ? (
                    <>
                      <p className="muted mt-1">Tạo yêu cầu đầu tiên để bắt đầu quy trình.</p>
                      <Link href="/payment-requests/new" className="btn-primary mt-5">
                        Tạo yêu cầu
                      </Link>
                    </>
                  ) : (
                    <p className="muted mt-1">Yêu cầu do người lập lệnh tạo sẽ xuất hiện ở đây.</p>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {items.slice(0, 5).map((p) => (
                    <Link
                      href={"/payment-requests/" + p.id}
                      key={p.id}
                      className="flex items-center gap-4 rounded-lg px-2 py-3.5 transition hover:bg-slate-50"
                    >
                      <span className="hidden h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600 sm:grid">
                        <Icon name="file" size={18} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-slate-900">
                          {p.invoice_reference}
                        </p>
                        <p className="muted truncate !text-xs">
                          {p.beneficiary_name} · {p.maker_name || "—"} ·{" "}
                          {new Date(p.created_at).toLocaleDateString("vi-VN")}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        <span className="font-bold text-slate-900 tabular-nums">
                          {formatMoney(p.amount_minor, p.currency)}
                        </span>
                        <StatusBadge status={p.status} />
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </Shell>
  );
}
