/**
 * Comprehensive, idempotent demo seed for local development & walkthroughs.
 * Seeds users for every platform & organization role, Academic courses with
 * lessons/progress/certificates, overview assessment/AI/activity/alert/storage
 * fixtures, and a full Professional organization (departments, teams, private
 * courses with quizzes, assignments, renewals, certificates, and notifications).
 *
 * Run from repo root: `pnpm db:seed`
 * Or from backend/:   `pnpm seed:demo`
 */
const { createHash } = require('crypto');
const { resolve } = require('path');
require('dotenv').config({ path: resolve(__dirname, '../.env') });
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');
const { seedEnterprise } = require('./seed-enterprise.cjs');
const { seedTags } = require('./seed-tags.cjs');

const db = new PrismaClient();
const DAY = 86400000;
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'DemoPass123!';
const ALL_ORG_MODULES = JSON.stringify([
  'teams',
  'assessments',
  'certifications',
  'reminders',
  'reports',
]);

const USERS = [
  {
    id: 'demo-user-admin',
    username: 'admin',
    email: 'admin@letslearn.demo',
    firstName: 'Minh',
    lastName: 'Admin',
    role: 'admin',
    academicRole: 'admin',
    orgRole: 'admin',
    department: 'eng',
  },
  {
    id: 'demo-user-instructor',
    username: 'instructor',
    email: 'instructor@letslearn.demo',
    firstName: 'Lan',
    lastName: 'Giang Vien',
    role: 'instructor',
    academicRole: 'instructor',
    orgRole: 'instructor',
    department: 'eng',
  },
  {
    id: 'demo-user-manager',
    username: 'manager',
    email: 'manager@letslearn.demo',
    firstName: 'Tuan',
    lastName: 'Quan Ly',
    role: 'student',
    academicRole: 'learner',
    orgRole: 'manager',
    department: 'eng',
  },
  {
    id: 'demo-user-student',
    username: 'student',
    email: 'student@letslearn.demo',
    firstName: 'An',
    lastName: 'Hoc Vien',
    role: 'student',
    academicRole: 'learner',
    orgRole: 'learner',
    department: 'eng',
  },
  {
    id: 'demo-user-learner2',
    username: 'learner2',
    email: 'learner2@letslearn.demo',
    firstName: 'Binh',
    lastName: 'Nhan Vien',
    role: 'student',
    academicRole: 'learner',
    orgRole: 'learner',
    department: 'eng',
  },
  {
    id: 'demo-user-learner3',
    username: 'learner3',
    email: 'learner3@letslearn.demo',
    firstName: 'Chi',
    lastName: 'Van Hanh',
    role: 'student',
    academicRole: 'learner',
    orgRole: 'learner',
    department: 'ops',
  },
];

