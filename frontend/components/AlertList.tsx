import Link from "next/link";
import { Icon, type IconName } from "@/components/Icon";
import type { Alert, AlertCounts, AlertSeverity } from "@/types";

export const severityMeta: Record<
  AlertSeverity,
  { label: string; icon: IconName; badge: string; bar: string }
> = {
  critical: {
    label: "Nghiêm trọng",
    icon: "alert",
    badge: "border-red-200 bg-red-50 text-red-800",
    bar: "bg-red-600",
  },
  warning: {
    label: "Cảnh báo",
    icon: "alert",
    badge: "border-amber-200 bg-amber-50 text-amber-900",
    bar: "bg-amber-500",
  },
  info: {
    label: "Lưu ý",
    icon: "clock",
    badge: "border-slate-200 bg-slate-100 text-slate-700",
    bar: "bg-slate-400",
  },
};

export const groupLabels = { PROCESS: "Quy trình duyệt", SECURITY: "Bảo mật tài khoản" };

export function SeverityBadge({ severity }: { severity: AlertSeverity }) {
  const meta = severityMeta[severity];
  return (
    <span className={"badge " + meta.badge}>
      <Icon name={meta.icon} size={13} />
      {meta.label}
    </span>
  );
}

export function AlertCountRow({ counts }: { counts: AlertCounts }) {
  return (
    <div className="flex flex-wrap gap-2">
      {(Object.keys(severityMeta) as AlertSeverity[]).map((severity) => (
        <span key={severity} className={"badge " + severityMeta[severity].badge}>
          <Icon name={severityMeta[severity].icon} size={13} />
          {counts[severity]} {severityMeta[severity].label.toLowerCase()}
        </span>
      ))}
    </div>
  );
}

export function AlertList({
  alerts,
  linkPayments = true,
}: {
  alerts: Alert[];
  linkPayments?: boolean;
}) {
  return (
    <ul className="divide-y divide-slate-100">
      {alerts.map((alert) => (
        <li key={alert.id} className="relative flex gap-4 py-4 pl-4 first:pt-1 last:pb-1">
          <span
            aria-hidden="true"
            className={
              "absolute bottom-4 left-0 top-4 w-1 rounded-full " + severityMeta[alert.severity].bar
            }
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <SeverityBadge severity={alert.severity} />
              <span className="text-xs font-medium text-slate-500">{groupLabels[alert.group]}</span>
              <span className="text-xs text-slate-400">
                {new Date(alert.occurred_at).toLocaleString("vi-VN")}
              </span>
            </div>
            <p className="mt-2 font-semibold text-slate-900">{alert.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">{alert.detail}</p>
            {linkPayments && alert.payment_id && (
              <Link
                href={"/payment-requests/" + alert.payment_id}
                className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-teal-700 hover:underline"
              >
                {alert.invoice_reference || "Xem yêu cầu"}
                <Icon name="arrowRight" size={15} />
              </Link>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
