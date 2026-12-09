#!/usr/bin/env node
// Measures the real camera models in headless Chrome, with a video file as the camera.
//
//   node scripts/bench/vision.mjs <base url> <video.y4m> [people] [url params]
//
// Example (dev server on port 5173, two people, the full model):
//   node scripts/bench/vision.mjs http://localhost:5173/ /tmp/two.y4m 2 model=full
//
// It opens Catch the Stars with `?stats`, waits for the models to settle, then prints
// the numbers of a 10 second window as one JSON line. Make test clips with ffmpeg, e.g.
//   ffmpeg -i in.webm -vf "scale=640:480,fps=30" -pix_fmt yuv420p clip.y4m

import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const [base, video, people = '1', params = ''] = process.argv.slice(2)
if (!base || !video) {
  console.error('Usage: node scripts/bench/vision.mjs <base url> <video.y4m> [people] [url params]')
  process.exit(2)
}

const shot = fileURLToPath(new URL('../shot.mjs', import.meta.url))
const url = `${base}?stats&people=${people}${params ? `&${params}` : ''}`
const out = execFileSync('node', [shot, url,
  'waitfor:[data-mode=stars]', 'wait:500', 'click:[data-mode=stars]', 'wait:8000',
  'eval:visionStats.reset()', 'wait:10000', 'eval:visionStats.summary()'
], { env: { ...process.env, FAKE_VIDEO: video }, encoding: 'utf8' })

const line = out.split('\n').reverse().find(l => l.startsWith('[eval] {'))
if (!line) {
  console.error(out)
  process.exit(1)
}
console.log(line.slice('[eval] '.length))
