"use client";
import { FileSpreadsheet, UploadCloud } from "lucide-react";
import { useRef, useState } from "react";

export function FileDrop({ file, onFile, id }: { file: File | null; onFile: (f: File | null) => void; id: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">
        Guest list workbook (.xlsx)
      </label>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          onFile(e.dataTransfer.files[0] ?? null);
        }}
        onClick={() => input.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors duration-200 ${
          over ? "border-basil-500 bg-basil-50" : "border-line bg-cream/60 hover:border-basil-200"
        }`}
      >
        {file ? (
          <>
            <FileSpreadsheet className="size-8 text-basil-600" aria-hidden />
            <span className="font-medium text-ink break-all">{file.name}</span>
            <span className="text-xs text-muted">{(file.size / 1024).toFixed(1)} KB · click to change</span>
          </>
        ) : (
          <>
            <UploadCloud className="size-8 text-basil-600" aria-hidden />
            <span className="font-medium text-ink">Drop the Excel file here, or click to browse</span>
            <span className="text-xs text-muted">Sheets “Guests” and “Event”, as in the template · max 2 MB</span>
          </>
        )}
        <input
          ref={input}
          id={id}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => onFile(e.target.files?.[0] ?? null)}
        />
      </div>
    </div>
  );
}
