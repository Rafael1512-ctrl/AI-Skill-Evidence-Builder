import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { FileText, Upload, X } from 'lucide-react';

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface FileDropzoneProps {
  id: string;
  label: string;
  ariaLabel?: string;
  accept: string;
  multiple?: boolean;
  helperText: string;
  files: readonly File[];
  disabled?: boolean;
  onSelectFiles: (files: File[]) => void;
}

/**
 * Accessible drag-and-drop file upload zone.
 *
 * Keeps a real `<input type="file">` linked via `id` / `aria-label` so keyboard users,
 * screen readers, and automated file-upload tests interact with it natively.
 */
export function FileDropzone({
  id,
  label,
  ariaLabel,
  accept,
  multiple = false,
  helperText,
  files,
  disabled = false,
  onSelectFiles,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function handleChange(event: ChangeEvent<HTMLInputElement>): void {
    const selected = Array.from(event.target.files ?? []);
    onSelectFiles(selected);
  }

  function handleDragOver(event: DragEvent<HTMLLabelElement>): void {
    event.preventDefault();
    if (!disabled) setDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLLabelElement>): void {
    event.preventDefault();
    setDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>): void {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    const dropped = Array.from(event.dataTransfer.files ?? []);
    if (dropped.length === 0) return;
    onSelectFiles(multiple ? dropped : dropped.slice(0, 1));
  }

  function handleClear(): void {
    if (inputRef.current) inputRef.current.value = '';
    onSelectFiles([]);
  }

  return (
    <div className="flex flex-col gap-2">
      <label
        htmlFor={id}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center transition-colors ${
          disabled
            ? 'cursor-not-allowed border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)]/60 opacity-60'
            : dragging
              ? 'border-[var(--color-brand)] bg-[var(--color-brand-soft)]/50'
              : 'border-[var(--color-border-strong)] bg-[var(--color-surface)] hover:border-[var(--color-brand)] hover:bg-[var(--color-surface-muted)]/50'
        }`}
      >
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          aria-label={ariaLabel}
          onChange={handleChange}
          className="sr-only"
        />
        <span className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] text-[var(--color-brand-ink)] transition-colors group-hover:border-[var(--color-brand)]">
          <Upload aria-hidden className="h-4 w-4" />
        </span>
        <div>
          <p className="text-sm font-medium text-[var(--color-content)]">{label}</p>
          <p className="mt-0.5 text-xs text-[var(--color-content-muted)]">{helperText}</p>
        </div>
      </label>

      {files.length > 0 ? (
        <div className="flex flex-col gap-1.5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono-tabular text-[11px] font-medium text-[var(--color-content-muted)] uppercase">
              {files.length === 1 ? '1 berkas dipilih' : `${files.length} berkas dipilih`}
            </span>
            <button
              type="button"
              onClick={handleClear}
              disabled={disabled}
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium text-[var(--color-content-muted)] transition-colors hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-content)]"
            >
              <X aria-hidden className="h-3.5 w-3.5" />
              Hapus
            </button>
          </div>
          <ul className="flex max-h-36 flex-col gap-1 overflow-y-auto">
            {files.map((item, index) => (
              <li
                key={`${item.name}-${item.size}-${index}`}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <span className="flex min-w-0 items-center gap-1.5 font-medium">
                  <FileText
                    aria-hidden
                    className="h-3.5 w-3.5 shrink-0 text-[var(--color-brand-ink)]"
                  />
                  <span className="truncate">{item.name}</span>
                </span>
                <span className="font-mono-tabular shrink-0 text-[var(--color-content-muted)]">
                  {formatFileSize(item.size)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
