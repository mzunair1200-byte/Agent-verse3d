// The four agents of the demo workflow.
// `pos` is where each agent's building stands on the island (x, z).
// The 3D world, the HUD and the event store all read from this one list,
// so adding a fifth agent starts here.
export const AGENTS = {
  planner: {
    name: 'Planner',
    place: 'War Room',
    role: 'Breaks the task into steps',
    color: '#8b5cf6',
    pos: [0, -20],
  },
  researcher: {
    name: 'Researcher',
    place: 'Library',
    role: 'Searches and reads sources',
    color: '#06b6d4',
    pos: [-20, 0],
  },
  analyst: {
    name: 'Analyst',
    place: 'Lab',
    role: 'Runs Python on the data',
    color: '#f59e0b',
    pos: [20, 0],
  },
  writer: {
    name: 'Writer',
    place: 'Cottage',
    role: 'Drafts the final report',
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
