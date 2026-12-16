"use client";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import {
  Bold,
  FolderOpen,
  Heading2,
  Heading3,
  ImagePlus,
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
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MediaPickerModal } from "@/components/admin/media/MediaPickerModal";
import {
  MAX_UPLOAD_BYTES,
  appendUploadContext,
  mediaError,
  mediaUrl,
} from "@/lib/admin-media";
import api from "@/lib/api";
import { ProgressLoading, Spinner } from "@/components/ui/loading";
import { useLocale } from "@/lib/i18n/use-locale";
import { stripHtmlToText, toEditorHtml } from "@/lib/html-text";
import { cn } from "@/lib/utils";
import type { MediaAsset, MediaUploadContext } from "@/types/admin-tags-media";

const IMAGE_ACCEPT = ["image/jpeg", "image/png", "image/webp", "image/gif"];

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
  uploadContext?: MediaUploadContext;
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
  uploadContext,
}: AdminRichTextEditorProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const { t, intlTag } = useLocale();
  const tb = t.announcementsAdmin.modal.toolbar;
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [imageBarOpen, setImageBarOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const uploadingRef = useRef(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const lastEmittedRef = useRef(value);
  const uploadHandlerRef = useRef<(file: File) => Promise<void>>(async () => {});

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
      Image.configure({
        inline: false,
        allowBase64: false,
      }),
      Placeholder.configure({
        placeholder: placeholder ?? "",
      }),
    ],
    content: toEditorHtml(value),
    editable: !disabled,
    immediatelyRender: false,
    editorProps: {
      handlePaste: (_view, event) => {
        if (disabled) return false;
        const files = Array.from(event.clipboardData?.files ?? []).filter((f) =>
          f.type.startsWith("image/"),
        );
        if (!files.length) return false;
        event.preventDefault();
        void uploadHandlerRef.current(files[0]);
        return true;
      },
      handleDrop: (_view, event, _slice, moved) => {
        if (disabled || moved) return false;
        const files = Array.from(event.dataTransfer?.files ?? []).filter((f) =>
          f.type.startsWith("image/"),
        );
        if (!files.length) return false;
        event.preventDefault();
        void uploadHandlerRef.current(files[0]);
        return true;
      },
    },
    onCreate: ({ editor: instance }) => {
      lastEmittedRef.current = instance.isEmpty ? "" : instance.getHTML();
    },
    onUpdate: ({ editor: instance }) => {
      const next = instance.isEmpty ? "" : instance.getHTML();
      if (
        next === lastEmittedRef.current ||
        next === toEditorHtml(lastEmittedRef.current)
      ) {
        return;
      }
      lastEmittedRef.current = next;
      onChange(next);
    },
  });

  const insertImageAsset = useCallback(
    (asset: MediaAsset) => {
      if (!editor) return;
      editor
        .chain()
        .focus()
        .setImage({
          src: mediaUrl(asset.url),
          alt: asset.originalName,
        })
        .run();
      setImageBarOpen(false);
    },
    [editor],
  );

  const uploadImageFile = useCallback(
    async (file: File) => {
      if (!editor || disabled || uploadingRef.current) return;
      if (!IMAGE_ACCEPT.includes(file.type.toLowerCase())) {
        toast.error(t.media.invalidUpload);
        return;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        toast.error(t.media.tooLarge);
        return;
      }
      uploadingRef.current = true;
      setUploadProgress(null);
      setUploadingImage(true);
      try {
        const form = new FormData();
        form.append("file", file);
        appendUploadContext(form, uploadContext);
        const { data } = await api.post<MediaAsset>(
          "/admin/media/upload",
          form,
          {
            headers: { "Content-Type": undefined },
            onUploadProgress: ({ loaded, total }) => {
              if (total && total > 0) setUploadProgress(Math.round(loaded * 100 / total));
            },
          },
        );
        insertImageAsset(data);
        toast.success(t.media.uploaded);
      } catch (err) {
        toast.error(mediaError(err, t));
      } finally {
        uploadingRef.current = false;
        setUploadingImage(false);
        setUploadProgress(null);
      }
    },
    [disabled, editor, insertImageAsset, t, uploadContext],
  );

  useEffect(() => {
    uploadHandlerRef.current = uploadImageFile;
  }, [uploadImageFile]);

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
      lastEmittedRef.current = editor.isEmpty ? "" : editor.getHTML();
    }
  }, [editor, value]);

  const currentCount =
    countMode === "html" ? value.length : stripHtmlToText(value).length;
  const overLimit = typeof maxLength === "number" && currentCount > maxLength;
  const formatNum = (n: number) => new Intl.NumberFormat(intlTag).format(n);

  const openLinkBar = () => {
    if (!editor) return;
    setImageBarOpen(false);
    const prev = editor.getAttributes("link").href as string | undefined;
    setLinkUrl(prev ?? "");
    setLinkOpen((open) => !open);
  };

  const toggleImageBar = () => {
    if (!editor) return;
    setLinkOpen(false);
    setImageBarOpen((open) => !open);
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
      "inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-40",
      active &&
        "bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary",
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

      {uploadingImage && (
        <ProgressLoading
          value={uploadProgress}
          label={t.common.loading.uploading}
          className="px-3 py-2"
        />
      )}
      <input
        ref={imageInputRef}
        type="file"
        accept={IMAGE_ACCEPT.join(",")}
        className="sr-only"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = "";
          if (picked) void uploadImageFile(picked);
        }}
      />

      <div
        className={cn(
          "admin-rich-editor overflow-hidden rounded-xl border border-input bg-card transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/25",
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
            className={toolbarBtnClass(
              Boolean(editor?.isActive("orderedList")),
            )}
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
          <button
            type="button"
            disabled={disabled || !editor || uploadingImage}
            aria-label={tb.image}
            title={tb.image}
            aria-pressed={imageBarOpen}
            onClick={toggleImageBar}
            className={toolbarBtnClass(imageBarOpen)}
          >
            {uploadingImage ? (
              <Spinner size="sm" />
            ) : (
              <ImagePlus aria-hidden="true" className="size-3.5" />
            )}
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

        {imageBarOpen ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/20 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={disabled || uploadingImage}
                onClick={() => imageInputRef.current?.click()}
                className="h-8 rounded-lg bg-card text-xs"
              >
                {uploadingImage ? (
                  <Spinner size="sm" />
                ) : (
                  <Upload aria-hidden="true" className="size-3.5" />
                )}
                {uploadingImage ? tb.imageUploading : tb.imageUpload}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={disabled || uploadingImage}
                onClick={() => setLibraryOpen(true)}
                className="h-8 rounded-lg bg-card text-xs"
              >
                <FolderOpen aria-hidden="true" className="size-3.5" />
                {tb.imageFromLibrary}
              </Button>
            </div>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              className="size-7"
              aria-label={t.common.admin.close}
              onClick={() => setImageBarOpen(false)}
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

      <MediaPickerModal
        open={libraryOpen}
        accept={["image/*"]}
        title={tb.imageFromLibrary}
        onClose={() => setLibraryOpen(false)}
        onSelect={insertImageAsset}
      />
    </div>
  );
}
