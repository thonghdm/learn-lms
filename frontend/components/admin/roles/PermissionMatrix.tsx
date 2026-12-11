"use client";
import { Fragment } from "react";
import {
  Award,
  BarChart3,
  BookOpen,
  Info,
  Settings,
  Sparkles,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  groupPermissionModules,
  permissionSelection,
  PERMISSION_PRESETS,
  presetPermissions,
  type PermissionGroup,
  type PermissionPreset,
} from "@/lib/admin-role-permissions";

const GROUP_STYLES: Record<
  PermissionGroup,
  { row: string; badge: string; icon: typeof Users }
> = {
  organization: {
    row: "border-s-2 border-s-indigo-500 bg-indigo-500/8 text-indigo-700 hover:bg-indigo-500/8 dark:text-indigo-300",
    badge:
      "border-indigo-500/25 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
    icon: Users,
  },
  training: {
    row: "border-s-2 border-s-sky-500 bg-sky-500/8 text-sky-700 hover:bg-sky-500/8 dark:text-sky-300",
    badge: "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300",
    icon: BookOpen,
  },
  assessment: {
    row: "border-s-2 border-s-amber-500 bg-amber-500/8 text-amber-700 hover:bg-amber-500/8 dark:text-amber-300",
    badge:
      "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    icon: Award,
  },
  reporting: {
    row: "border-s-2 border-s-emerald-500 bg-emerald-500/8 text-emerald-700 hover:bg-emerald-500/8 dark:text-emerald-300",
    badge:
      "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    icon: BarChart3,
  },
  system: {
    row: "border-s-2 border-s-rose-500 bg-rose-500/8 text-rose-700 hover:bg-rose-500/8 dark:text-rose-300",
    badge: "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    icon: Settings,
  },
};

const PRESET_STYLES: Record<PermissionPreset, string> = {
  learner:
    "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
  deputy:
    "border-sky-500/30 bg-sky-500/10 text-sky-700 hover:bg-sky-500/15 dark:text-sky-300",
  storeManager:
    "border-amber-500/30 bg-amber-500/10 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300",
  regionalManager:
    "border-indigo-500/30 bg-indigo-500/10 text-indigo-700 hover:bg-indigo-500/15 dark:text-indigo-300",
};

const ACTION_DOTS: Record<RbacAction, string> = {
  view: "bg-sky-500",
  create: "bg-emerald-500",
  update: "bg-amber-500",
  review: "bg-violet-500",
  publish: "bg-indigo-500",
  delete: "bg-rose-500",
};
import { cn } from "@/lib/utils";
import {
  RBAC_ACTIONS,
  type ModuleMatrix,
  type PermissionMatrix as Matrix,
  type RbacAction,
  type RbacModule,
} from "@/types/admin-org-rbac";

