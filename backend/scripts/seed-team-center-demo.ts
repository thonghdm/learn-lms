import { Prisma, PrismaClient } from '@prisma/client';
import { hash } from 'bcrypt';
import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const academic = 'default-academic';
const password = 'Seed@12345';
const domain = '@seed.test';
const prefix = 'SEED-';
const defaultAnchor = '2026-12-10T05:00:00.000Z';
const hour = 3_600_000;

function options() {
  if (process.env.NODE_ENV?.trim().toLowerCase() === 'production')
    throw new Error('Seed demo bị chặn khi NODE_ENV=production.');
  if (!process.argv.includes('--confirm-demo'))
    throw new Error('Cần cờ --confirm-demo.');
  const url = new URL(process.env.DATABASE_URL ?? 'missing:');
  const schemas = url.searchParams.getAll('schema');
  const database = decodeURIComponent(url.pathname.slice(1));
  const isTemporary = (name: string) =>
    /^[\w-]+$/.test(name) && /demo|seed|test|tmp/i.test(name);
  if (
    !['postgresql:', 'postgres:'].includes(url.protocol) ||
    schemas.length > 1 ||
    !(isTemporary(database) || isTemporary(schemas[0] ?? ''))
  ) {
    throw new Error(
      'DATABASE_URL phải trỏ rõ ràng tới PostgreSQL có DB hoặc schema chứa demo, seed, test hoặc tmp.',
    );
  }
  const value = process.argv
    .find((arg) => arg.startsWith('--as-of='))
    ?.slice(8);
  const anchor = new Date(value ?? defaultAnchor);
  if (!Number.isFinite(+anchor))
    throw new Error('--as-of cần mốc ISO-8601 hợp lệ.');
  return { url, anchor, database, schema: schemas[0] ?? 'public' };
}

