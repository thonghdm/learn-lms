import { uploadProgress } from "./upload-progress";
import { downloadBlob } from "./blob-utils";
import axios from "axios";
import { classifyApiError } from "./api-error";
import { getSession, signOut } from "next-auth/react";
import type {
  LearnerAssessmentDetail,
  LearnerAssessmentSubmitResult,
  LearnerAssessmentsResponse,
  LearnerCatalogResponse,
  LearnerCertificatesResponse,
  LearnerDashboard,
  LearnerHomeworkResponse,
  LearnerMyCoursesResponse,
  LearnerNotificationsResponse,
  LearnerProgramDetail,
} from "@/types/learner-dashboard";
import type {
  CourseReviewRecord,
  CourseSurveyResponseRecord,
  LearnerCourseReviewState,
  LearnerCourseSurveyState,
  UpsertCourseReviewPayload,
  UpsertCourseSurveyPayload,
} from "@/types/course-review";

let signingOutOn401 = false;

// Use a fixed API URL for debugging - change back to process.env.NEXT_PUBLIC_API_URL later
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

const api = axios.create({
  baseURL: API_URL,
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 30000, // Increased timeout for better reliability
  withCredentials: true, // Keep this if your backend is configured for credentials
});

// Add request interceptor to handle request configuration and authentication
api.interceptors.request.use(
  async (config) => {
    // Get the session and add the token to the Authorization header
    const session = await getSession();
    if (session?.accessToken) {
      config.headers.Authorization = `Bearer ${session.accessToken}`;
    }

    // You can add logging here for debugging
    // console.log(`Making ${config.method} request to ${config.url}`);
    return config;
  },
  (error) => {
    console.error("Request configuration error:", error);
    return Promise.reject(error);
  },
);

// Improve the response error interceptor
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (axios.isCancel(error) || error.code === "ERR_CANCELED") {
      return Promise.reject(error);
    }
    if (error.code === "ECONNABORTED") {
      console.error(
        "Request timeout - the server took too long to respond:",
        error,
      );
    } else if (error.response) {
      // The request was made and the server responded with a status code
      // that falls out of the range of 2xx
      console.error(
        `API Error (${error.response.status}): ${
          error.response.data?.message ||
          error.response.statusText ||
          "Unknown error"
        }`,
      );

      // Handle 401 Unauthorized errors: clear the stale NextAuth session before
      // navigating to /auth/signin so SignInPage does not bounce back to /dashboard.
      if (
        error.response.status === 401 &&
        typeof window !== "undefined" &&
        !signingOutOn401 &&
        !window.location.pathname.startsWith("/auth/signin")
      ) {
        signingOutOn401 = true;
        localStorage.removeItem("authToken");
        delete api.defaults.headers.common["Authorization"];
        void signOut({ callbackUrl: "/auth/signin" });
      }
    } else if (error.request) {
      // The request was made but no response was received
      console.error("Network error - no response received:", error.request);
    } else {
      // Something happened in setting up the request that triggered an Error
      console.error("Request setup error:", error.message);
    }
    return Promise.reject(error);
  },
);

// Function to set the auth token in the headers
export const setAuthToken = (token: string | null) => {
  if (token) {
    api.defaults.headers.common["Authorization"] = `Bearer ${token}`;
    // Store token in localStorage for persistence across page refreshes
    if (typeof window !== "undefined") {
      localStorage.setItem("authToken", token);
    }
  } else {
    delete api.defaults.headers.common["Authorization"];
    // Remove token from localStorage when logging out
    if (typeof window !== "undefined") {
      localStorage.removeItem("authToken");
    }
  }
};

// Initialize token from localStorage on app startup
if (typeof window !== "undefined") {
  const token = localStorage.getItem("authToken");
  if (token) {
    setAuthToken(token);
  }
}

const retryRequest = async <T>(
  fn: () => Promise<T>,
  signal?: AbortSignal,
  retries = 3,
  delay = 1000,
): Promise<T> => {
  signal?.throwIfAborted();
  try {
    return await fn();
  } catch (error) {
    const { kind, status } = classifyApiError(error);
    if (
      retries <= 0 ||
      signal?.aborted ||
      kind === "canceled" ||
      (status !== undefined && status >= 400 && status < 500)
    )
      throw error;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", abort);
        resolve();
      }, delay);
      function abort() {
        clearTimeout(timer);
        reject(signal?.reason);
      }
      signal?.addEventListener("abort", abort, { once: true });
    });
    return retryRequest(fn, signal, retries - 1, delay);
  }
};

