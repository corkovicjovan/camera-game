#!/usr/bin/env node
// Lists English text in src/ that is not in a text table (see src/i18n/index.ts), so no new
// on-screen text skips the Serbian translation. It reads the TypeScript source and reports each
// string or template that looks like words for people. These are not reported:
//   - the text tables: src/i18n/*.ts and src/modes/*/text.ts
//   - what the voice says: a text that is a part of a voice.say() text (scripts/voice/spoken.mjs)
//   - text for developers: console.*(), new ...Error(), import paths, comparisons, CSS, keys
//   - a line with the comment `i18n-ignore` on it or on the line above, and a file with the
//     comment `i18n-ignore-file`: debug text and values that are no words for people
// HTML in a template counts by its words between the tags and by its aria-label, title, alt
// and placeholder values.
//
//   node scripts/i18n-leftovers.mjs
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { spokenTexts } from './voice/spoken.mjs'

/** Files that hold text for developers or the voice only. */
const SKIP_FILES = new Set(['src/audio/voiceLines.generated.ts'])

/** Calls whose string arguments never show: DOM names, storage keys, logging, the simulator check (simProgress). */
const QUIET_CALLS = new Set([
  'querySelector', 'querySelectorAll', 'getElementById', 'createElement', 'createElementNS', 'closest', 'matches',
  'addEventListener', 'removeEventListener', 'dispatchEvent', 'toggleAttribute', 'getAttribute', 'hasAttribute', 'removeAttribute',
  'add', 'remove', 'toggle', 'contains', 'setProperty', 'getPropertyValue', 'getItem', 'setItem', 'removeItem',
  'loadSetting', 'saveSetting', 'matchMedia', 'getContext', 'postMessage', 'createLinearGradient', 'createRadialGradient',
  'fetch', 'artUrl', 'spriteUrl', 'cardArtUrl', 'require', 'import', 'has', 'get', 'set', 'delete', 'insertAdjacentHTML',
  'replace', 'replaceAll', 'split', 'join', 'startsWith', 'endsWith', 'includes', 'indexOf', 'test', 'exec', 'match',
  'warn', 'error', 'log', 'info', 'debug', 'assert', 'Symbol', 'RegExp', 'mark', 'measure', 'simProgress'
])
/**
 * Calls and fields that put their text on the screen. A text there is reported even when the
 * voice says the same words: the screen must show it from a table.
 */
const SHOW_CALLS = new Set(['fillText', 'strokeText', 'drawOutlinedText', 'popup', 'showPopup', 'banner', 'showBanner', 'bigHit', 'showToast', 'showError'])
const SHOW_FIELDS = new Set(['textContent', 'innerHTML', 'innerText', 'title', 'placeholder'])
/** setAttribute names whose value shows to the player or a screen reader. */
const SHOWN_ATTRIBUTES = new Set(['aria-label', 'title', 'alt', 'placeholder', 'aria-description', 'aria-valuetext'])

function sourceFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) sourceFiles(path, out)
    else if (/\.ts$/.test(name) && !/\.d\.ts$/.test(name)) out.push(path)
  }
  return out
}

/** True for a text table: no leftover is reported in it. */
export function isTableFile(file) {
  return /^src\/i18n\/[^/]+\.ts$/.test(file) || /^src\/modes\/[^/]+\/text\.ts$/.test(file)
}

