const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { JwtService } = require('@nestjs/jwt');
const { signSessionToken } = require('./test-auth-token.cjs');

async function verifyCertificateStudio(app, db, secret) {
  const base = await app.getUrl(), jwt = new JwtService({ secret });
  let checks = 0;
  const equal = (actual, expected) => { assert.deepEqual(actual, expected); checks++; };
  const unit = await db.orgUnit.create({ data: { code: 'T003', nameI18n: { vi: 'Cửa hàng T003', en: 'Store T003' } } });
  const admin = await db.user.create({ data: { username: 'studio-admin', email: 'studio@test.invalid', password: 'never-expose-this-hash', role: 'admin', firstName: 'Nguyễn', lastName: 'Minh Anh', employeeCode: 'EMP-0088', orgUnitId: unit.id } });
  const learner = await db.user.create({ data: { username: 'studio-learner', email: 'learner@test.invalid', password: 'never-expose-this-hash' } });
  const api = async (method, path, body, status = 200, actor = admin.id) => {
    const bearer = await signSessionToken(db, jwt, { sub: actor });
    const response = await fetch(base + path, { method, headers: { Authorization: `Bearer ${bearer}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const data = await response.json();
    equal(response.status, status); equal(JSON.stringify(data).includes('never-expose-this-hash'), false);
    return data;
  };
  const element = { id: randomUUID(), type: 'field', field: 'studentName', text: '', url: '', x: 10, y: 20, width: 80, height: 12, fontSize: 48, fontFamily: 'serif', color: '#172554', rotation: 15, opacity: 95, bold: true, italic: false, align: 'center', locked: false, hidden: false, keepAspect: true };
  const image = { ...element, id: randomUUID(), type: 'image', url: '/media/signature.png', x: 65, y: 75, width: 20, height: 15 };
  const config = { version: 1, border: 'classic', validityMonths: 12, elements: [element, image], legacyKey: { retained: true } };
  let template = await api('POST', '/admin/certificates/templates', { nameI18n: { vi: 'Chứng chỉ chuẩn', en: 'Existing English', 'zh-TW': '既有中文' }, backgroundUrl: '/images/certificate.png', configJson: config }, 201);
  equal(template.configJson, config);
  template = await api('PATCH', `/admin/certificates/templates/${template.id}`, { nameI18n: { ...template.nameI18n, vi: 'Tên đã sửa' }, configJson: { ...config, validityMonths: 24 } });
  equal(template.nameI18n.en, 'Existing English'); equal(template.nameI18n['zh-TW'], '既有中文'); equal(template.configJson.validityMonths, 24);
  equal((await api('GET', '/admin/certificates/templates')).find(item => item.id === template.id).configJson.legacyKey, { retained: true });
  await api('PATCH', `/admin/certificates/templates/${template.id}/set-default`, {});
  await api('PATCH', `/admin/certificates/templates/${template.id}/archive`, {}, 409);
  await api('DELETE', `/admin/certificates/templates/${template.id}`, undefined, 409);
  await api('POST', '/admin/certificates/templates', { nameI18n: { vi: 'Legacy' }, configJson: { color: 'red' } }, 201);
  for (const invalid of [{ ...config, validityMonths: -1 }, { ...config, elements: [{ ...element, x: 200 }] }, { ...config, elements: [{ ...image, url: 'javascript:alert(1)' }] }, { ...config, elements: [element, element] }, { ...config, elements: [{ ...element, field: 'invented' }] }]) await api('PATCH', `/admin/certificates/templates/${template.id}`, { configJson: invalid }, 400);
  await api('GET', '/admin/certificates/templates', undefined, 403, learner.id);
  await api('POST', '/admin/certificates/templates', { nameI18n: { vi: 'Denied' }, configJson: config }, 403, learner.id);

  const legacyQuestions = [{ prompt: 'Legacy rating' }, { id: randomUUID(), prompt: 'Legacy choice', type: 'CHOICE', options: ['A', 'B'] }];
  let survey = await api('POST', '/admin/surveys/templates', { nameI18n: { vi: 'Khảo sát cũ', en: 'Existing survey' }, questionsJson: legacyQuestions }, 201);
  equal(survey.questionsJson, legacyQuestions);
  const questions = ['RATING', 'SCALE', 'SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TEXT', 'NPS'].map((type, index) => ({ id: randomUUID(), prompt: `Question ${index}`, type, required: index !== 4, ...(['SINGLE_CHOICE', 'MULTIPLE_CHOICE'].includes(type) ? { options: ['Useful', 'Needs improvement'] } : {}) }));
  survey = await api('PATCH', `/admin/surveys/templates/${survey.id}`, { nameI18n: { ...survey.nameI18n, vi: 'Khảo sát mới' }, questionsJson: questions });
  equal(survey.questionsJson, questions); equal(survey.nameI18n.en, 'Existing survey');
  equal((await api('GET', '/admin/surveys/templates')).find(item => item.id === survey.id).questionsJson, questions);
  for (const options of [['Only'], ['A', ' a '], ['A', '']]) await api('PATCH', `/admin/surveys/templates/${survey.id}`, { questionsJson: [{ id: randomUUID(), prompt: 'Bad choice', type: 'SINGLE_CHOICE', options }] }, 400);
  await api('PATCH', `/admin/surveys/templates/${survey.id}`, { questionsJson: [{ id: randomUUID(), prompt: 'Bad type', type: 'INVENTED' }] }, 400);
  await api('PATCH', `/admin/surveys/templates/${survey.id}/set-default`, {});
  await api('DELETE', `/admin/surveys/templates/${survey.id}`, undefined, 409);

  const makeCert = (approvalStatus, courseTitle, extra = {}) => db.certificate.create({ data: { organizationId: 'default-academic', userId: admin.id, courseId: randomUUID(), courseTitle, approvalStatus, ...extra } });
  const pending = await makeCert('PENDING', 'Safety');
  const approved = await makeCert('APPROVED', 'Safety', { issuedAt: new Date('2026-12-08T00:00:00Z'), expiresAt: new Date('2027-12-08T00:00:00Z') });
  await makeCert('REJECTED', 'Other course');
  const org = await db.organization.create({ data: { name: 'Private workspace' } });
  const privateCert = await makeCert('APPROVED', 'Private course', { organizationId: org.id });
  const page = await api('GET', '/admin/certificates/approvals?pageSize=1');
  equal(page.items.length, 1); equal(page.pagination.total, 3); equal(page.counts, { PENDING: 1, APPROVED: 1, REJECTED: 1 });
  const filtered = await api('GET', '/admin/certificates/approvals?status=PENDING'); equal(filtered.pagination.total, 1); equal(filtered.counts, page.counts);
  const searched = await api('GET', '/admin/certificates/approvals?search=Safety'); equal(searched.pagination.total, 2); equal(searched.counts, { PENDING: 1, APPROVED: 1, REJECTED: 0 });
  const preview = await api('GET', `/admin/certificates/approvals/${approved.id}/preview`);
  equal(preview.template.id, template.id); equal(preview.values.studentName, 'Nguyễn Minh Anh'); equal(preview.values.employeeCode, 'EMP-0088'); equal(preview.values.orgUnitNameI18n.vi, 'Cửa hàng T003'); equal(preview.values.courseHours, null); equal(preview.values.issuedAt, '2026-12-08T00:00:00.000Z'); equal(preview.values.certificateCode, approved.id);
  await api('GET', `/admin/certificates/approvals/${privateCert.id}/preview`, undefined, 404);
  await api('GET', `/admin/certificates/approvals/${approved.id}/preview`, undefined, 403, learner.id);
  await api('POST', `/admin/certificates/approvals/${pending.id}/approve`, { reviewNote: 'Verified completion' }, 201);
  equal((await api('GET', `/admin/certificates/approvals/${pending.id}/preview`)).approvalStatus, 'APPROVED');
  await api('POST', `/admin/certificates/approvals/${pending.id}/reject`, { reviewNote: 'Too late' }, 409);
  equal((await api('GET', '/admin/certificates/approvals')).counts, { PENDING: 0, APPROVED: 2, REJECTED: 1 });
  return checks;
}
module.exports = { verifyCertificateStudio };
