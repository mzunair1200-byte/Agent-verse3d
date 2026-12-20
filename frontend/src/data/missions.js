// Mission templates shown in the task window.
// Picking one fills the text box; `slot` is the part the player should replace
// (it must appear in `prompt` exactly, so it can be selected for typing over).
export const MISSIONS = [
  {
    id: 'research',
    title: 'Research a Topic',
    icon: '🔎',
    blurb: 'Facts, key points and sources',
    slot: '[topic]',
    prompt: 'Research [topic]. Explain the key facts, the latest developments and the open questions.',
  },
  {
    id: 'business',
    title: 'Business Analysis',
    icon: '📊',
    blurb: 'Market, rivals, strengths and risks',
    slot: '[company or product]',
    prompt: 'Analyse the business of [company or product]: market, competitors, strengths, weaknesses, risks and next steps.',
  },
  {
    id: 'report',
    title: 'Generate a Report',
    icon: '📝',
    blurb: 'A structured report with headings',
    slot: '[topic]',
    prompt: 'Write a short report about [topic] with an introduction, main findings, a comparison table and a conclusion.',
  },
  {
    id: 'startup',
    title: 'Startup Strategy',
    icon: '🚀',
    blurb: 'Customers, money and a launch plan',
    slot: '[startup idea]',
    prompt: 'Make a startup strategy for [startup idea]: target customers, value, revenue model, costs, risks and a 90-day launch plan.',
  },
];

// Quick ready-to-run tasks, for when there is nothing to fill in.
// `label` is short so the chip fits on a small phone; tapping it fills in the full `task`.
export const EXAMPLES = [
  { label: 'Solar vs wind for a small town', task: 'Compare solar and wind power for a small town' },
  { label: 'A 3-day exam study plan', task: 'Plan a 3-day study schedule for my exams' },
];
