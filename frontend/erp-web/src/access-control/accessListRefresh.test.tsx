import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AccessControlPage } from "../AccessControlPage";
import { ActionBar } from "../action-bar/ActionBar";
import { ActionBarSlotProvider } from "../action-bar/ActionBarSlot";
import { CommandProvider } from "../commands/CommandProvider";
import { KeepAliveViews } from "../WorkspaceComponents";
import { api } from "../erpApi";

vi.mock("../erpApi", () => ({ api: vi.fn(async () => []) }));
afterEach(() => { cleanup(); vi.mocked(api).mockClear(); });

it.each(["members", "policies"] as const)("refreshes the %s workspace through its existing reads only", async (section) => {
  render(<CommandProvider><ActionBarSlotProvider>
    <ActionBar locale="tr" />
    <KeepAliveViews activeKey="access" openKeys={["access"]}>
      <AccessControlPage token="fixture" section={section} />
    </KeepAliveViews>
  </ActionBarSlotProvider></CommandProvider>);
  const refresh = await screen.findByRole("button", { name: "Yenile" });
  await waitFor(() => expect(refresh.getAttribute("aria-disabled")).not.toBe("true"));
  expect(vi.mocked(api)).toHaveBeenCalledTimes(3);
  fireEvent.click(refresh);
  await waitFor(() => expect(vi.mocked(api)).toHaveBeenCalledTimes(6));
  expect(vi.mocked(api).mock.calls.slice(3)).toEqual([
    ["/api/access-control/permissions", "fixture"],
    ["/api/access-control/members", "fixture"],
    ["/api/access-control/rules", "fixture"],
  ]);
});
