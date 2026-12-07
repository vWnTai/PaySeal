"use client";

import Link from "next/link";
import { Shell } from "@/components/Shell";
import { Feedback } from "@/components/Feedback";
import { Icon } from "@/components/Icon";
import { formatMoney } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import { useMembership } from "@/components/SessionProvider";
import { canDecide } from "@/lib/roles";
import type { Payment } from "@/types";

export default function Approvals() {
  const { data, error, loading, reload } = useApiQuery<Payment[]>("/payment-requests");
  const { userId, role, roleLabel, can } = useMembership();
  const pending = (data || []).filter((item) => item.status === "PENDING_APPROVAL");
  const items = pending.filter((item) => canDecide(item, { userId, role }));
  const skippedOwn = pending.filter((item) => item.maker_id === userId).length;
  const skippedDone = pending.filter(
    (item) => item.maker_id !== userId && item.approved_by.includes(userId || ""),
  ).length;
  if (role && !can("decidePayment"))
    return (
      <Shell title="Cần phê duyệt">
        <section className="card py-12 text-center">
          <Icon name="lock" size={32} className="mx-auto text-slate-400" />
          <h2 className="section-title mt-4">Mục này dành cho người duyệt</h2>
          <p className="muted mt-2">
            Vai trò {roleLabel} không phê duyệt yêu cầu. Bạn có thể theo dõi trạng thái trong{" "}
            <Link href="/payment-requests" className="text-teal-700 underline">
              Yêu cầu thanh toán
            </Link>
            .
          </p>
        </section>
      </Shell>
    );
  return (
    <Shell
      title="Cần phê duyệt"
      description="Những yêu cầu bạn được phép duyệt. Xem kỹ người nhận và số tiền trước khi xác nhận."
    >
      {(skippedOwn > 0 || skippedDone > 0) && (
        <p className="mb-4 text-sm text-slate-500">
          Không hiển thị
          {skippedOwn > 0 && ` ${skippedOwn} yêu cầu do bạn tạo (không được tự duyệt)`}
          {skippedOwn > 0 && skippedDone > 0 && " và"}
          {skippedDone > 0 && ` ${skippedDone} yêu cầu bạn đã duyệt, đang chờ người khác`}.
        </p>
      )}
      <Feedback
        loading={loading}
        error={error}
        retry={reload}
        empty={!loading && !error && !items.length}
        emptyTitle="Không có yêu cầu chờ duyệt"
        emptyMessage="Khi có yêu cầu mới, chúng sẽ xuất hiện ở đây."
      />
      <div className="stagger grid gap-3">
        {items.map((p) => (
          <Link
            className="interactive-card flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
            href={"/payment-requests/" + p.id}
            key={p.id}
          >
            <div className="min-w-0">
              <p className="font-bold text-slate-900">{p.invoice_reference}</p>
              <p className="muted mt-1">
                {p.beneficiary_name} · {p.bank_code} · {p.account_masked}
              </p>
              <p className="mt-2 text-xs font-medium text-slate-500">
                Đã duyệt {p.approvals_completed}/{p.approvals_required}
              </p>
            </div>
            <div className="flex items-center justify-between gap-4 sm:justify-end">
              <span className="text-lg font-bold text-slate-900">
                {formatMoney(p.amount_minor, p.currency)}
              </span>
              <span className="grid h-9 w-9 place-items-center rounded-full bg-teal-50 text-teal-700">
                <Icon name="arrowRight" size={17} />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </Shell>
  );
}
