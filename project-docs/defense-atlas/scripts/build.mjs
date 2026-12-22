import './compile.mjs'
import './verify.mjs'
import { build } from '../../../frontend/node_modules/vite/dist/node/index.js'
import { home, root } from './source.mjs'
import { resolve } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
const vendor = resolve(root, 'frontend/node_modules').replaceAll('\\', '/')
const result = await build({
  root: home,
  configFile: false,
  publicDir: false,
  logLevel: 'warn',
  define: { 'process.env.NODE_ENV': '"production"' },
  resolve: {
    alias: Object.fromEntries(
      ['react', 'react-dom', 'antd', '@ant-design/icons'].map((x) => [x, vendor + '/' + x]),
    ),
  },
  build: {
    write: false,
    lib: {
      entry: resolve(home, 'src/main.tsx'),
      name: 'TeamNexusAtlas',
      formats: ['iife'],
      fileName: 'atlas',
    },
    cssCodeSplit: false,
    minify: true,
    reportCompressedSize: false,
  },
})
const output = (Array.isArray(result) ? result[0] : result).output
const chunks = output.filter((x) => x.type === 'chunk')
if (chunks.length !== 1) throw Error('Cần một script duy nhất')
const css = output
  .filter((x) => x.fileName.endsWith('.css'))
  .map((x) => x.source)
  .join('\n')
const assets = resolve(root, 'videos/teamnexus-demo/assets')
const base = (file) => readFileSync(resolve(assets, file)).toString('base64')
const fonts = readFileSync(resolve(assets, 'fonts/fonts.css'), 'utf8').replace(
  /url\("\.\/(.*?)"\)/g,
  (_, file) => 'url(data:font/woff2;base64,' + base('fonts/' + file) + ')',
)
const icon = 'data:image/svg+xml;base64,' + base('brand/teamnexus-logo.svg')
const page =
  '<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; font-src data:; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>TeamNexus · Bản đồ kiến trúc</title><link rel="icon" href="' +
  icon +
  '"><style>' +
  fonts +
  css +
  '</style></head><body><div id="root"></div><script>' +
  chunks[0].code.replace(/<\/script/gi, '<\\/script') +
  '</script></body></html>'
writeFileSync(resolve(home, 'index.html'), page)
console.log('index.html', Buffer.byteLength(page), 'bytes')
