import { useEffect, useRef, useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertTriangle,
  Check,
  Copy,
  FolderOpen,
  GripVertical,
  Pencil,
  Trash2,
} from "lucide-react";
import type { PathItemView } from "../types";

interface PathItemRowProps {
  item: PathItemView;
  index: number;
  isEditing: boolean;
  isHighlighted: boolean;
  editError: string | null;
  onStartEdit: () => void;
  onSaveEdit: (rawPath: string) => Promise<void>;
  onCancelEdit: () => void;
  onDelete: () => void;
  onRunCommand: (alias: string) => void;
  onCopyError: (message: string) => void;
}

const COPY_FEEDBACK_MS = 1500;

export function PathItemRow({
  item,
  index,
  isEditing,
  isHighlighted,
  editError,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onDelete,
  onRunCommand,
  onCopyError,
}: PathItemRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.path, disabled: isEditing });

  const [draft, setDraft] = useState(item.path);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const skipBlurRef = useRef(false);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (isEditing) {
      setDraft(item.path);
      skipBlurRef.current = false;
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
  }, [isEditing, item.path]);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  async function commitEdit() {
    if (skipBlurRef.current) {
      skipBlurRef.current = false;
      return;
    }
    const trimmed = draft.trim();
    if (!trimmed || trimmed === item.path) {
      onCancelEdit();
      return;
    }
    await onSaveEdit(draft);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      void commitEdit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      skipBlurRef.current = true;
      onCancelEdit();
    }
  }

  async function handleCopyPath() {
    try {
      await navigator.clipboard.writeText(item.path);
      setCopied(true);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        setCopied(false);
      }, COPY_FEEDBACK_MS);
    } catch {
      onCopyError("复制路径失败");
    }
  }

  const rowClasses = [
    "group flex items-start gap-2 rounded-lg border px-2.5 py-2 transition-colors",
    isDragging
      ? "z-10 border-blue-400 bg-blue-50/90 shadow-md dark:border-blue-500 dark:bg-blue-950/80"
      : isHighlighted
        ? "border-amber-400 bg-amber-50 ring-2 ring-amber-400/50 dark:border-amber-500 dark:bg-amber-950/60"
        : "border-zinc-200 bg-white hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700",
  ].join(" ");

  return (
    <li ref={setNodeRef} style={style} className={rowClasses} data-index={index}>
      <button
        type="button"
        {...attributes}
        {...listeners}
        disabled={isEditing}
        title="拖动排序"
        aria-label="拖动排序"
        className="mt-0.5 shrink-0 cursor-grab rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 active:cursor-grabbing disabled:cursor-default disabled:opacity-30 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
      >
        <GripVertical className="h-4 w-4" />
      </button>

      <div className="min-w-0 flex-1">
        {isEditing ? (
          <div>
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              onBlur={() => void commitEdit()}
              placeholder="粘贴文件夹路径，例如 D:/02_proj"
              className="w-full rounded border border-blue-500 bg-white px-2 py-1 font-mono text-sm text-zinc-900 outline-none ring-2 ring-blue-500/20 dark:bg-zinc-950 dark:text-zinc-100"
            />
            {editError && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{editError}</p>
            )}
          </div>
        ) : (
          <div
            onDoubleClick={onStartEdit}
            title="双击编辑路径"
            className="cursor-text select-text pt-0.5"
          >
            <p className="break-all whitespace-normal font-mono text-sm leading-snug text-zinc-800 dark:text-zinc-100">
              {item.path}
            </p>
            {!item.exists && (
              <span className="mt-1 inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                路径不存在
              </span>
            )}
          </div>
        )}
      </div>

      {!isEditing && (
        <div className="flex shrink-0 items-center gap-1">
          {item.commands.map((alias) => {
            const isExplorer = alias === "ee";
            if (isExplorer) {
              return (
                <button
                  key={alias}
                  type="button"
                  onClick={() => onRunCommand(alias)}
                  title="在资源管理器中打开"
                  aria-label="在资源管理器中打开"
                  className="inline-flex items-center justify-center rounded-md bg-blue-600 p-1.5 text-white shadow-xs transition hover:bg-blue-700 active:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                </button>
              );
            }
            return (
              <button
                key={alias}
                type="button"
                onClick={() => onRunCommand(alias)}
                title={`执行 ${alias}`}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-blue-700 active:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                <span>{alias}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => void handleCopyPath()}
            title={copied ? "已复制路径" : "复制路径"}
            aria-label="复制路径"
            className={
              copied
                ? "rounded-md p-1.5 text-emerald-600 transition dark:text-emerald-400"
                : "rounded-md p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            }
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={onStartEdit}
            title="编辑路径"
            aria-label="编辑路径"
            className="rounded-md p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onDelete}
            title="删除"
            aria-label="删除"
            className="rounded-md p-1.5 text-zinc-400 transition hover:bg-red-50 hover:text-red-600 dark:text-zinc-500 dark:hover:bg-red-950/60 dark:hover:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </li>
  );
}
