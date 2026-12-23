import type {
  CourseAssignment,
  ScheduleEvent,
  TodoTask,
} from '../types/memory';

export const INITIAL_SCHEDULE_EVENTS: ScheduleEvent[] = [
  {
    id: 'ev-1',
    title: 'Morning Focus Block (Protected)',
    timeRange: '09:00 AM – 11:30 AM',
    dayLabel: 'Today',
    calendarName: 'Personal Schedule',
    location: 'Protected by Memory Rule',
    color: 'blue',
  },
  {
    id: 'ev-2',
    title: 'Project Demo Sync with Team',
    timeRange: '02:00 PM – 02:45 PM',
    dayLabel: 'Today',
    calendarName: 'University Calendar',
    location: 'Google Meet',
    color: 'purple',
  },
  {
    id: 'ev-3',
    title: 'Electricity Bill Payment Reminder',
    timeRange: '10:00 AM – 10:15 AM',
    dayLabel: 'Dec 2',
    calendarName: 'Personal Schedule',
    location: '$64.20 due Dec 3',
    color: 'orange',
  },
  {
    id: 'ev-4',
    title: 'Dentist Checkup',
    timeRange: '04:15 PM – 05:00 PM',
    dayLabel: 'Next Tuesday',
    calendarName: 'Personal Schedule',
    location: 'Downtown Dental Care',
    color: 'green',
  },
];

export const INITIAL_TASKS: TodoTask[] = [
  {
    id: 'task-1',
    title: 'Approve confirmation draft to Prof. Miller',
    due: 'Today',
    dueLabel: 'Today',
    listName: 'Inbox Follow-ups',
    completed: false,
  },
  {
    id: 'task-2',
    title: 'Submit Final Project PDF & demo link',
    due: 'Friday, 11:59 PM',
    dueLabel: 'Friday, 11:59 PM',
    listName: 'University',
    completed: false,
  },
  {
    id: 'task-3',
    title: 'Pick up groceries (oat milk, spinach, pasta)',
    due: 'Tomorrow',
    dueLabel: 'Tomorrow',
    listName: 'Weekly Groceries',
    completed: false,
  },
  {
    id: 'task-4',
    title: 'Check laptop extended warranty certificate',
    due: 'Completed',
    dueLabel: 'Completed',
    listName: 'Personal',
    completed: true,
  },
];

export const INITIAL_ASSIGNMENTS: CourseAssignment[] = [
  {
    id: 'cls-1',
    courseName: 'CS 402 · Applied Systems',
    title: 'Final Project Submission & Architecture Brief',
    due: 'Friday, 11:59 PM',
    dueLabel: 'Friday, 11:59 PM',
    submitted: false,
  },
  {
    id: 'cls-2',
    courseName: 'HUM 210 · Tech & Society',
    title: 'Short Reflection: Everyday AI Trust',
    due: 'Next Wednesday',
    dueLabel: 'Next Wednesday',
    submitted: false,
  },
  {
    id: 'cls-3',
    courseName: 'CS 315 · Data Modeling',
    title: 'Lab 6 Normalization Worksheet',
    due: 'Turned in',
    dueLabel: 'Turned in',
    submitted: true,
  },
];
