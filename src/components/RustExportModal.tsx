'use client';

import React, { useMemo, useState } from 'react';
import { Check, Code2, Copy, Download, Terminal, X } from 'lucide-react';
import { SimulationParams } from '@/lib/bogoi-dataset';
import { generateRustExport } from '@/lib/rust-export';

interface RustExportModalProps {
  open: boolean;
  params: SimulationParams;
  onClose: () => void;
}

type FileTab = 'cargo' | 'lib' | 'main';

export default function RustExportModal({ open, params, onClose }: RustExportModalProps) {
  const [activeFile, setActiveFile] = useState<FileTab>('lib');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const bundle = useMemo(() => generateRustExport(params), [params]);

  if (!open) return null;

  const files: Record<FileTab, { filename: string; content: string; label: string }> = {
    cargo: { filename: 'Cargo.toml', content: bundle.cargoToml, label: 'Cargo.toml' },
    lib: { filename: 'src/lib.rs', content: bundle.libRs, label: 'src/lib.rs' },
    main: { filename: 'src/main.rs', content: bundle.mainRs, label: 'src/main.rs' },
  };

  const current = files[activeFile];

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Fallback for older browsers
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    }
  };

  const downloadFile = (filename: string, content: string) => {
    const cleanName = filename.split('/').pop() || filename;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = cleanName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadAll = () => {
    downloadFile('Cargo.toml', bundle.cargoToml);
    setTimeout(() => downloadFile('lib.rs', bundle.libRs), 180);
    setTimeout(() => downloadFile('main.rs', bundle.mainRs), 360);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0b111b] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-5 py-4 bg-[#090e17]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-400">
              <Code2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Native Rust Solver Export (<span className="font-mono text-amber-300">rayon</span>-parallelized)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 font-mono">
                {params.campaign === 'H2Air' ? 'H2/Air' : 'H2/O2'} · L={params.exhaustLengthMm} mm · ν=
                {params.sparkFrequencyHz} Hz · P_f={params.pFuelBar.toFixed(1)} bar · P_ox={params.pOxBar.toFixed(1)} bar · ER=
                {params.equivalenceRatio.toFixed(2)}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* File Tabs + Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#080d15] px-5 py-2.5">
          <div className="flex items-center gap-1.5">
            {(['lib', 'cargo', 'main'] as FileTab[]).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveFile(tab)}
                className={`rounded-lg px-3 py-1.5 font-mono text-xs transition-all border ${
                  activeFile === tab
                    ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300 font-semibold'
                    : 'border-transparent text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                }`}
              >
                {files[tab].label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => handleCopy(current.content, activeFile)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
            >
              {copiedKey === activeFile ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy {current.filename.split('/').pop()}
                </>
              )}
            </button>
            <button
              onClick={() => downloadFile(current.filename, current.content)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/25 transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              Download File
            </button>
            <button
              onClick={handleDownloadAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              Download Crate
            </button>
          </div>
        </div>

        {/* Code Viewer */}
        <div className="flex-1 overflow-auto bg-[#06090f] p-4">
          <pre className="font-mono text-[12px] leading-relaxed text-slate-200 whitespace-pre">
            <code>{current.content}</code>
          </pre>
        </div>

        {/* Footer CLI Hint */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-[#090e17] px-5 py-3 text-xs">
          <div className="flex items-center gap-2 font-mono text-slate-300">
            <Terminal className="h-3.5 w-3.5 text-emerald-400" />
            <span className="text-slate-400">Run locally:</span>
            <code className="rounded bg-slate-900 border border-slate-700 px-2 py-0.5 text-emerald-300">
              {bundle.readmeCmd}
            </code>
          </div>
          <span className="text-[11px] text-slate-500">
            Full reference crate also bundled at <span className="font-mono text-slate-400">solver/Cargo.toml</span> &amp;{' '}
            <span className="font-mono text-slate-400">solver/src/lib.rs</span>
          </span>
        </div>
      </div>
    </div>
  );
}