const PUBLIC_COURSES = [
  {
    id: 'demo-course-web',
    code: 'WEB-101',
    status: 'PUBLISHED',
    slug: 'web-development',
    title: 'Modern Web Development',
    description:
      'Xây dựng ứng dụng web hiện đại từ HTML ngữ nghĩa, CSS Grid/Flexbox đến tương tác truy cập chuẩn và triển khai thực tế.',
    price: 0,
    authorId: 'demo-user-instructor',
    imageUrl: '/images/courses/web-development.jpg',
    lessons: [
      {
        title: 'Structure a Meaningful Page',
        videoUrl: 'https://www.youtube.com/watch?v=UB1O30fR-EE',
        content:
          'Bắt đầu từ nội dung trước khi chọn thẻ HTML. Dùng một thẻ h1 duy nhất, các vùng landmark (header, main, nav, footer) và văn bản liên kết rõ nghĩa.',
      },
      {
        title: 'Responsive Layouts with Grid & Flexbox',
        content:
          'Dùng CSS Grid cho bố cục trang tổng thể và Flexbox cho nhóm điều khiển nhỏ. Thiết kế mobile-first và tăng cột khi màn hình đủ rộng.',
      },
      {
        title: 'Accessible Interactive Components',
        content:
          'Dùng đúng button cho hành động và thẻ a cho điều hướng. Luôn gắn label cho input và giữ vòng focus rõ ràng khi dùng bàn phím.',
      },
      {
        title: 'Performance & Production Deployment',
        content:
          'Tối ưu ảnh, kiểm tra Core Web Vitals, cấu hình biến môi trường an toàn và viết tài liệu README trước khi triển khai.',
      },
    ],
  },
  {
    id: 'demo-course-data',
    code: 'DAT-101',
    status: 'PUBLISHED',
    slug: 'data-analysis',
    title: 'Data Analysis Essentials',
    description:
      'Biến bảng dữ liệu thô thành câu chuyện kinh doanh thuyết phục: làm sạch dữ liệu, đặt câu hỏi đúng, trực quan hóa và đề xuất hành động.',
    price: 0,
    authorId: 'demo-user-instructor',
    imageUrl: '/images/courses/data-analysis.jpg',
    lessons: [
      {
        title: 'Ask Questions Data Can Answer',
        videoUrl: 'https://www.youtube.com/watch?v=r-uOLxNrNk8',
        content:
          'Xác định quyết định kinh doanh, đối tượng người đọc, chỉ số chính (KPI), khung thời gian và đơn vị phân tích trước khi mở bảng tính.',
      },
      {
        title: 'Clean and Validate Your Dataset',
        content:
          'Kiểm tra giá trị thiếu, bản ghi trùng lặp, định dạng ngày tháng sai lệch và luôn giữ bản sao dữ liệu gốc chưa chỉnh sửa.',
      },
      {
        title: 'Explore Patterns with Simple Charts',
        content:
          'Dùng biểu đồ đường cho xu hướng theo thời gian và biểu đồ cột cho so sánh danh mục. Ghi chú đơn vị và cỡ mẫu rõ ràng.',
      },
      {
        title: 'Present a Defensible Recommendation',
        content:
          'Tách bạch quan sát thực tế và diễn giải. Trình bày những gì dữ liệu chứng minh, điểm còn chưa chắc chắn và bước hành động tiếp theo.',
      },
    ],
  },
  {
    id: 'demo-course-design',
    code: 'DES-101',
    status: 'PUBLISHED',
    slug: 'product-design',
    title: 'Product Design Foundations',
    description:
      'Thiết kế sản phẩm số hữu ích thông qua nghiên cứu người dùng, kiến trúc thông tin rõ ràng, tạo mẫu nhanh và kiểm thử thực tế.',
    price: 0,
    authorId: 'demo-user-instructor',
    imageUrl: '/images/courses/product-design.jpg',
    lessons: [
      {
        title: 'Understand the User and Their Task',
        content:
          'Phỏng vấn tập trung vào hành vi gần đây thay vì giả thuyết. Tìm hiểu họ đã thử làm gì, vướng ở đâu và tự xử lý ra sao.',
      },
      {
        title: 'Map a Clear User Journey',
        content:
          'Liệt kê từng bước từ khi khám phá tới khi hoàn thành mục tiêu, đánh dấu điểm gây bối rối, chờ đợi hoặc thao tác thừa.',
      },
      {
        title: 'Prototype the Critical Path',
        content:
          'Bắt đầu từ wireframe rõ phân cấp thông tin, hành động chính nổi bật và có đủ trạng thái loading, empty và error.',
      },
      {
        title: 'Usability Testing & Case Study',
        content:
          'Giao nhiệm vụ thực tế mà không gợi ý nơi bấm. Tổng hợp 3 phát hiện lớn nhất, chỉnh sửa prototype và ghi lại quyết định thiết kế.',
      },
    ],
  },
  {
    id: 'demo-course-leadership',
    code: 'LDR-201',
    status: 'PUBLISHED',
    slug: 'team-leadership',
    title: 'Leading Collaborative Teams',
    description:
      'Xây dựng sự rõ ràng, niềm tin và nhịp làm việc bền vững cho đội nhóm thông qua lắng nghe chủ động, phản hồi hiệu quả và họp gọn.',
    price: 0,
    authorId: 'demo-user-admin',
    imageUrl: '/images/courses/team-leadership.jpg',
    lessons: [
      {
        title: 'Create Clarity Around Outcomes',
        content:
          'Một mục tiêu tốt nêu rõ kết quả kỳ vọng, người chịu trách nhiệm chính và cách kiểm chứng tiến độ.',
      },
      {
        title: 'Listen Before Solving',
        content:
          'Đặt câu hỏi mở, tóm tắt lại điều đồng đội vừa chia sẻ trước khi đưa lời khuyên và tạo không gian cho người ít nói.',
      },
      {
        title: 'Give Actionable Feedback',
        content:
          'Mô tả hành vi cụ thể và tác động của nó, sau đó lắng nghe góc nhìn của đối phương và thống nhất một bước cải thiện nhỏ.',
      },
      {
        title: 'Run a Useful Retrospective',
        content:
          'Nhìn lại quy trình không đổ lỗi. Chọn một thói quen cần giữ và một thử nghiệm nhỏ có người phụ trách rõ ràng cho sprint tới.',
      },
    ],
  },
  {
    id: 'demo-course-photo',
    code: 'PHO-101',
    status: 'PUBLISHED',
    slug: 'creative-photography',
    title: 'Visual Storytelling & Photography',
    description:
      'Kể chuyện bằng hình ảnh qua bố cục, ánh sáng tự nhiên và mạch ảnh nhất quán từ khâu chụp đến hậu kỳ.',
    price: 0,
    authorId: 'demo-user-instructor',
    imageUrl: '/images/courses/creative-photography.jpg',
    lessons: [
      {
        title: 'Find the Story in a Scene',
        content:
          'Chọn chủ thể chính và quyết định điều bạn muốn người xem chú ý đầu tiên; loại bỏ chi tiết thừa khỏi khung hình.',
      },
      {
        title: 'Work with Natural Light',
        content:
          'Quan sát hướng và độ mềm của ánh sáng trước khi chỉnh thông số. Ánh sáng cửa sổ và bóng râm mở là điểm khởi đầu tuyệt vời.',
      },
      {
        title: 'Compose with Intention',
        content:
          'Sử dụng đường dẫn, khoảng trống âm và tiền cảnh để dẫn dắt ánh nhìn. Xem quy tắc bố cục như công cụ chứ không phải khuôn cứng.',
      },
      {
        title: 'Edit a Cohesive Photo Essay',
        content:
          'Chọn bộ ảnh gồm ảnh toàn cảnh, ảnh cận cảnh và ảnh kết thúc; giữ tông màu đồng nhất để truyền tải trọn vẹn câu chuyện.',
      },
    ],
  },
  {
    id: 'demo-course-python',
    code: 'PYT-101',
    status: 'PUBLISHED',
    slug: 'python-foundations',
    title: 'Python for Everyday Automation',
    description:
      'Tiết kiệm thời gian hàng ngày với các script Python gọn, dễ đọc: xử lý file CSV/JSON, kiểm tra dữ liệu và tự động hóa báo cáo.',
    price: 0,
    authorId: 'demo-user-admin',
    imageUrl: '/images/courses/python-foundations.jpg',
    lessons: [
      {
        title: 'Think in Small, Testable Steps',
        videoUrl: 'https://www.youtube.com/watch?v=_uQrJ0TkZlc',
        content:
          'Ghi rõ đầu vào, bước biến đổi và đầu ra kỳ vọng trước khi code. Đặt tên biến rõ nghĩa và giữ mỗi hàm làm một việc duy nhất.',
      },
      {
        title: 'Collections & Reusable Functions',
        content:
          'Dùng list cho dữ liệu có thứ tự và dict cho ánh xạ khóa-giá trị. Tách thao tác lặp lại thành hàm thuần để dễ kiểm thử.',
      },
      {
        title: 'Read and Validate Files Safely',
        content:
          'Kết hợp module csv và pathlib để đọc dữ liệu có cấu trúc, kiểm tra cột bắt buộc và báo lỗi rõ ràng khi thiếu trường.',
      },
      {
        title: 'Build a Reliable Automation Script',
        content:
          'Tách cấu hình khỏi logic, xử lý lỗi có dự liệu và ghi đầu ra sang file mới thay vì ghi đè dữ liệu nguồn.',
      },
    ],
  },
  {
    id: 'demo-course-sop-draft',
    code: 'SOP-102',
    status: 'DRAFT',
    slug: 'store-sop-draft',
    title: 'Store Operations & Beverage SOP (Draft)',
    description:
      'Bản nháp giáo trình quy trình vận hành cửa hàng tiêu chuẩn, chuẩn bị nguyên liệu và kiểm soát chất lượng đồ uống trước khi xuất bản.',
    price: 0,
    authorId: 'demo-user-instructor',
    imageUrl: '/images/courses/product-design.jpg',
    lessons: [
      {
        title: 'Opening Checklist & Hygiene Standards',
        content:
          'Kiểm tra vệ sinh quầy pha chế, nhiệt độ tủ lạnh và hạn sử dụng nguyên liệu trước giờ mở cửa.',
      },
      {
        title: 'Standard Recipe & Portion Control',
        content:
          'Tuân thủ định lượng chuẩn cho từng dòng đồ uống nhằm đảm bảo hương vị đồng nhất giữa các chi nhánh.',
      },
    ],
  },
  {
    id: 'demo-course-pos-archived',
    code: 'OPS-099',
    status: 'ARCHIVED',
    slug: 'legacy-pos-archived',
    title: 'Legacy POS Terminal Operations (2024)',
    description:
      'Tài liệu hướng dẫn máy POS thế hệ cũ đã được lưu trữ sau khi nâng cấp hệ thống bán hàng mới.',
    price: 0,
    authorId: 'demo-user-admin',
    imageUrl: '/images/courses/data-analysis.jpg',
    lessons: [
      {
        title: 'Daily Cash Register Reconciliation',
        content:
          'Quy trình đối soát tiền mặt cuối ca và lưu biên lai trên thiết bị POS cũ.',
      },
    ],
  },
];