/** The parts of an HTML text that show: the text between the tags and the shown attributes. */
function htmlParts(text) {
  const parts = []
  const withoutSvg = text.replace(/<svg[\s\S]*?<\/svg>/g, ' ')
  for (const match of withoutSvg.matchAll(/\s(aria-label|title|alt|placeholder|aria-description|aria-valuetext)="([^"]*)"/g)) parts.push(match[2])
  parts.push(...withoutSvg.replace(/<[^>]*>/g, '\n').replace(/&[a-z#0-9]+;/gi, ' ').split('\n'))
  return parts
}

const CSS_VALUE = /\b\d*\.?\d+(px|em|rem|vh|vw|vmin|vmax|deg|ms|s|%)\b|rgba?\(|hsla?\(|#[0-9a-f]{3,8}\b|var\(--|calc\(/i
/** Words of CSS and canvas settings: a text of only these (and numbers) is not for people. */
const CSS_WORD = /^(\d*\.?\d+[a-z%]*|bold|italic|normal|bolder|lighter|sans-serif|serif|monospace|ui-rounded|system-ui|solid|dashed|transparent|inherit|none|auto|center|middle|left|right|top|bottom|start|end|alphabetic|hanging|ideographic|round|butt|miter|bevel|source-over|source-atop|destination-out|destination-in|multiply|screen|overlay|evenodd|nonzero|white|black|[,;()]+)$/

/**
 * True when a text (holes of a template are `\u0000`) looks like words for people: two words
 * with a space, or one word with a capital letter, or a word next to a hole ("{n} stars").
 */
export function looksLikeWords(text) {
  const plain = text.replace(/\u0000/g, ' ').trim()
  if (!/[A-Za-z]{2,}/.test(plain)) return false
  // A hole stands for a number or a name: `${size}px` is CSS, `${id}.webp` a file
  const filled = text.replace(/\u0000/g, '1').trim()
  if (/^[\w./-]+\.(webp|png|svg|mp3|json|ts|js|css|html|jpg|wasm|task|tflite|glb)$/i.test(filled)) return false
  if (/^[A-Z][a-z]+([A-Z][a-z0-9]*)+$/.test(plain)) return false // PascalCase: a key name
  if (CSS_VALUE.test(filled) && !/[A-Z][a-z]+ [a-z]/.test(plain)) return false
  if (/^[a-z][\w.-]*$/.test(plain) && !text.includes('\u0000')) return false // one word in lower case: a name or a key
  if (/^[\w-]+(\/[\w.-]+)+$/.test(filled) || /^[\w-]+(\/[\w.-]+)+$/.test(plain) || /^\.?\.?\/|^https?:|^data:|^blob:/.test(plain)) return false // paths, URLs
  if (/^[\w-]+\.(webp|png|svg|mp3|json|ts|js|css|html|jpg|wasm|task|tflite|glb)$/i.test(plain)) return false
  if (/^[A-Z][A-Z0-9_]+$/.test(plain)) return false // A_CONSTANT
  if (/^[a-z]+[A-Z]\w*$/.test(plain)) return false // camelCase
  if (/^([a-z-]+\s*:\s*[^;]+;?\s*)+$/.test(filled)) return false // CSS declarations: `position: fixed;`
  const words = plain.split(/[\s]+/).filter(Boolean)
  // Class lists and CSS: every word is lower case with a dash, or a CSS value is in it
  if (words.every((w) => /^[a-z0-9_:-]+$/.test(w)) && words.some((w) => /[-_:]/.test(w))) return false
  // CSS selectors: `.bar .settings-button, .daily-card`, each word a tag, a class or an id
  if (words.every((w) => /^([a-z]+)?([.#][a-z0-9_-]+|:[a-z-]+(\([^)]*\))?)*,?$/.test(w)) && words.some((w) => /[.#]/.test(w))) return false
  if (filled.split(/[\s,]+/).filter(Boolean).every((w) => CSS_WORD.test(w))) return false
  if (words.length >= 2) return words.some((w) => /[A-Za-z]{2,}/.test(w))
  // One word: shown when it starts with a capital letter or stands next to a hole
  return /^[A-Z][a-z]/.test(plain) || /[A-Za-z]{2,}[!?.…]$/.test(plain) || (text.includes('\u0000') && /[A-Za-z]{2,}/.test(plain))
}

/** The ignored lines of a file: the comment `i18n-ignore` covers its own line and the next. */
function ignoredLines(source) {
  const lines = new Set()
  source.text.split('\n').forEach((line, index) => {
    if (line.includes('i18n-ignore')) {
      lines.add(index)
      lines.add(index + 1)
    }
  })
  return lines
}

function calleeName(call) {
  const callee = call.expression
  if (ts.isIdentifier(callee)) return callee.text
  if (ts.isPropertyAccessExpression(callee)) return callee.name.text
  return ''
}

/** The expression around a string that still has the same text: a list, `a ? b : c`, `a + b`, a template. */
function outerExpression(node) {
  let child = node
  let parent = node.parent
  while (parent && (ts.isParenthesizedExpression(parent) || ts.isConditionalExpression(parent) && child !== parent.condition ||
    ts.isBinaryExpression(parent) && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.PlusToken].includes(parent.operatorToken.kind) ||
    ts.isAsExpression(parent) || ts.isSatisfiesExpression(parent) || ts.isTemplateSpan(parent) || ts.isTemplateExpression(parent))) {
    child = parent
    parent = parent.parent
  }
  return { child, parent }
}

/** True when the string goes straight to the screen: `fillText('Go!')`, `el.textContent = 'Go!'`. */
function shownPlace(node) {
  const { child, parent } = outerExpression(node)
  if (!parent) return false
  if (ts.isCallExpression(parent) && parent.expression !== child) return SHOW_CALLS.has(calleeName(parent))
  return ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken && parent.right === child &&
    ts.isPropertyAccessExpression(parent.left) && SHOW_FIELDS.has(parent.left.name.text)
}

/** True when a string at this place never shows: a key, a name, a comparison, a developer text. */
function quietPlace(node) {
  // A string in `a ? b : c` or `a ?? b` belongs to the place of the whole expression
  const { child, parent } = outerExpression(node)
  if (!parent) return false
  if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent) || ts.isImportTypeNode(parent) || ts.isLiteralTypeNode(parent) ||
    ts.isExternalModuleReference(parent)) return true
  if ((ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent) || ts.isPropertySignature(parent) || ts.isMethodDeclaration(parent) ||
    ts.isEnumMember(parent)) && parent.name === child) return true
  if (ts.isElementAccessExpression(parent) && parent.argumentExpression === child) return true
  if (ts.isCaseClause(parent) && parent.expression === child) return true
  if (ts.isBinaryExpression(parent) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken,
    ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken, ts.SyntaxKind.InKeyword].includes(parent.operatorToken.kind)) return true
  if (ts.isNewExpression(parent) && /Error$/.test(parent.expression.getText())) return true
  if (ts.isThrowStatement(parent)) return true
  if (ts.isCallExpression(parent) && parent.expression !== child) {
    const name = calleeName(parent)
    if (QUIET_CALLS.has(name)) return true
    if (ts.isPropertyAccessExpression(parent.expression) && parent.expression.expression.getText() === 'console') return true
    if (name === 'setAttribute') {
      const attribute = parent.arguments[0]
      return parent.arguments[0] === child || !(ts.isStringLiteral(attribute) && SHOWN_ATTRIBUTES.has(attribute.text))
    }
  }
  return false
}

/** The literal parts of a string or template, with `\u0000` for each hole. */
function literalText(node) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  return node.head.text + node.templateSpans.map((span) => `\u0000${span.literal.text}`).join('')
}

/** @returns {{ where: string, text: string }[]} the English texts outside the tables */
export function leftoverTexts(root) {
  const spoken = spokenTexts(root).calls.flatMap((call) => call.texts)
  const spokenAll = spoken.join('\n')
  const isSpoken = (part) => spokenAll.includes(part.trim())
  const found = []
  for (const path of sourceFiles(join(root, 'src'))) {
    const file = relative(root, path).split('\\').join('/')
    if (SKIP_FILES.has(file) || isTableFile(file)) continue
    const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true)
    if (source.text.includes('i18n-ignore-file')) continue
    const ignored = ignoredLines(source)
    const visit = (node) => {
      const isText = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)
      if (!isText) {
        ts.forEachChild(node, visit)
        return
      }
      const line = source.getLineAndCharacterOfPosition(node.getStart()).line
      if (ignored.has(line) || quietPlace(node)) {
        // Holes of a template at a quiet place may still hold text: `${'Score'}`
        if (ts.isTemplateExpression(node)) node.templateSpans.forEach((span) => visit(span.expression))
        return
      }
      const text = literalText(node)
      const html = /<\/?[a-z][\w-]*[\s>/]/i.test(text)
      // A piece of a tag (` style="…"`) counts by its shown attributes only
      const attributes = !html && /^\s*[\w-]+="/.test(text)
      const parts = html ? htmlParts(text) : attributes ? htmlParts(`<x ${text}>`) : [text]
      // A hole of a template is split off: each literal run is checked on its own for the voice
      const holes = text.includes('\u0000')
      const onScreen = shownPlace(node)
      const shown = parts.filter((part) => looksLikeWords(part) &&
        part.split('\u0000').some((run) => looksLikeWords(holes ? `\u0000${run}` : run) && (onScreen || !isSpoken(run))))
      if (shown.length > 0) {
        found.push({ where: `${file}:${line + 1}`, text: shown.map((part) => part.replace(/\u0000/g, '{…}').trim()).join(' | ') })
      }
      if (ts.isTemplateExpression(node)) node.templateSpans.forEach((span) => visit(span.expression))
    }
    visit(source)
  }
  // The static page: words between the tags of the body
  const html = readFileSync(join(root, 'index.html'), 'utf8')
  const body = html.slice(html.indexOf('<body'))
  for (const part of htmlParts(body)) if (looksLikeWords(part)) found.push({ where: 'index.html', text: part.trim() })
  return found
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = join(import.meta.dirname, '..')
  const found = leftoverTexts(root)
  for (const { where, text } of found) console.log(`${where}: ${text}`)
  console.log(found.length ? `${found.length} texts outside the text tables` : 'ok: no English text outside the text tables')
  process.exit(found.length ? 1 : 0)
}
