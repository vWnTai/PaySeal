import type { Payment } from "@/types";

/**
 * Giao diện chỉ dùng các quy tắc này để ẩn/hiện. Backend vẫn là nơi kiểm tra quyền thật;
 * danh sách vai trò ở đây phải khớp với require_roles(...) trong backend/app/api.
 */
export type Role = "OWNER" | "MAKER" | "APPROVER" | "AUDITOR" | "VIEWER" | "API_CLIENT";

export const roleLabels: Record<string, string> = {
  OWNER: "Chủ doanh nghiệp",
  MAKER: "Người lập lệnh",
  APPROVER: "Người duyệt",
  AUDITOR: "Kiểm toán",
  VIEWER: "Người xem",
  API_CLIENT: "Tích hợp API",
};

const permissions = {
  createPayment: ["OWNER", "MAKER"],
  manageBeneficiaries: ["OWNER", "MAKER"],
  decidePayment: ["OWNER", "APPROVER"],
  signPayment: ["OWNER", "APPROVER"],
  revokePayment: ["OWNER", "APPROVER"],
  transfer: ["OWNER", "APPROVER"],
  viewTransfers: ["OWNER", "APPROVER", "AUDITOR"],
  viewCollections: ["OWNER", "APPROVER", "AUDITOR"],
  viewMembers: ["OWNER", "AUDITOR"],
  viewAudit: ["OWNER", "AUDITOR"],
  viewPaymentChannels: ["OWNER", "AUDITOR"],
  exportReport: ["OWNER", "APPROVER"],
  viewAlerts: ["OWNER", "APPROVER", "AUDITOR"],
} satisfies Record<string, Role[]>;

export type Permission = keyof typeof permissions;

export function can(role: string | undefined, permission: Permission): boolean {
  return Boolean(role) && (permissions[permission] as string[]).includes(role as string);
}

export type PaymentAction = "submit" | "approve" | "reject" | "sign" | "revoke";

export type NextStep = {
  /** "action": người xem có việc cần làm; "waiting": đang chờ người khác; "closed": đã kết thúc. */
  kind: "action" | "waiting" | "closed";
  message: string;
  actions: PaymentAction[];
  canTransfer: boolean;
  isMaker: boolean;
};

/** Quyết định người đang xem được làm gì với một yêu cầu, theo đúng quy tắc của backend. */
export function nextStep(
  payment: Pick<
    Payment,
    "status" | "maker_id" | "maker_name" | "approved_by" | "approvals_required"
  >,
  viewer: { userId?: string; role?: string },
): NextStep {
  const isMaker = Boolean(viewer.userId) && payment.maker_id === viewer.userId;
  const maker = isMaker ? "bạn" : payment.maker_name || "người tạo";
  const approvedBy = payment.approved_by || [];
  const remaining = Math.max(0, payment.approvals_required - approvedBy.length);
  const base = { actions: [] as PaymentAction[], canTransfer: false, isMaker };
  const wait = (message: string): NextStep => ({ ...base, kind: "waiting", message });
  const act = (message: string, actions: PaymentAction[]): NextStep => ({
    ...base,
    kind: "action",
    message,
    actions,
  });

  switch (payment.status) {
    case "DRAFT":
      if (isMaker || viewer.role === "OWNER")
        return act("Kiểm tra lại thông tin rồi gửi để bắt đầu phê duyệt.", ["submit"]);
      return wait(`Bản nháp của ${maker}. Chỉ người tạo hoặc chủ doanh nghiệp được gửi phê duyệt.`);

    case "PENDING_APPROVAL":
      if (isMaker)
        return wait(
          `Bạn là người tạo yêu cầu nên không thể tự duyệt. Đang chờ ${remaining} người duyệt độc lập.`,
        );
      if (viewer.userId && approvedBy.includes(viewer.userId))
        return wait(`Bạn đã duyệt yêu cầu này. Cần thêm ${remaining} người duyệt khác.`);
      if (can(viewer.role, "decidePayment"))
        return act("Xem kỹ số tiền và người nhận trước khi quyết định.", ["approve", "reject"]);
      return wait(`Đang chờ người duyệt xem xét (cần thêm ${remaining} lượt duyệt).`);

    case "APPROVED":
      if (can(viewer.role, "signPayment"))
        return act("Đã đủ lượt duyệt. Ký để phát hành PDF có mã QR xác minh.", ["sign"]);
      return wait("Đã đủ lượt duyệt. Đang chờ người duyệt ký và phát hành PDF.");

    case "SIGNED": {
      const canRevoke = can(viewer.role, "revokePayment");
      return {
        ...base,
        kind: canRevoke ? "action" : "closed",
        message: "Đã ký. Tải PDF và gửi kèm liên kết xác minh cho người nhận.",
        actions: canRevoke ? ["revoke"] : [],
        // Backend từ chối người tạo yêu cầu tự chi tiền cho yêu cầu của mình.
        canTransfer: can(viewer.role, "transfer") && !isMaker,
      };
    }

    case "REJECTED":
      return {
        ...base,
        kind: "closed",
        message: "Yêu cầu đã bị từ chối. Tạo yêu cầu mới nếu cần.",
      };
    case "REVOKED":
      return {
        ...base,
        kind: "closed",
        message: "Yêu cầu đã bị thu hồi. Trang xác minh công khai đang báo trạng thái này.",
      };
    case "EXPIRED":
      return { ...base, kind: "closed", message: "Yêu cầu đã hết hiệu lực." };
    case "SUPERSEDED":
      return { ...base, kind: "closed", message: "Yêu cầu đã được thay bằng phiên bản mới." };
    default:
      return { ...base, kind: "closed", message: "Yêu cầu này không còn thao tác tiếp theo." };
  }
}

/** Yêu cầu mà người đang xem có thể duyệt ngay (không phải người tạo, chưa duyệt). */
export function canDecide(
  payment: Pick<Payment, "status" | "maker_id" | "approved_by">,
  viewer: { userId?: string; role?: string },
): boolean {
  return (
    payment.status === "PENDING_APPROVAL" &&
    can(viewer.role, "decidePayment") &&
    payment.maker_id !== viewer.userId &&
    !(payment.approved_by || []).includes(viewer.userId || "")
  );
}
