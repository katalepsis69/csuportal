/**
 * Shared seed data for the two seeder transports (seed.ts via direct Postgres,
 * seed-remote.mjs via the Management API). One source of truth: changing demo
 * accounts, questions or sample comments here updates both seeders.
 */

export const DEMO_PASSWORD = 'eval1234';

export const DEMO_USERS = [
  { email: 'admin@cetc.test', role: 'admin', full_name: 'Portal Admin', student_no: null, program: null },
  { email: 'dean@cetc.test', role: 'dean', full_name: 'Dr. Elena Reyes', student_no: null, program: null },
  { email: 'maria@cetc.test', role: 'faculty', full_name: 'Maria Santos', student_no: null, program: null },
  { email: 'jose@cetc.test', role: 'faculty', full_name: 'Jose Rizal Jr.', student_no: null, program: null },
  { email: 'ana@cetc.test', role: 'faculty', full_name: 'Ana Lim', student_no: null, program: null },
  { email: 'student1@cetc.test', role: 'student', full_name: 'Juan Dela Cruz', student_no: '2026-0001', program: 'BSIT' },
  { email: 'student2@cetc.test', role: 'student', full_name: 'Pedro Ramos', student_no: '2026-0002', program: 'BSIT' },
  { email: 'student3@cetc.test', role: 'student', full_name: 'Maria Clara', student_no: '2026-0003', program: 'BSIT' },
  { email: 'student4@cetc.test', role: 'student', full_name: 'Sisa Bautista', student_no: '2026-0004', program: 'BSCS' },
  { email: 'student5@cetc.test', role: 'student', full_name: 'Crisostomo Ibarra', student_no: '2026-0005', program: 'BSCS' },
];

/** [question text, category, sort_order] */
export const QUESTIONS = [
  ['Explains the lessons clearly', 'Teaching', 10],
  ['Answers questions patiently and thoroughly', 'Teaching', 20],
  ['Uses examples that make topics easier to understand', 'Teaching', 30],
  ['Teaches at a pace the class can follow', 'Teaching', 40],
  ['Grading criteria are clear from the start', 'Assessment', 50],
  ['Quizzes and activities match the lessons taught', 'Assessment', 60],
  ['Returns graded work within a reasonable time', 'Assessment', 70],
  ['Starts and ends class on time', 'Management', 80],
  ['Maintains a respectful and inclusive classroom', 'Management', 90],
  ['Is available for consultation outside class hours', 'Management', 100],
];

/** [comment text, sentiment label] */
export const COMMENTS = [
  ['Ang galing mag-explain ni Ma’am, naiintindihan ko yung lesson kahit mahirap.', 'positive'],
  ['Clear ang discussions at approachable si Sir sa mga questions.', 'positive'],
  ['Sobrang helpful ng mga examples, mas naging madali yung programming.', 'positive'],
  ['Okay lang yung pacing pero medyo mabilis minsan sa difficult topics.', 'neutral'],
  ['Dapat mas maraming hands-on exercises sa programming.', 'neutral'],
  ['Late minsan magbalik ng grades, pero magaling naman magturo.', 'neutral'],
  ['Hirap akong maintindihan yung explanations, sana mas simple.', 'negative'],
  ['Malayo ang exam sa tinuro, nakakalito.', 'negative'],
];
