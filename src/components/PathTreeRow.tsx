import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Copy, Folder, FolderOpen } from "lucide-react";
import type { PathTreeNode } from "../pathTree";

interface PathTreeRowProps {
  node: PathTreeNode;
  depth: number;
  hasTopGap?: boolean;
  isEditing: boolean;
  isHighlighted: boolean;
  isContextTarget: boolean;
  editError: string | null;
  onStartEdit: () => void;
  onSaveEdit: (rawPath: string) => Promise<void>;
  onCancelEdit: () => void;
  onRunCommand: (alias: string) => void;
  onOpenPath: () => void;
  onCopyError: (message: string) => void;
  onOpenContextMenu: (e: React.MouseEvent, node: PathTreeNode) => void;
}

const COPY_FEEDBACK_MS = 1500;

export function PathTreeRow({
  node,
  depth,
  hasTopGap = false,
  isEditing,
  isHighlighted,
  isContextTarget,
  editError,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onRunCommand,
  onOpenPath,
  onCopyError,
  onOpenContextMenu,
}: PathTreeRowProps) {
  const [draft, setDraft] = useState(node.fullPath);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const skipBlurRef = useRef(false);
  const copiedTimerRef = useRef<number | null>(null);

  const isSaved = node.item !== null;
  const isParent = node.children.length > 0;

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (isEditing) {
      setDraft(node.fullPath);
      skipBlurRef.current = false;
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
  }, [isEditing, node.fullPath]);

  async function commitEdit() {
    if (skipBlurRef.current) {
      skipBlurRef.current = false;
      return;
    }
    const trimmed = draft.trim();
    if (!trimmed || trimmed === node.fullPath) {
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
      await navigator.clipboard.writeText(node.fullPath);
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
    "group flex items-stretch rounded-md pr-2 transition-colors",
    hasTopGap ? "mt-1.5" : "",
    isHighlighted
      ? "bg-amber-50 ring-2 ring-amber-400/70 dark:bg-amber-950/60"
      : isContextTarget
        ? "bg-zinc-200/70 dark:bg-zinc-800/90"
        : "hover:bg-zinc-100 dark:hover:bg-zinc-800/70",
  ]
    .filter(Boolean)
    .join(" ");

  const iconClasses = isSaved
    ? "mt-0.5 h-4 w-4 shrink-0 text-amber-500/90 dark:text-amber-400/85"
    : "mt-0.5 h-4 w-4 shrink-0 text-zinc-400 dark:text-zinc-500";

  const labelClasses = isSaved
    ? "break-all whitespace-normal font-mono text-sm leading-snug text-zinc-800 dark:text-zinc-100"
    : "break-all whitespace-normal font-mono text-sm leading-snug text-zinc-400 dark:text-zinc-500";

  return (
    <li
      className={rowClasses}
      onContextMenu={(e) => onOpenContextMenu(e, node)}
      data-index={node.itemIndex ?? undefined}
    >
      <div className="flex shrink-0 pl-2">
        {Array.from({ length: depth }, (_, level) => (
          <span
            key={level}
            aria-hidden="true"
            className="w-4 shrink-0 border-l border-zinc-200 dark:border-zinc-800"
          />
        ))}
      </div>

      <div className="flex min-w-0 flex-1 items-start gap-2 py-1.5">
        {isParent ? (
          <FolderOpen className={iconClasses} />
        ) : (
          <Folder className={iconClasses} />
        )}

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
                className="w-full rounded border border-blue-500 bg-white px-2 py-0.5 font-mono text-sm text-zinc-900 outline-none ring-2 ring-blue-500/20 dark:bg-zinc-950 dark:text-zinc-100"
              />
              {editError && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{editError}</p>
              )}
            </div>
          ) : (
            <div
              onDoubleClick={isSaved ? onStartEdit : undefined}
              title={
                isSaved
                  ? `${node.fullPath}\n双击编辑路径，右键更多操作`
                  : `${node.fullPath}\n右键打开或添加为已保存路径`
              }
              className={isSaved ? "cursor-text select-text" : "select-none"}
            >
              <p className={labelClasses}>{node.label}</p>
              {node.item && !node.item.exists && (
                <span className="mt-0.5 inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  路径不存在
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {!isEditing && (
        <div className="flex shrink-0 items-center gap-1 py-1">
          {node.item ? (
            node.item.commands.map((alias) => {
              const isExplorer = alias === "ee";
              if (isExplorer) {
                return (
                  <button
                    key={alias}
                    type="button"
                    onClick={() => onRunCommand(alias)}
                    title="在资源管理器中打开"
                    aria-label="在资源管理器中打开"
                    className="rounded-md p-1.5 text-zinc-400 transition hover:bg-zinc-200/70 hover:text-zinc-700 dark:text-zinc-500 dark:hover:bg-zinc-700/70 dark:hover:text-zinc-200"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                  </button>
                );
              }
              return (
                <button
                  key={alias}
                  type="button"
                  onClick={() => onRunCommand(alias)}
                  title={`执行 ${alias}`}
                  className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white shadow-xs transition hover:bg-blue-700 active:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                  <span>{alias}</span>
                </button>
              );
            })
          ) : (
            <button
              type="button"
              onClick={onOpenPath}
              title="在资源管理器中打开"
              aria-label="在资源管理器中打开"
              className="rounded-md p-1.5 text-zinc-400 transition hover:bg-zinc-200/70 hover:text-zinc-700 dark:text-zinc-500 dark:hover:bg-zinc-700/70 dark:hover:text-zinc-200"
            >
              <FolderOpen className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleCopyPath()}
            title={copied ? "已复制路径" : "复制路径"}
            aria-label="复制路径"
            className={
              copied
                ? "rounded-md p-1.5 text-emerald-600 transition dark:text-emerald-400"
                : "rounded-md p-1.5 text-zinc-400 transition hover:bg-zinc-200/70 hover:text-zinc-700 dark:text-zinc-500 dark:hover:bg-zinc-700/70 dark:hover:text-zinc-200"
            }
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        </div>
      )}
    </li>
  );
}
