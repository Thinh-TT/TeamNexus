import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { home, root } from './source.mjs'
import { lessons } from '../content/study.mjs'
const require = createRequire(import.meta.url)
const { chromium } = require(
  process.env.ATLAS_PLAYWRIGHT ||
    root + '/videos/teamnexus-demo/.venv/Lib/site-packages/playwright/driver/package',
)
const app = readFileSync(home + '/index.html')
const server = createServer((req, res) => {
  if (req.url !== '/preview/index.html') {
    res.writeHead(404)
    res.end()
    return
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.end(app)
})
const local = pathToFileURL(process.env.ATLAS_PREVIEW || home + '/index.html').href
mkdirSync(home + '/qa', { recursive: true })
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const web = 'http://127.0.0.1:' + server.address().port + '/preview/index.html'
const results = []
try {
  for (const channel of ['chrome', 'msedge']) {
    const browser = await chromium.launch({
      channel,
      headless: true,
      args: ['--disable-background-networking'],
    })
    try {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 920 },
        offline: true,
        locale: 'vi-VN',
        reducedMotion: 'reduce',
      })
      const page = await context.newPage()
      page.setDefaultTimeout(14000)
      const errors = []
      page.on('pageerror', (e) => {
        errors.push(e.message)
        console.error(e.message)
      })
      page.on('console', (m) => {
        if (m.type() === 'error') {
          console.error(m.text().slice(0, 250))
          errors.push(m.text())
        }
      })
      page.on('request', (r) => {
        if (!r.url().startsWith(local) && !r.url().startsWith(web) && !r.url().startsWith('data:'))
          errors.push(r.url())
      })
      async function check(view) {
        await page.evaluate(() => document.fonts.ready)
        await page.waitForTimeout(150)
        await page.screenshot({ path: home + '/qa/' + channel + '-' + view + '.png', fullPage: true })
        const width = await page.evaluate(() => ({
          size: document.documentElement.scrollWidth,
          screen: innerWidth,
          wide: [...document.querySelectorAll('body *')]
            .filter((e) => e.getBoundingClientRect().right > innerWidth + 1)
            .slice(0, 3)
            .map((x) => x.tagName + ' ' + x.className),
        }))
        if (width.size > width.screen + 1) console.log(width)
        assert.ok(width.size <= width.screen + 1, view + ' overflow')
        assert.deepEqual(errors, [])
        console.log(channel, view)
        results.push(channel + ' ' + view)
      }
      await page.goto(local)
      await page.locator('.map').waitFor()
      await check('home')
      await page.getByText('Phụ thuộc', { exact: true }).click()
      await page.locator('.deps').waitFor()
      await page.getByText('Tổng thể', { exact: true }).click()
      await page.locator('.module').nth(1).click()
      await page.locator('.ant-drawer-content-wrapper').last().waitFor()
      await page.keyboard.press('Escape')
      await page.getByText('Hạ tầng', { exact: true }).click()
      await page.locator('.providerRow').waitFor()
      await page.getByText('Tổng thể', { exact: true }).click()
      await page.locator('.example').first().click()
      await page.locator('.flowgrid').waitFor()
      await check('flow')
      await page.locator('.tabs button').nth(1).click()
      await page.locator('.snippet').getByText('rollback', { exact: true }).first().waitFor()
      await page.locator('.top .ant-btn-primary').click()
      await page.locator('.present').waitFor()
      assert.ok(page.url().includes('loi'))
      await check('slide')
      await page.getByText('Tra cứu', { exact: true }).click()
      await page.locator('.warn').waitFor()
      await page.locator('.tabs button').first().click()
      await page.locator('.steps button').nth(3).click()
      await page.locator('.steps button.active:nth-child(4)').waitFor()
      await page.keyboard.press('ArrowRight')
      await page.waitForURL(/MoveTask\/4\/chinh/)
      const hash = new URL(page.url()).hash
      await page.reload()
      await page.locator('.focusBox').getByText('TaskService.cs', { exact: false }).first().waitFor()
      await page.locator('.snippet button').click()
      await page.locator('.explorer').waitFor()
      await check('files')
      await page.keyboard.press('Control+k')
      await page.locator('.ant-modal input').fill('phe duyet hanh dong')
      await page.locator('.results .flowRow').first().click()
      await page.waitForURL(/AiAction-Approve/)
      await page.locator('.chips button').first().click()
      await page.locator('.relations').waitFor()
      await check('data')
      const study = page.locator('main .learn')
      const clickStudy = (name) => study.getByRole('button', { name, exact: true }).first().click()
      await page.locator('aside').getByText('Kiến thức nền', { exact: true }).click()
      await study.locator('input').fill('dong bo bang')
      await study.locator('.learnRow').click()
      await page.waitForURL(/signalr/)
      await study.locator('.sequence').waitFor()
      assert.equal(await study.getByText(/Kiến thức chung/).count(), 0)
      await clickStudy('Ứng dụng')
      await study.locator('.ant-btn-link').click()
      await page.waitForURL(/Tasks-MoveTask\/5/)
      await page.goBack()
      await study.getByText('Trong TeamNexus').waitFor()
      await study.locator('.ant-btn-link').click()
      await page.locator('.backLessons button').filter({ hasText: 'SignalR' }).click()
      await clickStudy('Thẻ nhớ')
      await study.locator('.recall').focus()
      await page.keyboard.press('Enter')
      await study.locator('.recall p').waitFor()
      await clickStudy('Thẻ tiếp theo →')
      await clickStudy('Trắc nghiệm')
      for (const item of lessons.find((l) => l.id === 'signalr').items) await clickStudy(item.right)
      await study.getByText(/Đúng 3\/3/).waitFor()
      await check('quiz')
      await clickStudy('Phản biện')
      assert.equal(await study.locator('details p').first().isVisible(), false)
      await study.locator('summary').click()
      await study.locator('details p').first().waitFor()
      await study.locator('.learnNav').last().getByText('Đã học', { exact: true }).click()
      await study.locator('.learnNav').last().getByText('Cần ôn lại', { exact: true }).click()
      await page.reload()
      await clickStudy('Cần ôn lại')
      await study
        .locator('.learnRow')
        .getByText(/✓ Đã học/)
        .waitFor()
      await clickStudy('Lộ trình')
      await study.locator('summary').first().click()
      await study.locator('details').first().getByText('SignalR và đồng bộ bảng').click()
      await study
        .locator('.learnNav')
        .getByText(/Kiến thức chung/)
        .waitFor()
      await clickStudy('Bài tiếp →')
      await page.waitForURL(/identity/)
      await clickStudy('Từ điển')
      await study.locator('input').fill('pgvector')
      await study.getByText('pgvector', { exact: true }).click()
      await page.waitForURL(/vector/)
      await study.getByRole('heading', { name: 'Embedding, chunking và pgvector' }).waitFor()
      await page.keyboard.press('Control+k')
      await page.locator('.ant-modal input').fill('RAG')
      await page.locator('.results .path').filter({ hasText: 'Kiến thức nền · RAG' }).first().click()
      await study.getByRole('heading', { name: 'RAG và truy xuất tri thức' }).waitFor()
      await study.locator('.sequence').waitFor()
      await check('study')
      await page.setViewportSize({ width: 390, height: 844 })
      await check('mobile-study')
      await clickStudy('Thư viện')
      await check('mobile-library')
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto(local + '#/')
      await page.locator('.map').waitFor()
      await check('mobile')
      await page.goto(local + hash)
      await page.locator('.focusBox').waitFor()
      await check('mobile-flow')
      await page.setViewportSize({ width: 1366, height: 768 })
      await context.setOffline(false)
      await page.goto(web + hash)
      await page.locator('.focusBox').waitFor()
      await check('http')
      await page.goto(web + '#/kien-thuc-nen')
      await study.locator('.learnRow').first().waitFor()
      assert.equal(await study.locator('.learnRow').count(), lessons.length)
      await check('library')
      if (channel === 'chrome') {
        for (const l of lessons) {
          await page.goto(web + '#/kien-thuc-nen/' + l.id + '/1')
          await study.getByRole('heading', { name: l.title, exact: true }).waitFor()
          await study.locator('.ant-btn-link').click()
          await page.waitForURL('**#/luong/' + l.flow + '/' + l.step + '/chinh')
          await page.locator('.backLessons').getByText(l.title, { exact: true }).waitFor()
        }
      }
      const blocked = await context.newPage()
      await blocked.addInitScript(() =>
        Object.defineProperty(window, 'localStorage', {
          get() {
            throw Error('blocked')
          },
        }),
      )
      await blocked.goto(web + '#/kien-thuc-nen/rag/0')
      await blocked.locator('.learnNav').last().getByText('Đã học', { exact: true }).click()
      await blocked.getByText(/chỉ còn trong phiên/).waitFor()
      await blocked.locator('.learn .ant-btn-link').click()
      await blocked.locator('.flowgrid').waitFor()
      await blocked.goBack()
      await blocked.getByText('1/' + lessons.length + ' bài đã học', { exact: true }).waitFor()
      await blocked.close()
      await page.goto(web + '#/chucnang')
      await page.locator('.topic').first().waitFor()
      assert.equal(await page.locator('.topic').count(), 13)
      await check('topics')
      await page.goto(web + '#/tongquan')
      await page.getByText('Bắt đầu trình chiếu', { exact: true }).click()
      await page.locator('.tourline button').last().click()
      await page.waitForURL(/chieu\/SmartSetup-Generate/)
      await check('tour')
      await page.goto(web + '#/ai')
      await page.locator('.aiPath').waitFor()
      await page.locator('.aiPath button').nth(1).click()
      await page.waitForURL(/luong\/RAG/)
      await page.locator('.testCase').first().waitFor()
      await page.locator('button[aria-label="Đánh dấu"]').click()
      await page.reload()
      assert.equal(await page.locator('.mark').count(), 2)
      await page.locator('button[aria-label="Đánh dấu"]').click()
      await check('rag')
      await page.goto(web + '#/hoidap')
      await page.locator('.ant-collapse-header').first().click()
      await check('questions')
      await page.setViewportSize({ width: 1920, height: 1080 })
      await page.goto(web + '#/')
      await page.locator('.map').waitFor()
      await check('large')
      if (channel === 'chrome') {
        const atlas = JSON.parse(readFileSync(home + '/atlas.json', 'utf8'))
        await page.evaluate(
          async (rows) => {
            for (const [id, size, title] of rows) {
              location.hash = '/luong/' + id + '/0/chinh'
              for (let i = 0; i < 60; i++) {
                await new Promise((resolve) => requestAnimationFrame(resolve))
                if (document.querySelector('.heading h1')?.textContent === title) break
              }
              if (
                document.querySelector('.heading h1')?.textContent !== title ||
                document.querySelectorAll('.steps button').length !== size ||
                !document.querySelector('.snippet code')
              )
                throw Error(id)
            }
          },
          atlas.flows.map((f) => [f.id, f.steps.length, f.title]),
        )
        assert.deepEqual(errors, [])
        console.log('Mở được toàn bộ luồng qua địa chỉ trực tiếp.')
      }
      console.log(channel, results.length)
    } finally {
      await browser.close()
    }
  }
} finally {
  server.close()
}
console.log(results)
