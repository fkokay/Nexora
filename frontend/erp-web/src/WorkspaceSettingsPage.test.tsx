import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceSettingsPage } from './WorkspaceSettingsPage';

afterEach(cleanup);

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
