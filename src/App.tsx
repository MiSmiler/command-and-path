import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Copy,
  FolderOpen,
  FolderPlus,
  Pencil,
  Plus,
  Settings,
  Trash2,
} from "lucide-react";
import {
  addItem,
  getState,
  openPath,
  parseApiError,
  removeItem,
  runCommand,
  updateItem,
  updateUiSettings,
} from "./api";
import { ContextMenu, type ContextMenuItem } from "./components/ContextMenu";
import { PathTreeRow } from "./components/PathTreeRow";
import { SettingsView } from "./components/SettingsView";
import { buildPathTree, flattenPathTree, type PathTreeNode } from "./pathTree";
import type { ApiError, AppViewState, ThemeMode } from "./types";
import { useTheme } from "./useTheme";
import { DEFAULT_ZOOM, useWebviewZoom } from "./useWebviewZoom";

interface ContextMenuState {
  x: number;
  y: number;
  node: PathTreeNode;
}

function formatErrorMessage(err: ApiError): string {
  switch (err.code) {
    case "empty_path":
      return "路径不能为空";
    case "duplicate_path":
      return "该路径已存在，请勿重复添加";
    case "path_not_found":
      return "目标路径不存在，无法打开";
    case "not_a_directory":
      return "目标路径不是文件夹";
    case "unknown_command":
      return `未找到命令配置：${err.message}`;
    default:
      return err.message;
  }
}

