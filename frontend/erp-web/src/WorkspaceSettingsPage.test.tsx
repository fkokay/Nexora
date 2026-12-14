import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceSettingsPage } from './WorkspaceSettingsPage';

afterEach(() => { cleanup(); localStorage.clear(); });

describe('Ayarlar menüsü', () => {
  it('AI sağlayıcı ayarları satırı Entegrasyonlar\'ın altında durur ve ekranı kendi sekmesinde açar', () => {
    const onNavigate = vi.fn();
    render(
      <WorkspaceSettingsPage
        token="t" tenant={{ id: 't1', name: 'Firma', slug: 'firma', role: 'TenantAdmin' }} requestApi={vi.fn() as never}
        platformStatus="" locale="tr" onLocaleChange={vi.fn()} onThemeChange={vi.fn()} onNavigate={onNavigate}
      />,
    );
    const labels = Array.from(document.querySelectorAll('.settings-sidebar .settings-nav-group button')).map((b) => b.textContent?.trim());
    const integrations = labels.findIndex((text) => text?.includes('Entegrasyonlar'));
    expect(integrations).toBeGreaterThanOrEqual(0);
    expect(labels[integrations + 1]).toContain('AI sağlayıcı ayarları');
    fireEvent.click(screen.getByRole('button', { name: /AI sağlayıcı ayarları/ }));
    expect(onNavigate).toHaveBeenCalledWith('ai-settings');
  });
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
    fireEvent.click(screen.getByRole('button', { name: 'General settings', exact: true }));
    expect(screen.getByRole('tab', { name: 'Email (SMTP)' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getAllByRole('button', { name: 'Save changes' })).toHaveLength(1);
    expect((screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement).disabled).toBe(true);
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
