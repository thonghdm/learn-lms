const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { JwtService } = require('@nestjs/jwt');
const { signSessionToken } = require('./test-auth-token.cjs');
const {
  INTERNAL_API_KEY_HEADER,
  resolveInternalApiKey,
} = require('../dist/auth/internal-api-key.guard');
async function verifyPhase3(app, db, secret) {
  const base = await app.getUrl();
  const internalKey = resolveInternalApiKey();
  const internalHeaders = internalKey
    ? { [INTERNAL_API_KEY_HEADER]: internalKey }
    : {};
  const system = await db.role.findFirstOrThrow({ where: { isSystemAdmin: true } });
  const admin = await db.user.create({
    data: {
      username: 'p3admin',
      email: 'p3admin@test.invalid',
      password: 'hash',
      role: 'admin',
      canAccessConsole: true,
      userRoles: { create: { roleId: system.id } },
      memberships: {
        create: { organizationId: 'default-academic', role: 'admin' },
      },
    },
  });
  const jwt = new JwtService({ secret });
  const token = await signSessionToken(db, jwt, { sub: admin.id });
  let checks = 0;
  const api = async (method, path, body, expected = 200, bearer = token) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...internalHeaders,
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await res.text();
    assert.equal(res.status, expected, `${method} ${path}: ${text}`);
    checks++;
    return text ? JSON.parse(text) : undefined;
  };
  const member = async (name, fields = {}) =>
    db.user.create({
      data: {
        username: name,
        email: `${name}@test.invalid`,
        password: 'hash',
        memberships: {
          create: { organizationId: 'default-academic', role: 'learner' },
        },
        ...fields,
      },
    });
  const viewer = await member('viewer');
  const viewerToken = await signSessionToken(db, jwt, { sub: viewer.id });
  await api('GET', '/admin/courses', undefined, 401, null);
  for (const path of [
    '/admin/courses',
    '/admin/programs',
    '/admin/programs/course-options',
    '/admin/course-assignments',
    '/admin/course-assignments/options',
    '/admin/enrollment-requests',
  ])
    await api('GET', path, undefined, 403, viewerToken);
  const tag = await db.tag.create({ data: { nameI18n: { en: 'Builder' } } });
  const tag2 = await db.tag.create({ data: { nameI18n: { en: 'Second' } } });
  const courseCertificate = await db.certificateTemplate.create({
    data: { nameI18n: { en: 'Course certificate' } },
  });
  const courseSurvey = await db.surveyTemplate.create({
    data: { nameI18n: { en: 'Course survey' }, status: 'ACTIVE',
      questionsJson: [{ id: randomUUID(), prompt: 'Course pace', type: 'RATING', required: true }] },
  });
  const courseBody = {
    title: 'Builder',
    description: 'Details',
    instructorId: admin.id,
    deliveryMode: 'OFFLINE',
    enrollmentMode: 'APPROVAL_REQUIRED',
    primaryLanguage: 'en',
    certificationEnabled: true,
    certificateTemplateId: courseCertificate.id,
    surveyTemplateId: courseSurvey.id,
    tagIds: [tag.id],
    imageUrl: '/images/test.png',
  };
  const course = await api('POST', '/admin/courses', courseBody, 201);
  const id = course.id;
  assert.equal(course.deliveryMode, 'OFFLINE');
  assert.equal(course.tags[0].id, tag.id);
  assert.equal(course.certificationEnabled, true);
  assert.ok(Array.isArray(await api('GET', '/admin/courses')));
  for (const filter of [
    `tagId=${tag.id}`,
    'deliveryMode=OFFLINE',
    'enrollmentMode=APPROVAL_REQUIRED',
    'primaryLanguage=en',
    'creationMethod=MANUAL',
  ]) {
    const result = await api('GET', `/admin/courses?paginated=true&${filter}`);
    assert.ok(result.items.some((c) => c.id === id));
  }
  await api('PATCH', `/admin/courses/${id}`, { deliveryMode: 'ONLINE' }, 400);
  await api(
    'PATCH',
    `/admin/courses/${id}`,
    { tagIds: [randomUUID()], title: 'Must roll back' },
    400,
  );
  assert.equal(
    (await db.course.findUnique({ where: { id } })).title,
    'Builder',
  );
  const patched = await api('PATCH', `/admin/courses/${id}`, {
    tagIds: [tag2.id],
    status: 'PUBLISHED',
    enrollmentMode: 'PUBLIC',
  });
  assert.equal(patched.tags[0].id, tag2.id);
  assert.equal(patched.isPublic, false);
  assert.ok(patched.publishedAt);
  const publishedAt = patched.publishedAt;
  await api('PATCH', `/admin/courses/${id}/status`, { status: 'DRAFT' });
  assert.equal(
    (await api('PATCH', `/admin/courses/${id}/status`, { status: 'PUBLISHED' }))
      .publishedAt,
    publishedAt,
  );
  await api('PUT', '/admin/courses/learner-order', { orderedIds: [id] });
  await api(
    'PUT',
    '/admin/courses/learner-order',
    { orderedIds: [id, id] },
    400,
  );
  await api(
    'POST',
    `/admin/courses/${id}/chapters`,
    { title: 'Invalid', videoCompletionPercent: 101 },
    400,
  );
  await api(
    'POST',
    `/admin/courses/${id}/chapters`,
    { title: 'Invalid', primaryMediaId: randomUUID() },
    400,
  );
  const ch = await api(
    'POST',
    `/admin/courses/${id}/chapters`,
    {
      title: 'Chapter one',
      description: 'Intro',
      content: 'Long content',
      minReadMinutes: 3,
      videoCompletionPercent: 80,
      glossaryJson: [{ term: 'Term', definition: 'Meaning' }],
    },
    201,
  );
  const ch2 = await api(
    'POST',
    `/admin/courses/${id}/chapters`,
    { title: 'Chapter two' },
    201,
  );
  await api(
    'PUT',
    `/admin/courses/${id}/chapters/reorder`,
    { orderedIds: [ch.id] },
    400,
  );
  await api('PUT', `/admin/courses/${id}/chapters/reorder`, {
    orderedIds: [ch2.id, ch.id],
  });
  let detail = await api('GET', `/admin/courses/${id}`);
  assert.equal(detail.lessons[0].id, ch2.id);
  assert.equal(detail.unvectorizedCount, 2);
  assert.equal(detail.quizJson, undefined);
  const analysis = await api('POST', `/admin/courses/${id}/analyze-content`, {}, 201);
  assert.equal(analysis.analyzedCount, 2);
  assert.ok(analysis.estimatedTokens > 0);
  assert.equal(analysis.estimatedPoints, analysis.estimatedTokens / 10000);
  assert.equal(
    (await api('POST', `/admin/courses/${id}/vectorize`, {}, 201))
      .vectorizedCount,
    0,
  );
  let updated = await api('PATCH', `/admin/courses/${id}/chapters/${ch.id}`, {
    minReadMinutes: 5,
  });
  assert.ok(updated.vectorizedAt);
  updated = await api('PATCH', `/admin/courses/${id}/chapters/${ch.id}`, {
    content: 'Changed content',
  });
  assert.equal(updated.vectorizedAt, null);
  assert.notEqual(updated.contentHash, ch.contentHash);
  assert.equal((await api('GET', `/admin/courses/${id}`)).unvectorizedCount, 1);
  assert.equal(
    (await api('POST', `/admin/courses/${id}/vectorize`, {}, 201))
      .vectorizedCount,
    1,
  );
  const usage = await api('GET', `/admin/courses/${id}/ai-usage`);
  assert.equal(usage.logs.length, 2);
  assert.ok(usage.byFeature.VECTORIZE.totalTokens > 0);
  await api(
    'PATCH',
    `/admin/courses/${id}/homework`,
    { homeworkGraderIds: [randomUUID()] },
    400,
  );
  const hw = await api('PATCH', `/admin/courses/${id}/homework`, {
    homeworkEnabled: true,
    homeworkPrompt: 'Submit work',
    homeworkDueAt: '2027-01-01T00:00:00.000Z',
    homeworkRequiredForCompletion: true,
    homeworkAllowResubmitBeforeReview: false,
    homeworkResubmitDays: 4,
    homeworkGraderIds: [admin.id],
  });
  assert.equal(hw.homeworkPrompt, 'Submit work');
  assert.deepEqual(hw.homeworkGraderIds, [admin.id]);
  await api('DELETE', `/admin/courses/${id}/chapters/${ch2.id}`);
  await api(
    'PATCH',
    `/admin/courses/${id}/chapters/${ch2.id}`,
    { title: 'gone' },
    404,
  );
  const other = await api(
    'POST',
    '/admin/courses',
    { ...courseBody, title: 'Other', tagIds: [] },
    201,
  );
  await api('PATCH', `/admin/courses/${other.id}/status`, { status: 'PUBLISHED' });
  await api('PATCH', `/admin/courses/${id}`, { enrollmentMode: 'PUBLIC' });
  await db.course.updateMany({ where: { id: { in: [id, other.id] } }, data: { isPublic: true } });
  const program = await api(
    'POST',
    '/admin/programs',
    {
      code: 'track',
      title: 'Program',
      coverUrl: '/images/program.png',
      staged: true,
      electiveCreditsRequired: 3,
      courses: [
        { courseId: other.id, order: 2, isRequired: false },
        { courseId: id, order: 1 },
      ],
    },
    201,
  );
  assert.equal(program.courses[0].courseId, id);
  assert.equal(program._count.courses, 2);
  assert.equal(program.staged, true);
  assert.equal(program.electiveCreditsRequired, 3);
  for (const electiveCreditsRequired of [-1, 501, 1.5])
    await api(
      'POST',
      '/admin/programs',
      { title: 'Invalid elective threshold', electiveCreditsRequired },
      400,
    );
  await api(
    'POST',
    '/admin/programs',
    { title: 'Unknown certificate', certificateTemplateId: randomUUID() },
    400,
  );
  const boundaryProgram = await api(
    'POST',
    '/admin/programs',
    { title: 'Boundary threshold', electiveCreditsRequired: 0 },
    201,
  );
  assert.equal(boundaryProgram.electiveCreditsRequired, 0);
  const maxBoundaryProgram = await api(
    'PATCH',
    `/admin/programs/${boundaryProgram.id}`,
    { electiveCreditsRequired: 500 },
  );
  assert.equal(maxBoundaryProgram.electiveCreditsRequired, 500);
  await api('DELETE', `/admin/programs/${boundaryProgram.id}`);
  await api(
    'POST',
    '/admin/programs',
    { title: 'Bad', courses: [{ courseId: id }, { courseId: id }] },
    400,
  );
  await api('PATCH', `/admin/programs/${program.id}`, {
    title: 'Updated program',
    status: 'PUBLISHED',
  });
  assert.equal(
    (await api('GET', `/admin/programs/${program.id}`)).title,
    'Updated program',
  );
  assert.equal(
    (await api('GET', '/admin/programs?search=Updated&status=PUBLISHED')).items
      .length,
    1,
  );
  assert.equal(
    (await api('GET', '/admin/programs?search=TRACK')).items[0].id,
    program.id,
  );
  const certificateTemplate = await db.certificateTemplate.create({
    data: { nameI18n: { en: 'Program certificate' } },
  });
  const configuredProgram = await api(
    'PATCH',
    `/admin/programs/${program.id}`,
    {
      description: 'Program description',
      enrollmentMode: 'APPROVAL_REQUIRED',
      certificateTemplateId: certificateTemplate.id,
    },
  );
  assert.equal(configuredProgram.description, 'Program description');
  assert.equal(configuredProgram.enrollmentMode, 'APPROVAL_REQUIRED');
  assert.equal(
    configuredProgram.certificateTemplateId,
    certificateTemplate.id,
  );
  assert.equal(
    (await api('PATCH', `/admin/programs/${program.id}/pin`, { pinned: true }))
      .pinned,
    true,
  );
  assert.equal(
    (await api('PATCH', `/admin/programs/${program.id}/pin`, { pinned: false }))
      .pinned,
    false,
  );
  await api('PATCH', `/admin/programs/${program.id}/pin`, { pinned: true });

  const relatedDraft = await api(
    'POST',
    '/admin/programs',
    { title: 'Course match draft', courses: [{ courseId: id }] },
    201,
  );
  const archivedProgram = await api(
    'POST',
    '/admin/programs',
    { title: 'Ordering tail', status: 'ARCHIVED' },
    201,
  );
  const duplicate = await api(
    'POST',
    `/admin/programs/${program.id}/duplicate`,
    undefined,
    201,
  );
  assert.equal(duplicate.code, null);
  assert.equal(duplicate.title, 'Updated program');
  assert.equal(duplicate.status, 'DRAFT');
  assert.equal(duplicate.learnerOrder, 0);
  assert.equal(duplicate.pinned, true);
  assert.equal(duplicate.staged, true);
  assert.equal(duplicate.electiveCreditsRequired, 3);
  assert.equal(duplicate.description, 'Program description');
  assert.equal(duplicate.coverUrl, '/images/program.png');
  assert.equal(duplicate.enrollmentMode, 'APPROVAL_REQUIRED');
  assert.equal(duplicate.certificateTemplateId, certificateTemplate.id);
  assert.deepEqual(
    duplicate.courses.map(({ courseId, order, isRequired }) => ({
      courseId,
      order,
      isRequired,
    })),
    [
      { courseId: id, order: 1, isRequired: true },
      { courseId: other.id, order: 2, isRequired: false },
    ],
  );
  await api('PATCH', `/admin/programs/${program.id}/pin`, { pinned: false });

  const searchResults = await api(
    'GET',
    '/admin/programs?search=Builder&status=PUBLISHED',
  );
  assert.equal(searchResults.items.length, 1);
  assert.equal(searchResults.items[0].id, program.id);
  assert.deepEqual(searchResults.counts, {
    DRAFT: 2,
    PUBLISHED: 1,
    ARCHIVED: 0,
    total: 3,
  });
  assert.equal(searchResults.pagination.total, 1);
  const listProgram = searchResults.items[0];
  assert.deepEqual(
    {
      requiredCount: listProgram.requiredCount,
      electiveCount: listProgram.electiveCount,
      totalCourses: listProgram.totalCourses,
    },
    { requiredCount: 1, electiveCount: 1, totalCourses: 2 },
  );
  assert.deepEqual(Object.keys(listProgram.courses[0].course).sort(), [
    'id',
    'status',
    'title',
  ]);
  assert.deepEqual(
    listProgram.courses.map(({ courseId, order }) => ({ courseId, order })),
    [
      { courseId: id, order: 1 },
      { courseId: other.id, order: 2 },
    ],
  );
  const courseOptions = await api(
    'GET',
    '/admin/programs/course-options',
  );
  const builderOption = courseOptions.find((option) => option.id === id);
  assert.ok(builderOption);
  assert.deepEqual(Object.keys(builderOption).sort(), [
    'code',
    'id',
    'status',
    'tags',
    'title',
  ]);
  assert.deepEqual(builderOption.tags, [
    { id: tag2.id, nameI18n: tag2.nameI18n },
  ]);
  const assignmentCourseOptions = await api(
    'GET',
    '/admin/course-assignments/options',
  );
  const assignmentCourse = assignmentCourseOptions.courses.find(
    (option) => option.id === id,
  );
  assert.ok(assignmentCourse);
  assert.equal(assignmentCourse.status, 'PUBLISHED');
  assert.equal(assignmentCourse.coverUrl, '/images/test.png');
  assert.equal(assignmentCourse.lessonCount, 1);
  assert.deepEqual(assignmentCourse.tags, [
    { id: tag2.id, nameI18n: tag2.nameI18n },
  ]);
  const assignmentProgramOptions = await api(
    'GET',
    '/admin/course-assignments/options?type=program',
  );
  const assignmentProgramStatuses = assignmentProgramOptions.programs.map(
    (option) => option.status,
  );
  assert.ok(assignmentProgramStatuses.includes('DRAFT'));
  assert.ok(assignmentProgramStatuses.includes('PUBLISHED'));
  assert.ok(!assignmentProgramStatuses.includes('ARCHIVED'));

  const timestampTie = new Date('2026-01-01T00:00:00.000Z');
  await db.learningProgram.updateMany({
    where: { id: { in: [program.id, relatedDraft.id, archivedProgram.id] } },
    data: { pinned: false, learnerOrder: 0, updatedAt: timestampTie },
  });
  await db.learningProgram.update({
    where: { id: relatedDraft.id },
    data: { updatedAt: new Date('2026-01-02T00:00:00.000Z') },
  });
  const timestampSorted = await api('GET', '/admin/programs');
  assert.deepEqual(
    timestampSorted.items.map(({ id: programId }) => programId),
    [
      duplicate.id,
      relatedDraft.id,
      ...[program.id, archivedProgram.id].sort(),
    ],
  );

  const allProgramIds = (await db.learningProgram.findMany({
    select: { id: true },
  })).map(({ id: programId }) => programId);
  const orderedProgramIds = [
    program.id,
    relatedDraft.id,
    archivedProgram.id,
    duplicate.id,
  ];
  assert.deepEqual([...allProgramIds].sort(), [...orderedProgramIds].sort());
  const reordered = await api('PATCH', '/admin/programs/reorder', {
    orderedIds: orderedProgramIds,
  });
  assert.deepEqual(reordered.orderedIds, orderedProgramIds);
  const orderedList = await api('GET', '/admin/programs');
  assert.deepEqual(
    orderedList.items.map(({ id: programId }) => programId),
    [duplicate.id, program.id, relatedDraft.id, archivedProgram.id],
  );
  const orderBeforeInvalidRequests = await db.learningProgram.findMany({
    select: { id: true, learnerOrder: true },
    orderBy: { id: 'asc' },
  });
  await api(
    'PATCH',
    '/admin/programs/reorder',
    { orderedIds: [program.id, program.id, relatedDraft.id, archivedProgram.id] },
    400,
  );
  await api(
    'PATCH',
    '/admin/programs/reorder',
    { orderedIds: [program.id, relatedDraft.id] },
    400,
  );
  await api(
    'PATCH',
    '/admin/programs/reorder',
    {
      orderedIds: [
        program.id,
        relatedDraft.id,
        archivedProgram.id,
        randomUUID(),
      ],
    },
    404,
  );
  assert.deepEqual(
    await db.learningProgram.findMany({
      select: { id: true, learnerOrder: true },
      orderBy: { id: 'asc' },
    }),
    orderBeforeInvalidRequests,
  );
  await api('DELETE', `/admin/programs/${duplicate.id}`);
  await api('DELETE', `/admin/programs/${relatedDraft.id}`);
  await api('DELETE', `/admin/programs/${archivedProgram.id}`);

  const parent = await db.orgUnit.create({
    data: { code: 'P3P', nameI18n: { en: 'Parent' } },
  });
  const child = await db.orgUnit.create({
    data: { code: 'P3C', nameI18n: { en: 'Child' }, parentId: parent.id },
  });
  const role = await db.role.create({
    data: {
      code: 'P3ROLE',
      nameI18n: { en: 'Role' },
      level: 5,
      permissions: {},
    },
  });
  const u1 = await member('child-user', { orgUnitId: child.id });
  const u2 = await member('role-user', {
    userRoles: { create: { roleId: role.id } },
  });
  const inactive = await member('inactive', {
    active: false,
    orgUnitId: child.id,
  });
  const targetOptions = await api(
    'GET',
    '/admin/course-assignments/options?type=course',
  );
  assert.equal(
    targetOptions.orgUnits.find((unit) => unit.id === parent.id).memberCount,
    1,
  );
  assert.equal(
    targetOptions.orgUnits.find((unit) => unit.id === child.id).memberCount,
    1,
  );
  assert.equal(
    targetOptions.roles.find((option) => option.id === role.id).memberCount,
    1,
  );
  const targetUser = targetOptions.users.find((user) => user.id === u1.id);
  assert.equal(targetUser.orgUnitId, child.id);
  assert.ok(targetUser.orgUnitPathIds.includes(parent.id));
  assert.ok(Array.isArray(targetUser.roleIds));
  assert.equal(
    targetOptions.users.some((user) => user.id === inactive.id),
    false,
  );
  await api(
    'POST',
    '/admin/course-assignments',
    {
      courseId: id,
      programId: program.id,
      targetType: 'GROUP',
      orgUnitIds: [parent.id],
    },
    400,
  );
  await api(
    'POST',
    '/admin/course-assignments',
    { courseId: id, targetType: 'GROUP', orgUnitIds: [randomUUID()] },
    400,
  );
  await api(
    'POST',
    '/admin/course-assignments',
    {
      courseId: id,
      targetType: 'GROUP',
      userIds: [viewer.id],
    },
    400,
  );
  await api(
    'POST',
    '/admin/course-assignments',
    {
      courseId: id,
      targetType: 'INDIVIDUAL',
      orgUnitIds: [parent.id],
    },
    400,
  );
  await api(
    'POST',
    '/admin/course-assignments',
    {
      courseId: id,
      courseIds: [other.id],
      targetType: 'INDIVIDUAL',
      userIds: [viewer.id],
    },
    400,
  );
  await api(
    'POST',
    '/admin/course-assignments',
    {
      courseIds: [id],
      programIds: [program.id],
      targetType: 'INDIVIDUAL',
      userIds: [viewer.id],
    },
    400,
  );
  await api(
    'POST',
    '/admin/course-assignments',
    {
      courseIds: [id, id],
      targetType: 'INDIVIDUAL',
      userIds: [viewer.id],
    },
    400,
  );
  await api(
    'POST',
    '/admin/course-assignments',
    {
      courseIds: Array.from({ length: 101 }, () => randomUUID()),
      targetType: 'INDIVIDUAL',
      userIds: [viewer.id],
    },
    400,
  );
  const asset = await db.mediaAsset.create({
    data: {
      originalName: 'used.txt',
      storageKey: randomUUID() + '.txt',
      mimeType: 'text/plain',
      sizeBytes: 5n,
    },
  });
  await api('PATCH', `/admin/courses/${id}/chapters/${ch.id}`, {
    primaryMediaId: asset.id,
  });
  detail = await api('GET', `/admin/courses/${id}`);
  assert.equal(detail.lessons[0].primaryMedia.sizeBytes, 5);
  assert.equal(
    (await api('GET', '/admin/media')).assets.find((a) => a.id === asset.id)
      .inUse,
    true,
  );
  await api('DELETE', `/admin/media/assets/${asset.id}`, undefined, 409);
  await api('PATCH', `/admin/courses/${id}/chapters/${ch.id}`, {
    primaryMediaId: null,
    attachmentMediaIds: [asset.id],
  });
  await api('DELETE', `/admin/media/assets/${asset.id}`, undefined, 409);
  await api('PATCH', `/admin/courses/${id}/chapters/${ch.id}`, {
    attachmentMediaIds: [],
  });
  const beforeHash = (await db.lesson.findUnique({ where: { id: ch.id } }))
    .contentHash;
  const normalized = await api(
    'PATCH',
    `/admin/courses/${id}/chapters/${ch.id}`,
    { content: '  Changed   content  ' },
  );
  assert.equal(normalized.contentHash, beforeHash);
  const description = await api(
    'PATCH',
    `/admin/courses/${id}/chapters/${ch.id}`,
    { description: 'New description' },
  );
  assert.notEqual(description.contentHash, beforeHash);
  assert.equal(description.vectorizedAt, null);
  const glossary = await api(
    'PATCH',
    `/admin/courses/${id}/chapters/${ch.id}`,
    { glossaryJson: [{ term: 'New', definition: 'Definition' }] },
  );
  assert.notEqual(glossary.contentHash, description.contentHash);
  const assigned = await api(
    'POST',
    '/admin/course-assignments',
    {
      programId: program.id,
      targetType: 'GROUP',
      orgUnitIds: [parent.id],
      roleIds: [role.id],
      userIds: [viewer.id, u1.id],
      policy: 'AUTO_ENROLL',
    },
    201,
  );
  assert.equal(assigned.enrolledCount, 4);
  assert.equal(await db.enrollment.count({ where: { userId: viewer.id } }), 0);
  assert.equal(await db.enrollment.count({ where: { userId: u1.id } }), 2);
  assert.equal(await db.enrollment.count({ where: { userId: u2.id } }), 2);
  assert.equal(
    await db.enrollment.count({ where: { userId: inactive.id } }),
    0,
  );
  assert.equal(await db.enrollment.count(), 4);
  const rules = await api(
    'GET',
    '/admin/course-assignments?type=program&search=Updated',
  );
  assert.equal(rules.items[0].matchedUserCount, 2);
  assert.equal(rules.items[0].targets.orgUnits[0].id, parent.id);
  await api('DELETE', `/admin/programs/${program.id}`, undefined, 409);
  await api('DELETE', `/admin/courses/${id}`, undefined, 409);
  await api('DELETE', `/admin/course-assignments/${assigned.rule.id}`);
  assert.equal(await db.enrollment.count(), 4);
  const self = await api(
    'POST',
    '/admin/course-assignments',
    {
      courseId: id,
      targetType: 'INDIVIDUAL',
      userIds: [admin.id],
      policy: 'SELF_ENROLL',
    },
    201,
  );
  assert.equal(self.enrolledCount, 0);
  await api('DELETE', `/admin/course-assignments/${self.rule.id}`);
  const bulkLearner = await member('bulk-learner');
  const bulkCourses = await api(
    'POST',
    '/admin/course-assignments',
    {
      courseIds: [id, other.id],
      targetType: 'INDIVIDUAL',
      userIds: [bulkLearner.id],
      policy: 'AUTO_ENROLL',
    },
    201,
  );
  assert.equal(bulkCourses.createdCount, 2);
  assert.equal(bulkCourses.matchedUserCount, 1);
  assert.equal(bulkCourses.enrolledCount, 2);
  assert.equal(bulkCourses.rules.length, 2);
  assert.equal(bulkCourses.rule, undefined);
  const bulkRuleList = await api(
    'GET',
    '/admin/course-assignments?type=course&pageSize=10',
  );
  const bulkRuleIds = new Set(bulkCourses.rules.map(({ id: ruleId }) => ruleId));
  const listedBulkRules = bulkRuleList.items.filter(({ id: ruleId }) =>
    bulkRuleIds.has(ruleId),
  );
  assert.equal(listedBulkRules.length, 2);
  assert.ok(
    listedBulkRules.every(
      (rule) =>
        rule.matchedUserCount === 1 &&
        rule.targets.users.some((user) => user.id === bulkLearner.id),
    ),
  );
  for (const rule of bulkCourses.rules)
    await api('DELETE', `/admin/course-assignments/${rule.id}`);
  const emptyProgram = await api(
    'POST',
    '/admin/programs',
    { title: 'Bulk empty program' },
    201,
  );
  const bulkPrograms = await api(
    'POST',
    '/admin/course-assignments',
    {
      programIds: [program.id, emptyProgram.id],
      targetType: 'INDIVIDUAL',
      userIds: [admin.id],
      policy: 'SELF_ENROLL',
    },
    201,
  );
  assert.equal(bulkPrograms.createdCount, 2);
  assert.equal(bulkPrograms.matchedUserCount, 1);
  assert.equal(bulkPrograms.enrolledCount, 0);
  assert.deepEqual(
    new Set(bulkPrograms.rules.map(({ programId }) => programId)),
    new Set([program.id, emptyProgram.id]),
  );
  for (const rule of bulkPrograms.rules)
    await api('DELETE', `/admin/course-assignments/${rule.id}`);
  await api('DELETE', `/admin/programs/${emptyProgram.id}`);
  const request = await db.enrollmentRequest.create({
    data: { userId: admin.id, programId: program.id, reason: 'Please' },
  });
  await api('DELETE', `/admin/programs/${program.id}`, undefined, 409);
  const approved = await api(
    'POST',
    `/admin/enrollment-requests/${request.id}/approve`,
    { reviewNote: 'Yes' },
    201,
  );
  assert.equal(approved.status, 'APPROVED');
  assert.equal(approved.reviewer.id, admin.id);
  assert.equal(approved.user.password, undefined);
  assert.deepEqual(
    (await db.enrollment.findMany({
      where: { userId: admin.id },
      select: { courseId: true },
    })).map(({ courseId }) => courseId),
    [id],
  );
  await api(
    'POST',
    `/admin/enrollment-requests/${request.id}/approve`,
    {},
    409,
  );
  await api('POST', `/admin/enrollment-requests/${request.id}/reject`, {}, 409);
  const rejectedRequest = await db.enrollmentRequest.findFirstOrThrow({
    where: { userId: admin.id, courseId: other.id, status: 'PENDING' },
  });
  const rejected = await api(
    'POST',
    `/admin/enrollment-requests/${rejectedRequest.id}/reject`,
    { reviewNote: 'No' },
    201,
  );
  assert.equal(rejected.status, 'REJECTED');
  await api(
    'POST',
    `/admin/enrollment-requests/${rejectedRequest.id}/reject`,
    {},
    409,
  );
  assert.equal(
    (
      await api(
        'GET',
        '/admin/enrollment-requests?status=REJECTED&search=p3admin',
      )
    ).items.length,
    1,
  );
  await api('DELETE', `/admin/programs/${program.id}`, undefined, 409);
  assert.equal(
    (await db.enrollmentRequest.findUnique({ where: { id: request.id } }))
      .status,
    'APPROVED',
  );
  const organization = await db.organization.create({
    data: { name: 'Private' },
  });
  const privateCourse = await db.course.create({
    data: {
      title: 'Private',
      price: 0,
      authorId: admin.id,
      organizationId: organization.id,
    },
  });
  const privateCourseOptions = await api(
    'GET',
    '/admin/programs/course-options',
  );
  assert.equal(
    privateCourseOptions.some((option) => option.id === privateCourse.id),
    false,
  );
  const privateProgram = await db.learningProgram.create({
    data: {
      title: 'Private assignment program',
      courses: { create: { courseId: privateCourse.id } },
    },
  });
  const assignmentOptionsWithPrivateCourse = await api(
    'GET',
    '/admin/course-assignments/options',
  );
  assert.equal(
    assignmentOptionsWithPrivateCourse.courses.some(
      (option) => option.id === privateCourse.id,
    ),
    false,
  );
  const assignmentOptionsWithPrivateProgram = await api(
    'GET',
    '/admin/course-assignments/options?type=program',
  );
  assert.equal(
    assignmentOptionsWithPrivateProgram.programs.some(
      (option) => option.id === privateProgram.id,
    ),
    false,
  );
  const privateLesson = await db.lesson.create({
    data: { title: 'Private', order: 0, courseId: privateCourse.id },
  });
  for (const [method, suffix, body] of [
    ['GET', '', undefined],
    ['PATCH', '', { title: 'Hack' }],
    ['POST', '/chapters', { title: 'Hack' }],
    ['PATCH', '/homework', { homeworkEnabled: true }],
    ['POST', '/vectorize', {}],
    ['GET', '/ai-usage', undefined],
    ['PUT', '/chapters/reorder', { orderedIds: [] }],
  ])
    await api(method, `/admin/courses/${privateCourse.id}${suffix}`, body, 404);
  await api(
    'PATCH',
    `/admin/lessons/${privateLesson.id}`,
    { title: 'Hack' },
    404,
  );
  await api(
    'PATCH',
    `/admin/lessons/${privateLesson.id}`,
    { courseId: id },
    404,
  );
  await api(
    'PUT',
    '/admin/courses/learner-order',
    { orderedIds: [id, privateCourse.id] },
    404,
  );
  await api(
    'POST',
    '/admin/programs',
    { title: 'Hack', courses: [{ courseId: privateCourse.id }] },
    404,
  );
  await api(
    'POST',
    '/admin/course-assignments',
    {
      courseId: privateCourse.id,
      targetType: 'INDIVIDUAL',
      userIds: [admin.id],
    },
    404,
  );
  await api(
    'POST',
    '/admin/course-assignments',
    {
      programId: privateProgram.id,
      targetType: 'INDIVIDUAL',
      userIds: [admin.id],
    },
    404,
  );
  const privateRequest = await db.enrollmentRequest.create({
    data: { userId: admin.id, courseId: privateCourse.id },
  });
  await api(
    'POST',
    `/admin/enrollment-requests/${privateRequest.id}/approve`,
    {},
    404,
  );
  const delegated = await db.role.create({
    data: {
      code: 'P3DELEGATED',
      nameI18n: { en: 'Editor' },
      level: 3,
      permissions: {
        course: { view: true, update: true },
        course_homework: { update: false },
      },
    },
  });
  await db.user.update({
    where: { id: viewer.id },
    data: {
      canAccessConsole: true,
      userRoles: { create: { roleId: delegated.id } },
    },
  });
  await api(
    'PATCH',
    `/admin/courses/${id}`,
    { title: 'Delegated update' },
    200,
    viewerToken,
  );
  await api(
    'PATCH',
    `/admin/courses/${id}/homework`,
    { homeworkEnabled: false },
    403,
    viewerToken,
  );
  const mediaProgram = await api(
    'POST',
    '/admin/programs',
    { title: 'Media program', coverUrl: `/media/assets/${asset.id}` },
    201,
  );
  await api(
    'POST',
    `/admin/programs/${mediaProgram.id}/duplicate`,
    undefined,
    403,
    viewerToken,
  );
  await api('DELETE', `/admin/media/assets/${asset.id}`, undefined, 409);
  assert.equal(
    (await api('GET', '/admin/media')).assets.find((a) => a.id === asset.id)
      .inUse,
    true,
  );
  await api('DELETE', `/admin/programs/${mediaProgram.id}`);
  const concurrentRequest = await db.enrollmentRequest.create({
    data: { userId: admin.id, courseId: id },
  });
  const reviewResponses = await Promise.all(
    ['approve', 'reject'].map((action) =>
      fetch(
        `${base}/admin/enrollment-requests/${concurrentRequest.id}/${action}`,
        {
          method: 'POST',
          headers: {
            ...internalHeaders,
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: '{}',
        },
      ),
    ),
  );
  assert.deepEqual(reviewResponses.map((r) => r.status).sort(), [201, 409]);
  checks++;
  for (const body of [
    { title: null },
    { tagIds: null },
    { enrollmentMode: null },
  ])
    await api('PATCH', `/admin/courses/${id}`, body, 400);
  await api(
    'PATCH',
    `/admin/courses/${id}/chapters/${ch.id}`,
    { title: null },
    400,
  );
  await api(
    'PATCH',
    `/admin/courses/${id}/homework`,
    { homeworkEnabled: null },
    400,
  );
  await api('PATCH', `/admin/courses/${id}`, { tagIds: [] });
  assert.equal(await db.courseTag.count({ where: { courseId: id } }), 0);
  await db.enrollment.update({
    where: { userId_courseId: { userId: u1.id, courseId: id } },
    data: { progress: 75, status: 'ACTIVE' },
  });
  const repeat = await api(
    'POST',
    '/admin/course-assignments',
    {
      courseId: id,
      targetType: 'INDIVIDUAL',
      userIds: [u1.id],
      policy: 'AUTO_ENROLL',
    },
    201,
  );
  assert.equal(repeat.enrolledCount, 1);
  assert.equal(
    (
      await db.enrollment.findUnique({
        where: { userId_courseId: { userId: u1.id, courseId: id } },
      })
    ).progress,
    75,
  );
  await api('DELETE', `/admin/course-assignments/${repeat.rule.id}`);
  const replace = await api(
    'POST',
    '/admin/programs',
    { title: 'Replace courses', courses: [{ courseId: id }] },
    201,
  );
  const replaced = await api('PATCH', `/admin/programs/${replace.id}`, {
    courses: [{ courseId: other.id }],
  });
  assert.equal(replaced.courses[0].courseId, other.id);
  await api('DELETE', `/admin/programs/${replace.id}`);
  const disposable = await api(
    'POST',
    '/admin/programs',
    { title: 'Disposable' },
    201,
  );
  await api('DELETE', `/admin/programs/${disposable.id}`);
  return checks;
}
module.exports = { verifyPhase3 };