export const fetchCourses = async (signal?: AbortSignal) => {
  try {
    // Use the retry mechanism for the request
    const response = await retryRequest(
      () => api.get("/courses", { signal }),
      signal,
    );
    return response.data;
  } catch (error) {
    console.error("Error fetching courses:", error);
    // Provide more user-friendly error for debugging
    if (axios.isAxiosError(error)) {
      if (!error.response) {
        console.error(
          "Network error detected. Please check if your backend server is running at:",
          API_URL,
        );
      }
    }
    throw error;
  }
};

export const fetchCourseById = async (
  id: string,
  token?: string,
  signal?: AbortSignal,
) => {
  try {
    if (token) setAuthToken(token);
    const response = await api.get(`/courses/${id}`, {
      signal,
      ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    });
    return response.data;
  } catch (error) {
    console.error(`Error fetching course ${id}:`, error);
    throw error;
  }
};

export const fetchLessons = async (courseId: string, signal?: AbortSignal) => {
  try {
    const response = await api.get(`/lessons?courseId=${courseId}`, { signal });
    return response.data;
  } catch (error) {
    console.error(`Error fetching lessons for course ${courseId}:`, error);
    throw error;
  }
};

export const fetchEnrollments = async (token: string, signal?: AbortSignal) => {
  setAuthToken(token);
  try {
    const response = await api.get("/enrollments/my-courses", { signal });
    return response.data;
  } catch (error) {
    console.error("Error fetching enrollments:", error);
    throw error;
  }
};

export const fetchLearnerDashboard = async (signal?: AbortSignal) => {
  const response = await api.get<LearnerDashboard>("/learner/dashboard", {
    signal,
  });
  return response.data;
};

export const fetchLearnerNotifications = async (
  params?: {
    status?: "ALL" | "UNREAD";
    q?: string;
    page?: number;
    pageSize?: number;
  },
  signal?: AbortSignal,
) => {
  const response = await api.get<LearnerNotificationsResponse>(
    "/learner/notifications",
    { params, signal },
  );
  return response.data;
};

export const markLearnerNotificationRead = async (notificationId: string) => {
  const response = await api.post<{ updated: number }>(
    `/learner/notifications/${notificationId}/read`,
  );
  return response.data;
};

export const markAllLearnerNotificationsRead = async () => {
  const response = await api.post<{ updated: number }>(
    "/learner/notifications/read-all",
  );
  return response.data;
};

export const fetchLearnerCatalog = async (
  params: {
    type?: "all" | "program" | "course";
    enrollment?: "all" | "enrolled" | "available";
    q?: string;
    sort?: "display_order" | "popular" | "lessons" | "alphabetical";
    page?: number;
    pageSize?: number;
  },
  signal?: AbortSignal,
) => {
  const response = await api.get<LearnerCatalogResponse>("/learner/catalog", {
    params,
    signal,
  });
  return response.data;
};

export const fetchLearnerProgramDetail = async (
  programId: string,
  signal?: AbortSignal,
) => {
  const response = await api.get<LearnerProgramDetail>(
    `/learner/programs/${programId}`,
    { signal },
  );
  return response.data;
};

export const enrollInLearnerProgram = async (programId: string) => {
  const response = await api.post<{
    programId: string;
    status: "ENROLLED" | "PENDING";
    totalCourses: number;
    enrolledCourseCount?: number;
  }>(`/learner/programs/${programId}/enroll`);
  return response.data;
};

export const fetchLearnerMyCourses = async (
  params: {
    kind?: "course" | "program";
    status?: "ALL" | "IN_PROGRESS" | "COMPLETED" | "NOT_STARTED";
    q?: string;
    page?: number;
    pageSize?: number;
  },
  signal?: AbortSignal,
) => {
  const response = await api.get<LearnerMyCoursesResponse>(
    "/learner/my-courses",
    { params, signal },
  );
  return response.data;
};

export const fetchLearnerCertificates = async (
  params?: {
    source?: "ALL" | "COURSE" | "EXTERNAL";
    q?: string;
    page?: number;
    pageSize?: number;
  },
  signal?: AbortSignal,
) => {
  const response = await api.get<LearnerCertificatesResponse>(
    "/learner/certificates",
    { params, signal },
  );
  return response.data;
};

export const uploadExternalCertificate = async (
  formData: FormData,
  onUploadProgress?: (percent: number) => void,
) => {
  const response = await api.post("/learner/certificates/external", formData, {
    headers: { "Content-Type": undefined },
    onUploadProgress: uploadProgress(onUploadProgress),
  });
  return response.data;
};

export const fetchExternalCertificateFile = async (
  certificateId: string,
  signal?: AbortSignal,
) => {
  const response = await api.get<Blob>(
    `/learner/certificates/${certificateId}/file`,
    { responseType: "blob", signal },
  );
  return response.data;
};