const INTERNAL_COURSES = [
  {
    id: 'demo-org-course-security',
    title: 'Information Security & Data Privacy',
    description:
      'Đào tạo bắt buộc hàng năm về bảo vệ dữ liệu khách hàng, nhận diện phishing, quản lý mật khẩu và báo cáo sự cố bảo mật.',
    authorId: 'demo-user-instructor',
    certificationEnabled: true,
    validityMonths: 12,
    renewalMode: 'quiz',
    lessons: [
      {
        id: 'demo-org-lesson-sec-1',
        title: 'Handling Sensitive Customer Data',
        content:
          'Chỉ truy cập dữ liệu theo nguyên tắc quyền tối thiểu (least privilege). Không tải dữ liệu khách hàng về máy cá nhân và không gửi qua kênh chat không mã hóa.',
      },
      {
        id: 'demo-org-lesson-sec-2',
        title: 'Recognizing Phishing & Reporting Incidents',
        content:
          'Kiểm tra kỹ tên miền người gửi trước khi bấm liên kết hoặc nhập mật khẩu. Nếu nghi ngờ lộ thông tin, báo ngay cho đội bảo mật trong vòng 30 phút.',
      },
    ],
    quiz: {
      passPercent: 80,
      maxAttempts: 3,
      questions: [
        {
          type: 'boolean',
          prompt: 'Should customer data only be shared through approved internal channels?',
          options: ['True', 'False'],
          correctIndex: 0,
        },
        {
          type: 'choice',
          prompt: 'What should you do immediately if you suspect a phishing email?',
          options: [
            'Report it to the security team without clicking links',
            'Reply to ask if the sender is legitimate',
            'Forward it to all colleagues as a warning',
            'Ignore it and delete it quietly',
          ],
          correctIndex: 0,
        },
      ],
    },
  },
  {
    id: 'demo-org-course-safety',
    title: 'Workplace Safety & Compliance',
    description:
      'Quy trình an toàn lao động, nhận diện rủi ro sớm và xử lý tình huống khẩn cấp tại văn phòng và khu vực vận hành.',
    authorId: 'demo-user-admin',
    certificationEnabled: true,
    validityMonths: 12,
    renewalMode: 'full',
    lessons: [
      {
        id: 'demo-org-lesson-safe-1',
        title: 'Recognizing Workplace Hazards',
        content:
          'Quan sát môi trường làm việc hàng ngày, kiểm tra lối thoát hiểm luôn thông thoáng và báo cáo ngay các nguy cơ trượt ngã hoặc rò rỉ điện.',
      },
      {
        id: 'demo-org-lesson-safe-2',
        title: 'Emergency Response Procedures',
        content:
          'Ghi nhớ vị trí bình chữa cháy, hộp sơ cứu và điểm tập kết an toàn. Giữ bình tĩnh và hỗ trợ đồng đội sơ tán theo hướng dẫn.',
      },
    ],
    quiz: {
      passPercent: 80,
      maxAttempts: null,
      questions: [
        {
          type: 'boolean',
          prompt: 'Should potential workplace hazards be reported before an incident happens?',
          options: ['True', 'False'],
          correctIndex: 0,
        },
        {
          type: 'choice',
          prompt: 'Where should employees gather during an emergency evacuation?',
          options: [
            'At the designated outdoor assembly point',
            'In the main elevator lobby',
            'Inside the server room',
            'At their personal desks',
          ],
          correctIndex: 0,
        },
      ],
    },
  },
  {
    id: 'demo-org-course-onboarding',
    title: 'Engineering Onboarding & Code Quality',
    description:
      'Hướng dẫn quy trình Git, review PR, kiểm thử tự động và tiêu chuẩn triển khai cho thành viên mới khối Kỹ thuật.',
    authorId: 'demo-user-instructor',
    certificationEnabled: false,
    validityMonths: null,
    renewalMode: 'full',
    lessons: [
      {
        id: 'demo-org-lesson-onb-1',
        title: 'Git Workflow & Pull Request Checklist',
        content:
          'Tạo nhánh ngắn gọn theo tính năng, viết mô tả PR nêu rõ lý do thay đổi và cách kiểm chứng trước khi gửi review.',
      },
      {
        id: 'demo-org-lesson-onb-2',
        title: 'Automated Testing & Safe Migrations',
        content:
          'Luôn kiểm tra migration tương thích ngược và chạy test tự động trước khi merge vào nhánh chính.',
      },
    ],
    quiz: {
      passPercent: 80,
      maxAttempts: 3,
      questions: [
        {
          type: 'boolean',
          prompt: 'Should schema migrations be tested before deploying to production?',
          options: ['True', 'False'],
          correctIndex: 0,
        },
      ],
    },
  },
];

function buildSnapshot(course) {
  return JSON.stringify({
    title: course.title,
    description: course.description,
    lessons: course.lessons.map(l => ({
      id: l.id,
      title: l.title,
      content: l.content,
      videoUrl: l.videoUrl || null,
    })),
    quiz: course.quiz || null,
    certificationEnabled: course.certificationEnabled,
    validityMonths: course.validityMonths,
    renewalMode: course.renewalMode,
  });
}

