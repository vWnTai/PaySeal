import type { Payment } from "@/types";

/** Yêu cầu còn đang trong quy trình (chưa ký, chưa đóng). */
export const OPEN_STATUSES = ["DRAFT", "PENDING_APPROVAL", "APPROVED"];
/** Yêu cầu đã kết thúc mà không còn hiệu lực. */
export const CLOSED_STATUSES = ["REVOKED", "REJECTED", "EXPIRED", "SUPERSEDED"];

type P = Pick<Payment, "status" | "amount_minor" | "currency" | "created_at" | "expires_at">;

const vnd = (items: P[]) => items.filter((p) => p.currency === "VND");
const total = (items: P[]) => vnd(items).reduce((sum, p) => sum + p.amount_minor, 0);
const sameMonth = (date: Date, ref: Date) =>
  date.getFullYear() === ref.getFullYear() && date.getMonth() === ref.getMonth();

/** Chứng từ đã ký và chưa quá hạn hiệu lực. */
export function isActiveSigned(p: P, now: Date) {
  return p.status === "SIGNED" && new Date(p.expires_at) > now;
}

export function summarize(items: P[], now: Date) {
  const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const active = items.filter((p) => isActiveSigned(p, now));
  const pending = items.filter((p) => p.status === "PENDING_APPROVAL");
  return {
    activeValue: total(active),
    activeCount: active.length,
    pendingValue: total(pending),
    pendingCount: pending.length,
    monthCount: items.filter((p) => sameMonth(new Date(p.created_at), now)).length,
    previousMonthCount: items.filter((p) => sameMonth(new Date(p.created_at), previous)).length,
    closedCount: items.filter((p) => CLOSED_STATUSES.includes(p.status)).length,
  };
}

export type MonthPoint = { key: string; short: string; long: string; signed: number; open: number };

/**
 * Giá trị yêu cầu tạo trong từng tháng gần nhất, chia theo đã ký / đang xử lý.
 * Yêu cầu đã đóng (thu hồi, từ chối, hết hạn, bị thay thế) không được tính.
 */
export function monthlyTotals(items: P[], now: Date, months = 6): MonthPoint[] {
  return Array.from({ length: months }, (_, index) => {
    const month = new Date(now.getFullYear(), now.getMonth() - (months - 1 - index), 1);
    const inMonth = items.filter((p) => sameMonth(new Date(p.created_at), month));
    return {
      key: `${month.getFullYear()}-${month.getMonth() + 1}`,
      short: `T${month.getMonth() + 1}`,
      long: `Tháng ${month.getMonth() + 1}/${month.getFullYear()}`,
      signed: total(inMonth.filter((p) => p.status === "SIGNED")),
      open: total(inMonth.filter((p) => OPEN_STATUSES.includes(p.status))),
    };
  });
}

export const pipelineStages = [
  { status: "DRAFT", label: "Bản nháp", hint: "Người lập lệnh đang soạn" },
  { status: "PENDING_APPROVAL", label: "Chờ phê duyệt", hint: "Chờ người duyệt độc lập" },
  { status: "APPROVED", label: "Chờ ký", hint: "Đủ lượt duyệt, chưa phát hành" },
  { status: "SIGNED", label: "Đã ký", hint: "PDF có mã QR đã phát hành" },
] as const;

export function pipeline(items: P[]) {
  return pipelineStages.map((stage) => ({
    ...stage,
    count: items.filter((p) => p.status === stage.status).length,
  }));
}

/** Khớp với backend/app/services/policy.py (chỉ áp dụng cho VND). */
export const controlTiers = [
  { level: 1, title: "Mức 1", rule: "Dưới 10 triệu", control: "1 người duyệt" },
  { level: 2, title: "Mức 2", rule: "10 – 100 triệu", control: "1 người duyệt + MFA" },
  { level: 3, title: "Mức 3", rule: "Trên 100 triệu", control: "2 người duyệt + MFA" },
] as const;

export function tierOf(amountMinor: number) {
  if (amountMinor < 10_000_000) return 1;
  if (amountMinor <= 100_000_000) return 2;
  return 3;
}

export function tiers(items: P[]) {
  const list = vnd(items);
  return controlTiers.map((tier) => {
    const inTier = list.filter((p) => tierOf(p.amount_minor) === tier.level);
    return { ...tier, count: inTier.length, value: total(inTier) };
  });
}

/** Số tiền rút gọn cho ô thống kê và trục biểu đồ: 28,5 tr · 1,2 tỷ. */
export function compactMoney(value: number) {
  const format = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
  if (value >= 1_000_000_000) return format(value / 1_000_000_000) + " tỷ";
  if (value >= 1_000_000) return format(value / 1_000_000) + " tr";
  if (value >= 1_000) return format(value / 1_000) + " nghìn";
  return format(value);
}

/** Giá trị trục tròn gần nhất phía trên giá trị lớn nhất (1, 2, 2,5, 5 × 10ⁿ). */
export function niceMax(value: number) {
  if (value <= 0) return 0;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * magnitude >= value) ?? 10;
  return step * magnitude;
}