export const deleteExternalCertificate = async (certificateId: string) => {
  const response = await api.delete<{ deleted: boolean }>(
    `/learner/certificates/${certificateId}`,
  );
  return response.data;
};

export const fetchLearnerAssessments = async (
  params?: {
    status?:
      | "ALL"
      | "NOT_STARTED"
      | "SCHEDULED"
      | "PASSED"
      | "FAILED"
      | "OVERDUE";
    q?: string;
    page?: number;
    pageSize?: number;
  },
  signal?: AbortSignal,
) => {
  const response = await api.get<LearnerAssessmentsResponse>(
    "/learner/assessments",
    { params, signal },
  );
  return response.data;
};

export const fetchLearnerHomework = async (
  params?: {
    status?:
      | "ALL"
      | "NOT_STARTED"
      | "SUBMITTED"
      | "RETURNED"
      | "APPROVED"
      | "FAILED"
      | "SCHEDULED"
      | "OVERDUE";
    q?: string;
    page?: number;
    pageSize?: number;
  },
  signal?: AbortSignal,
) => {
  const response = await api.get<LearnerHomeworkResponse>("/learner/homework", {
    params,
    signal,
  });
  return response.data;
};

export const enrollInCourse = async (courseId: string, token: string) => {
  setAuthToken(token);
  try {
    const response = await api.post("/enrollments", { courseId });
    return response.data;
  } catch (error) {
    console.error(`Error enrolling in course ${courseId}:`, error);
    throw error;
  }
};

export const updateProgress = async (
  courseId: string,
  progress: number,
  token: string,
) => {
  setAuthToken(token);
  try {
    const response = await api.put("/enrollments/progress", {
      courseId,
      progress,
    });
    return response.data;
  } catch (error) {
    console.error(`Error updating progress for course ${courseId}:`, error);
    throw error;
  }
};

export const unenrollFromCourse = async (courseId: string, token: string) => {
  setAuthToken(token);
  try {
    const response = await api.delete(`/enrollments/${courseId}`);
    return response.data;
  } catch (error) {
    console.error(`Error unenrolling from course ${courseId}:`, error);
    throw error;
  }
};

export const registerUser = async (userData: {
  username: string;
  email: string;
  password: string;
  firstName?: string;
  lastName?: string;
}) => {
  const response = await api.post("/auth/register", userData);
  return response.data;
};

export const checkEnrollmentStatus = async (
  courseId: string,
  token: string,
  signal?: AbortSignal,
) => {
  setAuthToken(token);
  try {
    const response = await api.get(`/enrollments/${courseId}/status`, {
      signal,
    });
    return response.data;
  } catch (error) {
    console.error(
      `Error checking enrollment status for course ${courseId}:`,
      error,
    );
    throw error;
  }
};

export const getVideoProgress = async (
  lessonId: string,
  token: string,
  signal?: AbortSignal,
) => {
  setAuthToken(token);
  try {
    const response = await api.get(`/progress/video/lesson/${lessonId}`, {
      signal,
    });
    return response.data;
  } catch (error) {
    console.error(
      `Error getting video progress for lesson ${lessonId}:`,
      error,
    );
    throw error;
  }
};

export const getCourseVideosProgress = async (
  courseId: string,
  token: string,
  signal?: AbortSignal,
) => {
  setAuthToken(token);
  try {
    const response = await api.get(`/progress/video/${courseId}`, { signal });
    return response.data;
  } catch (error) {
    console.error(
      `Error getting course videos progress for course ${courseId}:`,
      error,
    );
    throw error;
  }
};

export const updateVideoProgress = async (
  data: {
    lessonId: string;
    courseId: string;
    watchTime?: number;
    completed?: boolean;
    videoDurationSeconds?: number;
  },
  token: string,
) => {
  setAuthToken(token);
  try {
    const response = await api.put("/progress/video", data);
    return response.data;
  } catch (error) {
    console.error(`Error updating video progress:`, error);
    throw error;
  }
};

export const requestStudyCoach = async (
  data: {
    prompt: string;
    intent?: string;
    courseId?: string;
    recentCourseIds?: string[];
  },
  token: string,
) => {
  setAuthToken(token);
  try {
    const response = await api.post("/ai/study-coach", data);
    return response.data;
  } catch (error) {
    console.error("Error requesting AI study coach:", error);
    throw error;
  }
};

export default api;

