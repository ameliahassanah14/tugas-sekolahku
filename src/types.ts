export type UserRole = 'teacher' | 'student' | 'admin';

export interface SchoolInfo {
  id: number;
  name: string;
  code: string;
  address?: string;
}

export interface ClassInfo {
  id: number;
  name: string;
  gradeLevel: string;
}

export interface TeacherSubjectInfo {
  subjectId: number;
  subjectName: string;
  subjectCode: string;
  colorToken: string;
  classId: number;
  className: string;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  username: string;
  fullName: string;
  role: UserRole;
  schoolId: number | null;
  studentNumber: string | null;
  avatarUrl: string | null;
  darkMode: boolean;
  notifyBrowser: boolean;
  notifyBeforeHours: number;
  school: SchoolInfo | null;
  classes: ClassInfo[];
  teachingSubjects: TeacherSubjectInfo[];
}

export interface SubjectOption {
  id: number;
  schoolId: number;
  name: string;
  code: string;
  colorToken: string;
}

export interface ClassOption {
  id: number;
  schoolId: number;
  name: string;
  gradeLevel: string;
  academicYear: string;
}

export interface SubmissionAttachment {
  fileUrl: string;
  fileName: string;
  mimeType?: string | null;
  kind?: 'photo' | 'document';
}

export interface SubmissionHistoryItem {
  version: number;
  submittedAt: string;
  fileUrl?: string | null;
  fileName?: string | null;
  attachments?: SubmissionAttachment[];
  driveLink?: string | null;
  textAnswer?: string | null;
  isLate?: boolean;
}

export type WorkStatus =
  | 'not_started'
  | 'in_progress'
  | 'done_not_submitted'
  | 'submitted'
  | 'late'
  | 'reviewing'
  | 'reviewed'
  | 'needs_revision';

export interface SubmissionRecord {
  id: number;
  assignmentId: number;
  studentId: number;
  workStatus: WorkStatus;
  fileUrl: string | null;
  fileName: string | null;
  attachments?: SubmissionAttachment[];
  driveLink: string | null;
  textAnswer: string | null;
  version: number;
  history: SubmissionHistoryItem[];
  submittedAt: string | null;
  isLate: boolean;
}

export interface FeedbackRecord {
  id: number;
  submissionId: number;
  teacherId: number;
  score: number | null;
  comment: string;
  status: 'reviewing' | 'reviewed' | 'needs_revision';
  updatedAt: string;
}

export interface WorkScheduleRecord {
  id: number;
  studentId: number;
  assignmentId: number | null;
  personalTaskId: number | null;
  scheduledDate: string;
  scheduledTime: string;
  reminderType:
    | 'at_start'
    | 'one_hour_before_schedule'
    | 'one_day_before_deadline'
    | 'one_hour_before_deadline';
  status: 'scheduled' | 'in_progress' | 'snoozed' | 'completed';
  notified: boolean;
  taskTitle?: string;
  subjectName?: string;
  dueDate?: string;
  dueTime?: string;
  kind?: 'teacher' | 'personal';
}

export interface StudentAssignment {
  id: number;
  title: string;
  description: string;
  instructions: string;
  givenDate: string;
  dueDate: string;
  dueTime: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  allowedFormats: string[];
  extraNotes: string;
  allowResubmission: boolean;
  gradingEnabled: boolean;
  status: 'draft' | 'published';
  revisionNote: string | null;
  updatedAt: string;
  teacherId: number;
  teacherName: string;
  teacherAvatar: string | null;
  subjectId: number;
  subjectName: string;
  subjectColor: string;
  classNames: string[];
  submission: SubmissionRecord | null;
  feedback: FeedbackRecord | null;
  schedule: WorkScheduleRecord | null;
  workStatus: WorkStatus;
}

export interface TeacherAssignment {
  id: number;
  teacherId: number;
  subjectId: number;
  subjectName: string;
  subjectColor: string;
  title: string;
  description: string;
  instructions: string;
  givenDate: string;
  dueDate: string;
  dueTime: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  allowedFormats: string[];
  extraNotes: string;
  allowResubmission: boolean;
  gradingEnabled: boolean;
  status: 'draft' | 'published';
  revisionNote: string | null;
  classIds: number[];
  classNames: string[];
  totalStudents: number;
  submittedCount: number;
}

export interface PersonalTask {
  id: number;
  studentId: number;
  title: string;
  subjectName: string;
  description: string;
  dueDate: string;
  dueTime: string;
  priority: 'low' | 'medium' | 'high';
  status: 'todo' | 'in_progress' | 'done';
  extraNotes: string;
}

export interface StudentNote {
  id: number;
  studentId: number;
  title: string;
  category: 'pelajaran' | 'ide_tugas' | 'kelompok' | 'pengingat';
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: number;
  userId: number;
  type: string;
  title: string;
  message: string;
  linkPath: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  time: string;
  category: 'teacher_deadline' | 'teacher_given' | 'personal_deadline' | 'work_schedule';
  color: 'red' | 'yellow' | 'green' | 'blue' | 'purple';
  statusLabel: string;
  subjectName: string;
  metaText: string;
  linkPath: string;
}
