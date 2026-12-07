"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { formatMoney } from "@/lib/api";
import { compactMoney, niceMax, type MonthPoint } from "@/lib/dashboard";

/* Màu biểu đồ: một sắc teal của thương hiệu, hai bậc (đã kiểm tra bằng validator, nền trắng). */
const SIGNED = "#126f63";
const OPEN = "#5fb3a6";

export function StatTile({
  label,
  value,
  icon,
  href,
}: {
  label: string;
  value: string;
  icon: IconName;
  href: string;
}) {
  return (
    <Link href={href} className="interactive-card group flex flex-col gap-4 !p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-700 transition group-hover:bg-teal-100">
          <Icon name={icon} size={18} />
        </span>
      </div>
      <p className="text-[28px] font-bold leading-none tracking-tight text-slate-900 tabular-nums">
        {value}
      </p>
    </Link>
  );
}

export function MonthlyChart({ data }: { data: MonthPoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  const top = niceMax(Math.max(0, ...data.map((d) => d.signed + d.open)));
  const empty = top === 0;
  const ticks = empty ? [] : [top, top / 2, 0];
  const current = data.length - 1;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-600">
        <Legend color={SIGNED} label="Đã ký" />
        <Legend color={OPEN} label="Đang xử lý" />
      </div>
      {empty ? (
        <div className="mt-4 grid h-56 place-items-center rounded-xl bg-slate-50 text-sm text-slate-500">
          Chưa có yêu cầu trong 6 tháng gần đây.
        </div>
      ) : (
        <div className="mt-4 flex h-60 gap-3">
          <div className="flex w-12 shrink-0 flex-col justify-between pb-7 pt-5 text-right text-[11px] text-slate-400 tabular-nums">
            {ticks.map((t) => (
              <span key={t} className="-translate-y-1/2 last:translate-y-1/2">
                {t === 0 ? "0" : compactMoney(t)}
              </span>
            ))}
          </div>
          <div className="relative flex-1">
            <div className="pointer-events-none absolute inset-x-0 bottom-7 top-5 flex flex-col justify-between">
              {ticks.map((t) => (
                <div
                  key={t}
                  className={t === 0 ? "border-t border-slate-300" : "border-t border-slate-100"}
                />
              ))}
            </div>
            <div className="relative flex h-full">
              {data.map((d, index) => {
                const sum = d.signed + d.open;
                const label = `${d.long}: đã ký ${formatMoney(d.signed, "VND")}, đang xử lý ${formatMoney(d.open, "VND")}`;
                return (
                  <button
                    type="button"
                    key={d.key}
                    aria-label={label}
                    onMouseEnter={() => setActive(index)}
                    onMouseLeave={() => setActive(null)}
                    onFocus={() => setActive(index)}
                    onBlur={() => setActive(null)}
                    className="group relative flex flex-1 flex-col items-center outline-none"
                  >
                    <div
                      className={
                        "flex w-full flex-1 flex-col items-center justify-end rounded-t-lg pt-5 transition-colors " +
                        (active === index ? "bg-slate-50" : "")
                      }
                    >
                      <div
                        className="relative flex w-3/5 max-w-10 flex-col gap-[2px]"
                        style={{ height: `${(sum / top) * 100}%` }}
                      >
                        {index === current && sum > 0 && (
                          <span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap text-[11px] font-semibold text-slate-700 tabular-nums">
                            {compactMoney(sum)}
                          </span>
                        )}
                        {d.open > 0 && (
                          <div
                            className="rounded-t-[4px]"
                            style={{ background: OPEN, flexGrow: d.open }}
                          />
                        )}
                        {d.signed > 0 && (
                          <div
                            className={d.open > 0 ? "" : "rounded-t-[4px]"}
                            style={{ background: SIGNED, flexGrow: d.signed }}
                          />
                        )}
                      </div>
                    </div>
                    <span
                      className={
                        "mt-2 h-5 text-xs " +
                        (index === current ? "font-semibold text-slate-800" : "text-slate-500")
                      }
                    >
                      {d.short}
                    </span>
                    {active === index && (
                      <div
                        role="tooltip"
                        className={
                          "pointer-events-none absolute top-5 z-10 w-48 rounded-xl border border-slate-200 bg-white p-3 text-left text-xs shadow-lg " +
                          (index < data.length / 2 ? "left-[70%]" : "right-[70%]")
                        }
                      >
                        <p className="font-semibold text-slate-900">{d.long}</p>
                        <TooltipRow color={SIGNED} label="Đã ký" value={d.signed} />
                        <TooltipRow color={OPEN} label="Đang xử lý" value={d.open} />
                        <p className="mt-2 flex justify-between border-t border-slate-100 pt-2 font-semibold text-slate-900">
                          <span>Tổng</span>
                          <span className="tabular-nums">{compactMoney(sum)}</span>
                        </p>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
      <table className="sr-only">
        <caption>Giá trị yêu cầu theo tháng</caption>
        <thead>
          <tr>
            <th>Tháng</th>
            <th>Đã ký (VND)</th>
            <th>Đang xử lý (VND)</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.key}>
              <td>{d.long}</td>
              <td>{d.signed}</td>
              <td>{d.open}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: color }} />
      {label}
    </span>
  );
}

function TooltipRow({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <p className="mt-1.5 flex items-center justify-between gap-3 text-slate-600">
      <span className="inline-flex items-center gap-2">
        <span className="h-2 w-2 rounded-[2px]" style={{ background: color }} />
        {label}
      </span>
      <span className="font-medium text-slate-900 tabular-nums">{compactMoney(value)}</span>
    </p>
  );
}

/** Danh sách có thanh đo: tên, thanh và con số trên mỗi hàng, thanh thẳng hàng. */
export function MeterRow({
  href,
  badge,
  title,
  subtitle,
  value,
  share,
}: {
  href: string;
  badge: ReactNode;
  title: string;
  subtitle: string;
  value: ReactNode;
  share: number;
}) {
  return (
    <Link
      href={href}
      className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-xl px-2 py-2.5 transition hover:bg-slate-50"
    >
      {badge}
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-slate-900">{title}</p>
        <p className="truncate text-xs text-slate-500">{subtitle}</p>
      </div>
      <div className="text-right text-sm font-bold text-slate-900 tabular-nums">{value}</div>
      <div className="col-span-3 h-1.5 overflow-hidden rounded-full bg-slate-100 sm:col-start-2 sm:col-end-4">
        <div
          className="h-full rounded-full transition-[width] duration-500"
          style={{ width: `${Math.round(share * 100)}%`, background: SIGNED }}
        />
      </div>
    </Link>
  );
}
