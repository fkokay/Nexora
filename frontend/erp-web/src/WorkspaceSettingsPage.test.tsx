import { cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceSettingsPage } from './WorkspaceSettingsPage';

afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });

describe('Ayarlar menüsü', () => {
  it("keeps AI in the same shell, saves through the existing API, and never renders a configured secret", async () => {
    const onNavigate = vi.fn();
    const fixture = { provider: "OpenAI", openAIKeyConfigured: true, openAIModel: "qa-openai",
      nvidiaKeyConfigured: true, nvidiaModel: "qa-nvidia", liveEvaluationEnabled: false };
    const requestApi = vi.fn(async (_url: string, _token: string, options?: RequestInit) =>
      options?.method === "PUT" ? { ...fixture, provider: "NVIDIA" } : fixture);
    render(
      <WorkspaceSettingsPage
        token="t" tenant={{ id: 't1', name: 'Firma', slug: 'firma', role: 'TenantAdmin' }} requestApi={requestApi as never}
        platformStatus="" locale="tr" onLocaleChange={vi.fn()} onThemeChange={vi.fn()} onNavigate={onNavigate}
      />,
    );
    const labels = Array.from(document.querySelectorAll('.settings-sidebar .settings-nav-group button')).map((b) => b.textContent?.trim());
    const integrations = labels.findIndex((text) => text?.includes('Entegrasyonlar'));
    expect(integrations).toBeGreaterThanOrEqual(0);
    expect(labels[integrations + 1]).toContain('AI sağlayıcı ayarları');
    fireEvent.click(screen.getByRole('button', { name: /AI sağlayıcı ayarları/ }));
    const ai = await screen.findByRole("region", { name: "AI sağlayıcı ayarları" });
    expect(screen.getByRole("heading", { name: "Ayarlar" }).tagName).toBe("H1");
    expect(await within(ai).findAllByRole("heading", { name: "AI sağlayıcı ayarları" })).toHaveLength(1);
    expect(onNavigate).not.toHaveBeenCalled();
    const key = await within(ai).findByLabelText("API anahtarı") as HTMLInputElement;
    expect(key.type).toBe("password");
    expect(key.value).toBe("");
    expect(key.placeholder).toMatch(/^•+$/);
    expect(requestApi).toHaveBeenCalledExactlyOnceWith("/api/ai-settings", "t");
    fireEvent.change(within(ai).getByRole("combobox", { name: "Sağlayıcı" }), { target: { value: "NVIDIA" } });
    expect((within(ai).getByRole("combobox", { name: "Metin modeli" }) as HTMLSelectElement).value).toBe("qa-nvidia");
    fireEvent.click(within(ai).getByRole("checkbox", { name: "NVIDIA anahtarını sil" }));
    fireEvent.click(screen.getByRole("button", { name: "Sistem Bilgileri" }));
    expect(screen.queryByRole("combobox", { name: "Sağlayıcı" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "AI sağlayıcı ayarları" }));
    expect((within(ai).getByRole("checkbox", { name: "NVIDIA anahtarını sil" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(within(ai).getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(requestApi).toHaveBeenCalledTimes(2));
    expect(requestApi.mock.calls[1]?.slice(0, 2)).toEqual(["/api/ai-settings", "t"]);
    expect(JSON.parse(requestApi.mock.calls[1]?.[2]?.body as string)).toEqual({
      provider: "NVIDIA", openAIKey: null, openAIModel: "qa-openai", nvidiaKey: null, nvidiaModel: "qa-nvidia",
      clearOpenAIKey: false, clearNvidiaKey: true,
    });
    await within(ai).findByText("AI sağlayıcı ayarları güvenli biçimde kaydedildi.");
    expect((within(ai).getByRole("checkbox", { name: "NVIDIA anahtarını sil" }) as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Sistem Bilgileri" }));
    const system = screen.getByRole("region", { name: "Sistem Bilgileri" });
    expect(within(system).getAllByRole("heading", { name: "Sistem Bilgileri" })).toHaveLength(1);
    expect(within(system).getByText("Nexora ERP")).toBeTruthy();
    expect(within(system).getByText("Firma kodu")).toBeTruthy();
    expect(within(system).queryByRole("button", { name: "Kaydet" })).toBeNull();
  });
});

it.each([false, true])('opens Number Series in Settings (direct category: %s)', async direct => {
  const request = vi.fn(async () => new Response(JSON.stringify([
    { documentType: 'SalesInvoice', scenarioCode: null, pattern: 'NXR{YYYY}{SEQ:6}', resetsYearly: true },
  ]), { headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', request);
  const onNavigate = vi.fn();
  render(<WorkspaceSettingsPage token="synthetic"
    tenant={{ id: 't1', name: 'Firma', slug: 'firma', role: 'TenantAdmin' }}
    requestApi={vi.fn() as never} platformStatus="" locale="tr" onLocaleChange={vi.fn()} onThemeChange={vi.fn()}
    onNavigate={onNavigate} initialCategory={direct ? 'series' : undefined} />);
  if (!direct) fireEvent.click(screen.getByRole('button', { name: 'Numara Serileri' }));
  expect(screen.getByRole('heading', { name: 'Numara Serileri' })).toBeTruthy();
  expect(await screen.findByDisplayValue('NXR{YYYY}{SEQ:6}')).toBeTruthy();
  expect(onNavigate).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(expect.stringContaining('/api/document-number-templates/'), expect.objectContaining({ method: 'GET' }));
});

const KEY = 'aierp.workspace-preferences.user';

function settings(locale: 'tr' | 'en' = 'tr') {
  const requestApi = vi.fn();
  const onLocaleChange = vi.fn();
  const onThemeChange = vi.fn();
  const view = render(<WorkspaceSettingsPage token="synthetic"
    tenant={{ id: 't1', name: 'Firma', slug: 'firma', role: 'TenantAdmin' }}
    requestApi={requestApi as never} platformStatus="" locale={locale}
    onLocaleChange={onLocaleChange} onThemeChange={onThemeChange} onNavigate={vi.fn()} />);
  return { ...view, requestApi, onLocaleChange, onThemeChange };
}

describe('Tarayıcıdaki oturum süresi tercihi', () => {
  it.each(['0', '4', '481', '5.5', '5e1', ''])('does not persist an invalid edit (%j)', (value) => {
    localStorage.setItem(KEY, JSON.stringify({ sessionTimeout: 30, theme: 'light', rememberTabs: false }));
    const { requestApi, onLocaleChange, onThemeChange } = settings();
    const input = screen.getByRole('spinbutton', { name: 'Oturum zaman aşımı' });
    fireEvent.change(input, { target: { value } });
    const feedback = screen.getByRole('alert');
    const descriptions = input.getAttribute('aria-describedby')?.split(' ').map(id => document.getElementById(id)?.textContent).join(' ');
    expect(feedback.textContent).toContain('5 ile 480 arasında tam dakika');
    expect(descriptions).toContain('Bu tercih oturumu otomatik olarak kapatmaz.');
    expect(descriptions).toContain('5 ile 480 arasında');
    fireEvent.click(screen.getByRole('button', { name: 'Değişiklikleri kaydet' }));
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ sessionTimeout: 30, theme: 'light', rememberTabs: false });
    expect(onLocaleChange).not.toHaveBeenCalled();
    expect(onThemeChange).not.toHaveBeenCalled();
    expect(requestApi).not.toHaveBeenCalled();
  });

  it.each([5, 480])('persists the inclusive boundary %i and preserves other preferences', value => {
    localStorage.setItem(KEY, JSON.stringify({ sessionTimeout: 30, rememberTabs: false, customFlag: 'keep' }));
    const view = settings();
    const input = screen.getByRole('spinbutton', { name: 'Oturum zaman aşımı' });
    fireEvent.change(input, { target: { value: String(value) } });
    expect(input.getAttribute('aria-invalid')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Değişiklikleri kaydet' }));
    expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({ sessionTimeout: value, rememberTabs: false, customFlag: 'keep' });
    expect(view.requestApi).not.toHaveBeenCalled();
    view.unmount();
    settings();
    expect((screen.getByRole('spinbutton', { name: 'Oturum zaman aşımı' }) as HTMLInputElement).value).toBe(String(value));
  });

  it('warns about a legacy invalid duration without altering it on unrelated save, then allows repair', () => {
    localStorage.setItem(KEY, JSON.stringify({ sessionTimeout: 481, systemNotifications: true, rememberTabs: false }));
    settings();
    const input = screen.getByRole('spinbutton', { name: 'Oturum zaman aşımı' }) as HTMLInputElement;
    expect(input.value).toBe('481');
    expect(screen.getByRole('alert').textContent).toContain('Kayıtlı süre geçersiz.');
    fireEvent.click(screen.getByRole('switch', { name: 'systemNotifications' }));
    fireEvent.click(screen.getByRole('button', { name: 'Değişiklikleri kaydet' }));
    expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({ sessionTimeout: 481, systemNotifications: false, rememberTabs: false });
    expect(screen.getByRole('alert').textContent).toContain('Kayıtlı süre geçersiz.');
    fireEvent.change(input, { target: { value: '480' } });
    fireEvent.click(screen.getByRole('button', { name: 'Değişiklikleri kaydet' }));
    expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({ sessionTimeout: 480, systemNotifications: false, rememberTabs: false });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('uses the same validation in Security and explains the local, unenforced preference in English', () => {
    settings('en');
    fireEvent.click(screen.getByRole('tab', { name: /^Security$/ }));
    const input = screen.getByRole('spinbutton', { name: 'Session timeout' });
    expect(screen.getByText('Saved only in this browser. This preference does not sign you out automatically.')).toBeTruthy();
    fireEvent.change(input, { target: { value: '481' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Appearance & theme' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(document.activeElement).toBe(screen.getByRole('spinbutton', { name: 'Session timeout' }));
    expect(screen.getByRole('alert').textContent).toContain('Enter a whole number from 5 to 480 minutes.');
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});

describe('Reference settings layout', () => {
  it('moves among settings tabs with keys, gives the active panel its name and retains the selected tab across categories', () => {
    settings('en');
    const first = screen.getByRole('tab', { name: 'Application settings' });
    const last = screen.getByRole('tab', { name: 'Email (SMTP)' });
    expect(screen.getByRole('tabpanel', { name: 'Application settings' }).id).toBe(first.getAttribute('aria-controls'));
    first.focus();
    fireEvent.keyDown(first, { key: 'End' });
    expect(document.activeElement).toBe(last);
    expect(last.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel', { name: 'Email (SMTP)' }).id).toBe(last.getAttribute('aria-controls'));
    fireEvent.click(screen.getByRole('button', { name: 'Notification settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'General settings' }));
    expect(screen.getByRole('tab', { name: 'Email (SMTP)' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getAllByRole('button', { name: 'Save changes' })).toHaveLength(1);
    expect((screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement).disabled).toBe(true);
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});

it.each([["tr", ["Varsayılan dil", "Varsayılan tema", "Varsayılan kayıt sayısı"]], ["en", ["Default language", "Default theme", "Default rows per page"]]] as const)("labels the application selects in %s", (locale, labels) => {
  settings(locale)
  for (const label of labels) expect(screen.getByRole("combobox", { name: label })).toBeTruthy()
})
