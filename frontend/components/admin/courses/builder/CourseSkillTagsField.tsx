"use client";
import { useId, useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { EnterpriseSelect } from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCourseOptions } from "@/hooks/useCourseBuilder";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type { Tag } from "@/types/admin-tags-media";
export function CourseSkillTagsField({
  tagIds,
  onChange,
}: {
  tagIds: string[];
  onChange: (tagIds: string[]) => void;
}) {
  const { t, locale } = useLocale();
  const b = t.courseBuilder;
  const id = useId();
  const tags = useCourseOptions<Tag>("/admin/tags");
  const [tagDraft, setTagDraft] = useState("");
  const [creatingTag, setCreatingTag] = useState(false);
  const selectedTags = tagIds
    .map((tagId) => tags.data.find((tag) => tag.id === tagId))
    .filter((tag): tag is Tag => Boolean(tag));
  const availableTags = tags.data.filter((tag) => !tagIds.includes(tag.id));

  const addTagByName = async () => {
    const trimmed = tagDraft.trim();
    if (!trimmed || creatingTag) return;
    const existing = tags.data.find(
      (tag) =>
        resolveMultiLang(tag.nameI18n, locale).toLocaleLowerCase() ===
        trimmed.toLocaleLowerCase(),
    );
    if (existing) {
      if (!tagIds.includes(existing.id)) {
        onChange([...tagIds, existing.id]);
      }
      setTagDraft("");
      return;
    }
    setCreatingTag(true);
    try {
      const response = await api.post<Tag>("/admin/tags", {
        nameI18n: { vi: trimmed },
      });
      onChange([...tagIds, response.data.id]);
      setTagDraft("");
      tags.reload();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      setCreatingTag(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <Label htmlFor={`${id}-new-tag`}>{b.skillTags}</Label>
      {selectedTags.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {selectedTags.map((tag) => {
            const label = resolveMultiLang(tag.nameI18n, locale);
            return (
              <Badge
                key={tag.id}
                variant="secondary"
                className="gap-1.5 rounded-full py-1 pr-1.5 pl-3 text-xs font-medium"
              >
                <span>{label}</span>
                <button
                  type="button"
                  aria-label={`${t.common.admin.delete}: ${label}`}
                  onClick={() =>
                    onChange(tagIds.filter((tid) => tid !== tag.id))
                  }
                  className="rounded-full p-0.5 text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2"
                >
                  <X aria-hidden="true" className="size-3" />
                </button>
              </Badge>
            );
          })}
        </div>
      ) : null}

      <div className="flex flex-col gap-2.5 sm:flex-row">
        <div className="w-full sm:w-60 sm:shrink-0">
          <EnterpriseSelect
            aria-label={b.selectExistingTag}
            placeholder={b.selectExistingTag}
            searchable
            value=""
            disabled={tags.loading || availableTags.length === 0}
            onValueChange={(tagId) => {
              if (tagId && !tagIds.includes(tagId)) {
                onChange([...tagIds, tagId]);
              }
            }}
            options={availableTags.map((tag) => ({
              value: tag.id,
              label: resolveMultiLang(tag.nameI18n, locale),
            }))}
          />
        </div>
        <Input
          id={`${id}-new-tag`}
          className="flex-1"
          disabled={creatingTag}
          placeholder={b.newTagPlaceholder}
          value={tagDraft}
          onChange={(e) => setTagDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void addTagByName();
            }
          }}
        />
      </div>
    </div>
  );
}
