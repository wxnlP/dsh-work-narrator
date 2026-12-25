import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8')
const pkg = JSON.parse(read('package.json'))

test('manifest targets DSH 0.3.0-rc.3 and exposes runtime, client, locale and icon', () => {
  assert.equal(pkg.name, 'dsh-work-narrator')
  assert.equal(pkg.version, '1.1.2')
  assert.equal(pkg.engines.dsh, '^0.3.0-rc.3')
  assert.equal(pkg.exports['.'], './index.js')
  assert.equal(pkg.exports['./client'], './client.js')
  assert.equal(pkg.exports['./locale/*.json'], './locale/*.json')
  assert.equal(pkg.exports['./icon'], './icon.svg')
  assert.equal(pkg.icon, './icon.svg')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.equal(pkg.dsh.client.immediately, true)
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-sidebar-right'))
  for (const required of ['index.js', 'client.js', 'src', 'cordis.patch.yml', 'locale/*.json', 'docs', 'icon.svg', 'README.md']) {
    assert.ok(pkg.files.includes(required), `files must include ${required}`)
  }
  assert.equal(pkg.dependencies.zod, '4.6.6')
  assert.match(pkg.dependencies['@deepseek-ai/schemastery'], /3\.20\.1/)
})

test('bundle patch inserts one uniquely named row', () => {
  const patch = read('cordis.patch.yml')
  assert.match(patch, /insert:/)
  assert.match(patch, /id: work-narrator/)
  assert.match(patch, /name: dsh-work-narrator/)
  assert.equal((patch.match(/name: dsh-work-narrator/g) || []).length, 1)
})

test('locale metadata exists and localized detail documents point to one existing image line', () => {
  for (const locale of ['zh', 'en']) {
    const meta = JSON.parse(read(`locale/${locale}.json`)).meta
    assert.equal(typeof meta.title, 'string')
    assert.equal(typeof meta.description, 'string')
    assert.ok(meta.title.length > 2)
    assert.ok(meta.description.length > 60)
    assert.equal(typeof meta.detail, 'string')
    const detail = read(meta.detail)
    const lines = detail.split(/\r?\n/).filter(line => line.trim() !== '')
    assert.equal(lines.length, 1)
    const match = lines[0].match(/^!\[[^\]]+\]\(([^)]+)\)$/)
    assert.ok(match, `${meta.detail} must contain exactly one Markdown image line`)
    const imagePath = path.resolve(root, path.dirname(meta.detail), match[1])
    assert.ok(fs.existsSync(imagePath), `${imagePath} must exist`)
    assert.ok(fs.statSync(imagePath).size < 5 * 1024 * 1024)
  }
  assert.equal(JSON.parse(read('locale/zh.json')).meta.title, '工作旁白')
  assert.equal(JSON.parse(read('locale/en.json')).meta.title, 'Work Narrator')
})

test('icon and feature image are self-contained original SVG artwork', () => {
  const icon = read('icon.svg')
  const preview = read('docs/preview.svg')
  assert.match(icon, /^<svg[^>]*width="36"[^>]*height="36"[^>]*viewBox="0 0 36 36"/)
  assert.match(preview, /^<svg[^>]*width="640"[^>]*height="300"[^>]*viewBox="0 0 640 300"/)
  for (const svg of [icon, preview]) {
    assert.doesNotMatch(svg, /<script|<foreignObject|<image|<text|<style|\bon[a-z]+\s*=|href="http/i)
    assert.doesNotMatch(svg, /url\(["']?https?:/i)
  }
  assert.ok(Buffer.byteLength(icon, 'utf8') < 256 * 1024)
  assert.ok(Buffer.byteLength(preview, 'utf8') < 5 * 1024 * 1024)
})
