import { describe, expect, it } from "vitest";
import { can, canDecide, nextStep } from "./roles";

const MAKER = "user-maker";
const APPROVER = "user-approver";
const OTHER_APPROVER = "user-approver-2";

function payment(
  status: string,
  extra: Partial<{ approved_by: string[]; approvals_required: number }> = {},
) {
  return {
    status,
    maker_id: MAKER,
    maker_name: "Demo Maker",
    approved_by: [],
    approvals_required: 1,
    ...extra,
  };
}

describe("can", () => {
  it("matches backend role rules", () => {
    expect(can("MAKER", "createPayment")).toBe(true);
    expect(can("MAKER", "decidePayment")).toBe(false);
    expect(can("APPROVER", "decidePayment")).toBe(true);
    expect(can("APPROVER", "createPayment")).toBe(false);
    expect(can("OWNER", "viewAudit")).toBe(true);
    expect(can("AUDITOR", "transfer")).toBe(false);
    expect(can(undefined, "createPayment")).toBe(false);
  });
});

describe("nextStep", () => {
  it("does not offer approval to the maker of a pending request", () => {
    const step = nextStep(payment("PENDING_APPROVAL"), { userId: MAKER, role: "MAKER" });
    expect(step.kind).toBe("waiting");
    expect(step.actions).toEqual([]);
    expect(step.message).toContain("không thể tự duyệt");
  });

  it("does not offer approval to an OWNER who created the request", () => {
    const step = nextStep(payment("PENDING_APPROVAL"), { userId: MAKER, role: "OWNER" });
    expect(step.actions).toEqual([]);
  });

  it("offers approve and reject to an independent approver", () => {
    const step = nextStep(payment("PENDING_APPROVAL"), { userId: APPROVER, role: "APPROVER" });
    expect(step.kind).toBe("action");
    expect(step.actions).toEqual(["approve", "reject"]);
  });

  it("waits for a second approver after the first approval", () => {
    const pending = payment("PENDING_APPROVAL", { approved_by: [APPROVER], approvals_required: 2 });
    expect(nextStep(pending, { userId: APPROVER, role: "APPROVER" }).actions).toEqual([]);
    expect(nextStep(pending, { userId: OTHER_APPROVER, role: "APPROVER" }).actions).toEqual([
      "approve",
      "reject",
    ]);
  });

  it("lets only the maker or an owner submit a draft", () => {
    expect(nextStep(payment("DRAFT"), { userId: MAKER, role: "MAKER" }).actions).toEqual([
      "submit",
    ]);
    expect(nextStep(payment("DRAFT"), { userId: "x", role: "OWNER" }).actions).toEqual(["submit"]);
    expect(nextStep(payment("DRAFT"), { userId: APPROVER, role: "APPROVER" }).actions).toEqual([]);
  });

  it("offers signing to approvers but not to the maker role", () => {
    expect(nextStep(payment("APPROVED"), { userId: APPROVER, role: "APPROVER" }).actions).toEqual([
      "sign",
    ]);
    expect(nextStep(payment("APPROVED"), { userId: MAKER, role: "MAKER" }).kind).toBe("waiting");
  });

  it("hides the transfer link from the maker of a signed request", () => {
    expect(nextStep(payment("SIGNED"), { userId: MAKER, role: "OWNER" }).canTransfer).toBe(false);
    expect(nextStep(payment("SIGNED"), { userId: APPROVER, role: "APPROVER" }).canTransfer).toBe(
      true,
    );
  });

  it("offers nothing on closed requests", () => {
    for (const status of ["REJECTED", "REVOKED", "EXPIRED", "SUPERSEDED"])
      expect(nextStep(payment(status), { userId: APPROVER, role: "OWNER" }).actions).toEqual([]);
  });
});

describe("canDecide", () => {
  it("excludes own and already approved requests", () => {
    const viewer = { userId: APPROVER, role: "APPROVER" };
    expect(canDecide(payment("PENDING_APPROVAL"), viewer)).toBe(true);
    expect(canDecide(payment("PENDING_APPROVAL", { approved_by: [APPROVER] }), viewer)).toBe(false);
    expect(canDecide(payment("PENDING_APPROVAL"), { userId: MAKER, role: "OWNER" })).toBe(false);
  });
});
