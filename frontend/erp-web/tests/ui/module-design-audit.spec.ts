import { expect, test, type Page } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { matchCommonActionText } from '../../src/ui-audit/matchCommonActionText'

type Screen = { group: string; label: string; index: number }
type Finding = { screen: string; viewport: string; check: string; detail: string }

const auditDir = resolve('test-results/ui-design-audit')

async function openAllModules(page: Page, expandAll = true) {
  const dialog = page.getByRole('dialog', { name: /modül ve ekran arama|module and screen search/i })
  if (!await dialog.isVisible().catch(() => false)) {
    const launcherButton = page.locator('.launcher-all-modules')
    if (await launcherButton.isVisible()) await launcherButton.click()
    else await page.keyboard.press('Control+k')
  }
  await expect(dialog).toBeVisible()
  const search = dialog.getByRole('textbox')
  if (await search.inputValue()) await search.fill('')
  const allModules = dialog.getByRole('button', { name: /tüm modüller|all modules/i })
  if (await allModules.isVisible()) await allModules.click()

  const groups = dialog.locator('.workspace-search-group')
  await expect(groups.first()).toBeVisible()
  for (let index = 0; expandAll && index < await groups.count(); index += 1) {
    const header = groups.nth(index).locator('> button')
    if (await header.getAttribute('aria-expanded') !== 'true') await header.click()
  }
  return { dialog, groups }
}

async function discoverScreens(page: Page): Promise<Screen[]> {
  const { dialog, groups } = await openAllModules(page)
  const screens: Screen[] = []
  for (let groupIndex = 0; groupIndex < await groups.count(); groupIndex += 1) {
    const group = groups.nth(groupIndex)
    const groupName = (await group.locator('> button b').innerText()).trim()
    const options = group.locator('button[role="option"]')
    for (let index = 0; index < await options.count(); index += 1) {
      const label = (await options.nth(index).locator('b').innerText()).trim()
      screens.push({ group: groupName, label, index })
    }
  }
  await dialog.getByRole('button', { name: /aramayı kapat|close search/i }).click()
  await expect(dialog).toBeHidden()
  return screens
}

async function openScreen(page: Page, screen: Screen) {
  const closeButtons = page.locator('.workspace-tab-close')
  while (await closeButtons.count()) {
    const currentCount = await closeButtons.count()
    await closeButtons.first().click()
    await expect(closeButtons).toHaveCount(currentCount - 1)
  }
  const { dialog, groups } = await openAllModules(page, false)
  let group = groups.nth(0)
  for (let index = 0; index < await groups.count(); index += 1) {
    const candidate = groups.nth(index)
    if ((await candidate.locator('> button b').innerText()).trim() === screen.group) {
      group = candidate
      break
    }
  }
  await expect(group.locator('> button b')).toHaveText(screen.group)
  const header = group.locator('> button')
  if (await header.getAttribute('aria-expanded') !== 'true') await header.click()
  const options = group.locator('button[role="option"]')
  const option = options.nth(screen.index)
  await expect(option.locator('b')).toHaveText(screen.label)
  await option.click()
  await expect(dialog).toBeHidden({ timeout: 15_000 })
  await expect(page.locator('#root')).not.toBeEmpty()
  await expect(page.locator('#root')).toContainText(/\S/, { timeout: 10_000 })
  if (screen.label === 'Ana Sayfa') {
    await expect(page.locator('.module-launcher-topbar')).toBeVisible()
    return
  }
  const activeTab = page.locator('.workspace-tabs [role="tab"][aria-selected="true"]')
  await expect(activeTab).toBeVisible()
  await expect(page.locator('.workspace-page-loading:visible')).toHaveCount(0, { timeout: 30_000 })
  const aliases: Record<string, string> = { 'AI Asistan': 'AI ERP Asistanı', 'Dış ticaret dosya durumları': 'Dış ticaret raporları' }
  const activeTabText = (await activeTab.innerText()).trim()
  if (activeTabText) expect(activeTabText.toLocaleLowerCase('tr')).toContain((aliases[screen.label] || screen.label).toLocaleLowerCase('tr'))
  if (aliases[screen.label]) await expect(page.getByRole('heading', { name: screen.label === 'AI Asistan' ? 'AI ERP Asistanı' : screen.label, exact: true }).first()).toBeVisible()
}

