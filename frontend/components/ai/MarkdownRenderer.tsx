'use client'

import React from 'react'
import ReactMarkdown from 'react-markdown'
import { CodeBlock } from './CodeBlock'

interface MarkdownRendererProps {
  content: string
}

export function MarkdownRenderer({ content }: MarkdownRendererProps) {
  return (
    <div className="space-y-2 text-sm text-foreground leading-relaxed">
      <ReactMarkdown
        components={{
          code({ className, children, ...props }) {
            const match = /language-(\w+)/.exec(className || '')
            const isInline = !className
            if (isInline) {
              return (
                <code
                  className="bg-secondary text-primary px-1.5 py-0.5 rounded font-mono text-xs border border-border/60"
                  {...props}
                >
                  {children}
                </code>
              )
            }
            return (
              <CodeBlock
                language={match ? match[1] : ''}
                code={String(children).replace(/\n$/, '')}
              />
            )
          },
          table({ children }) {
            return (
              <div className="overflow-x-auto my-3 border border-border rounded-xl">
                <table className="w-full text-xs text-left border-collapse">{children}</table>
              </div>
            )
          },
          thead({ children }) {
            return (
              <thead className="bg-secondary border-b border-border font-bold text-foreground">
                {children}
              </thead>
            )
          },
          th({ children }) {
            return <th className="p-2.5">{children}</th>
          },
          td({ children }) {
            return <td className="p-2.5 border-b border-border/60 last:border-b-0">{children}</td>
          },
          ul({ children }) {
            return <ul className="list-disc pl-5 my-2 space-y-1 text-foreground/90">{children}</ul>
          },
          ol({ children }) {
            return <ol className="list-decimal pl-5 my-2 space-y-1 text-foreground/90">{children}</ol>
          },
          li({ children }) {
            return <li className="leading-relaxed">{children}</li>
          },
          p({ children }) {
            return <p className="my-1.5 leading-relaxed text-foreground/90">{children}</p>
          },
          strong({ children }) {
            return <strong className="font-bold text-foreground">{children}</strong>
          },
          blockquote({ children }) {
            return (
              <blockquote className="border-l-2 border-primary pl-3 italic text-muted-foreground my-2">
                {children}
              </blockquote>
            )
          },
          h1({ children }) {
            return <h1 className="text-lg font-extrabold text-foreground mt-4 mb-2">{children}</h1>
          },
          h2({ children }) {
            return <h2 className="text-base font-bold text-foreground mt-3 mb-1.5">{children}</h2>
          },
          h3({ children }) {
            return <h3 className="text-sm font-bold text-foreground mt-3 mb-1">{children}</h3>
          },
          h4({ children }) {
            return <h4 className="text-sm font-semibold text-foreground mt-2 mb-1">{children}</h4>
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}
