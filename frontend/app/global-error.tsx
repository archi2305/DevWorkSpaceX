'use client'

import React from 'react'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#101412] text-[#F1F5F2] flex items-center justify-center p-6 font-sans">
        <div className="w-full max-w-md rounded-2xl border border-[#303C34] bg-[#1B221E] p-8 text-center space-y-5 shadow-2xl">
          <h1 className="text-xl font-bold">Application Error</h1>
          <p className="text-sm text-[#A3B2A8]">
            {error.message || 'A critical error prevented DevWorkspace X from loading.'}
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-xl bg-[#75C69C] px-5 py-2.5 text-sm font-semibold text-[#0D1611] hover:opacity-90 cursor-pointer"
          >
            Reload Workspace
          </button>
        </div>
      </body>
    </html>
  )
}
