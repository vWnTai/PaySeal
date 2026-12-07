export type Period = { from: string; to: string };

export const MAX_PERIOD_DAYS = 366;

const pad = (n: number) => String(n).padStart(2, "0");
export const isoDate = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (value: string) => {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const periodPresets = [
  { key: "thisMonth", label: "Tháng này" },
  { key: "lastMonth", label: "Tháng trước" },
  { key: "last30", label: "30 ngày qua" },
  { key: "thisQuarter", label: "Quý này" },
  { key: "thisYear", label: "Năm nay" },
] as const;

export type PresetKey = (typeof periodPresets)[number]["key"];

export function presetPeriod(key: PresetKey, today = new Date()): Period {
  const y = today.getFullYear();
  const m = today.getMonth();
  const to = isoDate(today);
  switch (key) {
    case "thisMonth":
      return { from: isoDate(new Date(y, m, 1)), to };
    case "lastMonth":
      return { from: isoDate(new Date(y, m - 1, 1)), to: isoDate(new Date(y, m, 0)) };
    case "last30":
      return { from: isoDate(new Date(y, m, today.getDate() - 29)), to };
    case "thisQuarter":
      return { from: isoDate(new Date(y, m - (m % 3), 1)), to };
    case "thisYear":
      return { from: isoDate(new Date(y, 0, 1)), to };
  }
}

/** Trả về thông báo lỗi, hoặc null nếu kỳ hợp lệ. Khớp với kiểm tra ở backend. */
export function periodError(period: Period): string | null {
  if (!period.from || !period.to) return "Chọn đủ ngày bắt đầu và ngày kết thúc.";
  const days = Math.round((parse(period.to).getTime() - parse(period.from).getTime()) / 86_400_000);
  if (days < 0) return "Ngày kết thúc phải sau hoặc trùng ngày bắt đầu.";
  if (days >= MAX_PERIOD_DAYS) return "Kỳ báo cáo tối đa 366 ngày.";
  return null;
}

export function periodQuery(period: Period) {
  return `date_from=${period.from}&date_to=${period.to}`;
}

export function periodLabel(period: Period) {
  const format = (value: string) => parse(value).toLocaleDateString("vi-VN");
  return period.from === period.to
    ? format(period.from)
    : `${format(period.from)} – ${format(period.to)}`;
}