async function seedAcademicEnrollment({ userId, course, completedCount, daysAgo, now }) {
  const enrollmentId = `demo-enr-${userId}-${course.slug}`;
  const totalLessons = course.lessons.length;
  const progress = totalLessons > 0 ? (completedCount / totalLessons) * 100 : 0;

  await db.enrollment.upsert({
    where: { userId_courseId: { userId, courseId: course.id } },
    update: { status: 'active', progress },
    create: {
      id: enrollmentId,
      userId,
      courseId: course.id,
      status: 'active',
      progress,
      createdAt: new Date(now.getTime() - daysAgo * DAY),
    },
  });

  for (const [idx] of course.lessons.entries()) {
    const lessonId = `${course.id}-l${idx + 1}`;
    if (idx < completedCount) {
      await db.videoProgress.upsert({
        where: { userId_lessonId: { userId, lessonId } },
        update: { completed: true },
        create: {
          userId,
          lessonId,
          courseId: course.id,
          completed: true,
          watchTime: 780 + idx * 120,
        },
      });
    }
  }

  if (progress === 100) {
    const enrollment = await db.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId: course.id } },
    });
    const certId = `academic-${enrollment.id}`;
    await db.certificate.upsert({
      where: { id: certId },
      update: { courseTitle: course.title },
      create: {
        id: certId,
        organizationId: 'default-academic',
        userId,
        courseId: course.id,
        courseTitle: course.title,
        issuedAt: new Date(now.getTime() - 2 * DAY),
      },
    });
  }
}

async function seedOverviewFixtures({ now, userByKey }) {
  const assessmentId = 'demo-overview-assessment';
  const course = PUBLIC_COURSES[0];
  const assessmentData = {
    title: 'Demo: Everyday Data Security Check',
    description:
      'A short sample assessment for the training overview and assessment report.',
    language: 'en',
    status: 'PUBLISHED',
    visibility: 'PUBLIC',
    passScore: 70,
    createdById: userByKey.instructor.id,
  };
  await db.assessment.upsert({
    where: { id: assessmentId },
    update: assessmentData,
    create: { id: assessmentId, ...assessmentData },
  });

  const questions = [
    {
      id: 'demo-overview-question-1',
      prompt: 'Which channel should be used to share customer data?',
      optionsJson: ['Approved internal channel', 'Personal email'],
      correctIndicesJson: [0],
    },
    {
      id: 'demo-overview-question-2',
      prompt: 'What should you do with a suspicious sign-in link?',
      optionsJson: ['Report it', 'Open it to check'],
      correctIndicesJson: [0],
    },
    {
      id: 'demo-overview-question-3',
      prompt: 'Should a strong password be reused across services?',
      optionsJson: ['No', 'Yes'],
      correctIndicesJson: [0],
    },
  ];
  for (const [order, question] of questions.entries()) {
    const questionData = {
      type: 'SINGLE_CHOICE',
      language: 'en',
      createdById: userByKey.instructor.id,
      explanation: 'Follow the approved company security policy.',
      ...question,
    };
    await db.question.upsert({
      where: { id: question.id },
      update: questionData,
      create: questionData,
    });
    await db.assessmentQuestion.upsert({
      where: {
        assessmentId_questionId: {
          assessmentId,
          questionId: question.id,
        },
      },
      update: { points: 10, order },
      create: { assessmentId, questionId: question.id, points: 10, order },
    });
  }

  const attempts = [
    { username: 'student', score: 90, passed: true, daysAgo: 1 },
    { username: 'learner2', score: 80, passed: true, daysAgo: 2 },
    { username: 'learner3', score: 50, passed: false, daysAgo: 3 },
  ];
  for (const [index, attempt] of attempts.entries()) {
    const id = `demo-overview-attempt-${index + 1}`;
    const data = {
      assessmentId,
      userId: userByKey[attempt.username].id,
      answersJson: [0, index === 2 ? 1 : 0, 0],
      score: attempt.score,
      maxScore: 100,
      passed: attempt.passed,
      submittedAt: new Date(now.getTime() - attempt.daysAgo * DAY),
    };
    await db.assessmentAttempt.upsert({
      where: { id },
      update: data,
      create: { id, ...data },
    });
  }

  const aiUsers = [
    userByKey.student,
    userByKey.learner2,
    userByKey.learner3,
    userByKey.instructor,
  ];
  const aiFeatures = [
    'STUDY_COACH',
    'COURSE_WIZARD',
    'QUESTION_GEN',
    'VECTORIZE',
  ];
  for (let index = 0; index < 7; index += 1) {
    const id = `demo-overview-ai-${index + 1}`;
    const data = {
      userId: aiUsers[index % aiUsers.length].id,
      courseId: course.id,
      feature: aiFeatures[index % aiFeatures.length],
      model: 'demo-model',
      promptTokens: 400 + index * 30,
      completionTokens: 120 + index * 10,
      totalTokens: 520 + index * 40,
      points: 2 + index,
      createdAt: new Date(now.getTime() - (6 - index) * DAY),
    };
    await db.aiUsageLog.upsert({
      where: { id },
      update: data,
      create: { id, ...data },
    });
  }

  const activityUserNames = [
    'student',
    'learner2',
    'learner3',
    'manager',
    'instructor',
  ];
  const dayActivities = Array.from({ length: 7 }, (_, index) => ({
    id: `demo-overview-audit-activity-${index + 1}`,
    user: userByKey[activityUserNames[index % activityUserNames.length]],
    createdAt: new Date(now.getTime() - (6 - index) * DAY),
  }));
  const weekStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  weekStart.setUTCDate(weekStart.getUTCDate() - ((weekStart.getUTCDay() + 6) % 7));
  const weekActivities = Array.from({ length: 8 }, (_, index) => ({
    id: `demo-overview-audit-week-${index + 1}`,
    user: userByKey[activityUserNames[(index + 1) % activityUserNames.length]],
    createdAt:
      index === 0
        ? now
        : new Date(weekStart.getTime() - index * 7 * DAY + 12 * 60 * 60 * 1000),
  }));
  const monthActivities = Array.from({ length: 12 }, (_, index) => ({
    id: `demo-overview-audit-month-${index + 1}`,
    user: userByKey[activityUserNames[(index + 2) % activityUserNames.length]],
    createdAt:
      index === 0
        ? now
        : new Date(
            Date.UTC(
              now.getUTCFullYear(),
              now.getUTCMonth() - index,
              15,
              12,
            ),
          ),
  }));
  const activityRows = [
    ...dayActivities,
    ...weekActivities,
    ...monthActivities,
  ];
  const auditRows = activityRows.map(({ id, user, createdAt }, index) => ({
    id,
    actorId: user.id,
    actorEmail: user.email,
    action: 'COURSE.VIEW',
    resourceType: 'COURSE',
    resourceId: course.id,
    resourceName: course.title,
    source: 'HTTP',
    httpMethod: 'GET',
    path: `/courses/${course.id}`,
    ipAddress: `192.0.2.${20 + index}`,
    status: 'SUCCESS',
    metadataJson: { demo: true },
    createdAt,
  }));
  auditRows.push(
    ...[
      { username: 'student', daysAgo: 1 },
      { username: 'learner2', daysAgo: 2 },
    ].map(({ username, daysAgo }, index) => {
      const user = userByKey[username];
      return {
        id: `demo-overview-audit-write-${index + 1}`,
        actorId: user.id,
        actorEmail: user.email,
        action: 'COURSE.ENROLL',
        resourceType: 'COURSE',
        resourceId: course.id,
        resourceName: course.title,
        source: 'HTTP',
        httpMethod: 'POST',
        path: `/courses/${course.id}/enroll`,
        ipAddress: `192.0.2.${60 + index}`,
        status: 'SUCCESS',
        metadataJson: { demo: true },
        createdAt: new Date(now.getTime() - daysAgo * DAY),
      };
    }),
    ...[
      { username: 'student', ipAddress: '198.51.100.11' },
      { username: 'learner2', ipAddress: '198.51.100.12' },
      { username: 'learner3', ipAddress: '198.51.100.13' },
    ].map(({ username, ipAddress }, index) => ({
      id: `demo-overview-audit-failed-login-${index + 1}`,
      actorId: null,
      actorEmail: userByKey[username].email,
      action: 'AUTH.LOGIN_FAILED',
      resourceType: 'AUTH',
      resourceName: 'Sign in',
      source: 'ANONYMOUS',
      httpMethod: 'POST',
      path: '/auth/signin',
      ipAddress,
      status: 'FAILED',
      errorMessage: 'Invalid demo credentials',
      metadataJson: { demo: true },
      createdAt: new Date(now.getTime() - (index + 1) * 60 * 60 * 1000),
    })),
  );
  for (const { id, ...data } of auditRows) {
    await db.auditLog.upsert({
      where: { id },
      update: data,
      create: { id, ...data },
    });
  }

  const pendingCertificate = {
    organizationId: 'default-academic',
    userId: userByKey.learner2.id,
    courseId: course.id,
    courseTitle: course.title,
    approvalStatus: 'PENDING',
    issuedAt: null,
    expiresAt: null,
    legacy: false,
  };
  await db.certificate.upsert({
    where: { id: 'demo-overview-pending-certificate' },
    update: pendingCertificate,
    create: {
      id: 'demo-overview-pending-certificate',
      ...pendingCertificate,
    },
  });

  const pendingEnrollment = {
    userId: userByKey.learner3.id,
    courseId: 'demo-course-python',
    status: 'PENDING',
    reason: 'Sample request for the training overview.',
    createdAt: new Date(now.getTime() - 3 * 60 * 60 * 1000),
  };
  await db.enrollmentRequest.upsert({
    where: { id: 'demo-overview-pending-enrollment' },
    update: pendingEnrollment,
    create: {
      id: 'demo-overview-pending-enrollment',
      ...pendingEnrollment,
    },
  });

  const repeatedViews = [
    {
      username: 'student',
      courseId: 'demo-course-web',
      lessonId: 'demo-course-web-l1',
    },
    {
      username: 'learner2',
      courseId: 'demo-course-python',
      lessonId: 'demo-course-python-l1',
    },
    {
      username: 'learner3',
      courseId: 'demo-course-web',
      lessonId: 'demo-course-web-l2',
    },
  ];
  for (const [index, view] of repeatedViews.entries()) {
    const data = {
      userId: userByKey[view.username].id,
      lessonId: view.lessonId,
      courseId: view.courseId,
      completed: true,
      watchTime: 900 + index * 120,
      viewCount: 4,
    };
    await db.videoProgress.upsert({
      where: {
        userId_lessonId: {
          userId: data.userId,
          lessonId: data.lessonId,
        },
      },
      update: { viewCount: data.viewCount },
      create: data,
    });
  }

  const assets = [
    ['MEDIA', 'handbook.pdf', 'application/pdf', 8 * 1024 * 1024],
    ['VIDEO_TRANSCODE', 'lesson-demo.mp4', 'video/mp4', 36 * 1024 * 1024],
    ['HOMEWORK_SIGNATURE', 'assignment-signature.png', 'image/png', 512 * 1024],
    ['EXPORT', 'training-report.csv', 'text/csv', 1024 * 1024],
  ];
  for (const [category, originalName, mimeType, sizeBytes] of assets) {
    const storageKey = `demo-overview/${category.toLowerCase()}/${originalName}`;
    const data = {
      originalName,
      storageDriver: 'local',
      mimeType,
      sizeBytes: BigInt(sizeBytes),
      category,
      ownerCourseId: course.id,
      createdById: userByKey.admin.id,
    };
    await db.mediaAsset.upsert({
      where: { storageKey },
      update: data,
      create: { storageKey, ...data },
    });
  }
}

