const { PrismaClient } = require('@prisma/client');
const questions = require('./personality-questions.cjs');

async function seedPersonality(db) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "PersonalitySettings" WHERE id = 'default-academic' FOR UPDATE`;
    await tx.personalityQuestion.createMany({ data: questions, skipDuplicates: true });
    const rows = await tx.personalityQuestion.findMany({
      where: { code: { in: questions.map(({ code }) => code) } },
      select: { id: true }, orderBy: { code: 'asc' },
    });
    const key = 'personality-default';
    const assessment = await tx.personalityAssessment.upsert({
      where: { key },
      create: { key },
      update: {},
    });
    await tx.personalityVersion.upsert({
      where: {
        assessmentId_number: { assessmentId: assessment.id, number: 1 },
      },
      update: {},
      create: {
        assessmentId: assessment.id,
        number: 1,
        name: {
          vi: 'Khảo sát tính cách',
          en: 'Personality assessment',
          'zh-TW': '性格評估',
        },
        description: {
          vi: 'Khảo sát nội bộ về xu hướng tính cách.',
          en: 'An internal assessment of personality preferences.',
          'zh-TW': '供內部使用的性格偏好評估。',
        },
        items: {
          create: rows.map(({ id: questionId }, sortOrder) => ({
            questionId,
            sortOrder,
          })),
        },
      },
    });
  });
}

if (require.main === module) {
  require('dotenv').config({ quiet: true });
  const db = new PrismaClient();
  seedPersonality(db)
    .then(() => console.log('Personality assessment draft seed applied.'))
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}

module.exports = { seedPersonality };
