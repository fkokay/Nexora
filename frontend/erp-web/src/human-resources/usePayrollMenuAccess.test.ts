import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hasPayrollWorkspaceAccess, payrollCapabilitiesPath, usePayrollMenuAccess } from "./usePayrollMenuAccess";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../erpApi", () => ({ api: request }));

describe("effective payroll menu access", () => {
  beforeEach(() => request.mockReset());

  it("uses exact grants, including delegated change-only and approve-only access", () => {
    expect(hasPayrollWorkspaceAccess({ view: true })).toBe(true);
    expect(hasPayrollWorkspaceAccess({ change: true })).toBe(true);
    expect(hasPayrollWorkspaceAccess({ approve: true })).toBe(true);
    expect(hasPayrollWorkspaceAccess({ view: false, change: false, approve: false })).toBe(false);
    expect(hasPayrollWorkspaceAccess({ view: "true", approve: 1 })).toBe(false);
    expect(hasPayrollWorkspaceAccess(null)).toBe(false);
  });

  it("admits an authorized session only after the capability response and fails closed on API errors", async () => {
    request.mockResolvedValueOnce({ approve: true }).mockRejectedValueOnce(new Error("forbidden"));
    const { result, rerender } = renderHook(({ token, tenant }) => usePayrollMenuAccess(token, tenant), {
      initialProps: { token: "member-a", tenant: "company-a" },
    });
    expect(result.current).toBe("checking");
    await waitFor(() => expect(result.current).toBe("allowed"));
    expect(request).toHaveBeenCalledWith(payrollCapabilitiesPath, "member-a", { signal: expect.any(AbortSignal) });
    rerender({ token: "user-b", tenant: "company-b" });
    expect(result.current).toBe("checking");
    await waitFor(() => expect(result.current).toBe("denied"));
  });

  it("ignores a late allow from another company and doesn't fetch without a tenant", async () => {
    let release!: (value: unknown) => void;
    request.mockImplementationOnce(() => new Promise(resolve => { release = resolve; })).mockResolvedValueOnce({ view: false });
    const { result, rerender } = renderHook(({ tenant }) => usePayrollMenuAccess("same-token-fixture", tenant), {
      initialProps: { tenant: "company-one" },
    });
    const oldSignal = request.mock.calls[0][2].signal as AbortSignal;
    rerender({ tenant: "company-two" });
    await waitFor(() => expect(result.current).toBe("denied"));
    expect(oldSignal.aborted).toBe(true);
    await act(async () => { release({ view: true, change: true }); });
    expect(result.current).toBe("denied");
    rerender({ tenant: "" });
    expect(request).toHaveBeenCalledTimes(2);
    expect(result.current).toBe("denied");
  });
  it("rechecks a returning tenant rather than reusing stale access", async () => {
    request.mockResolvedValueOnce({ view: true }).mockImplementationOnce(() => new Promise(() => {}))
      .mockResolvedValueOnce({ view: false });
    const { result, rerender } = renderHook(({ tenant }) => usePayrollMenuAccess("token", tenant), {
      initialProps: { tenant: "company-one" },
    });
    await waitFor(() => expect(result.current).toBe("allowed"));
    rerender({ tenant: "company-two" });
    rerender({ tenant: "company-one" });
    expect(result.current).toBe("checking");
    await waitFor(() => expect(result.current).toBe("denied"));
  });
});
