// Common types for the application

export interface User {
  id: string;
  username: string;
  email: string;
  role: string;
  isActive: boolean;
  createdAt?: string;
}

export interface Instructor {
  id: string;
  username: string;
  email: string;
}

export interface LessonMediaAsset {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  category: string;
  url: string;
}

export interface LessonGlossaryItem {
  term: string;
  definition: string;
}

export interface CourseAssessmentLinkItem {
  id: string;
  assessmentId: string;
  chapterId: string | null;
  placement: "PRE_COURSE" | "CHAPTER" | "SESSION" | "POST_COURSE";
  sessionId?: string | null;
  order: number;
  requiredForCompletion?: boolean;
  assessment: {
    id: string;
    title: string;
    description: string | null;
    graded: boolean;
    passScore: number;
    totalPoints?: number;
    timeLimitMinutes: number | null;
    availableFrom: string | null;
    allowRetake: boolean;
    _count: { questions: number };
  };
}

export interface CourseHomeworkSummaryItem {
  id: string;
  lessonId: string | null;
  sessionId?: string | null;
  title: string;
  dueAt: string | null;
  availableFrom: string | null;
  requiredForCompletion: boolean;
}

export interface Course {
  imageUrl?: string | null;
  id: string;
  title: string;
  description: string;
  price?: number;
  authorId?: string;
  isPublished?: boolean;
  certificationEnabled?: boolean;
  deliveryMode?: string;
  homeworkEnabled?: boolean;
  author: {
    id: string;
    username: string;
  };
  lessons: Lesson[];
  assessmentLinks?: CourseAssessmentLinkItem[];
  homeworkAssignments?: CourseHomeworkSummaryItem[];
  courseTags?: Array<{
    tag: {
      id: string;
      nameI18n: import("@/components/admin/shared/MultiLangInput").MultiLangValue;
    };
  }>;
  _count: {
    lessons: number;
    enrollments: number;
  };
}

export interface Lesson {
  id: string;
  title: string;
  description?: string | null;
  content?: string | null;
  videoUrl?: string | null;
  hasVideo?: boolean;
  locked?: boolean;
  minReadMinutes?: number;
  videoCompletionPercent?: number;
  videoDurationSeconds?: number | null;
  glossaryJson?: LessonGlossaryItem[] | unknown;
  primaryMediaId?: string | null;
  primaryMedia?: LessonMediaAsset | null;
  attachmentMediaIds?: string[] | unknown;
  attachments?: LessonMediaAsset[];
  duration?: number;
  order: number;
  courseId: string;
  completed?: boolean;
  watchTime?: number;
}

export type CourseStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export type AdminCourseSort =
  | "display_order"
  | "updated_desc"
  | "created_desc"
  | "title_asc"
  | "title_desc";

export interface AdminInstructor {
  id: string;
  username: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
}

export interface AdminCourseItem {
  deliveryMode?: import("./admin-course-builder").DeliveryMode;
  enrollmentMode?: import("./admin-course-builder").EnrollmentMode;
  creationMethod?: import("./admin-course-builder").CreationMethod;
  primaryLanguage?: string;
  tags?: import("./admin-course-builder").CourseTag[];
  publishedAt?: string | null;

  id: string;
  code: string | null;
  title: string;
  description: string | null;
  imageUrl: string | null;
  price: number;
  status: CourseStatus;
  isPublic: boolean;
  isPublished: boolean;
  canDelete: boolean;
  authorId: string;
  author: AdminInstructor;
  instructor: AdminInstructor;
  createdAt: string;
  updatedAt: string;
  _count: {
    lessons: number;
    enrollments: number;
    assignments: number;
    offlineSessions?: number;
  };
}

export interface AdminCourseLessonSummary {
  id: string;
  title: string;
  order: number;
  videoUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminCourseDetail extends AdminCourseItem {
  lessons: AdminCourseLessonSummary[];
}

export interface AdminCoursesPaginatedResponse {
  items: AdminCourseItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  counts: {
    all: number;
    published: number;
    draft: number;
    archived: number;
  };
}

export interface CreateCourseData {
  code?: string;
  title: string;
  description: string;
  price?: number;
  instructorId: string;
  status?: CourseStatus;
  isPublic?: boolean;
  isPublished?: boolean;
  imageUrl?: string;
}

export interface UpdateCourseData {
  code?: string;
  imageUrl?: string;
  title?: string;
  description?: string;
  price?: number;
  instructorId?: string;
  status?: CourseStatus;
  isPublic?: boolean;
  isPublished?: boolean;
}

export interface CreateUserData {
  username: string;
  email: string;
  password: string;
  role?: string;
}

export interface UpdateUserData {
  username?: string;
  email?: string;
  password?: string;
  role?: string;
  isActive?: boolean;
}

export interface CreateLessonData {
  title: string;
  description: string;
  videoUrl?: string;
  courseId: string;
}

export interface UpdateLessonData {
  title?: string;
  content?: string;
  videoUrl?: string | null;
  duration?: number;
  order?: number;
}

export interface ProgressData {
  courseId: string;
  overallProgress: number;
  lessons: {
    id: string;
    completed: boolean;
    watchTime: number;
  }[];
}

export interface LessonWithProgress extends Lesson {
  completed: boolean;
  watchTime: number;
}
