// The four agents of the demo workflow.
// `pos` is where each agent's building stands on the island (x, z).
// The 3D world, the HUD and the event store all read from this one list,
// so adding a fifth agent starts here.
// `tools` and `outputs` (files it hands over) are what the inspector shows;
// keep them in step with backend/app/runner.py.
export const AGENTS = {
  planner: {
    name: 'Planner',
    place: 'War Room',
    role: 'Breaks the task into steps',
    tools: [], // it also reviews the draft, which is not a tool
    outputs: ['plan.json', 'feedback.md'],
    color: '#8b5cf6',
    pos: [0, -20],
  },
  researcher: {
    name: 'Researcher',
    place: 'Library',
    role: 'Searches and reads sources',
    tools: ['web_search'],
    outputs: ['notes.md'],
    color: '#06b6d4',
    pos: [-20, 0],
  },
  analyst: {
    name: 'Analyst',
    place: 'Lab',
    role: 'Crunches the numbers',
    tools: ['calculator'],
    outputs: ['insights.md'],
    color: '#f59e0b',
    pos: [20, 0],
  },
  writer: {
    name: 'Writer',
    place: 'Cottage',
    role: 'Drafts the final report',
    tools: [],
    outputs: ['draft.md', 'report.md'],
    color: '#3b82f6',
    pos: [0, 20],
  },
};

export const AGENT_IDS = Object.keys(AGENTS);

// Status → short label shown in the HUD and above each robot.
export const STATUS_LABEL = {
  idle: 'Idle',
  waiting: 'Waiting',
  thinking: 'Thinking',
  tool: 'Using tool',
  done: 'Done',
  error: 'Error!',
};
