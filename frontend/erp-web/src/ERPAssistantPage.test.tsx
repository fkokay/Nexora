import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ERPAssistantPage } from "./ERPAssistantPage";

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("./erpApi", () => ({ api }));
beforeEach(() => { api.mockReset(); });
afterEach(cleanup);

const questionInput = () => screen.getByRole("textbox", { name: "Sorunuz" }) as HTMLTextAreaElement;
const send = () => screen.getByRole("button", { name: "Gönder" }) as HTMLButtonElement;

describe("AI ERP Asistanı", () => {
  it("uses the common heading and lets examples fill the composer without invoking any model", () => {
    render(<ERPAssistantPage token="fixture" />);
    expect(screen.getAllByRole("heading", { level: 1, name: "AI ERP Asistanı" })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).closest(".nx-page-heading")).toBeTruthy();
    expect(screen.getByText("Salt okunur")).toBeTruthy();
    expect(screen.getByText("Yalnızca erişebildiğiniz kayıtlar okunur; değişiklik yapılmaz.")).toBeTruthy();
    const examples = screen.getByRole("region", { name: "Örnek sorular" });
    expect(within(examples).getAllByRole("button")).toHaveLength(4);
    expect(questionInput().getAttribute("aria-describedby")?.split(" ").map(id => document.getElementById(id)?.textContent))
      .toEqual(["Yalnızca erişebildiğiniz kayıtlar okunur; değişiklik yapılmaz.", "0/2000"]);
    fireEvent.submit(questionInput().closest("form")!);
    expect(api).not.toHaveBeenCalled();
    expect(send().disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Depoları listele" }));
    expect(questionInput().value).toBe("Depoları listele");
    expect(document.activeElement).toBe(questionInput());
    expect(send().disabled).toBe(false);
    expect(api).not.toHaveBeenCalled();
  });

  it("keeps the existing model request, history, and read-only confirmation shape with mocked replies", async () => {
    let reply: (value: { answer: string; readOnly: boolean }) => void = () => {};
    api.mockImplementationOnce(() => new Promise((resolve) => { reply = resolve; }))
      .mockResolvedValueOnce({ answer: "Örnek yanıt 2", readOnly: true });
    render(<ERPAssistantPage token="fixture" />);
    fireEvent.change(questionInput(), { target: { value: "  Örnek soru 1  " } });
    fireEvent.click(send());
    expect(screen.getByRole("status").textContent).toContain("Yetkili ERP kayıtları inceleniyor");
    expect(questionInput().disabled).toBe(true);
    fireEvent.submit(questionInput().closest("form")!);
    expect(api).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenNthCalledWith(1, "/api/ai-settings/erp-assistant", "fixture", {
      method: "POST", body: JSON.stringify({ question: "Örnek soru 1", aiSharingConfirmed: true, history: [] }),
    });
    reply({ answer: "Örnek yanıt 1", readOnly: true });
    await screen.findByText("Örnek yanıt 1");
    expect(screen.getByRole("heading", { name: "Yanıt" })).toBeTruthy();
    const log = screen.getByRole("log", { name: "Sohbet" });
    expect(log.getAttribute("aria-live")).toBe("polite");
    expect(within(log).getByText("Örnek yanıt 1")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Örnek sorular" })).toBeNull();
    fireEvent.change(questionInput(), { target: { value: "Örnek soru 2" } });
    fireEvent.click(send());
    expect(api).toHaveBeenNthCalledWith(2, "/api/ai-settings/erp-assistant", "fixture", {
      method: "POST", body: JSON.stringify({ question: "Örnek soru 2", aiSharingConfirmed: true, history: [
        { role: "user", content: "Örnek soru 1" }, { role: "assistant", content: "Örnek yanıt 1" },
      ] }),
    });
    await screen.findByText("Örnek yanıt 2");
  });

  it("restores the question and existing provider error when a send fails", async () => {
    api.mockRejectedValueOnce(new Error("Örnek sağlayıcı yanıt vermedi."));
    render(<ERPAssistantPage token="fixture" />);
    fireEvent.change(questionInput(), { target: { value: "Örnek soru" } });
    fireEvent.click(send());
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Örnek sağlayıcı yanıt vermedi."));
    expect(questionInput().value).toBe("Örnek soru");
    expect(send().disabled).toBe(false);
    expect(questionInput().maxLength).toBe(2000);
  });
});
