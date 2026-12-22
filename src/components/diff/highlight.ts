import type { HighlightLanguage } from '../../lib/review/language'

export interface Token {
  text: string
  kind: 'plain' | 'keyword' | 'string' | 'comment' | 'number' | 'function' | 'tag' | 'property' | 'operator'
}

const JS_KEYWORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'of', 'in', 'import', 'from',
  'export', 'default', 'async', 'await', 'class', 'extends', 'new', 'try', 'catch', 'finally', 'throw',
  'interface', 'type', 'enum', 'implements', 'public', 'private', 'protected', 'readonly', 'static',
  'switch', 'case', 'break', 'continue', 'typeof', 'instanceof', 'void', 'null', 'undefined', 'true',
  'false', 'this', 'super', 'yield', 'delete', 'do', 'as', 'satisfies', 'keyof', 'infer', 'declare',
])

const PY_KEYWORDS = new Set([
  'def', 'class', 'return', 'if', 'elif', 'else', 'for', 'while', 'in', 'import', 'from', 'as', 'with',
  'try', 'except', 'finally', 'raise', 'lambda', 'yield', 'async', 'await', 'pass', 'break', 'continue',
  'None', 'True', 'False', 'and', 'or', 'not', 'is', 'global', 'nonlocal', 'assert', 'del', 'elif',
])

const KEYWORDS_BY_LANG: Partial<Record<HighlightLanguage, Set<string>>> = {
  javascript: JS_KEYWORDS,
  typescript: JS_KEYWORDS,
  jsx: JS_KEYWORDS,
  tsx: JS_KEYWORDS,
  python: PY_KEYWORDS,
}

/**
 * Lightweight per-line tokenizer for readable diff code.
 * It is intentionally simple: strings and comments win over keywords,
 * and unknown languages fall back to plain text.
 */
export function tokenizeLine(line: string, lang: HighlightLanguage): Token[] {
  const keywords = KEYWORDS_BY_LANG[lang]
  if (!keywords) {
    if (lang === 'json') return tokenizeJsonLike(line)
    if (lang === 'css') return tokenizeCss(line)
    return [{ text: line, kind: 'plain' }]
  }

  const tokens: Token[] = []
  let i = 0
  let plain = ''

  const flushPlain = () => {
    if (plain) {
      tokens.push({ text: plain, kind: 'plain' })
      plain = ''
    }
  }

  while (i < line.length) {
    const c = line[i]
    const rest = line.slice(i)

    // line comment
    if (rest.startsWith('//')) {
      flushPlain()
      tokens.push({ text: rest, kind: 'comment' })
      return tokens
    }
    // block comment start (single-line approximation)
    if (rest.startsWith('/*')) {
      flushPlain()
      const end = line.indexOf('*/', i + 2)
      const text = end >= 0 ? line.slice(i, end + 2) : rest
      tokens.push({ text, kind: 'comment' })
      i += text.length
      continue
    }
    // strings
    if (c === '"' || c === "'" || c === '`') {
      flushPlain()
      let j = i + 1
      while (j < line.length) {
        if (line[j] === '\\') { j += 2; continue }
        if (line[j] === c) { j += 1; break }
        j += 1
      }
      tokens.push({ text: line.slice(i, j), kind: 'string' })
      i = j
      continue
    }
    // numbers
    if (/[0-9]/.test(c) && !/[A-Za-z_$]/.test(line[i - 1] ?? '')) {
      let j = i
      while (j < line.length && /[0-9a-fA-FxX._]/.test(line[j])) j += 1
      flushPlain()
      tokens.push({ text: line.slice(i, j), kind: 'number' })
      i = j
      continue
    }
    // identifiers / keywords
    if (/[A-Za-z_$]/.test(c)) {
      let j = i
      while (j < line.length && /[A-Za-z0-9_$]/.test(line[j])) j += 1
      const word = line.slice(i, j)
      flushPlain()
      const isCall = line[j] === '('
      if (keywords.has(word)) tokens.push({ text: word, kind: 'keyword' })
      else if (isCall) tokens.push({ text: word, kind: 'function' })
      else tokens.push({ text: word, kind: 'plain' })
      i = j
      continue
    }
    plain += c
    i += 1
  }
  flushPlain()
  return tokens
}

function tokenizeJsonLike(line: string): Token[] {
  const tokens: Token[] = []
  const re = /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?)|(\btrue\b|\bfalse\b|\bnull\b)/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(line))) {
    if (m.index > last) tokens.push({ text: line.slice(last, m.index), kind: 'plain' })
    if (m[1]) {
      tokens.push({ text: m[1], kind: m[2] ? 'property' : 'string' })
      if (m[2]) tokens.push({ text: m[2], kind: 'operator' })
    } else if (m[3]) tokens.push({ text: m[3], kind: 'number' })
    else if (m[4]) tokens.push({ text: m[4], kind: 'keyword' })
    last = re.lastIndex
  }
  if (last < line.length) tokens.push({ text: line.slice(last), kind: 'plain' })
  return tokens
}

function tokenizeCss(line: string): Token[] {
  const trimmed = line.trim()
  if (trimmed.startsWith('/*') || trimmed.startsWith('*') || trimmed.startsWith('//')) {
    return [{ text: line, kind: 'comment' }]
  }
  const tokens: Token[] = []
  const re = /(--[\w-]+|#[0-9a-fA-F]{3,8}|\.[\w-]+|[\w-]+(?=\s*:)|:\s*)|\{[^}]*\}|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(line))) {
    if (m.index > last) tokens.push({ text: line.slice(last, m.index), kind: 'plain' })
    const text = m[0]
    if (text.startsWith('"') || text.startsWith("'")) tokens.push({ text, kind: 'string' })
    else if (text.startsWith('.')) tokens.push({ text, kind: 'tag' })
    else if (text.startsWith('#')) tokens.push({ text, kind: 'number' })
    else if (text.startsWith('--')) tokens.push({ text, kind: 'property' })
    else if (text.endsWith(':')) tokens.push({ text, kind: 'property' })
    else tokens.push({ text, kind: 'plain' })
    last = re.lastIndex
  }
  if (last < line.length) tokens.push({ text: line.slice(last), kind: 'plain' })
  return tokens
}


