"use client";
import Link from "next/link";
import { ChevronDown, Plus, Pencil, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLocale } from "@/lib/i18n/use-locale";
export function CreateCourseMenu() {
  const { t } = useLocale();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button>
          <Plus aria-hidden />
          {t.courses.page.createButton}
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="admin-console-theme">
        <DropdownMenuItem asChild>
          <Link href="/admin/courses/new">
            <Pencil aria-hidden />
            {t.courseBuilder.manual}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/admin/courses/ai-wizard">
            <Sparkles aria-hidden />
            {t.courseBuilder.aiWizard}
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
