# Thiết kế Trung tâm học tập

## Mục tiêu

Thay dashboard demo tại `/dashboard` bằng Trung tâm học tập thật cho learner:
hiển thị tiến độ khóa học, khóa bắt buộc, homework, assessment, kỹ năng và
trạng thái học tập trong một payload aggregate. Cùng một shell cung cấp sáu
điểm đến học viên, đủ `vi`, `en`, `zh-TW`, responsive và tương thích Light/Dark.

## Quyết định kiến trúc

- Tạo `LearnerModule` với `LearnerDashboardController` và
  `LearnerDashboardService`. `GET /learner/dashboard` chỉ yêu cầu
  `JwtAuthGuard`, lấy user từ JWT và chỉ đọc dữ liệu thuộc
  `default-academic`.
- Service tải scope người học, cây `OrgUnit`, enrollment/course/lesson/tag,
  progress, assignment rules/programs, homework, assessment assignments/links/
  attempts và unread notifications theo các truy vấn batch cố định. Các phép
  match rule, dedupe, trạng thái và nhóm dữ liệu xử lý trong memory; không gọi
  query trong vòng lặp theo course.
- Rule `AUTO_ENROLL` được mở rộng từ course hoặc program, match theo direct
  user, role và bất kỳ ancestor org unit nào. Course bắt buộc được dedupe theo
  course id, giữ due date sớm nhất và giữ các nguồn để dựng group.
- Assessment learner được hợp nhất từ direct/group assignments và course links,
  chỉ lấy `PUBLISHED`; attempt mới nhất dùng cho trạng thái in-progress, điểm
  cao nhất dùng cho passed/failed.
- Frontend chỉ gọi một API resource. `LearningCenterShell` sở hữu nav và
  layout; các card nhận dữ liệu đã typed, không tự fetch. Các tab learner dùng
  route thật hoặc anchor thật: dashboard, course history, assessments,
  certificate links từ completed courses, course catalog `/courses`, và summary
  notifications.

## Contract API

`GET /learner/dashboard` trả:

```ts
{
  learner: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    username: string;
    orgUnitNameI18n: MultiLangValue | null;
    roleNamesI18n: MultiLangValue[];
  };
  todayFocus: {
    type: 'OVERDUE' | 'DUE_SOON' | 'RETURNED_HOMEWORK' | 'IN_PROGRESS' | 'ALL_CLEAR';
    title: string;
    subtitle: string;
    href: string;
    courseId?: string;
    dueAt?: string;
    progress?: number;
  };
  kpis: {
    totalStudyHours: number;
    mandatoryTotal: number;
    mandatoryCompleted: number;
    mandatoryOverdue: number;
    enrolledTotal: number;
    completedTotal: number;
  };
  mandatoryGroups: MandatoryGroup[];
  mandatoryByDue: MandatoryCourseItem[];
  courseHistory: CourseHistoryItem[];
  skillDistribution: SkillDistributionItem[];
  pendingHomework: PendingHomeworkItem[];
  assessments: LearnerAssessmentItem[];
  unreadNotifications: number;
}
```

All ids remain UUID `string`. `MandatoryCourseItem`, course history, homework,
assessment and skill item shapes follow the user specification exactly, with
ISO strings for dates and `nameI18n`/`labelI18n` represented as the existing
multilingual value shape.

## UI system

Typography uses existing Geist tokens and the existing `page-title`, `eyebrow`,
`surface`, `bg-card`, `text-muted-foreground` primitives. The visual hierarchy
is calm and operational: primary green for action/progress, warning for due
soon, destructive for overdue, success for completion, and info for neutral
assessment states. No hard-coded light-only colors are introduced.

### Layout wireframe

```text
[ MainNav ]
[ 6 learner tabs: Dashboard | My courses | Assessments | Certificates | Catalog | Notifications(n) ]

[ greeting + localized date/time                         ] [ Today focus      ]
[ 4 KPI cards: hours | mandatory | enrolled | completed  ] [ urgency state    ]

[ 8 columns                                                        ] [ 4 columns ]
[ Mandatory courses: group/due mode, accordion, 6/page             ] [ Skills     ]
[ Course history: filter, 5/page                                  ] [ Homework   ]
[ Assessments: 6/page                                              ] [ Notifications summary ]
```

- Main content is one responsive grid. At desktop it is `minmax(0, 2fr) /
  minmax(18rem, 1fr)`; below the large breakpoint it becomes one column.
- Cards align heading, count/meta, body and pagination to a shared rhythm. Any
  list overflow is paginated; the page itself does not gain nested scroll
  containers.
- `CourseCover` is reused for every course image and retains local/remote URL
  support. Progress bars expose accessible values and status badges use semantic
  tokens in both themes.
- Header greeting uses localized date/time through `intlTag`, with a small
  client-side clock refresh rather than a server-localized string.

## State and interaction rules

- Today focus priority: overdue mandatory, due-soon mandatory, returned
  homework, in-progress course, then all-clear. Due-soon uses a seven-day
  window and never outranks overdue.
- Mandatory card supports `by group` and `by due` modes, collapses groups and
  paginates six courses. Course history supports all/in-progress/completed/
  not-started and five rows per page. Assessments show six per page.
- Homework is omitted when empty; returned items sort before upcoming due items.
- Empty, loading and error states are localized. All labels, placeholders,
  status names, filters, pagination controls, date/time text, and aria labels
  are typed in `LearningCenterMessages` and translated in all three locales.

## Verification and safety

- Preserve legacy access isolation and all existing course lifecycle rules.
- Run backend `tsc`, frontend `tsc`, changed-file ESLint and isolated frontend
  build using `.next-verify`; remove the generated directory and restore any
  generated `tsconfig` change afterward.
- Exercise the aggregate API against a real learner and PostgreSQL data, then
  inspect `git diff`/`git status`. Do not commit.