function id(key: string) {
  const hex = createHash('sha256')
    .update(`team-center-demo:${key}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function dataset(anchor: Date, passwordHash: string) {
  const time = (hours: number) => new Date(+anchor + hours * hour);
  const createdAt = time(-720);
  const dates = { createdAt, updatedAt: createdAt };
  let state = 20261210;
  const random = (max: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * max);
  };
  const unitId = (code: string) => id(`unit:${code}`);
  const userId = (name: string) => id(`user:${name}`);
  const units: Prisma.OrgUnitCreateManyInput[] = [];
  const addUnit = (
    code: string,
    parent: string | null,
    vi: string,
    en: string,
    zh: string,
    manager?: string,
    active = true,
  ) => {
    units.push({
      ...dates,
      id: unitId(code),
      code: prefix + code,
      nameI18n: { vi, en, 'zh-TW': zh },
      parentId: parent ? unitId(parent) : null,
      managerUserId: manager ? userId(manager) : null,
      active,
      sortOrder: units.length,
      type: code.includes('-L') ? 'DEPARTMENT' : 'BRANCH',
    });
  };
  addUnit('HQ', null, 'Trụ sở', 'Headquarters', '總部', 'hq.manager');
  for (let b = 1; b <= 3; b++) {
    const branch = `B${b}`;
    addUnit(
      branch,
      'HQ',
      `Chi nhánh ${b}`,
      `Branch ${b}`,
      `分部 ${b}`,
      `b${b}.manager`,
    );
    for (let a = 1; a <= 3; a++) {
      const area = `${branch}-A${a}`;
      const manager =
        b === 1 && a === 1
          ? 'b1.manager'
          : (b === 1 && a === 2) || (b === 3 && a === 1)
            ? 'multi.manager'
            : undefined;
      addUnit(
        area,
        branch,
        `Khu vực ${b}.${a}`,
        `Area ${b}.${a}`,
        `區域 ${b}.${a}`,
        manager,
        area !== 'B2-A3',
      );
      for (let l = 1; l <= 2; l++) {
        const leaf = `${area}-L${l}`;
        addUnit(
          leaf,
          area,
          `Nhóm ${b}.${a}.${l}`,
          `Team ${b}.${a}.${l}`,
          `小組 ${b}.${a}.${l}`,
          leaf === 'B1-A1-L1' ? 'leaf.manager' : undefined,
          leaf !== 'B3-A3-L2',
        );
      }
    }
  }

  const accounts = [
    ['admin', null, 'Console quản trị khóa học, chứng chỉ và điểm danh'],
    ['hq.manager', 'HQ', 'Báo cáo và chứng chỉ toàn cây đang hoạt động'],
    [
      'b1.manager',
      'B1',
      'Hai gốc lồng nhau B1 và B1-A1, có chứng chỉ của chính mình',
    ],
    ['b2.manager', 'B2', 'Nhánh B2, có nhân viên đang chuyển đến'],
    ['b3.manager', 'B3', 'Nhánh B3, ngoài phạm vi B1 và B2'],
    ['leaf.manager', 'B1-A1-L1', 'Một đơn vị lá B1-A1-L1'],
    ['multi.manager', 'B1-A2', 'Hai nhánh rời nhau B1-A2 và B3-A1'],
    ['proctor1', 'B1', 'Buổi chưa mở, đang vào, đã kết thúc và quá giờ'],
    ['proctor2', 'B2', 'Buổi đang ra và ca không cần chữ ký'],
    [
      'plain.employee',
      'HQ',
      'Tài khoản học viên thông thường, không có quyền Team Center',
    ],
    [
      'learner.one',
      'B1-A1-L1',
      'Đăng ký buổi đang vào, đã có lượt thi bổ sung',
    ],
    ['learner.two', 'B1-A1-L1', 'Đã vào, có chữ ký, chưa ra, còn lượt bổ sung'],
    ['learner.locked', 'B2-A1-L1', 'Đã dùng hết lượt thi'],
    ['learner.transfer', 'B2-A1-L2', 'Đang chuyển từ B1 sang B2'],
    ['learner.inactive', 'B1-A1-L1', 'Tài khoản ngừng hoạt động'],
  ] as const;
  const users: Prisma.UserCreateManyInput[] = [];
  const addUser = (username: string, unit: string | null, active: boolean) => {
    users.push({
      ...dates,
      id: userId(username),
      username,
      email: username + domain,
      password: passwordHash,
      firstName: 'Demo',
      lastName: username,
      employeeCode: prefix + username.toUpperCase(),
      orgUnitId: unit ? unitId(unit) : null,
      active,
      role: username === 'admin' ? 'admin' : 'student',
      canAccessConsole: username === 'admin',
    });
  };
  for (const [name, unit] of accounts)
    addUser(name, unit, name !== 'learner.inactive');
  const weightedUnits = [
    ...Array<string>(12).fill('B1-A1-L1'),
    ...Array<string>(7).fill('B1-A2-L1'),
    ...Array<string>(4).fill('B2-A1-L1'),
    ...units.map((u) => u.code.slice(prefix.length)),
  ];
  for (let i = 1; i <= 486; i++)
    addUser(
      `employee.${String(i).padStart(3, '0')}`,
      weightedUnits[random(weightedUnits.length)],
      i % 39 !== 0,
    );
  const memberships: Prisma.MembershipCreateManyInput[] = users.map((u) => ({
    id: id(`membership:${u.username}`),
    userId: u.id!,
    organizationId: academic,
    role: u.role!,
    active: u.username !== 'employee.001',
  }));
  const online = id('course:online');
  const offline = id('course:offline');
  const practice = id('course:practice');
  const surveyId = id('survey');
  const courses: Prisma.CourseCreateManyInput[] = [
    {
      id: online,
      code: 'SEED-ONLINE',
      title: 'An toàn thông tin tại nơi làm việc',
      surveyTemplateId: surveyId,
    },
    {
      id: offline,
      code: 'SEED-OFFLINE',
      title: 'Sơ cứu trực tiếp',
      deliveryMode: 'OFFLINE',
      trainingHours: 3,
      requireAttendanceForCompletion: false,
    },
    { id: practice, code: 'SEED-PRACTICE', title: 'Ôn tập và thi cuối khóa' },
  ].map((course): Prisma.CourseCreateManyInput => ({
    ...dates,
    organizationId: academic,
    authorId: userId('admin'),
    price: 0,
    status: 'PUBLISHED',
    isPublic: true,
    certificationEnabled: true,
    publishedAt: createdAt,
    ...course,
    deliveryMode: course.deliveryMode === 'OFFLINE' ? 'OFFLINE' : 'ONLINE',
  }));
  const lessons: Prisma.LessonCreateManyInput[] = [
    'Nhận diện rủi ro',
    'Xử lý sự cố',
  ].map((title, i) => ({
    ...dates,
    id: id(`lesson:${i}`),
    courseId: online,
    title,
    order: i + 1,
    content: '<p>Tài liệu thực hành dành cho môi trường demo.</p>',
  }));
  const ruleSpecs = [
    { key: 'overdue', courseId: online, unit: 'HQ', dueAt: time(-168) },
    { key: 'upcoming', courseId: practice, unit: 'B2', dueAt: time(168) },
  ];
  const rules: Prisma.CourseAssignmentRuleCreateManyInput[] = ruleSpecs.map(
    (r) => ({
      id: id(`rule:${r.key}`),
      courseId: r.courseId,
      orgUnitIds: [unitId(r.unit)],
      targetType: 'GROUP',
      policy: 'AUTO_ENROLL',
      dueAt: r.dueAt,
      createdAt,
      createdById: userId('admin'),
    }),
  );
  const enrollments: Prisma.EnrollmentCreateManyInput[] = [];
  const views: Prisma.VideoProgressCreateManyInput[] = [];
  const enroll = (
    name: string,
    courseId: string,
    rule?: Prisma.CourseAssignmentRuleCreateManyInput,
    cancelled = false,
  ) => {
    enrollments.push({
      ...dates,
      id: id(`enrollment:${name}:${courseId}`),
      userId: userId(name),
      courseId,
      assignmentRuleId: rule?.id,
      dueAt: rule?.dueAt,
      status: cancelled ? 'CANCELLED' : 'ACTIVE',
      progress: 0,
    });
  };
  for (const [i, u] of users.entries()) {
    if (!u.orgUnitId) continue;
    enroll(u.username, online, rules[0], i % 37 === 0);
    const completed = i < accounts.length ? 2 : random(3);
    for (const [order, lesson] of lessons.entries()) {
      if (order > completed) continue;
      views.push({
        ...dates,
        id: id(`view:${u.username}:${order}`),
        userId: u.id!,
        lessonId: lesson.id!,
        courseId: online,
        completed: order < completed,
        watchTime: order < completed ? 120 : 30,
        viewCount: 1 + random(5),
      });
    }
  }
  for (const name of [
    'learner.one',
    'learner.two',
    'learner.locked',
    'learner.transfer',
  ])
    enroll(
      name,
      practice,
      name === 'learner.locked' || name === 'learner.transfer'
        ? rules[1]
        : undefined,
    );

  const sessionSpecs = [
    {
      key: 'scheduled',
      title: 'Chưa mở',
      start: 24,
      end: 27,
      proctor: 'proctor1',
      status: 'SCHEDULED',
    },
    {
      key: 'in',
      title: 'Đang điểm danh vào',
      start: -2,
      end: 4,
      proctor: 'proctor1',
      status: 'CHECK_IN_OPEN',
    },
    {
      key: 'out',
      title: 'Đang điểm danh ra',
      start: -3,
      end: 3,
      proctor: 'proctor2',
      status: 'CHECK_OUT_OPEN',
    },
    {
      key: 'closed',
      title: 'Đã kết thúc',
      start: -72,
      end: -69,
      proctor: 'proctor1',
      status: 'CLOSED',
    },
    {
      key: 'expired',
      title: 'Quá giờ chưa đóng',
      start: -26,
      end: -23,
      proctor: 'proctor1',
      status: 'CHECK_IN_OPEN',
    },
    {
      key: 'unsigned',
      title: 'Không cần ký',
      start: -1,
      end: 3,
      proctor: 'proctor2',
      status: 'CHECK_IN_OPEN',
    },
  ] as const;
  const assetKey = `${id('signature')}.png`;
  const sessions: Prisma.OfflineSessionCreateManyInput[] = sessionSpecs.map(
    (s) => ({
      ...dates,
      id: id(`session:${s.key}`),
      courseId: offline,
      title: s.title,
      location: 'Phòng đào tạo Demo',
      startsAt: time(s.start),
      endsAt: time(s.end),
      capacity: 15,
      note: `Ca mẫu ${s.key}`,
      status: s.status,
      proctorUserId: userId(s.proctor),
      requireLearnerSignature: s.key !== 'unsigned',
      requireCheckOut: s.key !== 'unsigned',
      qrSecret: createHash('sha256')
        .update(id(`qr:${s.key}`))
        .digest('hex'),
      checkInOpenedAt: s.key !== 'scheduled' ? time(s.start) : null,
      checkOutOpenedAt: ['out', 'closed'].includes(s.key)
        ? time(s.start + 1)
        : null,
      closedAt: s.key === 'closed' ? time(s.end) : null,
      createdById: userId('admin'),
      ...(s.key === 'closed'
        ? {
            proctorSignatureDriver: 'local',
            proctorSignatureKey: assetKey,
            proctorSignedAt: time(s.end),
          }
        : {}),
    }),
  );
  const attendanceSpecs = [
    ['scheduled', 'learner.locked', 'REGISTERED', null, false],
    ['in', 'learner.one', 'REGISTERED', null, false],
    ['in', 'learner.two', 'CHECKED_IN', 'QR', true],
    ['out', 'learner.one', 'CHECKED_IN', 'QR', true],
    ['out', 'learner.transfer', 'CHECKED_OUT', 'MANUAL', false],
    ['closed', 'learner.two', 'CHECKED_OUT', 'QR', true],
    ['closed', 'learner.locked', 'ABSENT', null, false],
    ['expired', 'learner.one', 'CHECKED_IN', 'QR', true],
    ['expired', 'learner.two', 'REGISTERED', null, false],
    ['unsigned', 'learner.locked', 'CHECKED_IN', 'MANUAL', false],
  ] as const;
  // The PNG contents are shared, but each record gets its own key so replacing one signature preserves the others.
  const attendances: Prisma.OfflineAttendanceCreateManyInput[] =
    attendanceSpecs.map(([key, name, status, method, signed]) => {
      const session = sessionSpecs.find((s) => s.key === key)!;
      return {
        ...dates,
        id: id(`attendance:${key}:${name}`),
        sessionId: id(`session:${key}`),
        userId: userId(name),
        status,
        checkInMethod: method,
        checkOutMethod: status === 'CHECKED_OUT' ? method : null,
        checkedInAt: method ? time(session.start + 0.1) : null,
        checkedOutAt:
          status === 'CHECKED_OUT' ? time(session.start + 1.5) : null,
        learnerSignatureDriver: signed ? 'local' : null,
        learnerSignatureKey: signed
          ? `${id(`signature:${key}:${name}`)}.png`
          : null,
        learnerSignedAt: signed ? time(session.start + 0.1) : null,
        updatedById: method === 'MANUAL' ? userId(session.proctor) : null,
        note: method === 'MANUAL' ? 'Điểm danh thủ công tại lớp demo' : null,
      };
    });
  for (const name of new Set(attendanceSpecs.map(([, name]) => name)))
    enroll(name, offline);

  const feedback = users.filter((u, i) => i % 11 === 0 && u.orgUnitId);
  feedback.push(
    users.find((u) => u.username === 'employee.001')!,
    users.find((u) => u.username === 'learner.inactive')!,
  );
  const responses = feedback.map((u, i) => ({
    userId: u.id!,
    rating: i % 4 === 0 ? null : 1 + random(5),
    scale: i % 4 === 1 ? null : random(11),
    anonymous: i % 4 === 0 || i % 5 === 0,
  }));
  const answers = (value: number) => [
    { questionId: 'recommend', type: 'SCALE', value },
  ];
  const reviews: Prisma.CourseReviewCreateManyInput[] = responses.flatMap(
    (r) =>
      r.rating === null
        ? []
        : [
            {
              ...dates,
              id: id(`review:${r.userId}`),
              courseId: online,
              userId: r.userId,
              rating: r.rating,
              anonymous: r.anonymous,
              comment: 'Tình huống thực hành phù hợp với công việc.',
            },
          ],
  );
  const surveys: Prisma.CourseSurveyResponseCreateManyInput[] =
    responses.flatMap((r) =>
      r.scale === null
        ? []
        : [
            {
              ...dates,
              id: id(`response:${r.userId}`),
              courseId: online,
              userId: r.userId,
              surveyTemplateId: surveyId,
              anonymous: r.anonymous,
              answersJson: answers(r.scale),
            },
          ],
    );

  const certUsers = [
    ...[
      'b1.manager',
      'learner.one',
      'learner.two',
      'learner.transfer',
      'learner.locked',
      'learner.inactive',
    ].map((name) => users.find((u) => u.username === name)!),
    ...users.filter((u) => u.username.startsWith('employee.')).slice(0, 85),
  ];
  const certificates: Prisma.CertificateCreateManyInput[] = certUsers.map(
    (u, i) => {
      const approvalStatus =
        i < 6 || i % 3 === 0
          ? 'PENDING'
          : i % 3 === 1
            ? 'APPROVED'
            : 'REJECTED';
      return {
        id: id(`cert:${u.username}`),
        userId: u.id!,
        organizationId: academic,
        approvalStatus,
        source: i % 4 === 3 ? 'COURSE' : 'EXTERNAL',
        courseId: i % 4 === 3 ? offline : null,
        courseTitle: i % 4 === 3 ? courses[1].title : 'SEED-AN TOÀN LAO ĐỘNG',
        issuerName: i % 4 === 3 ? null : 'Đơn vị đào tạo Demo',
        createdAt,
        issuedAt: approvalStatus === 'APPROVED' ? time(-24) : null,
        reviewedAt: approvalStatus === 'PENDING' ? null : time(-24),
        approvedById: approvalStatus === 'PENDING' ? null : userId('admin'),
        reviewNote:
          approvalStatus === 'REJECTED' ? 'Thiếu minh chứng hoàn thành' : null,
      };
    },
  );

  const assessmentId = id('assessment');
  const questionId = id('question');
  const attemptCases = [
    { name: 'learner.one', attempts: 2, granted: 2 },
    { name: 'learner.two', attempts: 1, granted: 1 },
    { name: 'learner.locked', attempts: 1, granted: 0 },
  ];
  const attempts: Prisma.AssessmentAttemptCreateManyInput[] =
    attemptCases.flatMap((c) =>
      Array.from({ length: c.attempts }, (_, i) => ({
        id: id(`attempt:${c.name}:${i}`),
        assessmentId,
        userId: userId(c.name),
        answersJson: { [questionId]: [1] },
        score: 0,
        maxScore: 10,
        passed: false,
        submittedAt: time(-120 + i),
      })),
    );
  const grants: Prisma.AssessmentAttemptGrantCreateManyInput[] = attemptCases
    .filter((c) => c.granted)
    .map((c) => ({
      ...dates,
      id: id(`grant:${c.name}`),
      assessmentId,
      userId: userId(c.name),
      additionalAttemptsGranted: c.granted,
      lastReason: 'Buổi ôn tập demo',
      lastGrantedById: userId('admin'),
      lastGrantedAt: time(-48),
    }));
  const transfer: Prisma.OrgUnitTransferCreateManyInput = {
    ...dates,
    id: id('transfer'),
    userId: userId('learner.transfer'),
    fromOrgUnitId: unitId('B1-A1-L1'),
    toOrgUnitId: unitId('B2-A1-L2'),
    status: 'ACTIVE',
    startDate: time(-48),
    endDate: null,
    createdById: userId('admin'),
  };
  return {
    anchor,
    dates,
    accounts,
    units,
    users,
    memberships,
    courses,
    lessons,
    rules,
    enrollments,
    views,
    online,
    offline,
    practice,
    surveyId,
    responses,
    reviews,
    surveys,
    certificates,
    assessmentId,
    questionId,
    attemptCases,
    attempts,
    grants,
    transfer,
    assetKey,
    sessions,
    attendances,
  };
}

type Demo = ReturnType<typeof dataset>;

function expected(demo: Demo) {
  const memberIds = new Set(
    demo.memberships.filter((m) => m.active).map((m) => m.userId),
  );
  const treeIds = (roots: string[]): Set<string> => {
    const seen = new Set(roots);
    for (const unit of demo.units)
      if (unit.active && seen.has(unit.parentId ?? '')) seen.add(unit.id!);
    return seen;
  };
  const employeeIds = (ids: Set<string>) =>
    new Set(
      demo.users
        .filter(
          (u) => u.active && memberIds.has(u.id!) && ids.has(u.orgUnitId ?? ''),
        )
        .map((u) => u.id!),
    );
  const progressFor = (e: Prisma.EnrollmentCreateManyInput) => {
    if (e.courseId === demo.online)
      return (
        demo.views.filter((v) => v.userId === e.userId && v.completed).length *
        50
      );
    if (e.courseId === demo.offline)
      return demo.attendances.some(
        (a) =>
          a.userId === e.userId &&
          (a.status === 'CHECKED_OUT' ||
            (a.status === 'CHECKED_IN' &&
              demo.sessions.some(
                (s) => s.id === a.sessionId && !s.requireCheckOut,
              ))),
      )
        ? 100
        : 0;
    return 0;
  };
  const metrics = (ids: Set<string>, courseId?: string) => {
    const active = demo.enrollments.filter(
      (e) =>
        ids.has(e.userId) &&
        e.status === 'ACTIVE' &&
        (!courseId || e.courseId === courseId),
    );
    const progress = active.map(progressFor);
    const completed = progress.filter((p) => p === 100).length;
    return {
      distinctEmployees: ids.size,
      totalEnrollments: active.length,
      completedEnrollments: completed,
      overdueEnrollments: active.filter(
        (e, i) =>
          progress[i] < 100 && e.dueAt && +new Date(e.dueAt) < +demo.anchor,
      ).length,
      completionRate: active.length
        ? Math.round((completed * 100) / active.length)
        : 0,
      averageProgress: active.length
        ? Math.round(progress.reduce((a, b) => a + b, 0) / active.length)
        : 0,
    };
  };
  const roleData = demo.accounts.map(([name, , access]) => {
    const actorId = id(`user:${name}`);
    const roots = demo.units.filter(
      (u) => u.active && u.managerUserId === actorId,
    );
    const ids = treeIds(roots.map((u) => u.id!));
    const staff = employeeIds(ids);
    const repeat = demo.views.filter(
      (v) => staff.has(v.userId) && v.viewCount! >= 2,
    );
    const feedback = demo.responses.filter((r) => staff.has(r.userId));
    const ratings = feedback.flatMap((r) =>
      r.rating === null ? [] : [r.rating],
    );
    const nps = feedback.map((r) =>
      r.scale === null
        ? r.rating === 5
          ? 1
          : r.rating === 4
            ? 0
            : -1
        : r.scale >= 9
          ? 1
          : r.scale >= 7
            ? 0
            : -1,
    );
    const certificates = demo.certificates.filter((c) => staff.has(c.userId));
    const sessions = demo.sessions.filter((s) => s.proctorUserId === actorId);
    const directRows = demo.units
      .filter(
        (u) =>
          ids.has(u.id!) &&
          demo.units.some(
            (child) => child.parentId === u.id && ids.has(child.id!),
          ),
      )
      .flatMap((u) => {
        const counts = metrics(employeeIds(new Set([u.id!])));
        return counts.distinctEmployees
          ? [{ unitId: u.id, code: u.code, counts }]
          : [];
      });
    return [
      name,
      {
        email: name + domain,
        access,
        roots: roots.map((u) => u.code),
        unitCount: ids.size,
        units: metrics(staff),
        onlineUnits: metrics(staff, demo.online),
        directRows,
        repeatViews: {
          total: repeat.length,
          totalViews: repeat.reduce((sum, v) => sum + v.viewCount!, 0),
        },
        satisfaction: {
          totalResponses: feedback.length,
          averageRating: ratings.length
            ? Math.round(
                (ratings.reduce((a, b) => a + b, 0) * 100) / ratings.length,
              ) / 100
            : 0,
          npsScore: nps.length
            ? Math.round((nps.reduce((a, b) => a + b, 0) * 100) / nps.length)
            : 0,
        },
        certificates: {
          PENDING: certificates.filter((c) => c.approvalStatus === 'PENDING')
            .length,
          APPROVED: certificates.filter((c) => c.approvalStatus === 'APPROVED')
            .length,
          REJECTED: certificates.filter((c) => c.approvalStatus === 'REJECTED')
            .length,
        },
        sessions: sessions.map((s) => s.id),
      },
    ] as const;
  });
  return {
    anchor: demo.anchor,
    definitions: {
      eligible:
        'Nhân viên active, membership default-academic active, thuộc cây active quan sát được.',
      deadlines:
        'Đến hạn trước anchor và chưa hoàn thành. Không cộng trùng người trong các gốc quản lý lồng nhau.',
      feedback:
        'Gộp đánh giá và khảo sát theo người/khóa, ưu tiên điểm SCALE. Lượt xem lặp mặc định từ hai lượt mỗi bài.',
    },
    totals: {
      accounts: demo.users.length,
      employees: demo.users.length - 1,
      orgUnits: demo.units.length,
    },
    courses: demo.courses.map(({ id, code, title }) => ({ id, code, title })),
    roles: Object.fromEntries(roleData),
    transfer: demo.transfer,
    attendance: demo.sessions.map((s) => {
      const rows = demo.attendances.filter((a) => a.sessionId === s.id);
      return {
        id: s.id,
        title: s.title,
        status: s.status,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        proctorId: s.proctorUserId,
        proctorSigned: Boolean(s.proctorSignatureKey),
        records: rows.map((a) => ({
          learner: demo.users.find((u) => u.id === a.userId)!.username,
          userId: a.userId,
          status: a.status,
          signed: Boolean(a.learnerSignatureKey),
          checkInMethod: a.checkInMethod,
          checkOutMethod: a.checkOutMethod,
        })),
      };
    }),
    certificateCases: Object.fromEntries(
      demo.certificates
        .slice(0, 6)
        .map((c) => [
          demo.users.find((u) => u.id === c.userId)!.username,
          c.id,
        ]),
    ),
    assessment: {
      id: demo.assessmentId,
      attempts: demo.attemptCases.map((c) => ({
        ...c,
        remaining: 1 + c.granted - c.attempts,
      })),
    },
  };
}

async function removePrevious(tx: Prisma.TransactionClient, demo: Demo) {
  const users = await tx.user.findMany({
    where: {
      email: { endsWith: domain },
      employeeCode: { startsWith: prefix },
    },
    select: { id: true },
  });
  const userIds = users.map((u) => u.id);
  const courses = await tx.course.findMany({
    where: { code: { startsWith: prefix }, organizationId: academic },
    select: { id: true },
  });
  const courseIds = courses.map((c) => c.id);
  await tx.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
  await tx.certificate.deleteMany({
    where: { userId: { in: userIds }, organizationId: academic },
  });
  await tx.assessmentAttempt.deleteMany({
    where: {
      OR: [{ assessmentId: demo.assessmentId }, { userId: { in: userIds } }],
    },
  });
  await tx.assessment.deleteMany({ where: { id: demo.assessmentId } });
  await tx.question.deleteMany({ where: { id: demo.questionId } });
  await tx.courseAssignmentRule.deleteMany({
    where: { courseId: { in: courseIds } },
  });
  await tx.course.deleteMany({ where: { id: { in: courseIds } } });
  await tx.surveyTemplate.deleteMany({ where: { id: demo.surveyId } });
  await tx.user.deleteMany({ where: { id: { in: userIds } } });
  // A foreign child or transfer should make the transaction roll back.
  let removed: number;
  do {
    ({ count: removed } = await tx.orgUnit.deleteMany({
      where: { code: { startsWith: prefix }, children: { none: {} } },
    }));
  } while (removed > 0);
  if (await tx.orgUnit.count({ where: { code: { startsWith: prefix } } }))
    throw new Error('Cây SEED còn đơn vị phụ thuộc, đã hủy giao dịch.');
}

async function insert(tx: Prisma.TransactionClient, d: Demo) {
  await tx.organization.upsert({
    where: { id: academic },
    update: {},
    create: {
      id: academic,
      name: 'Academic Learning',
      timezone: 'Asia/Ho_Chi_Minh',
      modules: '["certifications"]',
      createdAt: d.dates.createdAt,
    },
  });
  await tx.user.createMany({
    data: d.users.map((u) => ({ ...u, orgUnitId: null })),
  });
  await tx.orgUnit.createMany({ data: d.units });
  for (const unit of d.units) {
    await tx.user.updateMany({
      where: {
        id: {
          in: d.users.filter((u) => u.orgUnitId === unit.id).map((u) => u.id!),
        },
      },
      data: { orgUnitId: unit.id, updatedAt: d.dates.updatedAt },
    });
  }
  await tx.membership.createMany({ data: d.memberships });
  await tx.orgUnitTransfer.createMany({ data: d.transfer });
  await tx.surveyTemplate.create({
    data: {
      ...d.dates,
      id: d.surveyId,
      nameI18n: { vi: 'Khảo sát demo', en: 'Demo survey', 'zh-TW': '示範問卷' },
      questionsJson: [
        {
          id: 'recommend',
          type: 'SCALE',
          prompt: 'Bạn có muốn giới thiệu khóa học?',
        },
      ],
    },
  });
  await tx.course.createMany({ data: d.courses });
  await tx.lesson.createMany({ data: d.lessons });
  await tx.courseAssignmentRule.createMany({ data: d.rules });
  await tx.enrollment.createMany({ data: d.enrollments });
  await tx.videoProgress.createMany({ data: d.views });
  await tx.courseReview.createMany({ data: d.reviews });
  await tx.courseSurveyResponse.createMany({ data: d.surveys });
  await tx.certificate.createMany({ data: d.certificates });
  await tx.offlineSession.createMany({ data: d.sessions });
  await tx.offlineAttendance.createMany({ data: d.attendances });
  await tx.assessment.create({
    data: {
      ...d.dates,
      id: d.assessmentId,
      title: 'SEED - Bài thi an toàn',
      status: 'PUBLISHED',
      allowRetake: false,
      createdById: id('user:admin'),
      questions: {
        create: {
          points: 10,
          question: {
            create: {
              ...d.dates,
              id: d.questionId,
              type: 'SINGLE_CHOICE',
              prompt: 'Bạn xử lý email đáng ngờ thế nào?',
              optionsJson: ['Báo cáo cho bộ phận an toàn', 'Mở tệp đính kèm'],
              correctIndicesJson: [0],
            },
          },
        },
      },
      courseLinks: {
        create: {
          id: id('assessment-link'),
          courseId: d.practice,
          placement: 'POST_COURSE',
          requiredForCompletion: true,
          createdAt: d.dates.createdAt,
        },
      },
    },
  });
  await tx.assessmentAttempt.createMany({ data: d.attempts });
  await tx.assessmentAttemptGrant.createMany({ data: d.grants });
}

// A drawn, synthetic signature with no personal information (92 × 24, grayscale).
const signature = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAFwAAAAYCAAAAABSTcX+AAAAtUlEQVR4nO2VSQ7DMAwD9RT+/5MtCjgxqSXSITm0qA+GIdKjBQ5irweX/eFDOB6Eo4dP0wf4hF1anODh6Msasz18wq4sCFkVjn6eNTsKprrCjzOVVKbPBFOdDWebdK9iIxUIDi72Y8dOsdOk8CJuYpBBaKBmrA6v4OB9uZEMWxng2ZVwthxn8SOwIW8PFMWSLLCRsn1r/lEz01W+J9t8/fAFXy4TdnttDj7hVNet66f+RF8CfwOY1hRQTX9PywAAAABJRU5ErkJggg==',
  'base64',
);

async function writeSignatures(directory: string, demo: Demo) {
  const keys = [
    demo.assetKey,
    ...demo.attendances.flatMap((a) =>
      a.learnerSignatureKey ? [a.learnerSignatureKey] : [],
    ),
  ];
  await mkdir(directory, { recursive: true });
  for (const key of keys) {
    const file = resolve(directory, key);
    try {
      await writeFile(file, signature, { flag: 'wx' });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (
        !(await lstat(file)).isFile() ||
        !(await readFile(file)).equals(signature)
      )
        throw new Error(`Tệp chữ ký demo đã có nội dung khác: ${key}`);
    }
  }
}

async function main() {
  const { url, anchor, database, schema } = options();
  const prisma = new PrismaClient({ datasources: { db: { url: url.href } } });
  const media = resolve(
    process.env.MEDIA_LOCAL_DIR ||
      resolve(tmpdir(), `team-center-demo-${id(`${database}/${schema}`)}`),
  );
  try {
    const [actual] = await prisma.$queryRaw<
      { db: string; schema: string }[]
    >`SELECT current_database() AS db, current_schema() AS schema`;
    if (actual.db !== database || actual.schema !== schema)
      throw new Error('Tên DB/schema thực tế khác DATABASE_URL, đã dừng.');
    // Fixed bcrypt salt is exclusively for these demo credentials.
    const demo = dataset(
      anchor,
      await hash(password, '$2b$10$abcdefghijklmnopqrstuu'),
    );
    const oracle = expected(demo);
    await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${`team-center-demo:${schema}`}))`;
        await removePrevious(tx, demo);
        await insert(tx, demo);
        await writeSignatures(media, demo);
      },
      { timeout: 60_000 },
    );
    const fixtures = resolve(__dirname, 'fixtures');
    await mkdir(fixtures, { recursive: true });
    await writeFile(
      resolve(fixtures, 'seed-team-center-demo.expected.json'),
      JSON.stringify(oracle, null, 2) + '\n',
    );

    console.log(
      `Schema ${schema} trong DB ${database}, ${oracle.totals.employees} nhân viên, ${oracle.totals.orgUnits} đơn vị.`,
    );
    console.log(
      `Đăng nhập http://localhost:3000/auth/signin với mật khẩu ${password}`,
    );
    for (const [name, , access] of demo.accounts) {
      const route =
        name === 'admin'
          ? `/admin/courses/${demo.offline}`
          : name.startsWith('learner.') || name === 'plain.employee'
            ? `/courses/${name === 'learner.locked' ? demo.practice : demo.offline}`
            : '/team-center';
      console.log(
        `  ${name} (${name}${domain}) | ${access} | http://localhost:3000${route}`,
      );
    }
    console.log(
      'Điểm danh http://localhost:3000/attendance/scan, mở bằng QR do giám thị hiển thị.',
    );
    console.log(
      `Backend dev dùng cùng DATABASE_URL, MEDIA_STORAGE_DRIVER=local và MEDIA_LOCAL_DIR=${media}`,
    );
    console.log(
      'Sau khi đổi biến môi trường, chạy pnpm --filter lets-learn dev (cổng 3001), và pnpm --filter lets-learn-web-frontend dev (cổng 3000).',
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  if (error instanceof Prisma.PrismaClientInitializationError) {
    console.error(
      'Không kết nối được PostgreSQL demo. Kiểm tra DATABASE_URL và quyền truy cập.',
    );
  } else {
    console.error(error instanceof Error ? error.message : String(error));
  }
  process.exitCode = 1;
});
