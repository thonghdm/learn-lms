"use client";
import { useEffect, useId, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import {
  Bold,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLocale } from "@/lib/i18n/use-locale";
import { stripHtmlToText, toEditorHtml } from "@/lib/html-text";
import { cn } from "@/lib/utils";

function safeHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\/[^\s<>"]+$/i.test(trimmed)) return trimmed;
  return null;
}

export interface AdminRichTextEditorProps {
  id?: string;
  label: string;
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  hint?: string;
  error?: string;
  maxLength?: number;
  countMode?: "text" | "html";
  editorClassName?: string;
  className?: string;
}

export function AdminRichTextEditor({
  id: idProp,
  label,
  value,
  onChange,
  placeholder,
  required,
  disabled = false,
  hint,
  error,
  maxLength,
  countMode = "text",
  editorClassName,
  className,
}: AdminRichTextEditorProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const { t, intlTag } = useLocale();
  const tb = t.announcementsAdmin.modal.toolbar;
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const lastEmittedRef = useRef(value);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          HTMLAttributes: {
            rel: "noopener noreferrer",
            target: "_blank",
          },
        },
      }),
      Placeholder.configure({
        placeholder: placeholder ?? "",
      }),
    ],
    content: toEditorHtml(value),
    editable: !disabled,
    immediatelyRender: false,
    onUpdate: ({ editor: instance }) => {
      const next = instance.isEmpty ? "" : instance.getHTML();
      lastEmittedRef.current = next;
      onChange(next);
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!disabled);
  }, [editor, disabled]);

  useEffect(() => {
    if (!editor) return;
    if (value === lastEmittedRef.current) return;
    const normalized = toEditorHtml(value);
    const current = editor.isEmpty ? "" : editor.getHTML();
    if (normalized !== current) {
      editor.commands.setContent(normalized, { emitUpdate: false });
      lastEmittedRef.current = value;
    }
  }, [editor, value]);

  const currentCount =
    countMode === "html" ? value.length : stripHtmlToText(value).length;
  const overLimit = typeof maxLength === "number" && currentCount > maxLength;
  const formatNum = (n: number) => new Intl.NumberFormat(intlTag).format(n);

  const openLinkBar = () => {
    if (!editor) return;
    const prev = editor.getAttributes("link").href as string | undefined;
    setLinkUrl(prev ?? "");
    setLinkOpen((open) => !open);
  };

  const applyLink = () => {
    if (!editor) return;
    if (!linkUrl.trim()) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      setLinkOpen(false);
      return;
    }
    const href = safeHref(linkUrl);
    if (!href) {
      toast.error(t.common.admin.invalid);
      return;
    }
    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .setLink({ href })
      .run();
    setLinkUrl("");
    setLinkOpen(false);
  };

  const toolbarBtnClass = (active: boolean) =>
    cn(
      "inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40",
      active && "bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary",
    );

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label
          htmlFor={id}
          onClick={() => editor?.commands.focus()}
          className="cursor-pointer"
        >
          {label}
          {required ? (
            <span aria-hidden="true" className="ml-0.5 text-destructive">
              *
            </span>
          ) : null}
        </Label>
      </div>

      <div
        className={cn(
          "admin-rich-editor overflow-hidden rounded-xl border border-input bg-card shadow-xs transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/25",
          (error || overLimit) &&
            "border-destructive focus-within:border-destructive focus-within:ring-destructive/20",
          disabled && "opacity-60",
        )}
      >
        <div
          role="toolbar"
          aria-label={label}
          className="flex flex-wrap items-center gap-0.5 border-b bg-muted/40 px-2 py-1.5"
        >
          <button
            type="button"
            disabled={disabled || !editor}
            aria-label={tb.bold}
            title={tb.bold}
            aria-pressed={editor?.isActive("bold") ?? false}
            onClick={() => editor?.chain().focus().toggleBold().run()}
            className={toolbarBtnClass(Boolean(editor?.isActive("bold")))}
          >
            <Bold aria-hidden="true" className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled || !editor}
            aria-label={tb.italic}
            title={tb.italic}
            aria-pressed={editor?.isActive("italic") ?? false}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
            className={toolbarBtnClass(Boolean(editor?.isActive("italic")))}
          >
            <Italic aria-hidden="true" className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled || !editor}
            aria-label={tb.underline}
            title={tb.underline}
            aria-pressed={editor?.isActive("underline") ?? false}
            onClick={() => editor?.chain().focus().toggleUnderline().run()}
            className={toolbarBtnClass(Boolean(editor?.isActive("underline")))}
          >
            <UnderlineIcon aria-hidden="true" className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled || !editor}
            aria-label={tb.strike}
            title={tb.strike}
            aria-pressed={editor?.isActive("strike") ?? false}
            onClick={() => editor?.chain().focus().toggleStrike().run()}
            className={toolbarBtnClass(Boolean(editor?.isActive("strike")))}
          >
            <Strikethrough aria-hidden="true" className="size-3.5" />
          </button>

          <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />

          <button
            type="button"
            disabled={disabled || !editor}
            aria-label={tb.heading}
            title={tb.heading}
            aria-pressed={editor?.isActive("heading", { level: 2 }) ?? false}
            onClick={() =>
              editor?.chain().focus().toggleHeading({ level: 2 }).run()
            }
            className={toolbarBtnClass(
              Boolean(editor?.isActive("heading", { level: 2 })),
            )}
          >
            <Heading2 aria-hidden="true" className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled || !editor}
            aria-label={tb.heading3}
            title={tb.heading3}
            aria-pressed={editor?.isActive("heading", { level: 3 }) ?? false}
            onClick={() =>
              editor?.chain().focus().toggleHeading({ level: 3 }).run()
            }
            className={toolbarBtnClass(
              Boolean(editor?.isActive("heading", { level: 3 })),
            )}
          >
            <Heading3 aria-hidden="true" className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled || !editor}
            aria-label={tb.bulletList}
            title={tb.bulletList}
            aria-pressed={editor?.isActive("bulletList") ?? false}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
            className={toolbarBtnClass(Boolean(editor?.isActive("bulletList")))}
          >
            <List aria-hidden="true" className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled || !editor}
            aria-label={tb.numberedList}
            title={tb.numberedList}
            aria-pressed={editor?.isActive("orderedList") ?? false}
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            className={toolbarBtnClass(Boolean(editor?.isActive("orderedList")))}
          >
            <ListOrdered aria-hidden="true" className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled || !editor}
            aria-label={tb.quote}
            title={tb.quote}
            aria-pressed={editor?.isActive("blockquote") ?? false}
            onClick={() => editor?.chain().focus().toggleBlockquote().run()}
            className={toolbarBtnClass(Boolean(editor?.isActive("blockquote")))}
          >
            <Quote aria-hidden="true" className="size-3.5" />
          </button>

          <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />

          <button
            type="button"
            disabled={disabled || !editor}
            aria-label={tb.link}
            title={tb.link}
            aria-pressed={linkOpen || Boolean(editor?.isActive("link"))}
            onClick={openLinkBar}
            className={toolbarBtnClass(
              linkOpen || Boolean(editor?.isActive("link")),
            )}
          >
            <Link2 aria-hidden="true" className="size-3.5" />
          </button>

          <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />

          <button
            type="button"
            disabled={disabled || !editor?.can().undo()}
            aria-label={tb.undo}
            title={tb.undo}
            onClick={() => editor?.chain().focus().undo().run()}
            className={toolbarBtnClass(false)}
          >
            <Undo2 aria-hidden="true" className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled || !editor?.can().redo()}
            aria-label={tb.redo}
            title={tb.redo}
            onClick={() => editor?.chain().focus().redo().run()}
            className={toolbarBtnClass(false)}
          >
            <Redo2 aria-hidden="true" className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled || !editor}
            aria-label={tb.clearFormat}
            title={tb.clearFormat}
            onClick={() =>
              editor?.chain().focus().unsetAllMarks().clearNodes().run()
            }
            className={toolbarBtnClass(false)}
          >
            <RemoveFormatting aria-hidden="true" className="size-3.5" />
          </button>
        </div>

        {linkOpen ? (
          <div className="flex flex-wrap items-center gap-2 border-b bg-muted/20 px-3 py-2">
            <Input
              type="url"
              className="h-8 min-w-44 flex-1 text-xs"
              aria-label={t.announcementsAdmin.modal.linkPrompt}
              placeholder={t.announcementsAdmin.modal.linkPrompt}
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  applyLink();
                } else if (e.key === "Escape") {
                  setLinkOpen(false);
                }
              }}
            />
            <Button type="button" size="sm" className="h-8" onClick={applyLink}>
              {t.common.admin.confirm}
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              className="size-8"
              aria-label={t.common.admin.close}
              onClick={() => setLinkOpen(false)}
            >
              <X aria-hidden="true" className="size-3.5" />
            </Button>
          </div>
        ) : null}

        <div
          id={id}
          onClick={(e) => {
            if (e.target === e.currentTarget) editor?.commands.focus();
          }}
          className={cn(
            "min-h-36 max-h-64 cursor-text overflow-y-auto px-3.5 py-3",
            editorClassName,
          )}
        >
          <EditorContent editor={editor} />
        </div>
        {typeof maxLength === "number" ? (
          <div className="flex justify-end border-t bg-muted/20 px-3 py-1.5">
            <span
              className={cn(
                "text-[11px] tabular-nums",
                overLimit
                  ? "font-medium text-destructive"
                  : "text-muted-foreground",
              )}
            >
              {t.announcementsAdmin.modal.charCounter(
                formatNum(currentCount),
                formatNum(maxLength),
              )}
            </span>
          </div>
        ) : null}
      </div>

      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
