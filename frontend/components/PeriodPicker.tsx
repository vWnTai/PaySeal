"use client";

import { periodError, periodPresets, presetPeriod, type Period } from "@/lib/period";

export function PeriodPicker({
  value,
  onChange,
}: {
  value: Period;
  onChange: (period: Period) => void;
}) {
  const error = periodError(value);
  const active = periodPresets.find((preset) => {
    const p = presetPeriod(preset.key);
    return p.from === value.from && p.to === value.to;
  })?.key;
  return (
    <div className="card">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="grid grid-cols-2 gap-3 sm:max-w-md">
          <label>
            <span className="label">Từ ngày</span>
            <input
              type="date"
              value={value.from}
              max={value.to || undefined}
              onChange={(e) => onChange({ ...value, from: e.target.value })}
            />
          </label>
          <label>
            <span className="label">Đến ngày</span>
            <input
              type="date"
              value={value.to}
              min={value.from || undefined}
              onChange={(e) => onChange({ ...value, to: e.target.value })}
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Chọn nhanh kỳ">
          {periodPresets.map((preset) => (
            <button
              key={preset.key}
              type="button"
              aria-pressed={active === preset.key}
              onClick={() => onChange(presetPeriod(preset.key))}
              className={
                "rounded-full border px-3.5 py-1.5 text-sm font-semibold transition " +
                (active === preset.key
                  ? "border-teal-700 bg-teal-700 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50")
              }
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
