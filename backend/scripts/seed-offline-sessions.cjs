/**
 * Idempotent seed for OFFLINE courses, org-unit learners, enrollments,
 * live sessions (OfflineSession), and attendance records (OfflineAttendance).
 *
 * Run from repo root: `pnpm --filter lets-learn run seed:offline`
 * Or from backend/:   `pnpm run seed:offline`
 */
const { randomBytes } = require('node:crypto');
const { resolve } = require('node:path');
require('dotenv').config({ path: resolve(__dirname, '../.env') });
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const db = new PrismaClient();
const ACADEMIC_ORG_ID = 'default-academic';
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'DemoPass123!';
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const ORG_UNITS = [
  {
    code: 'HQ',
    type: 'BRANCH',
    sortOrder: 1,
    nameI18n: { vi: 'Trụ sở chính', en: 'Headquarters', 'zh-TW': '總部' },
  },
  {
    code: 'HQ-OFF',
    type: 'DEPARTMENT',
    parentCode: 'HQ',
    sortOrder: 2,
    nameI18n: { vi: 'HQ Văn phòng', en: 'HQ Office', 'zh-TW': '辦公室' },
  },
  {
    code: 'HQ-MKT',
    type: 'DEPARTMENT',
    parentCode: 'HQ',
    sortOrder: 3,
    nameI18n: { vi: 'HQ Tiếp thị', en: 'HQ Marketing', 'zh-TW': '行銷部' },
  },
  {
    code: 'T002',
    type: 'BRANCH',
    sortOrder: 4,
    nameI18n: { vi: 'Cửa hàng T002', en: 'Store T002', 'zh-TW': '門市 T002' },
  },
  {
    code: 'T003',
    type: 'BRANCH',
    sortOrder: 5,
    nameI18n: { vi: 'Cửa hàng T003', en: 'Store T003', 'zh-TW': '門市 T003' },
  },
  {
    code: 'T006',
    type: 'BRANCH',
    sortOrder: 6,
    nameI18n: { vi: 'Cửa hàng T006', en: 'Store T006', 'zh-TW': '門市 T006' },
  },
];

const LEARNERS = [
  {
    username: 'nv.vanphong1',
    email: 'nv.vanphong1@letslearn.demo',
    firstName: 'An',
    lastName: 'Nguyễn Văn',
    employeeCode: 'NV-OFF-001',
    orgUnitCode: 'HQ-OFF',
  },
  {
    username: 'nv.vanphong2',
    email: 'nv.vanphong2@letslearn.demo',
    firstName: 'Bình',
    lastName: 'Trần Thị',
    employeeCode: 'NV-OFF-002',
    orgUnitCode: 'HQ-OFF',
  },
  {
    username: 'nv.tiepthi1',
    email: 'nv.tiepthi1@letslearn.demo',
    firstName: 'Chi',
    lastName: 'Lê Minh',
    employeeCode: 'NV-MKT-001',
    orgUnitCode: 'HQ-MKT',
  },
  {
    username: 'nv.tiepthi2',
    email: 'nv.tiepthi2@letslearn.demo',
    firstName: 'Dũng',
    lastName: 'Phạm Quốc',
    employeeCode: 'NV-MKT-002',
    orgUnitCode: 'HQ-MKT',
  },
  {
    username: 'nv.t002',
    email: 'nv.t002@letslearn.demo',
    firstName: 'Hà',
    lastName: 'Vũ Thu',
    employeeCode: 'NV-T002-001',
    orgUnitCode: 'T002',
  },
  {
    username: 'nv.t003',
    email: 'nv.t003@letslearn.demo',
    firstName: 'Khánh',
    lastName: 'Đỗ Gia',
    employeeCode: 'NV-T003-001',
    orgUnitCode: 'T003',
  },
  {
    username: 'nv.t006',
    email: 'nv.t006@letslearn.demo',
    firstName: 'Linh',
    lastName: 'Hoàng Mỹ',
    employeeCode: 'NV-T006-001',
    orgUnitCode: 'T006',
  },
];

