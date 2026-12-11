import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QualityQuarantineReleasePanel, type QuarantineReleaseState } from "./QualityQuarantineReleasePanel";

afterEach(cleanup);

const base: QuarantineReleaseState = {
  canApprove: true,
  canRelease: false,
  tracking: [{ trackingCode: "SER-B", quantity: 1 }],
};

describe("controlled quality quarantine release", () => {
  it("requires a full reinspection confirmation and reason and does not release stock", async () => {
    const user = userEvent.setup(), submit = vi.fn().mockResolvedValue(undefined);
    render(<QualityQuarantineReleasePanel state={base} rowVersion="inspection" quantity={1} submit={submit} />);
    expect(screen.getByText(/SER-B/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Karantinadan serbest bırak" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Yeniden muayeneyi kaydet" }));
    const save = screen.getByRole("button", { name: "Uygunluğu onayla" });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByRole("textbox", { name: "Gerekçe" }), "Ölçü tolerans içinde");
    expect((save as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole("checkbox"));
    await user.click(save);
    expect(submit).toHaveBeenCalledWith("approve", { allPassed: true, rowVersion: "inspection", reason: "Ölçü tolerans içinde" });
  });

  it("retains the reason, confirmation and request ID when retrying a failed release", async () => {
    const user = userEvent.setup();
    const submit = vi.fn().mockRejectedValueOnce(new Error("Özgün raf doğrulanamadı")).mockResolvedValue(undefined);
    render(<QualityQuarantineReleasePanel state={{ ...base, canApprove: false, canRelease: true,
      releaseRowVersion: "release", reinspectedAt: "2026-12-12" }} rowVersion="inspection" quantity={1} submit={submit} />);
    await user.click(screen.getByRole("button", { name: "Karantinadan serbest bırak" }));
    const reason = screen.getByRole("textbox", { name: "Gerekçe" });
    await user.type(reason, "Onaylı seriyi iade et");
    await user.click(screen.getByRole("checkbox"));
    const save = screen.getByRole("button", { name: "Serbest bırakmayı kaydet" });
    await user.click(save);
    expect((await screen.findByRole("alert")).textContent).toContain("Özgün raf doğrulanamadı");
    expect((reason as HTMLTextAreaElement).value).toBe("Onaylı seriyi iade et");
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
    await user.click(save);
    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit.mock.calls[1]).toEqual(submit.mock.calls[0]);
    expect(submit.mock.calls[0]).toEqual(["release", {
      confirmed: true, reason: "Onaylı seriyi iade et", rowVersion: "release", requestId: expect.any(String),
    }]);
  });

  it("only shows status when the viewer lacks the second-person right or release is already posted", () => {
    const { rerender } = render(<QualityQuarantineReleasePanel state={{ ...base, canApprove: false, reinspectedAt: "2026-12-12" }}
      rowVersion="inspection" quantity={1} submit={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toContain("ikinci bir yetkili");
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<QualityQuarantineReleasePanel state={{ ...base, canApprove: false, releasedAt: "2026-12-12", releaseTransferCode: "TR-12" }}
      rowVersion="inspection" quantity={1} submit={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toContain("TR-12");
  });
});