async function main() {
  const now = new Date();
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  // 1. Ensure default Academic workspace exists
  await db.organization.upsert({
    where: { id: 'default-academic' },
    update: {},
    create: {
      id: 'default-academic',
      name: 'Academic Learning',
      mode: 'academic',
      timezone: 'UTC',
      modules: '["certifications"]',
    },
  });

  // 2. Seed Professional demo organization
  const acmeOrgId = 'demo-org-acme';
  await db.organization.upsert({
    where: { id: acmeOrgId },
    update: {
      name: 'Acme Tech Academy',
      mode: 'professional',
      timezone: 'Asia/Ho_Chi_Minh',
      modules: ALL_ORG_MODULES,
    },
    create: {
      id: acmeOrgId,
      name: 'Acme Tech Academy',
      mode: 'professional',
      timezone: 'Asia/Ho_Chi_Minh',
      modules: ALL_ORG_MODULES,
    },
  });

  // 3. Seed Departments in Acme Tech Academy
  const deptEng = await db.department.upsert({
    where: { organizationId_name: { organizationId: acmeOrgId, name: 'Engineering' } },
    update: {},
    create: { id: 'demo-dept-eng', organizationId: acmeOrgId, name: 'Engineering' },
  });
  const deptOps = await db.department.upsert({
    where: { organizationId_name: { organizationId: acmeOrgId, name: 'Operations' } },
    update: {},
    create: { id: 'demo-dept-ops', organizationId: acmeOrgId, name: 'Operations' },
  });

  // 4. Seed Users & Memberships (Academic + Acme)
  const memberships = {};
  for (const u of USERS) {
    const user = await db.user.upsert({
      where: { username: u.username },
      update: {
        email: u.email,
        firstName: u.firstName,
        lastName: u.lastName,
        role: u.role,
        password: passwordHash,
      },
      create: {
        id: u.id,
        username: u.username,
        email: u.email,
        firstName: u.firstName,
        lastName: u.lastName,
        role: u.role,
        password: passwordHash,
      },
    });

    await db.membership.upsert({
      where: { organizationId_userId: { organizationId: 'default-academic', userId: user.id } },
      update: { role: u.academicRole, active: true },
      create: {
        organizationId: 'default-academic',
        userId: user.id,
        role: u.academicRole,
        active: true,
      },
    });

    memberships[u.username] = await db.membership.upsert({
      where: { organizationId_userId: { organizationId: acmeOrgId, userId: user.id } },
      update: {
        role: u.orgRole,
        active: true,
        departmentId: u.department === 'ops' ? deptOps.id : deptEng.id,
      },
      create: {
        organizationId: acmeOrgId,
        userId: user.id,
        role: u.orgRole,
        active: true,
        departmentId: u.department === 'ops' ? deptOps.id : deptEng.id,
      },
    });
  }

  await seedEnterprise(db, USERS);

  // 5. Seed Teams & Team Members
  const teamEng = await db.team.upsert({
    where: { organizationId_name: { organizationId: acmeOrgId, name: 'Platform Engineering' } },
    update: { departmentId: deptEng.id },
    create: {
      id: 'demo-team-eng',
      organizationId: acmeOrgId,
      name: 'Platform Engineering',
      departmentId: deptEng.id,
    },
  });
  const teamOps = await db.team.upsert({
    where: { organizationId_name: { organizationId: acmeOrgId, name: 'Customer Operations' } },
    update: { departmentId: deptOps.id },
    create: {
      id: 'demo-team-ops',
      organizationId: acmeOrgId,
      name: 'Customer Operations',
      departmentId: deptOps.id,
    },
  });

  const teamLinks = [
    { teamId: teamEng.id, membershipId: memberships.admin.id, isManager: true },
    { teamId: teamEng.id, membershipId: memberships.manager.id, isManager: true },
    { teamId: teamEng.id, membershipId: memberships.student.id, isManager: false },
    { teamId: teamEng.id, membershipId: memberships.learner2.id, isManager: false },
    { teamId: teamOps.id, membershipId: memberships.manager.id, isManager: true },
    { teamId: teamOps.id, membershipId: memberships.learner3.id, isManager: false },
  ];
  for (const link of teamLinks) {
    await db.teamMember.upsert({
      where: { teamId_membershipId: { teamId: link.teamId, membershipId: link.membershipId } },
      update: { isManager: link.isManager },
      create: link,
    });
  }

  // 6. Seed 6 Public Academic Courses + 24 Lessons
  const userByKey = {};
  for (const u of USERS) {
    userByKey[u.username] = await db.user.findUnique({ where: { username: u.username } });
  }

  for (const c of PUBLIC_COURSES) {
    const author = c.authorId === 'demo-user-admin' ? userByKey.admin : userByKey.instructor;
    const status = c.status || 'PUBLISHED';
    const isPublic = status === 'PUBLISHED';
    await db.course.upsert({
      where: { id: c.id },
      update: {
        code: c.code || null,
        status,
        title: c.title,
        description: c.description,
        price: c.price,
        imageUrl: c.imageUrl,
        authorId: author.id,
        organizationId: 'default-academic',
        isPublic,
      },
      create: {
        id: c.id,
        code: c.code || null,
        status,
        title: c.title,
        description: c.description,
        price: c.price,
        imageUrl: c.imageUrl,
        authorId: author.id,
        organizationId: 'default-academic',
        isPublic,
      },
    });

    for (const [idx, lesson] of c.lessons.entries()) {
      await db.lesson.upsert({
        where: { id: `${c.id}-l${idx + 1}` },
        update: {
          title: lesson.title,
          content: lesson.content,
          videoUrl: lesson.videoUrl || null,
          order: idx + 1,
        },
        create: {
          id: `${c.id}-l${idx + 1}`,
          courseId: c.id,
          title: lesson.title,
          content: lesson.content,
          videoUrl: lesson.videoUrl || null,
          order: idx + 1,
        },
      });
    }
  }

  // 7. Seed Public Academic Enrollments, Progress & Certificate
  await seedAcademicEnrollment({ userId: userByKey.student.id, course: PUBLIC_COURSES[0], completedCount: 2, daysAgo: 12, now });
  await seedAcademicEnrollment({ userId: userByKey.student.id, course: PUBLIC_COURSES[1], completedCount: 4, daysAgo: 10, now });
  await seedAcademicEnrollment({ userId: userByKey.student.id, course: PUBLIC_COURSES[2], completedCount: 1, daysAgo: 7, now });
  await seedAcademicEnrollment({ userId: userByKey.student.id, course: PUBLIC_COURSES[3], completedCount: 3, daysAgo: 5, now });
  await seedAcademicEnrollment({ userId: userByKey.student.id, course: PUBLIC_COURSES[4], completedCount: 0, daysAgo: 2, now });
  // PUBLIC_COURSES[5] (Python) intentionally unenrolled for `student` so you can test the Enroll button!
  await seedAcademicEnrollment({ userId: userByKey.learner2.id, course: PUBLIC_COURSES[5], completedCount: 2, daysAgo: 6, now });
  await seedAcademicEnrollment({ userId: userByKey.learner3.id, course: PUBLIC_COURSES[0], completedCount: 4, daysAgo: 9, now });

  // 8. Seed 3 Internal Organization Courses + Lessons + Quizzes
  for (const c of INTERNAL_COURSES) {
    const author = c.authorId === 'demo-user-admin' ? userByKey.admin : userByKey.instructor;
    await db.course.upsert({
      where: { id: c.id },
      update: {
        title: c.title,
        description: c.description,
        authorId: author.id,
        organizationId: acmeOrgId,
        isPublic: false,
        price: 0,
        quizJson: JSON.stringify(c.quiz),
        certificationEnabled: c.certificationEnabled,
        validityMonths: c.validityMonths,
        renewalMode: c.renewalMode,
      },
      create: {
        id: c.id,
        title: c.title,
        description: c.description,
        authorId: author.id,
        organizationId: acmeOrgId,
        isPublic: false,
        price: 0,
        quizJson: JSON.stringify(c.quiz),
        certificationEnabled: c.certificationEnabled,
        validityMonths: c.validityMonths,
        renewalMode: c.renewalMode,
      },
    });

    for (const [idx, lesson] of c.lessons.entries()) {
      await db.lesson.upsert({
        where: { id: lesson.id },
        update: { title: lesson.title, content: lesson.content, order: idx + 1 },
        create: {
          id: lesson.id,
          courseId: c.id,
          title: lesson.title,
          content: lesson.content,
          order: idx + 1,
        },
      });
    }
  }

  const [secCourse, safeCourse, onbCourse] = INTERNAL_COURSES;

  // 9. Seed Organization Training Assignments, Cycles, Quiz Attempts, Certificates & Notifications
  // 9a. `student` -> Security (Completed + Passed Quiz + Valid Certificate)
  await db.trainingAssignment.upsert({
    where: { id: 'demo-assign-student-sec' },
    update: {},
    create: {
      id: 'demo-assign-student-sec',
      organizationId: acmeOrgId,
      courseId: secCourse.id,
      userId: userByKey.student.id,
      sourceTeamId: teamEng.id,
      createdAt: new Date(now.getTime() - 20 * DAY),
    },
  });
  await db.trainingCycle.upsert({
    where: { id: 'demo-cycle-student-sec-1' },
    update: {},
    create: {
      id: 'demo-cycle-student-sec-1',
      assignmentId: 'demo-assign-student-sec',
      sequence: 1,
      snapshot: buildSnapshot(secCourse),
      completedLessons: JSON.stringify(secCourse.lessons.map(l => l.id)),
      mode: 'full',
      dueAt: new Date(now.getTime() - 5 * DAY),
      openedAt: new Date(now.getTime() - 20 * DAY),
      completedAt: new Date(now.getTime() - 10 * DAY),
    },
  });
  await db.quizAttempt.upsert({
    where: { id: 'demo-attempt-student-sec-1' },
    update: {},
    create: {
      id: 'demo-attempt-student-sec-1',
      cycleId: 'demo-cycle-student-sec-1',
      answers: JSON.stringify([0, 0]),
      score: 100,
      passed: true,
      createdAt: new Date(now.getTime() - 10 * DAY),
    },
  });
  await db.certificate.upsert({
    where: { id: 'demo-cert-student-sec-1' },
    update: {},
    create: {
      id: 'demo-cert-student-sec-1',
      organizationId: acmeOrgId,
      userId: userByKey.student.id,
      courseId: secCourse.id,
      courseTitle: secCourse.title,
      cycleId: 'demo-cycle-student-sec-1',
      issuedAt: new Date(now.getTime() - 10 * DAY),
      expiresAt: new Date(now.getTime() + 355 * DAY),
    },
  });

  // 9b. `student` -> Safety (In Progress: 1/2 lessons done, due in 5 days)
  await db.trainingAssignment.upsert({
    where: { id: 'demo-assign-student-safe' },
    update: {},
    create: {
      id: 'demo-assign-student-safe',
      organizationId: acmeOrgId,
      courseId: safeCourse.id,
      userId: userByKey.student.id,
      sourceTeamId: teamEng.id,
      createdAt: new Date(now.getTime() - 5 * DAY),
    },
  });
  await db.trainingCycle.upsert({
    where: { id: 'demo-cycle-student-safe-1' },
    update: {},
    create: {
      id: 'demo-cycle-student-safe-1',
      assignmentId: 'demo-assign-student-safe',
      sequence: 1,
      snapshot: buildSnapshot(safeCourse),
      completedLessons: JSON.stringify([safeCourse.lessons[0].id]),
      mode: 'full',
      dueAt: new Date(now.getTime() + 5 * DAY),
      openedAt: new Date(now.getTime() - 5 * DAY),
    },
  });
  await db.notification.upsert({
    where: { dedupeKey: 'demo:student:safe:due-7' },
    update: {},
    create: {
      organizationId: acmeOrgId,
      userId: userByKey.student.id,
      recipient: userByKey.student.email,
      kind: 'due-7',
      cycleId: 'demo-cycle-student-safe-1',
      dedupeKey: 'demo:student:safe:due-7',
      subject: 'Reminder: Workplace Safety & Compliance due in 5 days',
      message: 'Please finish the remaining lesson and pass the quiz before the deadline.',
      emailStatus: 'disabled',
    },
  });

  // 9c. `student` -> Onboarding (Not Started: 0/2 lessons, due in 10 days)
  await db.trainingAssignment.upsert({
    where: { id: 'demo-assign-student-onb' },
    update: {},
    create: {
      id: 'demo-assign-student-onb',
      organizationId: acmeOrgId,
      courseId: onbCourse.id,
      userId: userByKey.student.id,
      sourceTeamId: teamEng.id,
      createdAt: new Date(now.getTime() - 1 * DAY),
    },
  });
  await db.trainingCycle.upsert({
    where: { id: 'demo-cycle-student-onb-1' },
    update: {},
    create: {
      id: 'demo-cycle-student-onb-1',
      assignmentId: 'demo-assign-student-onb',
      sequence: 1,
      snapshot: buildSnapshot(onbCourse),
      completedLessons: '[]',
      mode: 'full',
      dueAt: new Date(now.getTime() + 10 * DAY),
      openedAt: new Date(now.getTime() - 1 * DAY),
    },
  });

  // 9d. `learner2` -> Security (Completed cycle 1 + Expiring certificate in 15 days + Open Renewal cycle 2 in quiz mode)
  await db.trainingAssignment.upsert({
    where: { id: 'demo-assign-learner2-sec' },
    update: {},
    create: {
      id: 'demo-assign-learner2-sec',
      organizationId: acmeOrgId,
      courseId: secCourse.id,
      userId: userByKey.learner2.id,
      sourceTeamId: teamEng.id,
      createdAt: new Date(now.getTime() - 350 * DAY),
    },
  });
  await db.trainingCycle.upsert({
    where: { id: 'demo-cycle-learner2-sec-1' },
    update: {},
    create: {
      id: 'demo-cycle-learner2-sec-1',
      assignmentId: 'demo-assign-learner2-sec',
      sequence: 1,
      snapshot: buildSnapshot(secCourse),
      completedLessons: JSON.stringify(secCourse.lessons.map(l => l.id)),
      mode: 'full',
      dueAt: new Date(now.getTime() - 340 * DAY),
      openedAt: new Date(now.getTime() - 350 * DAY),
      completedAt: new Date(now.getTime() - 345 * DAY),
    },
  });
  await db.quizAttempt.upsert({
    where: { id: 'demo-attempt-learner2-sec-1' },
    update: {},
    create: {
      id: 'demo-attempt-learner2-sec-1',
      cycleId: 'demo-cycle-learner2-sec-1',
      answers: JSON.stringify([0, 0]),
      score: 100,
      passed: true,
      createdAt: new Date(now.getTime() - 345 * DAY),
    },
  });
  await db.certificate.upsert({
    where: { id: 'demo-cert-learner2-sec-1' },
    update: {},
    create: {
      id: 'demo-cert-learner2-sec-1',
      organizationId: acmeOrgId,
      userId: userByKey.learner2.id,
      courseId: secCourse.id,
      courseTitle: secCourse.title,
      cycleId: 'demo-cycle-learner2-sec-1',
      issuedAt: new Date(now.getTime() - 345 * DAY),
      expiresAt: new Date(now.getTime() + 15 * DAY),
    },
  });
  await db.trainingCycle.upsert({
    where: { id: 'demo-cycle-learner2-sec-2' },
    update: {},
    create: {
      id: 'demo-cycle-learner2-sec-2',
      assignmentId: 'demo-assign-learner2-sec',
      sequence: 2,
      renewalOfId: 'demo-cert-learner2-sec-1',
      snapshot: buildSnapshot(secCourse),
      completedLessons: '[]',
      mode: 'quiz',
      dueAt: new Date(now.getTime() + 15 * DAY),
      openedAt: new Date(now.getTime() - 15 * DAY),
    },
  });

  // 9e. `learner2` -> Safety (Overdue by 3 days)
  await db.trainingAssignment.upsert({
    where: { id: 'demo-assign-learner2-safe' },
    update: {},
    create: {
      id: 'demo-assign-learner2-safe',
      organizationId: acmeOrgId,
      courseId: safeCourse.id,
      userId: userByKey.learner2.id,
      sourceTeamId: teamEng.id,
      createdAt: new Date(now.getTime() - 14 * DAY),
    },
  });
  await db.trainingCycle.upsert({
    where: { id: 'demo-cycle-learner2-safe-1' },
    update: {},
    create: {
      id: 'demo-cycle-learner2-safe-1',
      assignmentId: 'demo-assign-learner2-safe',
      sequence: 1,
      snapshot: buildSnapshot(safeCourse),
      completedLessons: '[]',
      mode: 'full',
      dueAt: new Date(now.getTime() - 3 * DAY),
      openedAt: new Date(now.getTime() - 14 * DAY),
    },
  });
  await db.notification.upsert({
    where: { dedupeKey: 'demo:learner2:safe:overdue-0' },
    update: {},
    create: {
      organizationId: acmeOrgId,
      userId: userByKey.learner2.id,
      recipient: userByKey.learner2.email,
      kind: 'overdue-0',
      cycleId: 'demo-cycle-learner2-safe-1',
      dedupeKey: 'demo:learner2:safe:overdue-0',
      subject: 'Overdue: Workplace Safety & Compliance',
      message: 'This assigned training is overdue. Please complete it as soon as possible.',
      emailStatus: 'disabled',
    },
  });

  // 9f. `learner3` (Operations) -> Safety (Completed + Certified) & Security (In Progress)
  await db.trainingAssignment.upsert({
    where: { id: 'demo-assign-learner3-safe' },
    update: {},
    create: {
      id: 'demo-assign-learner3-safe',
      organizationId: acmeOrgId,
      courseId: safeCourse.id,
      userId: userByKey.learner3.id,
      sourceTeamId: teamOps.id,
      createdAt: new Date(now.getTime() - 12 * DAY),
    },
  });
  await db.trainingCycle.upsert({
    where: { id: 'demo-cycle-learner3-safe-1' },
    update: {},
    create: {
      id: 'demo-cycle-learner3-safe-1',
      assignmentId: 'demo-assign-learner3-safe',
      sequence: 1,
      snapshot: buildSnapshot(safeCourse),
      completedLessons: JSON.stringify(safeCourse.lessons.map(l => l.id)),
      mode: 'full',
      dueAt: new Date(now.getTime() + 2 * DAY),
      openedAt: new Date(now.getTime() - 12 * DAY),
      completedAt: new Date(now.getTime() - 4 * DAY),
    },
  });
  await db.quizAttempt.upsert({
    where: { id: 'demo-attempt-learner3-safe-1' },
    update: {},
    create: {
      id: 'demo-attempt-learner3-safe-1',
      cycleId: 'demo-cycle-learner3-safe-1',
      answers: JSON.stringify([0, 0]),
      score: 100,
      passed: true,
      createdAt: new Date(now.getTime() - 4 * DAY),
    },
  });
  await db.certificate.upsert({
    where: { id: 'demo-cert-learner3-safe-1' },
    update: {},
    create: {
      id: 'demo-cert-learner3-safe-1',
      organizationId: acmeOrgId,
      userId: userByKey.learner3.id,
      courseId: safeCourse.id,
      courseTitle: safeCourse.title,
      cycleId: 'demo-cycle-learner3-safe-1',
      issuedAt: new Date(now.getTime() - 4 * DAY),
      expiresAt: new Date(now.getTime() + 361 * DAY),
    },
  });

  await db.trainingAssignment.upsert({
    where: { id: 'demo-assign-learner3-sec' },
    update: {},
    create: {
      id: 'demo-assign-learner3-sec',
      organizationId: acmeOrgId,
      courseId: secCourse.id,
      userId: userByKey.learner3.id,
      sourceTeamId: teamOps.id,
      createdAt: new Date(now.getTime() - 3 * DAY),
    },
  });
  await db.trainingCycle.upsert({
    where: { id: 'demo-cycle-learner3-sec-1' },
    update: {},
    create: {
      id: 'demo-cycle-learner3-sec-1',
      assignmentId: 'demo-assign-learner3-sec',
      sequence: 1,
      snapshot: buildSnapshot(secCourse),
      completedLessons: JSON.stringify([secCourse.lessons[0].id]),
      mode: 'full',
      dueAt: new Date(now.getTime() + 7 * DAY),
      openedAt: new Date(now.getTime() - 3 * DAY),
    },
  });

  await seedOverviewFixtures({ now, userByKey });

  // 10. Seed 1 pending Invitation for demo visibility in Admin > Members/Invitations
  const inviteTokenHash = createHash('sha256').update('demo-invite-token-newhire').digest('hex');
  await db.invitation.upsert({
    where: { tokenHash: inviteTokenHash },
    update: { expiresAt: new Date(now.getTime() + 7 * DAY) },
    create: {
      id: 'demo-invite-newhire',
      organizationId: acmeOrgId,
      email: 'new.hire@letslearn.demo',
      role: 'learner',
      tokenHash: inviteTokenHash,
      expiresAt: new Date(now.getTime() + 7 * DAY),
    },
  });

  await seedTags(db);

  console.log(
    JSON.stringify(
      {
        seeded: true,
        accounts: USERS.map(u => ({
          username: u.username,
          email: u.email,
          platformRole: u.role,
          acmeOrgRole: u.orgRole,
        })),
        publicCourses: PUBLIC_COURSES.length,
        internalCourses: INTERNAL_COURSES.length,
        organization: { id: acmeOrgId, name: 'Acme Tech Academy', mode: 'professional' },
      },
      null,
      2,
    ),
  );
}

main()
  .catch(err => {
    console.error('Demo seed failed:', err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
