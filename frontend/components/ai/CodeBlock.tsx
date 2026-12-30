'use client'

import React, { useMemo } from 'react'
import { CopyButton } from './CopyButton'

interface CodeBlockProps {
  language: string
  code: string
}

interface Token {
  type: 'plain' | 'comment' | 'string' | 'keyword' | 'number'
  value: string
}

const KEYWORD_SET = new Set([
  'const', 'let', 'var', 'function', 'return', 'import', 'export', 'from', 'default',
  'class', 'extends', 'implements', 'interface', 'type', 'if', 'else', 'elif', 'for',
  'while', 'try', 'except', 'catch', 'finally', 'async', 'await', 'def', 'self',
  'yield', 'None', 'True', 'False', 'null', 'true', 'false', 'undefined', 'new',
  'SELECT', 'FROM', 'WHERE', 'INSERT', 'UPDATE', 'DELETE', 'JOIN', 'CREATE', 'TABLE',
  'PRIMARY', 'KEY', 'FOREIGN', 'REFERENCES', 'INDEX', 'ORDER', 'BY', 'GROUP', 'LIMIT',
  'as', 'in', 'not', 'and', 'or', 'is', 'with', 'raise', 'throw', 'pass', 'break', 'continue',
])

// Safe single-pass tokenizer (never mutates HTML attributes or corrupts markup)
function tokenizeCode(src: string): Token[] {
  const tokens: Token[] = []
  const pattern = /(\/\*[\s\S]*?\*\/|\/\/.*|#.*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = pattern.exec(src)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'plain', value: src.slice(lastIndex, match.index) })
    }
    const text = match[0]
    if (text.startsWith('//') || text.startsWith('#') || text.startsWith('/*')) {
      tokens.push({ type: 'comment', value: text })
    } else if (text.startsWith('"') || text.startsWith("'") || text.startsWith('`')) {
      tokens.push({ type: 'string', value: text })
    } else if (/^\d/.test(text)) {
      tokens.push({ type: 'number', value: text })
    } else if (KEYWORD_SET.has(text)) {
      tokens.push({ type: 'keyword', value: text })
    } else {
      tokens.push({ type: 'plain', value: text })
    }
    lastIndex = pattern.lastIndex
  }

  if (lastIndex < src.length) {
    tokens.push({ type: 'plain', value: src.slice(lastIndex) })
  }
  return tokens
}

const TOKEN_CLASSES: Record<Token['type'], string> = {
  plain: 'text-[var(--code-fg)]',
  comment: 'text-[var(--code-comment)] italic',
  string: 'text-[var(--code-string)]',
  keyword: 'text-[var(--code-keyword)] font-semibold',
  number: 'text-[var(--code-number)]',
}

export function CodeBlock({ language, code }: CodeBlockProps) {
  const tokens = useMemo(() => tokenizeCode(code || ''), [code])

  return (
    <div className="relative border border-border bg-[var(--code-bg)] rounded-xl overflow-hidden my-3 shadow-sm">
      {/* Header bar */}
      <div className="flex items-center justify-between px-4 py-2 bg-[var(--code-header)] border-b border-border text-[10px] uppercase font-bold text-muted-foreground tracking-wider select-none">
        <span>{language || 'text'}</span>
        <CopyButton text={code} />
      </div>
      {/* Code body rendered safely as React elements (zero dangerouslySetInnerHTML) */}
      <pre className="p-4 overflow-x-auto text-xs font-mono text-left leading-relaxed whitespace-pre">
        <code className="block">
          {tokens.map((tok, idx) => (
            <span key={idx} className={TOKEN_CLASSES[tok.type]}>
              {tok.value}
            </span>
          ))}
        </code>
      </pre>
    </div>
  )
}