async function inspectLayout(page: Page, screen: Screen, viewport: string, findings: Finding[]) {
  const state = await page.evaluate(() => {
    const root = document.documentElement
    const main = document.querySelector('main.main-area, main.auth-shell, main.auth-tenant-shell')
    const visibleText = (main?.textContent || document.body.textContent || '').replace(/\s+/g, ' ').trim()
    const unlabeled = [...document.querySelectorAll('button, input:not([type="hidden"]), select, textarea')]
      .filter((element) => {
        const node = element as HTMLInputElement
        const style = getComputedStyle(node)
        if (!node.checkVisibility({ checkVisibilityCSS: true }) || node.closest('[aria-hidden="true"], [inert]')) return false
        if (node.getBoundingClientRect().width === 0 || node.getBoundingClientRect().height === 0) return false
        const text = node.tagName === 'BUTTON' ? (node.textContent || '').trim() : ''
        const hasLabel = node.labels && node.labels.length > 0
        const iconLabel = [...node.querySelectorAll('svg')].some(svg =>
          svg.getAttribute('aria-label') || svg.getAttribute('title') || svg.querySelector('title')?.textContent?.trim(),
        )
        return !text && !hasLabel && !node.getAttribute('aria-label') && !node.getAttribute('aria-labelledby') && !node.getAttribute('title') && !iconLabel
      })
      .slice(0, 12)
      .map((node) => {
        const element = node as HTMLElement
        const classNames = String(element.className || '').split(/\s+/).filter(Boolean).slice(0, 2).join('.')
        const scope = element.closest('section, form, header, nav') as HTMLElement | null
        const scopeName = scope ? `${scope.tagName.toLowerCase()}.${String(scope.className || '').split(/\s+/).filter(Boolean).slice(0, 2).join('.')}` : 'no-section'
        return `${element.tagName.toLowerCase()}.${classNames || '(no-class)'} in ${scopeName}`
      })

    return {
      viewportWidth: window.innerWidth,
      documentWidth: root.scrollWidth,
      mainWidth: main?.scrollWidth ?? root.scrollWidth,
      textLength: visibleText.length,
      unlabeled,
    }
  })

  if (state.documentWidth > state.viewportWidth + 2) {
    findings.push({ screen: screen.label, viewport, check: 'horizontal-overflow', detail: `Document ${state.documentWidth}px wide in a ${state.viewportWidth}px viewport.` })
  }
  if (state.textLength < 20) {
    findings.push({ screen: screen.label, viewport, check: 'empty-screen', detail: `Only ${state.textLength} visible text characters were rendered.` })
  }
  if (state.unlabeled.length) {
    findings.push({ screen: screen.label, viewport, check: 'unlabeled-controls', detail: state.unlabeled.join(', ') })
  }
}