export const fetchCompletionCertificate = async (
  courseId: string,
  token: string,
  signal?: AbortSignal,
): Promise<{ issuedAt: string | null; legacy: boolean }> => {
  const response = await api.get(`/enrollments/${courseId}/certificate`, {
    signal,
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data;
};

export const fetchCourseHomework = async (
  courseId: string,
  token: string,
  signal?: AbortSignal,
) => {
  setAuthToken(token);
  const response = await api.get(`/courses/${courseId}/homework`, { signal });
  return response.data;
};

export const submitCourseHomework = async (
  courseId: string,
  assignmentId: string,
  file: File,
  learnerNote: string,
  token: string,
  onUploadProgress?: (percent: number) => void,
) => {
  setAuthToken(token);
  const form = new FormData();
  form.append("file", file);
  if (learnerNote.trim()) form.append("learnerNote", learnerNote.trim());
  const response = await api.post(
    `/courses/${courseId}/homework/assignments/${assignmentId}/submissions`,
    form,
    {
      headers: { "Content-Type": undefined },
      onUploadProgress: uploadProgress(onUploadProgress),
    },
  );
  return response.data;
};

const fetchCourseHomeworkBlob = async (
  path: string,
  token?: string,
  signal?: AbortSignal,
) => {
  if (token) setAuthToken(token);
  const response = await api.get<Blob>(path, {
    signal,
    responseType: "blob",
    ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
  });
  return response.data;
};

export const fetchCourseHomeworkBlobUrl = async (
  path: string,
  token?: string,
  signal?: AbortSignal,
) => URL.createObjectURL(await fetchCourseHomeworkBlob(path, token, signal));

export const downloadCourseHomeworkFile = async (
  path: string,
  token: string | undefined,
  filename: string,
  signal?: AbortSignal,
) => {
  downloadBlob(await fetchCourseHomeworkBlob(path, token, signal), filename);
};

export const fetchLearnerAssessmentDetail = async (
  assessmentId: string,
  signal?: AbortSignal,
): Promise<LearnerAssessmentDetail> => {
  const response = await api.get<LearnerAssessmentDetail>(
    `/learner/assessments/${encodeURIComponent(assessmentId)}`,
    { signal },
  );
  return response.data;
};

export const startLearnerAssessment = async (assessmentId: string) => {
  const response = await api.post<LearnerAssessmentDetail>(
    `/learner/assessments/${encodeURIComponent(assessmentId)}/start`,
  );
  return response.data;
};

export const submitLearnerAssessment = async (
  assessmentId: string,
  answers: Record<string, number[]>,
  sessionId?: string,
): Promise<LearnerAssessmentSubmitResult> => {
  const response = await api.post<LearnerAssessmentSubmitResult>(
    `/learner/assessments/${encodeURIComponent(assessmentId)}/submit`,
    { answers, sessionId },
  );
  return response.data;
};

export const fetchLearnerAssessmentAttemptReview = async (
  assessmentId: string,
  attemptId: string,
  signal?: AbortSignal,
): Promise<LearnerAssessmentSubmitResult> => {
  const response = await api.get<LearnerAssessmentSubmitResult>(
    `/learner/assessments/${encodeURIComponent(assessmentId)}/attempts/${encodeURIComponent(attemptId)}`,
    { signal },
  );
  return response.data;
};

export const fetchLearnerCourseReview = async (
  courseId: string,
  token?: string,
  signal?: AbortSignal,
): Promise<LearnerCourseReviewState> => {
  if (token) setAuthToken(token);
  const response = await api.get<LearnerCourseReviewState>(
    `/learner/courses/${encodeURIComponent(courseId)}/review`,
    {
      signal,
      ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    },
  );
  return response.data;
};

export const submitLearnerCourseReview = async (
  courseId: string,
  data: UpsertCourseReviewPayload,
  token?: string,
): Promise<CourseReviewRecord> => {
  if (token) setAuthToken(token);
  const response = await api.put<CourseReviewRecord>(
    `/learner/courses/${encodeURIComponent(courseId)}/review`,
    data,
    token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
  );
  return response.data;
};

export const fetchLearnerCourseSurvey = async (
  courseId: string,
  token?: string,
  signal?: AbortSignal,
): Promise<LearnerCourseSurveyState> => {
  if (token) setAuthToken(token);
  const response = await api.get<LearnerCourseSurveyState>(
    `/learner/courses/${encodeURIComponent(courseId)}/survey`,
    {
      signal,
      ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    },
  );
  return response.data;
};

export const submitLearnerCourseSurvey = async (
  courseId: string,
  data: UpsertCourseSurveyPayload,
  token?: string,
): Promise<CourseSurveyResponseRecord> => {
  if (token) setAuthToken(token);
  const response = await api.put<CourseSurveyResponseRecord>(
    `/learner/courses/${encodeURIComponent(courseId)}/survey`,
    data,
    token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
  );
  return response.data;
};