async function main() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  // 1. Default academic organization
  await db.organization.upsert({
    where: { id: ACADEMIC_ORG_ID },
    update: {},
    create: {
      id: ACADEMIC_ORG_ID,
      name: 'Academic Learning',
      timezone: 'Asia/Ho_Chi_Minh',
    },
  });

  // 2. Org units
  const unitByCode = {};
  for (const unit of ORG_UNITS) {
    const parentId = unit.parentCode ? unitByCode[unit.parentCode]?.id ?? null : null;
    const record = await db.orgUnit.upsert({
      where: { code: unit.code },
      update: {
        nameI18n: unit.nameI18n,
        type: unit.type,
        parentId,
        sortOrder: unit.sortOrder,
        active: true,
      },
      create: {
        code: unit.code,
        nameI18n: unit.nameI18n,
        type: unit.type,
        parentId,
        sortOrder: unit.sortOrder,
        active: true,
      },
    });
    unitByCode[unit.code] = record;
  }

  // 3. Ensure admin & instructor exist
  const admin = await db.user.upsert({
    where: { username: 'admin' },
    update: {},
    create: {
      id: 'demo-user-admin',
      username: 'admin',
      email: 'admin@letslearn.demo',
      password: passwordHash,
      firstName: 'Minh',
      lastName: 'Admin',
      role: 'admin',
      active: true,
      canAccessConsole: true,
      orgUnitId: unitByCode.HQ.id,
    },
  });

  const instructor = await db.user.upsert({
    where: { username: 'instructor' },
    update: {},
    create: {
      id: 'demo-user-instructor',
      username: 'instructor',
      email: 'instructor@letslearn.demo',
      password: passwordHash,
      firstName: 'Lan',
      lastName: 'Giảng Viên',
      role: 'instructor',
      active: true,
      orgUnitId: unitByCode['HQ-OFF'].id,
    },
  });

  for (const [user, orgRole] of [
    [admin, 'admin'],
    [instructor, 'instructor'],
  ]) {
    await db.membership.upsert({
      where: {
        organizationId_userId: {
          organizationId: ACADEMIC_ORG_ID,
          userId: user.id,
        },
      },
      update: { active: true, role: orgRole },
      create: {
        organizationId: ACADEMIC_ORG_ID,
        userId: user.id,
        role: orgRole,
        active: true,
      },
    });
  }

  // 4. Learners across org units
  const seededLearners = [];
  for (const item of LEARNERS) {
    const user = await db.user.upsert({
      where: { username: item.username },
      update: {
        firstName: item.firstName,
        lastName: item.lastName,
        employeeCode: item.employeeCode,
        orgUnitId: unitByCode[item.orgUnitCode].id,
        active: true,
      },
      create: {
        username: item.username,
        email: item.email,
        password: passwordHash,
        firstName: item.firstName,
        lastName: item.lastName,
        employeeCode: item.employeeCode,
        role: 'student',
        active: true,
        orgUnitId: unitByCode[item.orgUnitCode].id,
      },
    });

    await db.membership.upsert({
      where: {
        organizationId_userId: {
          organizationId: ACADEMIC_ORG_ID,
          userId: user.id,
        },
      },
      update: { active: true, role: 'learner' },
      create: {
        organizationId: ACADEMIC_ORG_ID,
        userId: user.id,
        role: 'learner',
        active: true,
      },
    });
    seededLearners.push(user);
  }

  // Also include existing demo student accounts if present
  const existingStudents = await db.user.findMany({
    where: {
      username: { in: ['student', 'learner2', 'learner3'] },
      active: true,
    },
  });
  const allLearners = [
    ...seededLearners,
    ...existingStudents.filter(
      (u) => !seededLearners.some((s) => s.id === u.id),
    ),
  ];

  // 5. Offline courses
  const now = new Date();
  const safetyCourse = await db.course.upsert({
    where: { code: 'OFF-SAFETY-01' },
    update: {
      title: 'Đào tạo An toàn Lao động & PCCC',
      description:
        'Khóa học trực tiếp về quy trình an toàn lao động, xử lý sự cố và phòng cháy chữa cháy tại nơi làm việc.',
      deliveryMode: 'OFFLINE',
      status: 'PUBLISHED',
      isPublic: true,
      trainingHours: 4,
      requireAttendanceForCompletion: true,
      primaryLanguage: 'vi',
      organizationId: ACADEMIC_ORG_ID,
      authorId: instructor.id,
      publishedAt: now,
    },
    create: {
      code: 'OFF-SAFETY-01',
      title: 'Đào tạo An toàn Lao động & PCCC',
      description:
        'Khóa học trực tiếp về quy trình an toàn lao động, xử lý sự cố và phòng cháy chữa cháy tại nơi làm việc.',
      price: 0,
      deliveryMode: 'OFFLINE',
      status: 'PUBLISHED',
      isPublic: true,
      trainingHours: 4,
      requireAttendanceForCompletion: true,
      primaryLanguage: 'vi',
      organizationId: ACADEMIC_ORG_ID,
      authorId: instructor.id,
      publishedAt: now,
    },
  });

  const retailCourse = await db.course.upsert({
    where: { code: 'OFF-RETAIL-02' },
    update: {
      title: 'Nghiệp vụ Bán hàng & Dịch vụ Khách hàng',
      description:
        'Chương trình huấn luyện thực hành tại lớp về kỹ năng tư vấn, chăm sóc khách hàng và xử lý khiếu nại.',
      deliveryMode: 'OFFLINE',
      status: 'PUBLISHED',
      isPublic: true,
      trainingHours: 3.5,
      requireAttendanceForCompletion: true,
      primaryLanguage: 'vi',
      organizationId: ACADEMIC_ORG_ID,
      authorId: instructor.id,
      publishedAt: now,
    },
    create: {
      code: 'OFF-RETAIL-02',
      title: 'Nghiệp vụ Bán hàng & Dịch vụ Khách hàng',
      description:
        'Chương trình huấn luyện thực hành tại lớp về kỹ năng tư vấn, chăm sóc khách hàng và xử lý khiếu nại.',
      price: 0,
      deliveryMode: 'OFFLINE',
      status: 'PUBLISHED',
      isPublic: true,
      trainingHours: 3.5,
      requireAttendanceForCompletion: true,
      primaryLanguage: 'vi',
      organizationId: ACADEMIC_ORG_ID,
      authorId: instructor.id,
      publishedAt: now,
    },
  });

  // 6. Enroll learners into both offline courses
  for (const course of [safetyCourse, retailCourse]) {
    for (const learner of allLearners) {
      await db.enrollment.upsert({
        where: {
          userId_courseId: { userId: learner.id, courseId: course.id },
        },
        update: { status: 'ACTIVE' },
        create: {
          userId: learner.id,
          courseId: course.id,
          status: 'ACTIVE',
          progress: 0,
        },
      });
    }
  }

  // 7. Seed OfflineSessions with deterministic IDs
  const sessions = [
    {
      id: 'seed-offline-session-safety-1',
      courseId: safetyCourse.id,
      title: 'Buổi 1: Lý thuyết An toàn & PCCC (Sắp diễn ra)',
      location: 'Phòng họp A1 - Trụ sở chính',
      startsAt: new Date(now.getTime() + 2 * DAY),
      endsAt: new Date(now.getTime() + 2 * DAY + 3 * HOUR),
      capacity: 30,
      proctorUserId: instructor.id,
      requireLearnerSignature: true,
      requireCheckOut: true,
      status: 'SCHEDULED',
      note: 'Buổi học dùng để test gán thêm học viên / đơn vị.',
    },
    {
      id: 'seed-offline-session-safety-2',
      courseId: safetyCourse.id,
      title: 'Buổi 2: Thực hành chữa cháy (Đang trong khung giờ)',
      location: 'Sân thực hành PCCC',
      startsAt: new Date(now.getTime() - 30 * 60 * 1000),
      endsAt: new Date(now.getTime() + 2 * HOUR),
      capacity: 25,
      proctorUserId: instructor.id,
      requireLearnerSignature: true,
      requireCheckOut: true,
      status: 'SCHEDULED',
      note: 'Đang trong khung giờ học — có thể bấm Bắt đầu điểm danh ngay.',
    },
    {
      id: 'seed-offline-session-retail-1',
      courseId: retailCourse.id,
      title: 'Buổi 1: Kỹ năng giao tiếp & xử lý tình huống (Đang mở QR)',
      location: 'Phòng đào tạo B2 - HQ Văn phòng',
      startsAt: new Date(now.getTime() - 1 * HOUR),
      endsAt: new Date(now.getTime() + 2 * HOUR),
      capacity: 20,
      proctorUserId: instructor.id,
      requireLearnerSignature: false,
      requireCheckOut: true,
      status: 'CHECK_IN_OPEN',
      checkInOpenedAt: new Date(now.getTime() - 45 * 60 * 1000),
      note: 'Đang mở điểm danh vào.',
    },
    {
      id: 'seed-offline-session-retail-2',
      courseId: retailCourse.id,
      title: 'Buổi 0: Tổng kết khóa trước (Đã đóng)',
      location: 'Phòng đào tạo B2 - HQ Văn phòng',
      startsAt: new Date(now.getTime() - 3 * DAY),
      endsAt: new Date(now.getTime() - 3 * DAY + 2 * HOUR),
      capacity: 20,
      proctorUserId: instructor.id,
      requireLearnerSignature: false,
      requireCheckOut: true,
      status: 'CLOSED',
      checkInOpenedAt: new Date(now.getTime() - 3 * DAY),
      checkOutOpenedAt: new Date(now.getTime() - 3 * DAY + 90 * 60 * 1000),
      closedAt: new Date(now.getTime() - 3 * DAY + 2 * HOUR),
      note: 'Buổi đã kết thúc để kiểm tra danh sách điểm danh & bảng điểm danh.',
    },
  ];

  for (const s of sessions) {
    await db.offlineSession.upsert({
      where: { id: s.id },
      update: {
        title: s.title,
        location: s.location,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        capacity: s.capacity,
        proctorUserId: s.proctorUserId,
        requireLearnerSignature: s.requireLearnerSignature,
        requireCheckOut: s.requireCheckOut,
        status: s.status,
        checkInOpenedAt: s.checkInOpenedAt ?? null,
        checkOutOpenedAt: s.checkOutOpenedAt ?? null,
        closedAt: s.closedAt ?? null,
        note: s.note,
      },
      create: {
        ...s,
        qrSecret: randomBytes(32).toString('hex'),
        createdById: admin.id,
      },
    });
  }

  // 8. Seed OfflineAttendance records
  const attendanceSeeds = [
    // Session 1: 2 học viên đã đăng ký sẵn
    {
      sessionId: 'seed-offline-session-safety-1',
      userId: seededLearners[0].id,
      status: 'REGISTERED',
    },
    {
      sessionId: 'seed-offline-session-safety-1',
      userId: seededLearners[2].id,
      status: 'REGISTERED',
    },
    // Session 2: 3 học viên đã đăng ký sẵn
    {
      sessionId: 'seed-offline-session-safety-2',
      userId: seededLearners[0].id,
      status: 'REGISTERED',
    },
    {
      sessionId: 'seed-offline-session-safety-2',
      userId: seededLearners[1].id,
      status: 'REGISTERED',
    },
    {
      sessionId: 'seed-offline-session-safety-2',
      userId: seededLearners[4].id,
      status: 'REGISTERED',
    },
    // Session 3 (CHECK_IN_OPEN): kết hợp CHECKED_IN và REGISTERED
    {
      sessionId: 'seed-offline-session-retail-1',
      userId: seededLearners[0].id,
      status: 'CHECKED_IN',
      checkedInAt: new Date(now.getTime() - 35 * 60 * 1000),
      checkInMethod: 'QR',
    },
    {
      sessionId: 'seed-offline-session-retail-1',
      userId: seededLearners[1].id,
      status: 'CHECKED_IN',
      checkedInAt: new Date(now.getTime() - 30 * 60 * 1000),
      checkInMethod: 'MANUAL',
      note: 'Điểm danh thủ công tại lớp',
    },
    {
      sessionId: 'seed-offline-session-retail-1',
      userId: seededLearners[2].id,
      status: 'REGISTERED',
    },
    // Session 4 (CLOSED): CHECKED_OUT và ABSENT
    {
      sessionId: 'seed-offline-session-retail-2',
      userId: seededLearners[0].id,
      status: 'CHECKED_OUT',
      checkedInAt: new Date(now.getTime() - 3 * DAY + 5 * 60 * 1000),
      checkedOutAt: new Date(now.getTime() - 3 * DAY + 115 * 60 * 1000),
      checkInMethod: 'QR',
      checkOutMethod: 'QR',
    },
    {
      sessionId: 'seed-offline-session-retail-2',
      userId: seededLearners[1].id,
      status: 'CHECKED_OUT',
      checkedInAt: new Date(now.getTime() - 3 * DAY + 10 * 60 * 1000),
      checkedOutAt: new Date(now.getTime() - 3 * DAY + 118 * 60 * 1000),
      checkInMethod: 'QR',
      checkOutMethod: 'MANUAL',
    },
    {
      sessionId: 'seed-offline-session-retail-2',
      userId: seededLearners[3].id,
      status: 'ABSENT',
      note: 'Vắng không phép',
    },
  ];

  for (const att of attendanceSeeds) {
    await db.offlineAttendance.upsert({
      where: {
        sessionId_userId: { sessionId: att.sessionId, userId: att.userId },
      },
      update: {
        status: att.status,
        checkedInAt: att.checkedInAt ?? null,
        checkedOutAt: att.checkedOutAt ?? null,
        checkInMethod: att.checkInMethod ?? null,
        checkOutMethod: att.checkOutMethod ?? null,
        note: att.note ?? null,
      },
      create: {
        ...att,
        updatedById: instructor.id,
      },
    });
  }

  console.log('Seed offline sessions completed:', {
    orgUnits: Object.keys(unitByCode).length,
    learnersEnrolled: allLearners.length,
    offlineCourses: [safetyCourse.code, retailCourse.code],
    sessions: sessions.length,
    attendanceRecords: attendanceSeeds.length,
    demoPassword: DEMO_PASSWORD,
  });
}

main()
  .catch((err) => {
    console.error('Seed offline sessions failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