export function PermissionMatrix({
  modules,
  value,
  onChange,
  locked,
  disabled = false,
  fullAccess = false,
}: {
  modules: ModuleMatrix;
  value: Matrix;
  onChange: (value: Matrix) => void;
  locked: boolean;
  disabled?: boolean;
  fullAccess?: boolean;
}) {
  const { t } = useLocale();
  const d = t.roles;
  const readOnly = locked || disabled;
  const keys = Object.keys(modules) as RbacModule[];
  const selected = (module: RbacModule, action: RbacAction) =>
    fullAccess || value[module]?.[action] === true;
  const toggleColumn = (action: RbacAction, checked: boolean) => {
    if (readOnly) return;
    const next = { ...value };
    keys
      .filter((module) => modules[module].includes(action))
      .forEach((module) => {
        next[module] = { ...next[module], [action]: checked };
      });
    onChange(next);
  };
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-xl border border-info/25 bg-info-soft p-3.5 text-sm text-foreground">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-info" />
        <p className="leading-relaxed">{d.scopeNotice}</p>
      </div>
      {!locked ? (
        <div className="space-y-2.5 rounded-xl border border-primary/15 bg-gradient-to-r from-primary/[0.04] via-card to-indigo-500/[0.04] p-4">
          <div className="flex items-center gap-2">
            <Sparkles aria-hidden className="size-4 text-primary" />
            <h3 className="text-sm font-semibold">{d.presetsTitle}</h3>
          </div>
          <p className="text-xs text-muted-foreground">{d.presetHint}</p>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(PERMISSION_PRESETS) as PermissionPreset[]).map(
              (preset) => (
                <Button
                  key={preset}
                  type="button"
                  disabled={disabled}
                  variant="outline"
                  size="sm"
                  className={cn(
                    "rounded-full font-medium shadow-none",
                    PRESET_STYLES[preset],
                  )}
                  onClick={() => onChange(presetPermissions(preset, modules))}
                >
                  {d.presets[preset]}
                </Button>
              ),
            )}
            <Button
              type="button"
              disabled={disabled}
              variant="ghost"
              size="sm"
              className="rounded-full text-muted-foreground hover:text-destructive"
              onClick={() => onChange({})}
            >
              {d.clearAll}
            </Button>
          </div>
        </div>
      ) : null}
      <div className="overflow-hidden rounded-xl border bg-card">
        <Table aria-label={d.matrix} className="min-w-[720px]">
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead className="w-2/5 min-w-64">{d.module}</TableHead>
              {RBAC_ACTIONS.map((action) => {
                const supported = keys.filter((module) =>
                  modules[module].includes(action),
                );
                return (
                  <TableHead key={action} className="text-center">
                    <label className="flex items-center justify-center gap-2">
                      <Checkbox
                        disabled={readOnly || !supported.length}
                        aria-label={`${d.selectAll}: ${d[action]}`}
                        checked={permissionSelection(
                          supported.map((module) => selected(module, action)),
                        )}
                        onCheckedChange={(checked) =>
                          toggleColumn(action, checked === true)
                        }
                      />
                      <span
                        aria-hidden
                        className={cn(
                          "size-2 rounded-full",
                          ACTION_DOTS[action],
                        )}
                      />
                      {d[action]}
                    </label>
                  </TableHead>
                );
              })}
              <TableHead className="text-center">{d.selectAll}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {groupPermissionModules(modules)
              .filter((group) => group.modules.length)
              .map((group) => {
                const style = GROUP_STYLES[group.key];
                const GroupIcon = style.icon;
                const groupTotal = group.modules.reduce(
                  (sum, m) => sum + modules[m].length,
                  0,
                );
                const groupEnabled = group.modules.reduce(
                  (sum, m) =>
                    sum +
                    modules[m].filter((action) => selected(m, action)).length,
                  0,
                );
                return (
                  <Fragment key={group.key}>
                    <TableRow className={style.row}>
                      <TableCell
                        colSpan={RBAC_ACTIONS.length + 2}
                        className="py-2.5 text-xs font-semibold uppercase tracking-wide"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2">
                            <GroupIcon aria-hidden className="size-3.5" />
                            {d.groups[group.key]}
                          </span>
                          <Badge
                            variant="outline"
                            className={cn(
                              "h-5 px-2 text-[11px] font-medium normal-case tabular-nums",
                              style.badge,
                            )}
                          >
                            {groupEnabled}/{groupTotal}
                          </Badge>
                        </div>
                      </TableCell>
                    </TableRow>
                    {group.modules.map((module) => {
                      const label = d.modules[module] ?? module;
                      const actions = modules[module];
                      const someSelected = actions.some((action) =>
                        selected(module, action),
                      );
                      const allSelected =
                        actions.length > 0 &&
                        actions.every((action) => selected(module, action));
                      return (
                        <TableRow
                          key={module}
                          className={cn(someSelected && "bg-primary/[0.025]")}
                        >
                          <TableCell className="whitespace-normal py-3">
                            <p className="font-medium">{label}</p>
                            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                              {d.moduleDescriptions[module] ??
                                d.unknownModuleDescription}
                            </p>
                          </TableCell>
                          {RBAC_ACTIONS.map((action) => (
                            <TableCell key={action} className="text-center">
                              {actions.includes(action) ? (
                                <Checkbox
                                  disabled={readOnly}
                                  checked={selected(module, action)}
                                  aria-label={`${label}: ${d[action]}`}
                                  onCheckedChange={(checked) => {
                                    if (!readOnly)
                                      onChange({
                                        ...value,
                                        [module]: {
                                          ...value[module],
                                          [action]: checked === true,
                                        },
                                      });
                                  }}
                                />
                              ) : (
                                <span
                                  aria-label={d.unsupported}
                                  className="text-muted-foreground"
                                >
                                  —
                                </span>
                              )}
                            </TableCell>
                          ))}
                          <TableCell className="text-center">
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              disabled={readOnly || !actions.length}
                              aria-label={`${allSelected ? d.deselect : d.selectAll}: ${label}`}
                              className={cn(
                                "rounded-full",
                                allSelected &&
                                  "border-primary/30 bg-primary/10 text-primary",
                              )}
                              onClick={() => {
                                if (!readOnly)
                                  onChange({
                                    ...value,
                                    [module]: Object.fromEntries(
                                      actions.map((action) => [
                                        action,
                                        !allSelected,
                                      ]),
                                    ),
                                  });
                              }}
                            >
                              {allSelected ? d.deselect : d.selectAll}
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </Fragment>
                );
              })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
