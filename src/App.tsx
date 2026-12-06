import { useEffect, useRef, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { FolderPlus, Plus } from "lucide-react";
import {
  addItem,
  getState,
  parseApiError,
  removeItem,
  reorderItem,
  runCommand,
  updateItem,
} from "./api";
import { PathItemRow } from "./components/PathItemRow";
import type { ApiError, AppViewState } from "./types";
import { useWebviewZoom } from "./useWebviewZoom";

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
  const [toast, setToast] = useState<string | null>(null);
  const zoomBadge = useWebviewZoom();

  const addInputRef = useRef<HTMLInputElement>(null);
  const skipAddBlurRef = useRef(false);
  const highlightTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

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

  async function handleDragEnd(event: DragEndEvent) {
    if (!view) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = view.items.findIndex((item) => item.path === active.id);
    const newIndex = view.items.findIndex((item) => item.path === over.id);
    if (oldIndex < 0 || newIndex < 0) return;

    const previous = view;
    setView({
      ...view,
      items: arrayMove(view.items, oldIndex, newIndex),
    });

    try {
      const next = await reorderItem(oldIndex, newIndex);
      setView(next);
    } catch (err) {
      setView(previous);
      showToast(formatErrorMessage(parseApiError(err)));
    }
  }

  if (loadError) {
    return (
      <div className="flex h-screen items-center justify-center bg-zinc-50 p-6 text-sm text-red-600 dark:bg-zinc-950 dark:text-red-400">
        配置加载失败：{loadError}
      </div>
    );
  }

  const items = view?.items ?? [];

  return (
    <div className="flex h-screen flex-col bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="flex shrink-0 items-center justify-between border-b border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
        <h1 className="text-sm font-semibold tracking-tight">Command and Path</h1>
        <button
          type="button"
          onClick={handleStartAdd}
          className="inline-flex items-center gap-1 rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-zinc-700 active:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>添加路径</span>
        </button>
      </header>

      <main className="flex-1 overflow-y-auto px-3 py-3">
        {items.length === 0 && !isAdding ? (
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
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={(event) => void handleDragEnd(event)}
          >
            <SortableContext
              items={items.map((item) => item.path)}
              strategy={verticalListSortingStrategy}
            >
              <ul className="space-y-2">
                {items.map((item, index) => (
                  <PathItemRow
                    key={item.path}
                    item={item}
                    index={index}
                    isEditing={editingIndex === index}
                    isHighlighted={highlightedIndex === index}
                    editError={editingIndex === index ? editError : null}
                    onStartEdit={() => {
                      cancelAdd();
                      setEditError(null);
                      setEditingIndex(index);
                    }}
                    onSaveEdit={(rawPath) => handleSaveEdit(index, rawPath)}
                    onCancelEdit={() => {
                      setEditingIndex(null);
                      setEditError(null);
                    }}
                    onDelete={() => void handleDelete(index)}
                    onRunCommand={(alias) => void handleRunCommand(index, alias)}
                    onCopyError={showToast}
                  />
                ))}

                {isAdding && (
                  <li className="rounded-lg border border-blue-400 bg-white px-3 py-2.5 shadow-xs dark:border-blue-500 dark:bg-zinc-900">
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
            </SortableContext>
          </DndContext>
        )}
      </main>

      <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-zinc-200 bg-white px-4 py-1.5 text-[11px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
        <span className="truncate font-mono" title={view?.configPath}>
          {view?.configPath ?? ""}
        </span>
        <span className="shrink-0">{items.length} 项</span>
      </footer>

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
