"use client";

import Link from "next/link";
import { Shell } from "@/components/Shell";
import { Feedback } from "@/components/Feedback";
import { StatusBadge } from "@/components/StatusBadge";
import { Icon } from "@/components/Icon";
import { formatMoney } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import { useMembership } from "@/components/SessionProvider";
import { canDecide } from "@/lib/roles";
import type { Payment } from "@/types";

export default function Dashboard() {
  const { data, error, loading, reload } = useApiQuery<Payment[]>("/payment-requests");
  const { userId, role, can } = useMembership();
  const items = data || [];
  const now = new Date();
  const monthCount = items.filter((p) => {
    const created = new Date(p.created_at);
    return created.getMonth() === now.getMonth() && created.getFullYear() === now.getFullYear();
  }).length;
  const pending = items.filter((p) => p.status === "PENDING_APPROVAL");
  const approved = items.filter((p) => p.status === "APPROVED");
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
      count: approved.length,
      label: "yêu cầu chờ ký",
      href: "/payment-requests?status=APPROVED",
      show: can("signPayment"),
    },
  ].filter((item) => item.show && item.count > 0);
  const myWaiting = items.filter(
    (p) => p.maker_id === userId && (p.status === "PENDING_APPROVAL" || p.status === "APPROVED"),
  ).length;
  const stats = [
    {
      label: "Tạo trong tháng",
      value: monthCount,
      icon: "file" as const,
      tone: "bg-sky-50 text-sky-700",
      href: "/payment-requests",
    },
    {
      label: "Chờ phê duyệt",
      value: pending.length,
      icon: "clock" as const,
      tone: "bg-amber-50 text-amber-700",
      href: can("decidePayment") ? "/approvals" : "/payment-requests?status=PENDING_APPROVAL",
    },
    {
      label: "Sẵn sàng ký",
      value: approved.length,
      icon: "check" as const,
      tone: "bg-teal-50 text-teal-700",
      href: "/payment-requests?status=APPROVED",
    },
    {
      label: "Đã ký",
      value: items.filter((p) => p.status === "SIGNED").length,
      icon: "shield" as const,
      tone: "bg-emerald-50 text-emerald-700",
      href: "/payment-requests?status=SIGNED",
    },
  ];
  return (
    <Shell
      title="Tổng quan"
      description="Theo dõi yêu cầu thanh toán và xử lý những việc cần làm."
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
        <>
          <section
            className="stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4"
            aria-label="Thống kê"
          >
            {stats.map((stat) => (
              <Link href={stat.href} className="stat-card !p-4 sm:!p-6" key={stat.label}>
                <div>
                  <p className="text-sm font-medium text-slate-500">{stat.label}</p>
                  <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
                    {stat.value}
                  </p>
                </div>
                <span
                  className={
                    "hidden h-11 w-11 shrink-0 place-items-center rounded-xl sm:grid " + stat.tone
                  }
                >
                  <Icon name={stat.icon} size={21} />
                </span>
              </Link>
            ))}
          </section>
          {todo.length > 0 ? (
            <section className="mt-6 rounded-2xl border border-teal-200 bg-teal-50 p-5">
              <p className="eyebrow">Việc của bạn</p>
              <ul className="mt-3 space-y-2">
                {todo.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="flex items-center justify-between gap-4 rounded-xl bg-white/70 px-4 py-3 font-semibold text-slate-900 hover:bg-white"
                    >
                      <span>
                        <strong className="text-teal-700">{item.count}</strong> {item.label}
                      </span>
                      <Icon name="arrowRight" size={17} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            myWaiting > 0 && (
              <section className="mt-6 flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-900">
                <Icon name="clock" size={20} className="mt-0.5 shrink-0" />
                <p>
                  <strong>{myWaiting}</strong> yêu cầu bạn tạo đang chờ người duyệt xử lý. Bạn không
                  cần làm gì thêm lúc này.
                </p>
              </section>
            )
          )}
          <section className="card mt-6">
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <h2 className="section-title">Yêu cầu gần đây</h2>
                <p className="muted mt-1">Các giao dịch mới nhất trong tổ chức.</p>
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
                    <p className="muted mt-1">
                      Tạo yêu cầu đầu tiên để bắt đầu quy trình xác nhận.
                    </p>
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
                {items.slice(0, 6).map((p) => (
                  <Link
                    href={"/payment-requests/" + p.id}
                    key={p.id}
                    className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 hover:bg-slate-50/60 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">{p.invoice_reference}</p>
                      <p className="muted mt-1 truncate">
                        {p.beneficiary_name} · {new Date(p.created_at).toLocaleDateString("vi-VN")}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-4 sm:justify-end">
                      <span className="font-bold text-slate-900">
                        {formatMoney(p.amount_minor, p.currency)}
                      </span>
                      <StatusBadge status={p.status} />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </Shell>
  );
}
