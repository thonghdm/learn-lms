/** Stable multilingual demo tags; no media uploads or remote storage calls. */
async function seedTags(db) {
  const definitions = [
    ['An toàn thực phẩm', '食品安全', 'Food safety', 'demo-course-sop-draft'],
    [
      'Kỹ năng bán hàng',
      '銷售技巧',
      'Sales skills',
      'demo-course-pos-archived',
    ],
    [
      'Vận hành cửa hàng',
      '門市營運',
      'Store operations',
      'demo-course-leadership',
    ],
    [
      'Hội nhập nhân viên mới',
      '新進人員訓練',
      'Employee onboarding',
      'demo-course-web',
    ],
    ['Kỹ năng số', '數位技能', 'Digital skills', 'demo-course-data'],
  ];
  for (const [vi, zh, en, courseId] of definitions) {
    const nameI18n = { vi, 'zh-TW': zh, en };
    const existing = await db.tag.findFirst({
      where: { nameI18n: { path: ['vi'], equals: vi } },
    });
    const tag = existing
      ? await db.tag.update({ where: { id: existing.id }, data: { nameI18n } })
      : await db.tag.create({ data: { nameI18n } });
    if (await db.course.findUnique({ where: { id: courseId } }))
      await db.courseTag.upsert({
        where: { courseId_tagId: { courseId, tagId: tag.id } },
        update: {},
        create: { courseId, tagId: tag.id },
      });
  }
}
module.exports = { seedTags };