const standardCommands = new Set(['new', 'open', 'save', 'delete', 'refresh', 'filter', 'print', 'export', 'more', 'undo'])
async function inspectActionBar(page: Page, screen: Screen, viewport: string, findings: Finding[]) {
  await page.waitForSelector('[data-nx-action-bar]', { timeout: 2000 }).catch(() => undefined)
  const state = await page.evaluate(() => {
    const bar = document.querySelector('[data-nx-action-bar]')
    const commands = bar ? [...bar.querySelectorAll('[data-command]')].filter(node => node.checkVisibility({ checkVisibilityCSS: true }) && !node.closest('[role="menu"]')).map(node => node.getAttribute('data-command') || '') : []
    const headerSelector = '.heading-actions, .page-heading, .list-v2-heading, .list-v2-export-slot, .rf-toolbar'
    const headerButtons = [...document.querySelectorAll('button, a')]
      .filter((node) => {
        const element = node as HTMLElement
        if (element.closest('[data-nx-action-bar]') || element.closest('[role="dialog"], [aria-modal="true"], .modal-backdrop')) return false
        if (!element.closest(headerSelector)) return false
        const style = getComputedStyle(element)
        const rect = element.getBoundingClientRect()
        if (style.display === 'none' || style.visibility === 'hidden' || rect.width === 0 || rect.height === 0) return false
        return element.getAttribute('aria-disabled') !== 'true' && !(element as HTMLButtonElement).disabled
      })
      .map((node) => {
        // Shortcut badges (<kbd>) are not part of the label.
        const label = node.cloneNode(true) as HTMLElement
        label.querySelectorAll('kbd').forEach((kbd) => kbd.remove())
        return { text: (label.textContent || '').replace(/\s+/g, ' ').trim(), recordForm: Boolean(node.closest('.rf-toolbar')) }
      })
    return { isLauncher: Boolean(document.querySelector('.module-launcher-topbar')), hasBar: Boolean(bar), expectsBar: [...document.querySelectorAll('[data-nx-action-bar-slot]')].some(node => node.checkVisibility({ checkVisibilityCSS: true })), commands, headerButtons }
  })

  if (state.isLauncher) return // the launcher/dashboard intentionally has no action bar
  if (!state.hasBar && state.expectsBar) {
    findings.push({ screen: screen.label, viewport, check: 'action-bar-missing', detail: 'No [data-nx-action-bar] element on the screen.' })
  } else if (state.hasBar) {
    const actual = state.commands.filter(command => standardCommands.has(command))
    if (new Set(actual).size !== actual.length || (actual.includes('delete') && actual.at(-1) !== 'delete')) {
      findings.push({ screen: screen.label, viewport, check: 'action-bar-order', detail: `Duplicate standard command or unpinned delete: ${actual.join(',')}.` })
    }
  }
  for (const { text, recordForm } of state.headerButtons) {
    const command = matchCommonActionText(text, { endsWith: recordForm })
    if (command && state.commands.includes(command)) {
      findings.push({ screen: screen.label, viewport, check: 'duplicate-common-action', detail: `Page header button "${text}" duplicates the action bar "${command}" command.` })
    }
  }
}

async function verifyGlobalSearch(page: Page, screen: Screen) {
  await page.keyboard.press('Control+k')
  const dialog = page.getByRole('dialog', { name: /modül ve ekran arama|module and screen search/i })
  const hasDialog = await dialog.isVisible().catch(() => false)
  const searchArea = hasDialog ? dialog : page.locator('.module-launcher-search')
  await expect(searchArea).toBeVisible()
  await searchArea.getByRole('textbox').fill(screen.label)
  const option = searchArea.getByRole('option').first()
  await expect(option).toContainText(screen.label)
  await option.click()
  if (hasDialog) await expect(dialog).toBeHidden()
  const activeTab = page.locator('.workspace-tabs [role="tab"][aria-selected="true"]')
  const activeTabText = (await activeTab.innerText()).trim()
  if (activeTabText) expect(activeTabText.toLocaleLowerCase()).toContain(screen.label.toLocaleLowerCase())
  else await expect(activeTab).toHaveAttribute('aria-label', /modül arama|module search/i)
}

