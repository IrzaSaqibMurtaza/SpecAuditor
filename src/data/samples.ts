export interface SampleRequirement {
  id: string;
  label: string;
  domain: string;
  text: string;
}

export const SAMPLE_REQUIREMENTS: SampleRequirement[] = [
  {
    id: 'auth-flow',
    label: 'Account Registration & Verification',
    domain: 'Authentication',
    text: 'Users should be able to register using their email address and password. They should receive an email verification link before accessing their account. Users should also be able to reset their password if they forget it.',
  },
  {
    id: 'library-booking',
    label: 'Campus Study Room Booking',
    domain: 'Scheduling',
    text: 'Students can reserve study rooms on campus for up to 2 hours per day using their university ID. Each room displays its availability status in real time. Students should receive a confirmation message after booking and be able to cancel reservations they no longer need.',
  },
  {
    id: 'expense-approval',
    label: 'Team Expense Reimbursement',
    domain: 'Finance Workflow',
    text: 'Employees can submit expense claims by entering the amount, category, date, and uploading a receipt photo. Managers receive a notification to approve or reject submitted claims. Approved expenses are scheduled for reimbursement in the next payroll cycle.',
  },
];

export const DEFAULT_SAMPLE = SAMPLE_REQUIREMENTS[0];
