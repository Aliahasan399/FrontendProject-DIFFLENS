export type CodeLanguage =
  | 'javascript'
  | 'typescript'
  | 'jsx'
  | 'tsx'
  | 'json'
  | 'css'
  | 'html'
  | 'python'
  | 'java'
  | 'go'
  | 'rust'
  | 'markdown'
  | 'yaml'
  | 'shell'
  | 'text'

const EXTENSION_MAP: Record<string, CodeLanguage> = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'jsx',
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  tsx: 'tsx',
  json: 'json',
  css: 'css',
  scss: 'css',
  less: 'css',
  html: 'html',
  htm: 'html',
  vue: 'html',
  svelte: 'html',
  py: 'python',
  java: 'java',
  go: 'go',
  rs: 'rust',
  md: 'markdown',
  mdx: 'markdown',
  yml: 'yaml',
  yaml: 'yaml',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  txt: 'text',
}

export function languageFromPath(path: string): CodeLanguage {
  const idx = path.lastIndexOf('.')
  if (idx < 0) return 'text'
  const ext = path.slice(idx + 1).toLowerCase()
  return EXTENSION_MAP[ext] ?? 'text'
}

export function isJsLike(lang: CodeLanguage): boolean {
  return lang === 'javascript' || lang === 'typescript' || lang === 'jsx' || lang === 'tsx'
}

/**
 * Language family used for diff highlighting. Extends the guarded type union
 * above with common source extensions that are safe to tokenise as plain text.
 */
export type HighlightLanguage =
  | CodeLanguage
  | 'yml'
  | 'bash'
  | 'sql'
  | 'xml'
  | 'toml'

const EXTRA_HIGHLIGHT: Record<string, HighlightLanguage> = {
  sql: 'sql',
  xml: 'xml',
  svg: 'xml',
  toml: 'toml',
  yml: 'yml',
  bash: 'bash',
  zsh: 'bash',
}

export function highlightLanguageFromPath(path: string): HighlightLanguage {
  const idx = path.lastIndexOf('.')
  if (idx < 0) return 'text'
  const ext = path.slice(idx + 1).toLowerCase()
  return EXTRA_HIGHLIGHT[ext] ?? languageFromPath(path)
}
