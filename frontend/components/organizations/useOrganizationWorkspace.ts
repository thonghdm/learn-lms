import { useLocale } from "@/lib/i18n/use-locale";
import { getLocalizedApiError, isCanceledError } from "@/lib/api-error";
import { useKeyedBusy, useSafeMutation } from "@/hooks/useAsyncLifecycle";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Brain,
  Building2,
  Settings,
  Users,
} from "lucide-react";
import {
  Certificate,
  Course,
  Cycle,
  Delivery,
  Department,
  Member,
  Notice,
  Organization,
  organizationRequest,
  Team,
} from "@/lib/organizations";
import { useOrganizationReports } from "./useOrganizationReports";

interface Assignment {
  id: string;
  userId: string;
  cancelledAt: string | null;
  course: { title: string };
  cycles: { dueAt: string | null; completedAt: string | null }[];
}
interface Data {
  org: Organization;
  organizations: Organization[];
  courses: Course[];
  cycles: Cycle[];
  members: Member[];
  teams: Team[];
  departments: Department[];
  certificates: Certificate[];
  notices: Notice[];
  deliveries: Delivery[];
  assignments: Assignment[];
}

export function useOrganizationWorkspace({
  id,
  auth,
}: {
  id: string;
  auth: ReturnType<typeof useSession>;
}) {
  const { data: session, status } = auth;
  const router = useRouter();
  const { t } = useLocale();
  const copy = t.organizationWorkspaceDetail;
  const actions = useKeyedBusy();
  const assignmentSave = useSafeMutation(async (fn: () => Promise<void>) =>
    fn(),
  );
  const coachRequest = useSafeMutation(async (fn: () => Promise<void>) => fn());
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState("training");
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState<unknown>(null);
  const [editor, setEditor] = useState<Course | "new" | null>(null);
  const [coach, setCoach] = useState("");
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const token = session?.accessToken || "";
  const loadRequest = useRef<AbortController | null>(null);

  const api = useCallback(
    <T>(path: string, method = "GET", body?: unknown, signal?: AbortSignal) =>
      organizationRequest<T>(token, `/${id}${path}`, method, body, signal),
    [token, id],
  );

  const fetchWorkspace = useCallback(
    async (signal: AbortSignal): Promise<Data> => {
      const get = <T>(path: string) => api<T>(path, "GET", undefined, signal);
      const org = await get<Organization>("");
      const managing = ["admin", "manager"].includes(org.role);
      const admin = org.role === "admin";
      const [
        organizations,
        courses,
        cycles,
        members,
        teams,
        departments,
        certificates,
        notices,
        deliveries,
        assignments,
      ] = await Promise.all([
        organizationRequest<Organization[]>(
          token,
          "",
          "GET",
          undefined,
          signal,
        ),
        get<Course[]>("/courses"),
        get<Cycle[]>("/training"),
        managing ? get<Member[]>("/members") : [],
        org.modules.includes("teams") ? get<Team[]>("/teams") : [],
        managing && org.modules.includes("teams")
          ? get<Department[]>("/departments")
          : [],
        org.modules.includes("certifications")
          ? get<Certificate[]>("/certificates")
          : [],
        org.modules.includes("reminders")
          ? get<Notice[]>("/notifications")
          : [],
        admin ? get<Delivery[]>("/deliveries") : [],
        managing && org.modules.includes("teams")
          ? get<Assignment[]>("/assignments")
          : [],
      ]);
      return {
        org,
        organizations,
        courses,
        cycles,
        members,
        teams,
        departments,
        certificates,
        notices,
        deliveries,
        assignments,
      };
    },
    [api, token],
  );

  const load = useCallback(async () => {
    if (!token) return;
    loadRequest.current?.abort();
    const controller = new AbortController();
    loadRequest.current = controller;
    const next = await fetchWorkspace(controller.signal);
    if (controller.signal.aborted) return;
    setLoadError(null);
    setData(next);
  }, [fetchWorkspace, token]);

  const retryLoad = useCallback(() => {
    setLoadError(null);
    void load().catch((e) => {
      if (!isCanceledError(e)) setLoadError(e);
    });
  }, [load]);

  useEffect(() => {
    if (!token) return;
    loadRequest.current?.abort();
    const controller = new AbortController();
    loadRequest.current = controller;
    void fetchWorkspace(controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        setLoadError(null);
        setData(next);
      })
      .catch((e) => {
        if (!controller.signal.aborted && !isCanceledError(e)) setLoadError(e);
      });
    return () => controller.abort();
  }, [fetchWorkspace, token]);

  const act = async (path: string, body?: unknown, method = "POST") => {
    const result = await api(path, method, body);
    await load();
    toast.success(copy.saved);
    return result;
  };

  const showError = (failure: unknown) => {
    if (isCanceledError(failure)) return;
    setError(getLocalizedApiError(failure, t));
  };

  const {
    query,
    reports,
    report,
    reportError,
    exportCsv,
    filters,
    setFilters,
  } = useOrganizationReports({
    id,
    accessToken: session?.accessToken,
    tab,
    organization: data?.org,
  });

  if (status === "unauthenticated")
    return { stage: "signedOut", router, t } as const;
  if (!token || data?.org.id !== id)
    return { stage: "loading", token, loadError, retryLoad, t } as const;

  const { org } = data;
  const admin = org.role === "admin";
  const managing = admin || org.role === "manager";
  const teaching = admin || org.role === "instructor";
  const has = (module: string) => org.modules.includes(module);
  const unread = data.notices.filter((n) => !n.readAt).length;

  const tabs = [
    {
      id: "training",
      label: org.mode === "professional" ? copy.myTraining : copy.myLearning,
      icon: BookOpen,
    },
    { id: "courses", label: copy.catalog, icon: Building2 },
    { id: "coach", label: copy.aiCoach, icon: Brain },
    ...(managing
      ? [
          {
            id: "people",
            label:
              org.mode === "professional"
                ? copy.peopleTeams
                : copy.membersGroups,
            icon: Users,
          },
        ]
      : []),
    ...(has("certifications")
      ? [{ id: "certificates", label: copy.certifications, icon: Award }]
      : []),
    ...(has("reports") && managing
      ? [{ id: "reports", label: copy.reports, icon: BarChart3 }]
      : []),
    ...(has("reminders")
      ? [{ id: "inbox", label: copy.inbox, icon: Bell }]
      : []),
    ...(admin
      ? [{ id: "settings", label: copy.settings, icon: Settings }]
      : []),
  ];
  const activeTab = tabs.some((t) => t.id === tab) ? tab : "training";

  const selectTab = (next: string) => {
    setTab(next);
    setError("");
  };

  const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const index = tabs.findIndex((t) => t.id === activeTab);
    let next = -1;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft")
      next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    event.preventDefault();
    selectTab(tabs[next].id);
    tabRefs.current[tabs[next].id]?.focus();
  };

  const assignableTeams = data.teams.filter(
    (t) =>
      admin ||
      t.members.some(
        (m) =>
          m.isManager &&
          data.members.find((member) => member.id === m.membershipId)
            ?.userId === session?.user.id,
      ),
  );

  return {
    stage: "ready",
    id,
    status,
    router,
    t,
    actions,
    assignmentSave,
    coachRequest,
    data,
    setTab,
    error,
    loadError,
    editor,
    setEditor,
    filters,
    setFilters,
    coach,
    setCoach,
    tabRefs,
    token,
    api,
    retryLoad,
    query,
    reports,
    report,
    reportError,
    exportCsv,
    act,
    showError,
    org,
    admin,
    managing,
    teaching,
    has,
    unread,
    tabs,
    activeTab,
    selectTab,
    onTabKeyDown,
    assignableTeams,
  } as const;
}

export type ReadyOrganizationWorkspace = Extract<
  ReturnType<typeof useOrganizationWorkspace>,
  { stage: "ready" }
>;
