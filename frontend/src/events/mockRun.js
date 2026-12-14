// A recorded run used until the FastAPI backend is ready.
// Same format the backend will stream (see docs/EVENTS.md), with `t` in seconds
// from the start of the run. The store "plays" these on a clock.
export const MOCK_RUN = {
  id: '042',
  title: 'Market Research Report',
  task: 'Write a short report on electric-vehicle sales in South Asia in 2025.',
  events: [
    { t: 0.0, type: 'run_start' },
    { t: 0.6, type: 'agent_start', agent: 'planner', text: 'New task! Let me break it into steps.', tokens: 180 },
    { t: 3.2, type: 'thinking', agent: 'planner', text: 'Step 1: find market data. Step 2: analyse growth. Step 3: draw conclusions. Step 4: write the report.', tokens: 420 },
    { t: 6.0, type: 'agent_done', agent: 'planner', text: 'Plan ready: 4 steps.', tokens: 60 },
    { t: 6.3, type: 'handoff', from: 'planner', to: 'researcher', payload: { file: 'plan.json' } },

    { t: 9.2, type: 'agent_start', agent: 'researcher', text: 'Got the plan. Looking for EV sales data first.', tokens: 210 },
    { t: 11.0, type: 'tool_call', agent: 'researcher', tool: { name: 'web_search', args: 'q="EV sales Pakistan India Bangladesh 2025"' }, text: 'Searching the web…' },
    { t: 15.0, type: 'tool_result', agent: 'researcher', text: '8 results. 2 of them look trustworthy.', tokens: 900 },
    { t: 16.2, type: 'tool_call', agent: 'researcher', tool: { name: 'read_page', args: 'url="…/south-asia-ev-2025"' }, text: 'Reading the best source…' },
    { t: 20.0, type: 'tool_result', agent: 'researcher', text: 'Found 2025 unit sales for all 3 countries.', tokens: 1600 },
    { t: 21.2, type: 'agent_done', agent: 'researcher', text: 'Sources collected.', tokens: 80 },
    { t: 21.5, type: 'handoff', from: 'researcher', to: 'analyst', payload: { file: 'sources.json' } },

    { t: 24.4, type: 'agent_start', agent: 'analyst', text: 'Three sources in. Building a table.', tokens: 150 },
    { t: 26.0, type: 'tool_call', agent: 'analyst', tool: { name: 'run_python', args: 'growth = df["units_sold"].pct_change()' }, text: 'Running the numbers…' },
    { t: 28.0, type: 'error', agent: 'analyst', tool: { name: 'run_python' }, text: "KeyError: 'units_sold'" },
    { t: 32.5, type: 'thinking', agent: 'analyst', text: "The column is called 'units', not 'units_sold'. Fixing it.", tokens: 240 },
    { t: 34.0, type: 'tool_call', agent: 'analyst', tool: { name: 'run_python', args: 'growth = df["units"].pct_change()' }, text: 'Retrying (attempt 2 of 3)…' },
    { t: 37.0, type: 'tool_result', agent: 'analyst', text: 'Growth: Pakistan +38%, India +52%, Bangladesh +61%.', tokens: 700 },
    { t: 38.2, type: 'agent_done', agent: 'analyst', text: 'Analysis done.', tokens: 60 },
    { t: 38.5, type: 'handoff', from: 'analyst', to: 'writer', payload: { file: 'analysis.json' } },

    { t: 41.4, type: 'agent_start', agent: 'writer', text: 'Turning the numbers into a readable report.', tokens: 200 },
    { t: 43.0, type: 'tool_call', agent: 'writer', tool: { name: 'write_file', args: 'path="report.md"' }, text: 'Writing report.md…' },
    { t: 48.0, type: 'tool_result', agent: 'writer', text: '1,240 words in 4 sections.', tokens: 3100 },
    { t: 49.0, type: 'agent_done', agent: 'writer', text: 'Report finished!', tokens: 50 },
    { t: 49.3, type: 'handoff', from: 'writer', to: 'planner', payload: { file: 'report.md' } },
    { t: 52.3, type: 'run_done', text: 'report.md delivered.' },
  ],
  // What "Read report" shows at the end. Sample content for the demo only.
  report: `# EV Sales in South Asia, 2025 (sample output)

## Summary
Electric-vehicle sales grew in all three markets in 2025,
led by two- and three-wheelers.

## Growth vs 2024
| Country    | Growth |
|------------|--------|
| Pakistan   | +38%   |
| India      | +52%   |
| Bangladesh | +61%   |

## What drives it
Cheaper batteries, fuel prices and new charging points
in big cities.

## Next steps
Track monthly sales and add 2026 forecasts.

(Demo data from the mock run, not real figures.)`,
};
