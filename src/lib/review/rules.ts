import type { Confidence, FindingCategory, FindingSeverity } from '../types'
import { isJsLike, type CodeLanguage } from './language'

export interface CodeLine {
  /** Line number on the new side of the diff. */
  line: number
  content: string
}

export interface RuleContext {
  filePath: string
  language: CodeLanguage
  /** Added lines only, in file order. */
  lines: CodeLine[]
}

export interface RawFinding {
  line: number
  endLine?: number
  title: string
  description: string
  why: string
  evidence: string
  suggestion: string
  tradeoffs?: string
  confidence: Confidence
  severity?: FindingSeverity
  docsUrl?: string
}

export interface ReviewRule {
  id: string
  name: string
  category: FindingCategory
  severity: FindingSeverity
  /** Languages the rule runs against. "any" runs everywhere. */
  languages: ('any' | 'js-like' | 'markup' | 'python' | 'java')[]
  description: string
  limitation: string
  check: (ctx: RuleContext) => RawFinding[]
}

function supports(rule: ReviewRule, lang: CodeLanguage): boolean {
  return rule.languages.some((l) => {
    if (l === 'any') return true
    if (l === 'js-like') return isJsLike(lang)
    if (l === 'markup') return lang === 'html' || lang === 'css' || lang === 'markdown' || lang === 'yaml' || lang === 'json'
    if (l === 'python') return lang === 'python'
    if (l === 'java') return lang === 'java'
    return false
  })
}

/** Remove // comments outside of strings, naively but usefully. */
export function stripLineComment(line: string): string {
  let inSingle = false
  let inDouble = false
  let inTemplate = false
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i]
    const prev = i > 0 ? line[i - 1] : ''
    if (c === "'" && !inDouble && !inTemplate && prev !== '\\') inSingle = !inSingle
    else if (c === '"' && !inSingle && !inTemplate && prev !== '\\') inDouble = !inDouble
    else if (c === '`' && !inSingle && !inDouble && prev !== '\\') inTemplate = !inTemplate
    else if (c === '/' && line[i + 1] === '/' && !inSingle && !inDouble && !inTemplate) {
      return line.slice(0, i)
    }
  }
  return line
}

function perLine(
  ctx: RuleContext,
  test: (code: string, raw: string) => boolean,
): CodeLine[] {
  return ctx.lines.filter((l) => test(stripLineComment(l.content), l.content))
}

// ---------------------------------------------------------------------------
// Security
// ---------------------------------------------------------------------------

