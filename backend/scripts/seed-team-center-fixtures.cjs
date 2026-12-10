const { createHash } = require('node:crypto');
const path = require('node:path');

// Stable UUIDs keep repeated seeds from duplicating rows. Only fixture-owned records are updated.
function fixtureId(key) {
  const hex = createHash('sha256').update(`team-center-phase1:${key}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
async function seedTeamCenterFixtures(db) {
  const id = fixtureId;
  await db.organization.upsert({ where: { id: 'default-academic' }, update: {}, create: { id: 'default-academic', name: 'Academic Learning', modules: JSON.stringify(['certifications']) } });
  const users = {}, units = {}, courses = {};
  const upsert = (model, key, data) => db[model].upsert({ where: { id: id(key) }, update: data, create: { id: id(key), ...data } });
  const user = async (username, unit) => {
    const u = await upsert('user', `user:${username}`, { username, email: `${username}@team-fixture.invalid`, employeeCode: `TC_${username}`, password: '!fixture-login-disabled', active: true, orgUnitId: unit?.id ?? null });
    await db.membership.upsert({ where: { organizationId_userId: { userId: u.id, organizationId: 'default-academic' } }, update: { active: true }, create: { userId: u.id, organizationId: 'default-academic', role: 'student', active: true } });
    users[username] = u; return u;
  };
  for (const name of ['mgr_hq', 'mgr_north', 'mgr_south', 'mgr_multi']) await user(name);
  const names = {
    HQ: ['Trụ sở chính', 'Headquarters', '總部'], REGION_NORTH: ['Miền Bắc', 'North', '北區'], REGION_SOUTH: ['Miền Nam', 'South', '南區'],
    AREA_HN: ['Khu vực Hà Nội', 'Hanoi area', '河內區'], AREA_HP: ['Khu vực Hải Phòng', 'Haiphong area', '海防區'], AREA_HCM: ['Khu vực Hồ Chí Minh', 'Ho Chi Minh area', '胡志明區'],
  };
  const topology = [
    ['HQ', null, 'mgr_hq'], ['REGION_NORTH', 'HQ', 'mgr_north'], ['REGION_SOUTH', 'HQ', 'mgr_south'],
    ['AREA_HN', 'REGION_NORTH', 'mgr_multi'], ['AREA_HP', 'REGION_NORTH'], ['AREA_HCM', 'REGION_SOUTH'],
    ['STORE_01', 'AREA_HN'], ['STORE_02', 'AREA_HN'], ['STORE_03', 'AREA_HP'], ['STORE_04', 'AREA_HCM', 'mgr_multi'],
  ];
  for (const [index, [code, parent, manager]] of topology.entries()) {
    const n = names[code] ?? [code, code, code];
    units[code] = await upsert('orgUnit', `unit:${code}`, { code: `TC_${code}`, nameI18n: { vi: n[0], en: n[1], 'zh-TW': n[2] }, parentId: parent ? units[parent].id : null, managerUserId: manager ? users[manager].id : null, active: true, sortOrder: index });
  }
  await user('mgr_hq', units.HQ); await user('staff_plain', units.HQ); await user('staff_hq', units.HQ);
  await user('mgr_north', units.REGION_NORTH); await user('mgr_south', units.REGION_SOUTH);
  for (const [code, count] of [['STORE_01', 5], ['STORE_02', 2], ['STORE_03', 0], ['STORE_04', 4]])
    for (let i = 1; i <= count; i++) await user(`${code.toLowerCase()}_${i}`, units[code]);
  const staff = Object.values(users).filter(u => u.orgUnitId);
  for (const code of ['COURSE_A', 'COURSE_B']) courses[code] = await upsert('course', `course:${code}`, { code: `TC_${code}`, title: code, price: 0, authorId: users.mgr_hq.id, organizationId: 'default-academic', status: 'PUBLISHED', isPublic: true, homeworkEnabled: code === 'COURSE_A', certificationEnabled: true });
  const lessons = [];
  for (let i = 1; i <= 2; i++) lessons.push(await upsert('lesson', `lesson:${i}`, { title: `Lesson ${i}`, order: i, courseId: courses.COURSE_A.id }));
  const homework = await upsert('homeworkAssignment', 'homework', { courseId: courses.COURSE_A.id, title: 'Required homework', prompt: 'Submit evidence', status: 'PUBLISHED', requiredForCompletion: true });
  const dueAt = new Date('2020-01-01T00:00:00Z');
  const rule = await upsert('courseAssignmentRule', 'rule', { courseId: courses.COURSE_B.id, targetType: 'GROUP', orgUnitIds: [units.HQ.id], policy: 'AUTO_ENROLL', dueAt });
  for (const u of staff) for (const c of Object.values(courses)) {
    const b = c.id === courses.COURSE_B.id;
    await db.enrollment.upsert({ where: { userId_courseId: { userId: u.id, courseId: c.id } }, update: {}, create: { id: id(`enroll:${u.id}:${c.id}`), userId: u.id, courseId: c.id, status: 'ACTIVE', progress: 0, dueAt: b ? dueAt : null, assignmentRuleId: b ? rule.id : null } });
  }
  // Both watched all lessons. The first remains incomplete until homework is approved.
  for (const [name, status] of [['store_01_1', 'SUBMITTED'], ['store_01_2', 'APPROVED']]) {
    const u = users[name];
    await db.enrollment.update({ where: { userId_courseId: { userId: u.id, courseId: courses.COURSE_A.id } }, data: { progress: 100 } });
    for (const l of lessons) await db.videoProgress.upsert({ where: { userId_lessonId: { userId: u.id, lessonId: l.id } }, update: {}, create: { id: id(`video:${u.id}:${l.id}`), userId: u.id, courseId: courses.COURSE_A.id, lessonId: l.id, completed: true, viewCount: 3, watchTime: 120 } });
    await db.homeworkSubmission.upsert({ where: { assignmentId_userId: { assignmentId: homework.id, userId: u.id } }, update: {}, create: { id: id(`submission:${name}`), assignmentId: homework.id, userId: u.id, currentStatus: status } });
  }
  const survey = await upsert('surveyTemplate', 'survey', { nameI18n: { vi: 'Khảo sát nhóm', en: 'Team survey', 'zh-TW': '團隊問卷' }, questionsJson: [{ id: 'nps', type: 'SCALE', prompt: 'NPS' }] });
  for (const [name, anonymous, rating] of [['store_01_1', false, 5], ['store_02_1', true, 2], ['store_04_1', false, 4]]) {
    const u = users[name];
    await db.courseReview.upsert({ where: { userId_courseId: { userId: u.id, courseId: courses.COURSE_A.id } }, update: {}, create: { id: id(`review:${name}`), userId: u.id, courseId: courses.COURSE_A.id, rating, anonymous, comment: anonymous ? 'Anonymous feedback' : 'Useful training' } });
    await db.courseSurveyResponse.upsert({ where: { userId_courseId: { userId: u.id, courseId: courses.COURSE_A.id } }, update: {}, create: { id: id(`survey:${name}`), userId: u.id, courseId: courses.COURSE_A.id, surveyTemplateId: survey.id, anonymous, answersJson: [{ questionId: 'nps', type: 'SCALE', value: rating === 5 ? 10 : rating === 4 ? 8 : 3 }] } });
  }
  const certificates = {};
  for (const [key, name, status] of [['approved', 'store_01_2', 'APPROVED'], ['pending', 'store_01_1', 'PENDING'], ['self', 'mgr_hq', 'PENDING'], ['south', 'store_04_1', 'PENDING'], ['reject', 'store_02_2', 'PENDING']]) {
    certificates[key] = await db.certificate.upsert({ where: { id: id(`certificate:${key}`) }, update: {}, create: { id: id(`certificate:${key}`), organizationId: 'default-academic', userId: users[name].id, courseTitle: 'External safety training', source: 'EXTERNAL', approvalStatus: status, issuedAt: status === 'APPROVED' ? new Date('2026-01-01T00:00:00Z') : null } });
  }
  return { users, units, courses, lessons, homework, rule, certificates, staff };
}

module.exports = { seedTeamCenterFixtures, fixtureId };
if (require.main === module) {
  require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
  const { PrismaClient } = require('@prisma/client'); const db = new PrismaClient();
  seedTeamCenterFixtures(db).then(f => console.log(`Seeded ${Object.keys(f.units).length} units and ${f.staff.length} employees`)).catch(e => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
}
