import type { MultiLangValue } from '@/components/admin/shared/MultiLangInput';
import type { Pagination } from './admin-org-rbac';

export interface Tag {
  id: string;
  nameI18n: MultiLangValue;
  courseCount: number;
  questionCount: number;
  createdAt: string;
  updatedAt: string;
}
export interface TagsResponse {
  capabilities?: { create: boolean; update: boolean; delete: boolean };
  items: Tag[];
  pagination: Pagination;
}
export const MEDIA_CATEGORIES = [
  'MEDIA',
  'VIDEO_TRANSCODE',
  'HOMEWORK_SIGNATURE',
  'EXPORT',
] as const;
export type MediaCategory = (typeof MEDIA_CATEGORIES)[number];
export type MediaUploadPurpose =
  | 'LIBRARY_IMAGE'
  | 'LIBRARY_VIDEO'
  | 'LIBRARY_DOCUMENT'
  | 'COURSE_COVER'
  | 'LESSON_VIDEO'
  | 'LESSON_IMAGE'
  | 'LESSON_ATTACHMENT'
  | 'PROGRAM_COVER'
  | 'CERTIFICATE_TEMPLATE'
  | 'USER_AVATAR'
  | 'SITE_LOGO'
  | 'SITE_BANNER'
  | 'TEMPORARY';
export interface MediaUploadContext {
  purpose?: MediaUploadPurpose;
  courseId?: string;
  lessonId?: string;
  programId?: string;
  userId?: string;
}
export interface MediaFolder {
  id: string;
  name: string;
  parentId: string | null;
  isLocked: boolean;
  assetCount: number;
  childCount: number;
  createdAt: string;
}
export interface MediaAsset {
  id: string;
  folderId: string | null;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  category: MediaCategory;
  url: string;
  inUse: boolean;
  scheduledDeleteAt: string | null;
  createdAt: string;
}
export interface MediaResponse {
  breadcrumbs: { id: string; name: string }[];
  currentFolder: Omit<MediaFolder, 'assetCount' | 'childCount'> | null;
  folders: MediaFolder[];
  assets: MediaAsset[];
  storageSummary: { totalBytes: number; breakdownByCategory: Record<MediaCategory, number> };
}