const SEC001: ReviewRule = {
  id: 'SEC-001',
  name: 'Dynamic code evaluation',
  category: 'security',
  severity: 'high',
  languages: ['js-like', 'python'],
  description: 'Flags eval(), new Function(), and exec() calls that turn strings into executable code.',
  limitation: 'Does not trace whether the evaluated string can be influenced by untrusted input.',
  check: (ctx) =>
    perLine(ctx, (code) => /\beval\s*\(|\bnew\s+Function\s*\(|\bexec\s*\(/.test(code)).map((l) => ({
      line: l.line,
      title: 'Dynamic code evaluation',
      description: 'Code is evaluated from a string at runtime.',
      why: 'If any part of the evaluated string comes from user input, URLs, or API data, an attacker can execute arbitrary code in your page.',
      evidence: l.content.trim(),
      suggestion: 'Replace eval with explicit parsing or a lookup table of allowed operations.',
      confidence: 'medium',
    })),
}

const SEC002: ReviewRule = {
  id: 'SEC-002',
  name: 'Unsafe HTML injection sink',
  category: 'security',
  severity: 'high',
  languages: ['js-like'],
  description: 'Flags dangerouslySetInnerHTML, innerHTML/outerHTML assignment, and document.write.',
  limitation: 'Does not verify whether the injected value is sanitized elsewhere.',
  check: (ctx) =>
    perLine(ctx, (code) =>
      /dangerouslySetInnerHTML|\.innerHTML\s*=|\.outerHTML\s*=|document\.write\s*\(/.test(code),
    ).map((l) => ({
      line: l.line,
      title: 'Unsafe HTML injection sink',
      description: 'Raw HTML is written into the DOM.',
      why: 'If the value contains user-controlled content it becomes a cross-site scripting (XSS) vulnerability.',
      evidence: l.content.trim(),
      suggestion: 'Render text as text, or sanitize with a maintained library (e.g. DOMPurify) before injecting.',
      confidence: 'medium',
      docsUrl: 'https://owasp.org/www-community/attacks/xss/',
    })),
}

const SEC003: ReviewRule = {
  id: 'SEC-003',
  name: 'Hardcoded credential',
  category: 'security',
  severity: 'high',
  languages: ['any'],
  description: 'Flags literal strings assigned to secret-sounding names (apiKey, password, token...).',
  limitation: 'May match test fixtures or obvious placeholders; a human must confirm whether the value is real.',
  check: (ctx) =>
    perLine(ctx, (code) =>
      /(api[_-]?key|secret|password|passwd|private[_-]?key|auth[_-]?token|access[_-]?token)\s*[:=]\s*['"][^'"\s]{8,}['"]/i.test(code),
    ).map((l) => ({
      line: l.line,
      title: 'Hardcoded credential',
      description: 'A secret-looking value is committed directly in source.',
      why: 'Secrets in source code leak through git history, forks, and build artifacts and are hard to rotate.',
      evidence: l.content.trim().replace(/(['"])[^'"]{8,}(['"])/, '$1<redacted>$2'),
      suggestion: 'Load secrets from environment configuration at build/deploy time and rotate the exposed value.',
      confidence: 'medium',
    })),
}

const SEC004: ReviewRule = {
  id: 'SEC-004',
  name: 'Insecure http:// URL',
  category: 'security',
  severity: 'low',
  languages: ['js-like', 'markup', 'python'],
  description: 'Flags plain http:// URLs in added code (excluding localhost and XML namespaces).',
  limitation: 'Some http URLs are harmless (local dev, namespaces, docs links).',
  check: (ctx) =>
    perLine(ctx, (code) => {
      const matches = code.match(/http:\/\/[^\s'"`)]+/g) ?? []
      return matches.some((m) => !/localhost|127\.0\.0\.1|w3\.org|schemas?\.|xmlns/.test(m))
    }).map((l) => ({
      line: l.line,
      title: 'Insecure http:// URL',
      description: 'A resource is referenced over plain HTTP.',
      why: 'Traffic over HTTP can be modified in transit, which can inject scripts or redirect requests.',
      evidence: l.content.trim(),
      suggestion: 'Use https:// for the same resource when the host supports it.',
      confidence: 'low',
    })),
}

const SEC005: ReviewRule = {
  id: 'SEC-005',
  name: 'Token stored in web storage',
  category: 'security',
  severity: 'medium',
  languages: ['js-like'],
  description: 'Flags localStorage/sessionStorage writes whose key looks like a credential.',
  limitation: 'Only inspects the literal key; values stored under non-obvious keys are missed.',
  check: (ctx) =>
    perLine(ctx, (code) =>
      /(localStorage|sessionStorage)\.setItem\s*\(\s*['"`][^'"`]*(token|secret|password|auth|jwt|key)[^'"`]*['"`]/i.test(code),
    ).map((l) => ({
      line: l.line,
      title: 'Token stored in web storage',
      description: 'Something credential-like is persisted in localStorage or sessionStorage.',
      why: 'Web storage is readable by any script on the origin, so one XSS bug can steal the token.',
      evidence: l.content.trim(),
      suggestion: 'Prefer httpOnly cookies for session credentials; store only non-sensitive UI state in web storage.',
      confidence: 'medium',
    })),
}

const SEC006: ReviewRule = {
  id: 'SEC-006',
  name: 'target=_blank without noopener',
  category: 'security',
  severity: 'low',
  languages: ['js-like', 'markup'],
  description: 'Flags target="_blank" links that do not set rel="noopener" or "noreferrer".',
  limitation: 'Modern browsers imply noopener for target=_blank; the rule still helps for older engines and clarity.',
  check: (ctx) =>
    perLine(ctx, (code) => /target\s*=\s*['"]_blank['"]/.test(code) && !/rel\s*=\s*['"][^'"]*(noopener|noreferrer)/.test(code)).map((l) => ({
      line: l.line,
      title: 'target="_blank" without noopener',
      description: 'A new-tab link is created without rel="noopener".',
      why: 'The opened page can access window.opener in older browsers and navigate your page.',
      evidence: l.content.trim(),
      suggestion: 'Add rel="noopener noreferrer" to the link (or use the framework link component that does it).',
      confidence: 'high',
    })),
}

const SEC007: ReviewRule = {
  id: 'SEC-007',
  name: 'Math.random near security value',
  category: 'security',
  severity: 'medium',
  languages: ['js-like'],
  description: 'Flags Math.random() on lines that mention tokens, secrets, or salts.',
  limitation: 'Only inspects the same line; context on other lines is not analyzed.',
  check: (ctx) =>
    perLine(ctx, (code) => /Math\.random\s*\(/.test(code) && /token|secret|salt|password|nonce/i.test(code)).map((l) => ({
      line: l.line,
      title: 'Non-cryptographic randomness for a security value',
      description: 'Math.random() is used where a security-sensitive value is generated.',
      why: 'Math.random() is not cryptographically secure and its output can be predicted.',
      evidence: l.content.trim(),
      suggestion: 'Use crypto.randomUUID() or crypto.getRandomValues() for tokens and identifiers.',
      confidence: 'medium',
    })),
}

// ---------------------------------------------------------------------------
// Performance
// ---------------------------------------------------------------------------

const PERF001: ReviewRule = {
  id: 'PERF-001',
  name: 'JSON deep clone',
  category: 'performance',
  severity: 'medium',
  languages: ['js-like'],
  description: 'Flags the JSON.parse(JSON.stringify(...)) clone idiom.',
  limitation: 'Sometimes acceptable for small objects; size and call frequency are unknown.',
  check: (ctx) =>
    perLine(ctx, (code) => /JSON\.parse\s*\(\s*JSON\.stringify\s*\(/.test(code)).map((l) => ({
      line: l.line,
      title: 'JSON-based deep clone',
      description: 'An object is cloned by serializing to JSON and back.',
      why: 'This is slow for big objects, drops Dates/Maps/undefined, and often runs on hot paths.',
      evidence: l.content.trim(),
      suggestion: 'Use structuredClone() or an immutable update instead.',
      confidence: 'high',
    })),
}

const PERF002: ReviewRule = {
  id: 'PERF-002',
  name: 'Sequential await in loop',
  category: 'performance',
  severity: 'medium',
  languages: ['js-like'],
  description: 'Flags await inside for/while bodies, which serializes independent async work.',
  limitation: 'Some loops genuinely must run sequentially (ordering, rate limits).',
  check: (ctx) => {
    const out: RawFinding[] = []
    for (let i = 0; i < ctx.lines.length; i += 1) {
      const code = stripLineComment(ctx.lines[i].content)
      if (!/\b(for|while)\s*\(/.test(code)) continue
      const window = ctx.lines.slice(i + 1, i + 5)
      const awaitLine = window.find((w) => /\bawait\b/.test(stripLineComment(w.content)))
      if (awaitLine) {
        out.push({
          line: ctx.lines[i].line,
          endLine: awaitLine.line,
          title: 'Sequential await inside a loop',
          description: 'Each iteration awaits before the next one starts.',
          why: 'Independent requests run one after another, multiplying latency by the number of iterations.',
          evidence: `${ctx.lines[i].content.trim()} ... ${awaitLine.content.trim()}`,
          suggestion: 'Collect the promises and use Promise.all (or Promise.allSettled) when order does not matter.',
          tradeoffs: 'Keep sequential awaits when each iteration depends on the previous one or you must respect a rate limit.',
          confidence: 'medium',
        })
      }
    }
    return out
  },
}

const PERF003: ReviewRule = {
  id: 'PERF-003',
  name: 'Namespace import',
  category: 'performance',
  severity: 'low',
  languages: ['js-like'],
  description: 'Flags import * as statements, which can defeat tree-shaking.',
  limitation: 'Some bundlers handle it fine; some modules genuinely need the namespace.',
  check: (ctx) =>
    perLine(ctx, (code) => /^\s*import\s+\*\s+as\s+/.test(code)).map((l) => ({
      line: l.line,
      title: 'Namespace import can defeat tree-shaking',
      description: 'The whole module namespace is imported.',
      why: 'Bundlers often cannot drop unused exports of a namespace import, which grows the bundle.',
      evidence: l.content.trim(),
      suggestion: 'Import the specific named exports you use.',
      confidence: 'low',
    })),
}

const PERF004: ReviewRule = {
  id: 'PERF-004',
  name: 'Heavy legacy dependency',
  category: 'performance',
  severity: 'low',
  languages: ['js-like'],
  description: 'Flags imports of moment.js, which is large and has lighter alternatives.',
  limitation: 'Only flags one known dependency by name.',
  check: (ctx) =>
    perLine(ctx, (code) => /from\s+['"]moment['"]|require\(['"]moment['"]\)/.test(code)).map((l) => ({
      line: l.line,
      title: 'moment.js import',
      description: 'The full moment.js library is imported.',
      why: 'moment is large and not tree-shakeable, which adds weight to the bundle.',
      evidence: l.content.trim(),
      suggestion: 'Use a lighter date library (date-fns, dayjs) or Intl.DateTimeFormat.',
      confidence: 'high',
    })),
}

const PERF005: ReviewRule = {
  id: 'PERF-005',
  name: 'Synchronous XHR',
  category: 'performance',
  severity: 'high',
  languages: ['js-like'],
  description: 'Flags XMLHttpRequest.open(..., false) synchronous requests.',
  limitation: 'Only detects the literal third argument false.',
  check: (ctx) =>
    perLine(ctx, (code) => /\.open\s*\([^)]*,\s*[^)]*,\s*false\s*\)/.test(code)).map((l) => ({
      line: l.line,
      title: 'Synchronous network request',
      description: 'A synchronous XMLHttpRequest blocks the main thread.',
      why: 'The UI freezes until the request completes, on every call.',
      evidence: l.content.trim(),
      suggestion: 'Use fetch() (async) and render loading states.',
      confidence: 'high',
    })),
}

// ---------------------------------------------------------------------------
// Reliability
// ---------------------------------------------------------------------------

const REL001: ReviewRule = {
  id: 'REL-001',
  name: 'Unguarded JSON.parse',
  category: 'reliability',
  severity: 'low',
  languages: ['js-like'],
  description: 'Flags JSON.parse calls without try/catch nearby.',
  limitation: 'Checks only a 5-line window, so outer try blocks or error middleware are missed.',
  check: (ctx) => {
    const out: RawFinding[] = []
    for (let i = 0; i < ctx.lines.length; i += 1) {
      const code = stripLineComment(ctx.lines[i].content)
      if (!/JSON\.parse\s*\(/.test(code)) continue
      const near = ctx.lines.slice(Math.max(0, i - 2), i + 3).map((l) => l.content).join('\n')
      if (/\btry\b/.test(near)) continue
      out.push({
        line: ctx.lines[i].line,
        title: 'JSON.parse without visible error handling',
        description: 'Parsing can throw on malformed input.',
        why: 'Invalid JSON (from storage, network, or files) throws and can break the surrounding flow.',
        evidence: ctx.lines[i].content.trim(),
        suggestion: 'Wrap in try/catch, or use a safe parse helper that returns a fallback.',
        confidence: 'low',
      })
    }
    return out
  },
}

const REL002: ReviewRule = {
  id: 'REL-002',
  name: 'Empty catch block',
  category: 'reliability',
  severity: 'medium',
  languages: ['js-like', 'java'],
  description: 'Flags catch blocks whose body is empty.',
  limitation: 'Only detects an empty body on the same line or the next line.',
  check: (ctx) => {
    const out: RawFinding[] = []
    for (let i = 0; i < ctx.lines.length; i += 1) {
      const code = stripLineComment(ctx.lines[i].content)
      if (!/\bcatch\s*(\([^)]*\))?\s*\{\s*\}/.test(code)) {
        if (/\bcatch\s*(\([^)]*\))?\s*\{\s*$/.test(code)) {
          const next = ctx.lines[i + 1]
          if (next && /^\s*\}\s*;?\s*$/.test(next.content)) {
            out.push({
              line: ctx.lines[i].line,
              endLine: next.line,
              title: 'Empty catch block',
              description: 'An error is caught and silently discarded.',
              why: 'Failures become invisible: bugs hide, and the app continues in an unknown state.',
              evidence: `${code.trim()} ... ${next.content.trim()}`,
              suggestion: 'Log the error, surface it to the user, or rethrow it with context.',
              confidence: 'high',
            })
          }
        }
        continue
      }
      out.push({
        line: ctx.lines[i].line,
        title: 'Empty catch block',
        description: 'An error is caught and silently discarded.',
        why: 'Failures become invisible: bugs hide, and the app continues in an unknown state.',
        evidence: code.trim(),
        suggestion: 'Log the error, surface it to the user, or rethrow it with context.',
        confidence: 'high',
      })
    }
    return out
  },
}

const REL003: ReviewRule = {
  id: 'REL-003',
  name: 'parseInt without radix',
  category: 'reliability',
  severity: 'low',
  languages: ['js-like'],
  description: 'Flags parseInt(x) calls that omit the base argument.',
  limitation: 'Legacy edge case: modern engines default to 10 except for 0x prefixes.',
  check: (ctx) =>
    perLine(ctx, (code) => /\bparseInt\s*\(\s*[^,)]+\)/.test(code)).map((l) => ({
      line: l.line,
      title: 'parseInt without an explicit radix',
      description: 'The numeric base is left implicit.',
      why: 'A leading "0x" string is parsed as hex, and behavior depends on engine defaults.',
      evidence: l.content.trim(),
      suggestion: 'Pass the radix explicitly: parseInt(value, 10).',
      confidence: 'medium',
    })),
}

// ---------------------------------------------------------------------------
// Bug risk
// ---------------------------------------------------------------------------

const BUG001: ReviewRule = {
  id: 'BUG-001',
  name: 'Assignment inside condition',
  category: 'bug-risk',
  severity: 'high',
  languages: ['js-like'],
  description: 'Flags if/while conditions containing a lone =.',
  limitation: 'Deliberate assignment-in-condition patterns exist but should be made explicit.',
  check: (ctx) =>
    perLine(ctx, (code) => {
      const m = /\b(if|while)\s*\(([^)]*)\)/.exec(code)
      if (!m) return false
      const cond = m[2]
      return /[^=!<>]=[^=]/.test(cond) && !/===|!==|==|>=|<=|=>/.test(cond)
    }).map((l) => ({
      line: l.line,
      title: 'Assignment used as a condition',
      description: 'A single "=" appears inside an if/while condition.',
      why: 'This assigns instead of comparing, and the branch runs with the assigned value. Often a typo for ===.',
      evidence: l.content.trim(),
      suggestion: 'Use === (or wrap the assignment in extra parentheses if it is intentional).',
      confidence: 'high',
    })),
}

const BUG002: ReviewRule = {
  id: 'BUG-002',
  name: 'Loose equality',
  category: 'bug-risk',
  severity: 'low',
  languages: ['js-like'],
  description: 'Flags == and != comparisons (excluding comparisons with null).',
  limitation: '== null is intentionally allowed since it checks null and undefined together.',
  check: (ctx) =>
    perLine(ctx, (code) => {
      const cleaned = code.replace(/[=!]==?\s*(null|undefined)/g, '')
      return /[^=!<>]==[^=]/.test(cleaned) || /!=[^=]/.test(cleaned)
    }).map((l) => ({
      line: l.line,
      title: 'Loose equality comparison',
      description: '== coerces types before comparing.',
      why: "Values like 0 == '' and [] == false are true, which hides type bugs.",
      evidence: l.content.trim(),
      suggestion: 'Use === / !== unless you deliberately rely on coercion.',
      confidence: 'medium',
    })),
}

const BUG003: ReviewRule = {
  id: 'BUG-003',
  name: 'Comparison with NaN',
  category: 'bug-risk',
  severity: 'high',
  languages: ['js-like'],
  description: 'Flags === NaN / == NaN, which is always false.',
  limitation: 'Only matches the literal identifier NaN.',
  check: (ctx) =>
    perLine(ctx, (code) => /[=!]==?\s*NaN\b/.test(code)).map((l) => ({
      line: l.line,
      title: 'Comparison with NaN is always false',
      description: 'NaN is never equal to anything, including itself.',
      why: 'The branch can never run, so the bug it guards stays hidden.',
      evidence: l.content.trim(),
      suggestion: 'Use Number.isNaN(value) instead.',
      confidence: 'high',
    })),
}

// ---------------------------------------------------------------------------
// Maintainability
// ---------------------------------------------------------------------------

const MAI001: ReviewRule = {
  id: 'MAI-001',
  name: 'TODO / FIXME marker',
  category: 'maintainability',
  severity: 'info',
  languages: ['any'],
  description: 'Flags TODO, FIXME, XXX and HACK comments in added code.',
  limitation: 'Markers inside strings are matched too.',
  check: (ctx) =>
    perLine(ctx, (_code, raw) => /\b(TODO|FIXME|XXX|HACK)\b/.test(raw)).map((l) => ({
      line: l.line,
      title: 'Unresolved TODO marker',
      description: 'Added code contains a TODO/FIXME/XXX/HACK marker.',
      why: 'Markers can ship as forgotten work items. Link them to an issue or finish them.',
      evidence: l.content.trim(),
      suggestion: 'Resolve it now or reference a tracked issue (e.g. TODO(#123): ...).',
      confidence: 'high',
    })),
}

const MAI002: ReviewRule = {
  id: 'MAI-002',
  name: 'Deep nesting',
  category: 'maintainability',
  severity: 'low',
  languages: ['js-like', 'java', 'python'],
  description: 'Flags added lines indented six or more levels deep.',
  limitation: 'Indentation-only heuristic; tabs and spaces are both counted.',
  check: (ctx) =>
    ctx.lines
      .filter((l) => {
        const m = /^(\s+)/.exec(l.content)
        if (!m) return false
        const spaces = m[1].replace(/\t/g, '    ').length
        return spaces >= 24 && l.content.trim().length > 0
      })
      .map((l) => ({
        line: l.line,
        title: 'Deeply nested code',
        description: 'This line sits six or more indentation levels deep.',
        why: 'Deep nesting is hard to follow and test, and usually hides early-return opportunities.',
        evidence: l.content.trim(),
        suggestion: 'Extract the inner block into a helper or use early returns / guard clauses.',
        confidence: 'medium',
      })),
}

// ---------------------------------------------------------------------------
// Style
// ---------------------------------------------------------------------------

const STY001: ReviewRule = {
  id: 'STY-001',
  name: 'Console statement',
  category: 'style',
  severity: 'info',
  languages: ['js-like'],
  description: 'Flags console.log/info/debug in added code.',
  limitation: 'Intentional logging (e.g. debug utilities) is also matched.',
  check: (ctx) =>
    perLine(ctx, (code) => /console\.(log|info|debug)\s*\(/.test(code)).map((l) => ({
      line: l.line,
      title: 'Debug console statement',
      description: 'A console statement was added.',
      why: 'Debug logging left in production leaks internal data and clutters the console.',
      evidence: l.content.trim(),
      suggestion: 'Remove it, or route it through the project logger with a level.',
      confidence: 'high',
    })),
}

const STY002: ReviewRule = {
  id: 'STY-002',
  name: 'debugger statement',
  category: 'style',
  severity: 'medium',
  languages: ['js-like'],
  description: 'Flags debugger statements.',
  limitation: 'None worth noting.',
  check: (ctx) =>
    perLine(ctx, (code) => /\bdebugger\s*;?/.test(code)).map((l) => ({
      line: l.line,
      title: 'debugger statement',
      description: 'Execution will pause when devtools are open.',
      why: 'Shipped debugger statements freeze the app for users with devtools open.',
      evidence: l.content.trim(),
      suggestion: 'Remove before merging.',
      confidence: 'high',
    })),
}

const STY003: ReviewRule = {
  id: 'STY-003',
  name: 'alert / confirm',
  category: 'style',
  severity: 'low',
  languages: ['js-like'],
  description: 'Flags browser alert() and confirm() calls.',
  limitation: 'Some internal tools intentionally use them.',
  check: (ctx) =>
    perLine(ctx, (code) => /\b(alert|confirm)\s*\(/.test(code)).map((l) => ({
      line: l.line,
      title: 'Blocking browser dialog',
      description: 'alert()/confirm() block the main thread and cannot be styled.',
      why: 'They interrupt the user and are inaccessible in some environments.',
      evidence: l.content.trim(),
      suggestion: 'Use the app toast/dialog component instead.',
      confidence: 'high',
    })),
}

export const ALL_RULES: ReviewRule[] = [
  SEC001, SEC002, SEC003, SEC004, SEC005, SEC006, SEC007,
  PERF001, PERF002, PERF003, PERF004, PERF005,
  REL001, REL002, REL003,
  BUG001, BUG002, BUG003,
  MAI001, MAI002,
  STY001, STY002, STY003,
]

export function rulesForLanguage(lang: CodeLanguage): ReviewRule[] {
  return ALL_RULES.filter((r) => supports(r, lang))
}
