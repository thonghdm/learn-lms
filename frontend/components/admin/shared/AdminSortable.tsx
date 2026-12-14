"use client";
import { useState, type DragEvent, type ReactNode } from "react";
import { GripVertical } from "lucide-react";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";

export function DragHandleBadge({
  index,
  showIndex = true,
  disabled = false,
  label,
  onMoveDelta,
  className,
}: {
  index: number;
  showIndex?: boolean;
  disabled?: boolean;
  label?: string;
  onMoveDelta?: (delta: -1 | 1) => void;
  className?: string;
}) {
  const { t } = useLocale();
  const ariaLabel = label ?? `${t.common.admin.up} / ${t.common.admin.down}`;

  return (
    <div className={cn("flex shrink-0 items-center gap-2", className)}>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        onKeyDown={(e) => {
          if (!onMoveDelta || disabled) return;
          if (e.key === "ArrowUp") {
            e.preventDefault();
            onMoveDelta(-1);
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            onMoveDelta(1);
          }
        }}
        className="inline-flex size-6 cursor-grab items-center justify-center rounded-md text-muted-foreground/65 transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 active:cursor-grabbing disabled:cursor-default disabled:opacity-40"
      >
        <GripVertical aria-hidden="true" className="size-4" />
      </button>
      {showIndex ? (
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/12 text-xs font-semibold text-primary tabular-nums">
          {index + 1}
        </span>
      ) : null}
    </div>
  );
}

export function useDragReorder({
  onReorder,
  disabled = false,
}: {
  onReorder: (fromIndex: number, toIndex: number) => void | Promise<void>;
  disabled?: boolean;
}) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);

  const reset = () => {
    setDragIndex(null);
    setDropIndex(null);
  };

  const getDragProps = (
    index: number,
    options?: {
      itemDisabled?: boolean;
      canDropFrom?: (fromIndex: number) => boolean;
      dataId?: string;
    },
  ) => {
    const itemDisabled = disabled || Boolean(options?.itemDisabled);
    const isDragging = dragIndex === index;
    const isValidDrop =
      dragIndex !== null &&
      dragIndex !== index &&
      !itemDisabled &&
      (options?.canDropFrom ? options.canDropFrom(dragIndex) : true);
    const isDropTarget = dropIndex === index && isValidDrop;

    return {
      isDragging,
      isDropTarget,
      dragProps: {
        draggable: !itemDisabled,
        onDragStart: (e: DragEvent) => {
          if (itemDisabled) return;
          setDragIndex(index);
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", options?.dataId ?? String(index));
        },
        onDragOver: (e: DragEvent) => {
          if (!isValidDrop) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          if (dropIndex !== index) setDropIndex(index);
        },
        onDrop: (e: DragEvent) => {
          if (!isValidDrop || dragIndex === null) return;
          e.preventDefault();
          const from = dragIndex;
          reset();
          void onReorder(from, index);
        },
        onDragEnd: reset,
      },
    };
  };

  return { dragIndex, dropIndex, getDragProps };
}

export function AdminSortableList<T>({
  items,
  getKey,
  onReorder,
  disabled = false,
  showIndex = true,
  getLabel,
  className,
  itemClassName,
  renderItem,
}: {
  items: T[];
  getKey: (item: T) => string;
  onReorder: (fromIndex: number, toIndex: number) => void | Promise<void>;
  disabled?: boolean;
  showIndex?: boolean;
  getLabel?: (item: T) => string;
  className?: string;
  itemClassName?: string;
  renderItem: (
    item: T,
    index: number,
    helpers: { handle: ReactNode; isDragging: boolean; isDropTarget: boolean },
  ) => ReactNode;
}) {
  const canReorder = !disabled && items.length > 1;
  const { getDragProps } = useDragReorder({
    onReorder,
    disabled: !canReorder,
  });

  return (
    <ol className={cn("space-y-2.5", className)}>
      {items.map((item, index) => {
        const key = getKey(item);
        const { dragProps, isDragging, isDropTarget } = getDragProps(index, {
          dataId: key,
        });
        const handle = (
          <DragHandleBadge
            index={index}
            showIndex={showIndex}
            disabled={!canReorder}
            label={getLabel?.(item)}
            onMoveDelta={(delta) => {
              const target = index + delta;
              if (target >= 0 && target < items.length) {
                void onReorder(index, target);
              }
            }}
          />
        );

        return (
          <li
            key={key}
            {...dragProps}
            className={cn(
              "transition-opacity",
              isDragging && "opacity-45",
              isDropTarget &&
                "bg-primary/5 shadow-[inset_0_2px_0_0_var(--primary)]",
              itemClassName,
            )}
          >
            {renderItem(item, index, { handle, isDragging, isDropTarget })}
          </li>
        );
      })}
    </ol>
  );
}
