#!/usr/bin/env node
// Generates the raw art with Gemini Nano Banana 3, one image per asset in assets.json.
// The game never runs this. A person runs it once on their own machine, then runs
// postprocess.mjs and commits the shipped files.
//
//   GEMINI_API_KEY=... node scripts/art/generate.mjs [--stage gate] [--only id,id] [--dry]
//
// The key comes only from the environment. Raw images and the cost ledger go to
// ART_WORK_DIR (default ~/.cache/camera-game-art), outside the repo.
// An asset whose raw file exists is skipped, so a rerun costs nothing.
import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync } from 'node:fs'
import { join, dirname, extname } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const repo = join(here, '..', '..')
const workDir = process.env.ART_WORK_DIR || join(homedir(), '.cache', 'camera-game-art')
const rawDir = join(workDir, 'raw')
const ledgerPath = join(workDir, 'ledger.csv')
const BUDGET_STOP_USD = Number(process.env.ART_BUDGET_STOP_USD || 9)

const args = process.argv.slice(2)
const flag = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const dry = args.includes('--dry')
const stage = flag('--stage')
const only = flag('--only')?.split(',')

const spec = JSON.parse(readFileSync(join(here, 'assets.json'), 'utf8'))
const { model, apiRevision, pricing } = spec

// Prices from https://ai.google.dev/gemini-api/docs/pricing (standard tier, per token).
const usd = (usage, size) => {
  if (!usage) return pricing.imageUsd[size] + pricing.overheadUsd
  const imageOut = (usage.output_tokens_by_modality || [])
    .filter((m) => m.modality === 'image')
    .reduce((s, m) => s + m.tokens, 0)
  const textOut = (usage.total_output_tokens || 0) - imageOut + (usage.total_thought_tokens || 0)
  return (
    (usage.total_input_tokens || 0) * pricing.inputPerToken +
    imageOut * pricing.imageOutPerToken +
    textOut * pricing.textOutPerToken
  )
}

const spent = () =>
  existsSync(ledgerPath)
    ? readFileSync(ledgerPath, 'utf8')
        .trim()
        .split('\n')
        .slice(1)
        .reduce((s, line) => s + Number(line.split(',')[3] || 0), 0)
    : 0

const mime = { '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' }
const refPath = (ref) => (ref.startsWith('raw:') ? join(rawDir, `${ref.slice(4)}.png`) : join(repo, ref))

const prompt = (a) =>
  [spec.style, spec.kindRules[a.kind], a.prompt, spec.closing].filter(Boolean).join('\n\n')

async function generate(a) {
  const refs = [...(a.styleRefs === false ? [] : spec.styleRefs), ...(a.refs || [])]
  const input = [{ type: 'text', text: prompt(a) }]
  for (const ref of refs) {
    const p = refPath(ref)
    if (!existsSync(p)) throw new Error(`reference image missing: ${ref} (generate it first)`)
    input.push({ type: 'image', mime_type: mime[extname(p)], data: readFileSync(p).toString('base64') })
  }
  const body = {
    model,
    input,
    response_format: {
      type: 'image',
      mime_type: 'image/png',
      background: a.background,
      aspect_ratio: a.aspect,
      image_size: a.size
    }
  }
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: {
      'x-goog-api-key': process.env.GEMINI_API_KEY,
      'Content-Type': 'application/json',
      'Api-Revision': apiRevision
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(300_000)
  })
  const json = await res.json().catch(() => ({}))
  return { status: res.status, json }
}

function imageOf(json) {
  const images = (json.steps || [])
    .filter((s) => s.type === 'model_output')
    .flatMap((s) => s.content || [])
    .filter((c) => c.type === 'image' && c.data)
  return images.at(-1)?.data
}

const billingStop = (status, json) => {
  const text = JSON.stringify(json.error || json).toLowerCase()
  return status === 429 || status === 402 || /billing|quota|resource_exhausted|prepay|credit/.test(text)
}

if (!dry && !process.env.GEMINI_API_KEY) {
  console.error('GEMINI_API_KEY is not set. Run through: pass-cli run --env-file <file> -- node scripts/art/generate.mjs')
  process.exit(1)
}
mkdirSync(rawDir, { recursive: true })
if (!existsSync(ledgerPath)) writeFileSync(ledgerPath, 'time,model,asset,usd_estimate,status\n')

const todo = spec.assets
  .filter((a) => !stage || a.stage === stage)
  .filter((a) => !only || only.includes(a.id))
  .sort((a, b) => a.priority - b.priority)

for (const a of todo) {
  const out = join(rawDir, `${a.id}.png`)
  if (existsSync(out)) continue
  const estimate = pricing.imageUsd[a.size] + pricing.overheadUsd
  const before = spent()
  if (before + estimate > BUDGET_STOP_USD) {
    console.log(`STOP: spend ${before.toFixed(4)} USD + ${estimate} would pass ${BUDGET_STOP_USD} USD`)
    break
  }
  if (dry) {
    console.log(`would generate ${a.id} (${a.aspect}, ${a.size}, ${a.background}) ~${estimate} USD`)
    continue
  }
  process.stdout.write(`${a.id} ... `)
  let result
  try {
    result = await generate(a)
  } catch (e) {
    appendFileSync(ledgerPath, `${new Date().toISOString()},${model},${a.id},${estimate},network-error\n`)
    console.log(`error: ${e.message}`)
    continue
  }
  const { status, json } = result
  const data = imageOf(json)
  const cost = status === 200 ? usd(json.usage, a.size) : 0
  appendFileSync(
    ledgerPath,
    `${new Date().toISOString()},${model},${a.id},${cost.toFixed(5)},${data ? 'ok' : `http-${status}`}\n`
  )
  if (data) {
    writeFileSync(out, Buffer.from(data, 'base64'))
    console.log(`ok ${cost.toFixed(4)} USD (total ${(before + cost).toFixed(4)})`)
    continue
  }
  const msg = json.error?.message || JSON.stringify(json).slice(0, 300)
  console.log(`no image (HTTP ${status}): ${msg}`)
  if (billingStop(status, json)) {
    console.log('STOP: billing or quota error. Not retrying.')
    process.exit(2)
  }
}
console.log(`ledger total: ${spent().toFixed(4)} USD`)
