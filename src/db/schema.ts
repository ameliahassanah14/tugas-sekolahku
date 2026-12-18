import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const schools = pgTable('schools', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  code: text('code').notNull().unique(),
  address: text('address').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash'),
  fullName: text('full_name').notNull(),
  role: text('role').notNull(), // 'teacher' | 'student'
  schoolId: integer('school_id').references(() => schools.id),
  studentNumber: text('student_number'),
  avatarUrl: text('avatar_url'),
  darkMode: boolean('dark_mode').default(false).notNull(),
  notifyBrowser: boolean('notify_browser').default(true).notNull(),
  notifyBeforeHours: integer('notify_before_hours').default(24).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const classes = pgTable('classes', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id')
    .references(() => schools.id)
    .notNull(),
  name: text('name').notNull(),
  gradeLevel: text('grade_level').notNull(),
  academicYear: text('academic_year').default('2026/2027').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const subjects = pgTable('subjects', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id')
    .references(() => schools.id)
    .notNull(),
  name: text('name').notNull(),
  code: text('code').notNull(),
  colorToken: text('color_token').default('sky').notNull(),
});

export const classMembers = pgTable(
  'class_members',
  {
    id: serial('id').primaryKey(),
    classId: integer('class_id')
      .references(() => classes.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('class_members_unique').on(table.classId, table.studentId)]
);

export const teacherSubjects = pgTable(
  'teacher_subjects',
  {
    id: serial('id').primaryKey(),
    teacherId: integer('teacher_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    classId: integer('class_id')
      .references(() => classes.id, { onDelete: 'cascade' })
      .notNull(),
  },
  (table) => [
    uniqueIndex('teacher_subjects_unique').on(
      table.teacherId,
      table.subjectId,
      table.classId
    ),
  ]
);

export const assignments = pgTable('assignments', {
  id: serial('id').primaryKey(),
  teacherId: integer('teacher_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  subjectId: integer('subject_id')
    .references(() => subjects.id)
    .notNull(),
  title: text('title').notNull(),
  description: text('description').default('').notNull(),
  instructions: text('instructions').default('').notNull(),
  givenDate: text('given_date').notNull(), // YYYY-MM-DD
  dueDate: text('due_date').notNull(), // YYYY-MM-DD
  dueTime: text('due_time').default('23:59').notNull(), // HH:mm
  attachmentUrl: text('attachment_url'),
  attachmentName: text('attachment_name'),
  allowedFormats: jsonb('allowed_formats').$type<string[]>().default(['pdf', 'image', 'gdrive', 'text']).notNull(),
  extraNotes: text('extra_notes').default('').notNull(),
  allowResubmission: boolean('allow_resubmission').default(true).notNull(),
  gradingEnabled: boolean('grading_enabled').default(true).notNull(),
  status: text('status').default('published').notNull(), // 'draft' | 'published'
  revisionNote: text('revision_note'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const assignmentRecipients = pgTable('assignment_recipients', {
  id: serial('id').primaryKey(),
  assignmentId: integer('assignment_id')
    .references(() => assignments.id, { onDelete: 'cascade' })
    .notNull(),
  classId: integer('class_id')
    .references(() => classes.id, { onDelete: 'cascade' })
    .notNull(),
  studentId: integer('student_id').references(() => users.id, { onDelete: 'cascade' }),
});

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

export const submissions = pgTable(
  'submissions',
  {
    id: serial('id').primaryKey(),
    assignmentId: integer('assignment_id')
      .references(() => assignments.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    workStatus: text('work_status').default('not_started').notNull(),
    // 'not_started' | 'in_progress' | 'done_not_submitted' | 'submitted' | 'late' | 'reviewing' | 'reviewed' | 'needs_revision'
    fileUrl: text('file_url'),
    fileName: text('file_name'),
    driveLink: text('drive_link'),
    textAnswer: text('text_answer'),
    version: integer('version').default(0).notNull(),
    history: jsonb('history').$type<SubmissionHistoryItem[]>().default([]).notNull(),
    submittedAt: timestamp('submitted_at'),
    isLate: boolean('is_late').default(false).notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('submissions_assignment_student_unique').on(table.assignmentId, table.studentId)]
);

export const submissionFeedback = pgTable('submission_feedback', {
  id: serial('id').primaryKey(),
  submissionId: integer('submission_id')
    .references(() => submissions.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  teacherId: integer('teacher_id')
    .references(() => users.id)
    .notNull(),
  score: integer('score'),
  comment: text('comment').default('').notNull(),
  status: text('status').default('reviewed').notNull(), // 'reviewing' | 'reviewed' | 'needs_revision'
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const personalTasks = pgTable('personal_tasks', {
  id: serial('id').primaryKey(),
  studentId: integer('student_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  subjectName: text('subject_name').default('').notNull(),
  description: text('description').default('').notNull(),
  dueDate: text('due_date').notNull(), // YYYY-MM-DD
  dueTime: text('due_time').default('23:59').notNull(),
  priority: text('priority').default('medium').notNull(), // 'low' | 'medium' | 'high'
  status: text('status').default('todo').notNull(), // 'todo' | 'in_progress' | 'done'
  extraNotes: text('extra_notes').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const workSchedules = pgTable('work_schedules', {
  id: serial('id').primaryKey(),
  studentId: integer('student_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  assignmentId: integer('assignment_id').references(() => assignments.id, {
    onDelete: 'cascade',
  }),
  personalTaskId: integer('personal_task_id').references(() => personalTasks.id, {
    onDelete: 'cascade',
  }),
  scheduledDate: text('scheduled_date').notNull(), // YYYY-MM-DD
  scheduledTime: text('scheduled_time').notNull(), // HH:mm
  reminderType: text('reminder_type').default('at_start').notNull(),
  // 'at_start' | 'one_hour_before_schedule' | 'one_day_before_deadline' | 'one_hour_before_deadline'
  status: text('status').default('scheduled').notNull(),
  // 'scheduled' | 'in_progress' | 'snoozed' | 'completed'
  notified: boolean('notified').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const notes = pgTable('notes', {
  id: serial('id').primaryKey(),
  studentId: integer('student_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  category: text('category').default('pelajaran').notNull(),
  // 'pelajaran' | 'ide_tugas' | 'kelompok' | 'pengingat'
  content: text('content').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  linkPath: text('link_path'),
  isRead: boolean('is_read').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const uploadedFiles = pgTable('uploaded_files', {
  id: serial('id').primaryKey(),
  filename: text('filename').notNull().unique(),
  originalName: text('original_name').notNull(),
  mimeType: text('mime_type').default('application/octet-stream').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  dataBase64: text('data_base64').notNull(),
  uploadedBy: integer('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Drizzle Relations
export const schoolsRelations = relations(schools, ({ many }) => ({
  users: many(users),
  classes: many(classes),
  subjects: many(subjects),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  school: one(schools, {
    fields: [users.schoolId],
    references: [schools.id],
  }),
  classMemberships: many(classMembers),
  teacherSubjects: many(teacherSubjects),
  assignments: many(assignments),
  submissions: many(submissions),
  personalTasks: many(personalTasks),
  workSchedules: many(workSchedules),
  notes: many(notes),
  notifications: many(notifications),
}));

export const classesRelations = relations(classes, ({ one, many }) => ({
  school: one(schools, {
    fields: [classes.schoolId],
    references: [schools.id],
  }),
  members: many(classMembers),
  teacherSubjects: many(teacherSubjects),
  assignmentRecipients: many(assignmentRecipients),
}));

export const subjectsRelations = relations(subjects, ({ one, many }) => ({
  school: one(schools, {
    fields: [subjects.schoolId],
    references: [schools.id],
  }),
  teacherSubjects: many(teacherSubjects),
  assignments: many(assignments),
}));

export const classMembersRelations = relations(classMembers, ({ one }) => ({
  classObj: one(classes, {
    fields: [classMembers.classId],
    references: [classes.id],
  }),
  student: one(users, {
    fields: [classMembers.studentId],
    references: [users.id],
  }),
}));

export const teacherSubjectsRelations = relations(teacherSubjects, ({ one }) => ({
  teacher: one(users, {
    fields: [teacherSubjects.teacherId],
    references: [users.id],
  }),
  subject: one(subjects, {
    fields: [teacherSubjects.subjectId],
    references: [subjects.id],
  }),
  classObj: one(classes, {
    fields: [teacherSubjects.classId],
    references: [classes.id],
  }),
}));

export const assignmentsRelations = relations(assignments, ({ one, many }) => ({
  teacher: one(users, {
    fields: [assignments.teacherId],
    references: [users.id],
  }),
  subject: one(subjects, {
    fields: [assignments.subjectId],
    references: [subjects.id],
  }),
  recipients: many(assignmentRecipients),
  submissions: many(submissions),
  workSchedules: many(workSchedules),
}));

export const assignmentRecipientsRelations = relations(assignmentRecipients, ({ one }) => ({
  assignment: one(assignments, {
    fields: [assignmentRecipients.assignmentId],
    references: [assignments.id],
  }),
  classObj: one(classes, {
    fields: [assignmentRecipients.classId],
    references: [classes.id],
  }),
  student: one(users, {
    fields: [assignmentRecipients.studentId],
    references: [users.id],
  }),
}));

export const submissionsRelations = relations(submissions, ({ one }) => ({
  assignment: one(assignments, {
    fields: [submissions.assignmentId],
    references: [assignments.id],
  }),
  student: one(users, {
    fields: [submissions.studentId],
    references: [users.id],
  }),
  feedback: one(submissionFeedback, {
    fields: [submissions.id],
    references: [submissionFeedback.submissionId],
  }),
}));

export const submissionFeedbackRelations = relations(submissionFeedback, ({ one }) => ({
  submission: one(submissions, {
    fields: [submissionFeedback.submissionId],
    references: [submissions.id],
  }),
  teacher: one(users, {
    fields: [submissionFeedback.teacherId],
    references: [users.id],
  }),
}));

export const personalTasksRelations = relations(personalTasks, ({ one, many }) => ({
  student: one(users, {
    fields: [personalTasks.studentId],
    references: [users.id],
  }),
  workSchedules: many(workSchedules),
}));

export const workSchedulesRelations = relations(workSchedules, ({ one }) => ({
  student: one(users, {
    fields: [workSchedules.studentId],
    references: [users.id],
  }),
  assignment: one(assignments, {
    fields: [workSchedules.assignmentId],
    references: [assignments.id],
  }),
  personalTask: one(personalTasks, {
    fields: [workSchedules.personalTaskId],
    references: [personalTasks.id],
  }),
}));

export const notesRelations = relations(notes, ({ one }) => ({
  student: one(users, {
    fields: [notes.studentId],
    references: [users.id],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(users, {
    fields: [notifications.userId],
    references: [users.id],
  }),
}));
