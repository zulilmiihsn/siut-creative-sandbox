// Lightweight static quality gate for formatting, architecture boundaries, CSS hygiene, and syntax.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, relative } from 'node:path'

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const srcDir = join(root, 'src')

function walk(dir, list = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, list)
    else list.push(full)
  }
  return list
}

const files = [
  ...walk(srcDir),
  join(root, 'vite.config.js'),
  join(root, 'index.html')
]

const issues = []
const jsxBundleText = []
const transpiler = new Bun.Transpiler({ loader: 'jsx' })
const emojiRe = /\p{Extended_Pictographic}/u

for (const file of files) {
  const rel = relative(root, file).replaceAll('\\', '/')
  const raw = readFileSync(file, 'utf8')
  const ext = extname(file)

  // 1. Line endings (LF only) and trailing newline
  if (raw.includes('\r')) issues.push(`${rel}: CRLF line endings detected`)
  if (raw.length > 0 && !raw.endsWith('\n')) issues.push(`${rel}: missing trailing newline`)

  // 2. No emojis in code/markup/styles
  if (emojiRe.test(raw)) issues.push(`${rel}: emoji detected`)

  if (ext === '.js' || ext === '.jsx') {
    jsxBundleText.push(raw)

    // 3. Syntax check via Bun transpiler
    try {
      transpiler.transformSync(raw)
    } catch (err) {
      issues.push(`${rel}: syntax error (${err.message})`)
    }

    const lines = raw.split('\n')
    lines.forEach((line, idx) => {
      const trimmed = line.trim()
      // 4. Consistent no-semicolon style (ignore comment lines)
      if (!trimmed.startsWith('//') && !trimmed.startsWith('*') && /;\s*$/.test(trimmed)) {
        issues.push(`${rel}:${idx + 1}: unexpected trailing semicolon`)
      }
      // 5. No trailing whitespace
      if (/[ \t]+$/.test(line)) {
        issues.push(`${rel}:${idx + 1}: trailing whitespace`)
      }
      // 6. No debug console/debugger calls in non-test src files
      if (!rel.endsWith('.test.js') && /\b(console\.(log|debug|warn|error)|debugger)\b/.test(trimmed)) {
        issues.push(`${rel}:${idx + 1}: forbidden console/debugger statement`)
      }
    })

    // 7. Architecture boundary checks
    if (rel.startsWith('src/utils/') || rel.startsWith('src/constants/')) {
      if (/from\s+['"]\.\.\/(components|pages|hooks)\//.test(raw)) {
        issues.push(`${rel}: lower layer imports UI/hook layer`)
      }
    }
    if (rel.startsWith('src/components/')) {
      if (/from\s+['"]\.\.\/pages\//.test(raw) || /from\s+['"]\.\/[A-Z]/.test(raw)) {
        issues.push(`${rel}: component imports page or sibling component`)
      }
    }
  }
}

// 8. Unused CSS class selector check (strips comments and declaration blocks first)
const css = readFileSync(join(srcDir, 'index.css'), 'utf8')
const selectorsOnly = css
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\{[^{}]*\}/g, ' ')
const allMarkup = jsxBundleText.join('\n')
const classTokens = new Set(
  [...selectorsOnly.matchAll(/\.([a-zA-Z][a-zA-Z0-9_-]*)/g)].map(m => m[1])
)
const dynamicClassNames = new Set(['p0', 'p1'])
for (const cls of classTokens) {
  if (dynamicClassNames.has(cls)) continue
  if (!allMarkup.includes(cls)) {
    issues.push(`src/index.css: unused class selector .${cls}`)
  }
}

if (issues.length > 0) {
  for (const issue of issues) console.error('CHECK FAIL:', issue)
  process.exit(1)
}
console.log(`CHECK PASS: ${files.length} files, ${classTokens.size} CSS classes verified`)
