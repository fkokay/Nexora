import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { CommandProvider } from '../commands/CommandProvider'
import ProvisioningForm from './components/ProvisioningForm'

afterEach(cleanup)

it('offers the sector profile with general as the default', () => {
  const onChange = vi.fn()
  render(<CommandProvider><ProvisioningForm form={{ name: '', slug: '', baseCurrencyCode: 'TRY', adminEmail: '', adminDisplayName: '', sectorProfile: 'general' }}
    error="" busy={false} onChange={onChange} onSubmit={vi.fn()} /></CommandProvider>)
  const select = screen.getByLabelText('Sektör profili') as HTMLSelectElement
  expect(select.value).toBe('general')
  expect([...select.options].map((option) => option.text)).toEqual(['Genel', 'Üretim', 'Dağıtım', 'Hizmet'])
  fireEvent.change(select, { target: { value: 'service' } })
  expect(onChange).toHaveBeenCalledWith('sectorProfile', 'service')
})