export default function App() {
  const [view, setView] = useState<AppViewState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isAdding, setIsAdding] = useState(false);
  const [newPath, setNewPath] = useState("");
  const [addError, setAddError] = useState<string | null>(null);

  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const ui = view?.ui ?? { theme: "system" as ThemeMode, zoom: DEFAULT_ZOOM };
  useTheme(ui.theme);
  const zoomBadge = useWebviewZoom(ui.zoom, (nextZoom) => {
    void handleUpdateUi({ zoom: nextZoom });
  });

  const addInputRef = useRef<HTMLInputElement>(null);
  const skipAddBlurRef = useRef(false);
  const highlightTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    void getState()
      .then(setView)
      .catch((err) => setLoadError(parseApiError(err).message));

    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (isAdding) {
      skipAddBlurRef.current = false;
      requestAnimationFrame(() => {
        addInputRef.current?.focus();
        addInputRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    }
  }, [isAdding]);

  const items = view?.items ?? [];
  const flatRows = useMemo(() => flattenPathTree(buildPathTree(items)), [items]);
  const selectedNode = useMemo(
    () => flatRows.find((row) => row.node.key === selectedKey)?.node ?? null,
    [flatRows, selectedKey]
  );

  useEffect(() => {
    function isEditableTarget(target: EventTarget | null): boolean {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || target.isContentEditable;
    }

    function handleKeyDown(e: KeyboardEvent) {
      const isSettingsShortcut =
        (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key === ",";
      if (isSettingsShortcut) {
        e.preventDefault();
        setContextMenu(null);
        setShowSettings((prev) => !prev);
        return;
      }

      if (isEditableTarget(e.target)) return;

      if (e.key === "Escape") {
        if (showSettings) {
          setShowSettings(false);
          return;
        }
        if (!contextMenu && selectedKey !== null) {
          setSelectedKey(null);
        }
        return;
      }

      if (showSettings) return;

      const isCopyShortcut =
        (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "c";
      if (isCopyShortcut && selectedNode) {
        e.preventDefault();
        void handleCopyPath(selectedNode.fullPath);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [contextMenu, selectedKey, selectedNode, showSettings]);

  function showToast(message: string) {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  }

  function flashHighlight(index: number) {
    setHighlightedIndex(index);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => setHighlightedIndex(null), 2200);
  }

  function handleStartAdd() {
    setContextMenu(null);
    setEditingIndex(null);
    setEditError(null);
    setAddError(null);
    setNewPath("");
    setIsAdding(true);
  }

  function cancelAdd() {
    setIsAdding(false);
    setNewPath("");
    setAddError(null);
  }

  async function commitAdd() {
    if (skipAddBlurRef.current) {
      skipAddBlurRef.current = false;
      return;
    }
    if (!newPath.trim()) {
      cancelAdd();
      return;
    }

    try {
      const next = await addItem(newPath);
      setView(next);
      cancelAdd();
    } catch (err) {
      const apiErr = parseApiError(err);
      setAddError(formatErrorMessage(apiErr));
      if (apiErr.code === "duplicate_path" && apiErr.existingIndex !== undefined) {
        flashHighlight(apiErr.existingIndex);
      }
      requestAnimationFrame(() => addInputRef.current?.focus());
    }
  }

  function handleAddKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      void commitAdd();
    } else if (e.key === "Escape") {
      e.preventDefault();
      skipAddBlurRef.current = true;
      cancelAdd();
    }
  }

  async function handleSaveEdit(index: number, rawPath: string) {
    try {
      const next = await updateItem(index, rawPath);
      setView(next);
      setEditingIndex(null);
      setEditError(null);
    } catch (err) {
      const apiErr = parseApiError(err);
      setEditError(formatErrorMessage(apiErr));
      if (apiErr.code === "duplicate_path" && apiErr.existingIndex !== undefined) {
        flashHighlight(apiErr.existingIndex);
      }
    }
  }

  async function handleDelete(index: number) {
    try {
      const next = await removeItem(index);
      setView(next);
      if (editingIndex === index) {
        setEditingIndex(null);
        setEditError(null);
      }
    } catch (err) {
      showToast(formatErrorMessage(parseApiError(err)));
    }
  }

  async function handleRunCommand(index: number, alias: string) {
    try {
      await runCommand(index, alias);
    } catch (err) {
      showToast(formatErrorMessage(parseApiError(err)));
    }
  }

  async function handleOpenVirtualPath(path: string) {
    try {
      await openPath(path);
    } catch (err) {
      showToast(formatErrorMessage(parseApiError(err)));
    }
  }

  async function handleAddVirtualPath(path: string) {
    try {
      const next = await addItem(path);
      setView(next);
      showToast("已添加到常用路径");
    } catch (err) {
      const apiErr = parseApiError(err);
      showToast(formatErrorMessage(apiErr));
      if (apiErr.code === "duplicate_path" && apiErr.existingIndex !== undefined) {
        flashHighlight(apiErr.existingIndex);
      }
    }
  }

  async function handleUpdateUi(patch: { theme?: ThemeMode; zoom?: number }) {
    setView((prev) =>
      prev
        ? {
            ...prev,
            ui: {
              theme: patch.theme ?? prev.ui.theme,
              zoom: patch.zoom ?? prev.ui.zoom,
            },
          }
        : prev
    );

    try {
      const next = await updateUiSettings(patch);
      setView(next);
    } catch (err) {
      showToast(formatErrorMessage(parseApiError(err)));
    }
  }

  async function handleCopyPath(path: string) {
    try {
      await navigator.clipboard.writeText(path);
      showToast("已复制路径");
    } catch {
      showToast("复制路径失败");
    }
  }

  function handleOpenContextMenu(e: React.MouseEvent, node: PathTreeNode) {
    e.preventDefault();
    setSelectedKey(node.key);
    setContextMenu({ x: e.clientX, y: e.clientY, node });
  }

  function buildContextMenuItems(node: PathTreeNode): ContextMenuItem[] {
    if (node.item !== null && node.itemIndex !== null) {
      const targetIndex = node.itemIndex;
      return [
        {
          label: "编辑路径",
          icon: <Pencil className="h-3.5 w-3.5" />,
          onSelect: () => {
            cancelAdd();
            setEditError(null);
            setEditingIndex(targetIndex);
          },
        },
        {
          label: "复制路径",
          icon: <Copy className="h-3.5 w-3.5" />,
          shortcut: "Ctrl+C",
          onSelect: () => void handleCopyPath(node.fullPath),
        },
        {
          label: "删除",
          icon: <Trash2 className="h-3.5 w-3.5" />,
          danger: true,
          onSelect: () => void handleDelete(targetIndex),
        },
      ];
    }

    return [
      {
        label: "打开目录",
        icon: <FolderOpen className="h-3.5 w-3.5" />,
        onSelect: () => void handleOpenVirtualPath(node.fullPath),
      },
      {
        label: "添加为已保存路径",
        icon: <FolderPlus className="h-3.5 w-3.5" />,
        onSelect: () => void handleAddVirtualPath(node.fullPath),
      },
      {
        label: "复制路径",
        icon: <Copy className="h-3.5 w-3.5" />,
        shortcut: "Ctrl+C",
        onSelect: () => void handleCopyPath(node.fullPath),
      },
    ];
  }

  if (loadError) {
    return (
      <div className="flex h-screen items-center justify-center bg-zinc-50 p-6 text-sm text-red-600 dark:bg-zinc-950 dark:text-red-400">
        配置加载失败：{loadError}
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      {showSettings ? (
        <header className="flex shrink-0 items-center gap-2 border-b border-zinc-200 bg-white px-4 py-2 dark:border-zinc-800 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => setShowSettings(false)}
            title="返回 (Esc)"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>返回</span>
          </button>
          <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">设置</span>
        </header>
      ) : (
        <header className="flex shrink-0 items-center justify-end gap-1.5 border-b border-zinc-200 bg-white px-4 py-2 dark:border-zinc-800 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => {
              setContextMenu(null);
              cancelAdd();
              setEditingIndex(null);
              setEditError(null);
              setShowSettings(true);
            }}
            title="设置 (Ctrl+,)"
            aria-label="设置"
            className="rounded-md p-1.5 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleStartAdd}
            className="inline-flex items-center gap-1 rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-zinc-700 active:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>添加路径</span>
          </button>
        </header>
      )}

      <main
        className="flex-1 overflow-y-auto px-2 py-2"
        onClick={() => {
          if (!showSettings) setSelectedKey(null);
        }}
      >
        {showSettings ? (
          <SettingsView
            theme={ui.theme}
            zoom={ui.zoom}
            onThemeChange={(theme) => void handleUpdateUi({ theme })}
            onZoomChange={(zoom) => void handleUpdateUi({ zoom })}
          />
        ) : items.length === 0 && !isAdding ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-zinc-500 dark:text-zinc-400">
            <FolderPlus className="h-9 w-9 opacity-50" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                还没有添加常用路径
              </p>
              <p className="text-xs">点击右上角「添加路径」，粘贴文件夹地址即可快速访问</p>
            </div>
          </div>
        ) : (
          <ul className="select-none">
            {flatRows.map(({ node, depth }, rowIndex) => {
              const isEditing = node.itemIndex !== null && editingIndex === node.itemIndex;
              const isHighlighted = node.itemIndex !== null && highlightedIndex === node.itemIndex;
              const isSelected = selectedKey === node.key;
              const isContextTarget = contextMenu?.node.key === node.key;
              const needsRootGap = depth === 0 && rowIndex > 0;

              return (
                <PathTreeRow
                  key={node.key}
                  node={node}
                  depth={depth}
                  hasTopGap={needsRootGap}
                  isSelected={isSelected}
                  isEditing={isEditing}
                  isHighlighted={isHighlighted}
                  isContextTarget={isContextTarget}
                  editError={isEditing ? editError : null}
                  onSelect={() => setSelectedKey(node.key)}
                  onStartEdit={() => {
                    if (node.itemIndex === null) return;
                    cancelAdd();
                    setEditError(null);
                    setEditingIndex(node.itemIndex);
                  }}
                  onSaveEdit={(rawPath) =>
                    node.itemIndex !== null
                      ? handleSaveEdit(node.itemIndex, rawPath)
                      : Promise.resolve()
                  }
                  onCancelEdit={() => {
                    setEditingIndex(null);
                    setEditError(null);
                  }}
                  onRunCommand={(alias) => {
                    if (node.itemIndex !== null) {
                      void handleRunCommand(node.itemIndex, alias);
                    }
                  }}
                  onOpenPath={() => void handleOpenVirtualPath(node.fullPath)}
                  onOpenContextMenu={handleOpenContextMenu}
                />
              );
            })}

            {isAdding && (
              <li
                onClick={(e) => e.stopPropagation()}
                className="mt-2 rounded-lg border border-blue-400 bg-white px-3 py-2.5 shadow-xs dark:border-blue-500 dark:bg-zinc-900"
              >
                <input
                  ref={addInputRef}
                  type="text"
                  value={newPath}
                  onChange={(e) => {
                    setNewPath(e.target.value);
                    if (addError) setAddError(null);
                  }}
                  onKeyDown={handleAddKeyDown}
                  onBlur={() => void commitAdd()}
                  placeholder="粘贴文件夹路径后按 Enter 保存，Esc 取消"
                  className="w-full rounded border border-blue-500 bg-white px-2 py-1 font-mono text-sm text-zinc-900 outline-none ring-2 ring-blue-500/20 dark:bg-zinc-950 dark:text-zinc-100"
                />
                {addError && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">{addError}</p>
                )}
              </li>
            )}
          </ul>
        )}
      </main>

      <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-zinc-200 bg-white px-4 py-1.5 text-[11px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
        <span className="truncate font-mono" title={view?.configPath}>
          {view?.configPath ?? ""}
        </span>
        <span className="shrink-0">{items.length} 项</span>
      </footer>

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={buildContextMenuItems(contextMenu.node)}
          onClose={() => setContextMenu(null)}
        />
      )}

      {zoomBadge && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed right-3 bottom-9 z-40 rounded-md bg-zinc-900/85 px-2.5 py-1 font-mono text-xs font-medium text-white shadow-md backdrop-blur-xs dark:bg-zinc-100/90 dark:text-zinc-900"
        >
          {zoomBadge}
        </div>
      )}

      {toast && (
        <div
          role="alert"
          className="fixed bottom-10 left-1/2 z-50 -translate-x-1/2 rounded-md bg-zinc-900 px-3.5 py-2 text-xs text-white shadow-lg dark:bg-zinc-100 dark:text-zinc-900"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
