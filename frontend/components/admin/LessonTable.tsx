'use client';

import { useState } from 'react';
import { Video } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { UpdateLessonData } from '@/types';
import { formatDate, truncateText } from '@/lib/utils';
import { EditLessonModal } from '@/components/admin/EditLessonModal';
import { RowActions, TableSurface } from './admin-ui';

interface Course {
  id: string;
  title: string;
}

interface Lesson {
  id: string;
  title: string;
  content: string | null;
  videoDurationSeconds?: number | null;
  courseId: string;
  videoUrl?: string | null;
  course?: Course;
  createdAt: string;
}

interface LessonTableProps {
  lessons: Lesson[];
  courses: Course[];
  onUpdate: (id: string, data: UpdateLessonData) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function LessonTable({ lessons, onUpdate, onDelete }: LessonTableProps) {
  const [editingLesson, setEditingLesson] = useState<Lesson | null>(null);

  return (
    <>
      <TableSurface>
        <Table>
          <TableCaption className='sr-only'>Lessons ({lessons.length})</TableCaption>
          <TableHeader className='bg-muted/40'>
            <TableRow>
              <TableHead>Lesson</TableHead>
              <TableHead>Course</TableHead>
              <TableHead className='text-right'>Duration</TableHead>
              <TableHead>Created</TableHead>
              <TableHead className='w-24 text-right'>
                <span className='sr-only'>Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lessons.map((lesson) => (
              <TableRow key={lesson.id}>
                <TableCell className='min-w-64 max-w-md whitespace-normal'>
                  <p className='flex items-center gap-1.5 font-medium text-foreground'>
                    {lesson.title}
                    {lesson.videoUrl ? (
                      <Video aria-label='Has video' className='size-3.5 shrink-0 text-muted-foreground' />
                    ) : null}
                  </p>
                  {lesson.content ? (
                    <p className='text-muted-foreground'>{truncateText(lesson.content, 80)}</p>
                  ) : null}
                </TableCell>
                <TableCell>{lesson.course?.title || 'Unknown course'}</TableCell>
                <TableCell className='whitespace-nowrap text-right tabular-nums'>
                  {lesson.videoDurationSeconds ? `${Math.ceil(lesson.videoDurationSeconds / 60)} min` : '—'}
                </TableCell>
                <TableCell className='whitespace-nowrap text-muted-foreground'>
                  {formatDate(lesson.createdAt)}
                </TableCell>
                <TableCell>
                  <RowActions
                    itemType='lesson'
                    itemLabel={lesson.title}
                    onEdit={() => setEditingLesson(lesson)}
                    onDelete={() => onDelete(lesson.id)}
                    deleteDescription='This permanently removes the lesson from its course, along with learner progress for it.'
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableSurface>

      {editingLesson && (
        <EditLessonModal
          lesson={editingLesson}
          isOpen={!!editingLesson}
          onClose={() => setEditingLesson(null)}
          onSubmit={async (data) => {
            await onUpdate(editingLesson.id, data);
            setEditingLesson(null);
          }}
        />
      )}
    </>
  );
}
