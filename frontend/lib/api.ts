import axios from "axios";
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
console.log("Using API URL:", API_URL);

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

// Utility function for retrying failed requests
const retryRequest = async <T>(
  fn: () => Promise<T>,
  retries = 3,
  delay = 1000,
): Promise<T> => {
  try {
    return await fn();
  } catch (error) {
    if (retries <= 0) throw error;

    console.log(`Retrying request... Attempts left: ${retries}`);
    await new Promise((resolve) => setTimeout(resolve, delay));
    return retryRequest(fn, retries - 1, delay);
  }
};

export const fetchCourses = async () => {
  try {
    // Use the retry mechanism for the request
    const response = await retryRequest(() => api.get("/courses"));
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

export const fetchCourseById = async (id: string, token?: string) => {
  try {
    if (token) setAuthToken(token);
    const response = await api.get(
      `/courses/${id}`,
      token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
    );
    return response.data;
  } catch (error) {
    console.error(`Error fetching course ${id}:`, error);
    throw error;
  }
};

export const fetchLessons = async (courseId: string) => {
  try {
    const response = await api.get(`/lessons?courseId=${courseId}`);
    return response.data;
  } catch (error) {
    console.error(`Error fetching lessons for course ${courseId}:`, error);
    throw error;
  }
};

export const fetchEnrollments = async (token: string) => {
  setAuthToken(token);
  try {
    const response = await api.get("/enrollments/my-courses");
    return response.data;
  } catch (error) {
    console.error("Error fetching enrollments:", error);
    throw error;
  }
};

export const fetchLearnerDashboard = async () => {
  const response = await api.get<LearnerDashboard>("/learner/dashboard");
  return response.data;
};

export const fetchLearnerNotifications = async (params?: {
  status?: "ALL" | "UNREAD";
  q?: string;
  page?: number;
  pageSize?: number;
}) => {
  const response = await api.get<LearnerNotificationsResponse>(
    "/learner/notifications",
    { params },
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

export const fetchLearnerCatalog = async (params: {
  type?: "all" | "program" | "course";
  enrollment?: "all" | "enrolled" | "available";
  q?: string;
  sort?: "display_order" | "popular" | "lessons" | "alphabetical";
  page?: number;
  pageSize?: number;
}) => {
  const response = await api.get<LearnerCatalogResponse>("/learner/catalog", {
    params,
  });
  return response.data;
};

export const fetchLearnerProgramDetail = async (programId: string) => {
  const response = await api.get<LearnerProgramDetail>(
    `/learner/programs/${programId}`,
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

export const fetchLearnerMyCourses = async (params: {
  kind?: "course" | "program";
  status?: "ALL" | "IN_PROGRESS" | "COMPLETED" | "NOT_STARTED";
  q?: string;
  page?: number;
  pageSize?: number;
}) => {
  const response = await api.get<LearnerMyCoursesResponse>(
    "/learner/my-courses",
    { params },
  );
  return response.data;
};

export const fetchLearnerCertificates = async (params?: {
  source?: "ALL" | "COURSE" | "EXTERNAL";
  q?: string;
  page?: number;
  pageSize?: number;
}) => {
  const response = await api.get<LearnerCertificatesResponse>(
    "/learner/certificates",
    { params },
  );
  return response.data;
};

export const uploadExternalCertificate = async (formData: FormData) => {
  const response = await api.post("/learner/certificates/external", formData, {
    headers: { "Content-Type": undefined },
  });
  return response.data;
};

export const fetchExternalCertificateFile = async (certificateId: string) => {
  const response = await api.get<Blob>(
    `/learner/certificates/${certificateId}/file`,
    { responseType: "blob" },
  );
  return response.data;
};

export const deleteExternalCertificate = async (certificateId: string) => {
  const response = await api.delete<{ deleted: boolean }>(
    `/learner/certificates/${certificateId}`,
  );
  return response.data;
};

export const fetchLearnerAssessments = async (params?: {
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
}) => {
  const response = await api.get<LearnerAssessmentsResponse>(
    "/learner/assessments",
    { params },
  );
  return response.data;
};

export const fetchLearnerHomework = async (params?: {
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
}) => {
  const response = await api.get<LearnerHomeworkResponse>("/learner/homework", {
    params,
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
  try {
    console.log("Attempting to register user at:", API_URL + "/auth/register");
    const response = await api.post("/auth/register", userData);
    console.log("Registration successful:", response.data);
    return response.data;
  } catch (error) {
    console.error("Error registering user:", error);

    // Check if the server is running
    try {
      console.log("Testing backend connection...");
      await axios.get(API_URL + "/health", { timeout: 5000 });
      console.log("Backend is reachable");
    } catch (healthError) {
      console.error(
        "Backend server appears to be down or unreachable:",
        healthError,
      );
    }

    throw error;
  }
};

export const checkEnrollmentStatus = async (
  courseId: string,
  token: string,
) => {
  setAuthToken(token);
  try {
    const response = await api.get(`/enrollments/${courseId}/status`);
    return response.data;
  } catch (error) {
    console.error(
      `Error checking enrollment status for course ${courseId}:`,
      error,
    );
    throw error;
  }
};

export const getVideoProgress = async (lessonId: string, token: string) => {
  setAuthToken(token);
  try {
    const response = await api.get(`/progress/video/lesson/${lessonId}`);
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
) => {
  setAuthToken(token);
  try {
    const response = await api.get(`/progress/video/${courseId}`);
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
): Promise<{ issuedAt: string | null; legacy: boolean }> => {
  const response = await api.get(`/enrollments/${courseId}/certificate`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data;
};

export const fetchCourseHomework = async (courseId: string, token: string) => {
  setAuthToken(token);
  const response = await api.get(`/courses/${courseId}/homework`);
  return response.data;
};

export const submitCourseHomework = async (
  courseId: string,
  assignmentId: string,
  file: File,
  learnerNote: string,
  token: string,
) => {
  setAuthToken(token);
  const form = new FormData();
  form.append("file", file);
  if (learnerNote.trim()) form.append("learnerNote", learnerNote.trim());
  const response = await api.post(
    `/courses/${courseId}/homework/assignments/${assignmentId}/submissions`,
    form,
    { headers: { "Content-Type": undefined } },
  );
  return response.data;
};

export const fetchCourseHomeworkBlobUrl = async (
  path: string,
  token?: string,
) => {
  if (token) setAuthToken(token);
  const response = await api.get(path, {
    responseType: "blob",
    ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
  });
  return URL.createObjectURL(response.data as Blob);
};

export const downloadCourseHomeworkFile = async (
  path: string,
  token: string | undefined,
  filename: string,
) => {
  const url = await fetchCourseHomeworkBlobUrl(path, token);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const fetchLearnerAssessmentDetail = async (
  assessmentId: string,
): Promise<LearnerAssessmentDetail> => {
  const response = await api.get<LearnerAssessmentDetail>(
    `/learner/assessments/${encodeURIComponent(assessmentId)}`,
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
): Promise<LearnerAssessmentSubmitResult> => {
  const response = await api.get<LearnerAssessmentSubmitResult>(
    `/learner/assessments/${encodeURIComponent(assessmentId)}/attempts/${encodeURIComponent(attemptId)}`,
  );
  return response.data;
};

export const fetchLearnerCourseReview = async (
  courseId: string,
  token?: string,
): Promise<LearnerCourseReviewState> => {
  if (token) setAuthToken(token);
  const response = await api.get<LearnerCourseReviewState>(
    `/learner/courses/${encodeURIComponent(courseId)}/review`,
    token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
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
): Promise<LearnerCourseSurveyState> => {
  if (token) setAuthToken(token);
  const response = await api.get<LearnerCourseSurveyState>(
    `/learner/courses/${encodeURIComponent(courseId)}/survey`,
    token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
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