test('authorized module screens render, navigate, and remain usable at desktop and mobile sizes', async ({ page, baseURL }, testInfo) => {
  test.setTimeout(30 * 60 * 1000)
  page.setDefaultTimeout(10_000)
  const findings: Finding[] = []
  const runtimeErrors: string[] = []
  const consoleErrors: string[] = []
  const apiErrors: string[] = []
  let currentScreen = 'application startup'
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  page.on('console', async (message) => {
    if (message.type() === 'error') {
      const location = message.location()
      const source = location.url ? ` (${location.url}:${location.lineNumber}:${location.columnNumber})` : ''
      const diagnostic = await Promise.all(message.args().slice(1).map(async (argument) => {
        try { return await argument.evaluate(value => value?.stack || value?.message || '') }
        catch { return '' }
      }))
      const stack = diagnostic.find(value => value)?.trim()
      consoleErrors.push(`${currentScreen}: ${message.text()}${source}${stack ? `\n${stack}` : ''}`)
    }
  })
  page.on('response', (response) => {
    if (response.url().includes('/api/') && response.status() >= 400) apiErrors.push(`${response.status()} ${response.url()}`)
  })

  await page.goto(baseURL!, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.module-launcher-topbar, main.main-area')).toBeVisible({ timeout: 30_000 })
  const screens = await discoverScreens(page)
  expect(screens.length, 'The authorized module index should provide screens to audit.').toBeGreaterThan(0)
  const filter = process.env.NEXORA_UI_SCREEN_FILTER?.trim().toLocaleLowerCase('tr')
  const filters = filter?.split('|').map(value => value.trim()).filter(Boolean) ?? []
  const auditScreens = filters.length ? screens.filter(screen => filters.some(value => `${screen.group} ${screen.label}`.toLocaleLowerCase('tr').includes(value))) : screens
  expect(auditScreens.length, `No authorized screen matched NEXORA_UI_SCREEN_FILTER="${filter}".`).toBeGreaterThan(0)
  await mkdir(auditDir, { recursive: true })
  const audited: Array<Screen & { desktop: boolean; mobile: boolean }> = []
  const recordProgress = async () => {
    await writeFile(resolve(auditDir, 'progress.json'), JSON.stringify({
      screensAvailable: screens.length, screensPlanned: auditScreens.length,
      discovered: auditScreens, audited, findings,
    }, null, 2), 'utf8')
  }
  await recordProgress()
  console.log(`UI audit: ${screens.length} available, ${auditScreens.length} planned`)
  const searchableScreen = auditScreens.find(screen => screen.label !== "Ana Sayfa")
  if (searchableScreen) await verifyGlobalSearch(page, searchableScreen)

  for (const screen of auditScreens) {
    let desktop = false
    let mobile = false
    currentScreen = screen.label
    const runtimeStart = runtimeErrors.length
    const consoleStart = consoleErrors.length
    const apiStart = apiErrors.length
    await page.setViewportSize({ width: 1440, height: 900 })
    try {
      await openScreen(page, screen)
      await inspectLayout(page, screen, 'desktop 1440×900', findings)
      await inspectActionBar(page, screen, 'desktop 1440×900', findings)
      desktop = true

      await page.setViewportSize({ width: 390, height: 844 })
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      await inspectLayout(page, screen, 'mobile 390×844', findings)
      mobile = true
      await page.setViewportSize({ width: 1440, height: 900 })
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      findings.push({ screen: screen.label, viewport: 'both', check: 'screen-navigation', detail })
      await mkdir(auditDir, { recursive: true })
      const fileName = screen.label.replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) || 'screen'
      await page.screenshot({ path: resolve(auditDir, `${fileName}.png`), fullPage: true }).catch(() => undefined)
      await page.keyboard.press('Escape').catch(() => undefined)
      await page.setViewportSize({ width: 1440, height: 900 })
    }

    const newRuntimeErrors = runtimeErrors.slice(runtimeStart)
    const newConsoleErrors = [...new Set(consoleErrors.slice(consoleStart))]
    const newApiErrors = apiErrors.slice(apiStart)
    if (newRuntimeErrors.length) findings.push({ screen: screen.label, viewport: 'both', check: 'javascript-runtime', detail: newRuntimeErrors.join(' | ') })
    if (newConsoleErrors.length) findings.push({ screen: screen.label, viewport: 'both', check: 'console-error', detail: newConsoleErrors.join(' | ') })
    if (newApiErrors.length) findings.push({ screen: screen.label, viewport: 'both', check: 'api-response', detail: newApiErrors.join(' | ') })
    audited.push({ ...screen, desktop, mobile })
    await recordProgress()
    console.log(`UI audit ${audited.length}/${auditScreens.length}: ${screen.group} / ${screen.label}`)
  }

  await mkdir(auditDir, { recursive: true })
  const report = {
    baseURL,
    completedAt: new Date().toISOString(),
    screensAvailable: screens.length,
    screensAudited: audited.length,
    screensBothViewports: audited.filter(screen => screen.desktop && screen.mobile).length,
    audited,
    viewports: ['desktop 1440×900', 'mobile 390×844'],
    findings,
  }
  await writeFile(resolve(auditDir, 'report.json'), JSON.stringify(report, null, 2), 'utf8')
  await testInfo.attach('ui-design-audit.json', { path: resolve(auditDir, 'report.json'), contentType: 'application/json' })
  expect(findings, `UI audit found ${findings.length} issue(s). See test-results/ui-design-audit/report.json and the Playwright HTML report.`).toEqual([])
})
