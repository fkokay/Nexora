import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { LauncherAssistantWidget } from "./LauncherAssistantWidget"

afterEach(cleanup)

it("exposes the assistant question and send controls to assistive technology", () => {
  render(<LauncherAssistantWidget token="synthetic" selected={false} />)
  expect(screen.getByRole("textbox", { name: "ERP asistanına soru sor" })).toBeTruthy()
  expect(screen.getByRole("button", { name: "Soruyu gönder" })).toBeTruthy()
})
