import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, join, relative } from 'node:path';
import { getTelemetryPaths, isValidConversationId, listConversations } from './telemetry.mjs';

const maxSize = 12 * 1024 * 1024;
export async function readTranscript(id) {
  if (!isValidConversationId(id)) return null;
  const root = await realpath(getTelemetryPaths().brainDir);
  let file;
  try { file = await realpath(join(root, id, '.system_generated', 'logs', 'transcript.jsonl')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  const child = relative(root, file);
  if (!child || child.startsWith('..') || isAbsolute(child)) return null;
  if ((await stat(file)).size > maxSize) return null;
  const steps = new Map();
  for (const line of (await readFile(file, 'utf8')).split('\n')) {
    try {
      const step = JSON.parse(line);
      if (Number.isInteger(step?.step_index)) steps.set(step.step_index, step);
    } catch { /* Incomplete line while a turn is in progress. */ }
  }
  return [...steps.values()].sort((a, b) => a.step_index - b.step_index);
}

export function exportMarkdown(steps, title) {
  const sections = [];
  for (const step of steps) {
    const user = step.type === 'USER_INPUT' && step.source === 'USER_EXPLICIT';
    const assistant = step.type === 'PLANNER_RESPONSE' && step.source === 'MODEL';
    const content = typeof step.content === 'string' ? step.content.replace(/^【阶段汇报】\s*/, '').replace(/\s*【阶段结束】\s*$/, '').trim() : '';
    if (step.status !== 'DONE' || !content || (!user && !assistant)) continue;
    const next = sections.at(-1);
    if (next?.user === user) next.text.push(content);
    else sections.push({ user, text: [content] });
  }
  if (!sections.length) return '';
  return '# ' + title.replace(/[\r\n]+/g, ' ').trim() + '\n\n' + sections.map(({ user, text }) => '## ' + (user ? '用户' : '助手') + '\n\n' + text.join('\n\n')).join('\n\n---\n\n') + '\n';
}

export function matchCommands(steps, query) {
  const results = [];
  const byIndex = new Map(steps.map(row => [row.step_index, row]));
  let turn = 0;
  for (const step of steps) {
    if (step.source === 'USER_EXPLICIT' && step.type === 'USER_INPUT') turn++;
    if (step.type !== 'PLANNER_RESPONSE' || step.status !== 'DONE' || !Array.isArray(step.tool_calls)) continue;
    let offset = 0;
    for (const call of step.tool_calls) {
      const result = byIndex.get(step.step_index + ++offset);
      if (call?.name !== 'run_command' || result?.type !== 'GENERIC' || result.status !== 'DONE') continue;
      let args = call.args;
      if (typeof args === 'string') { try { args = JSON.parse(args); } catch { continue; } }
      const command = args?.CommandLine;
      if (typeof command !== 'string') continue;
      const at = command.toLowerCase().indexOf(query);
      if (at < 0) continue;
      const from = Math.max(0, at - 180);
      results.push({ turn, step: step.step_index, snippet: (from ? '…' : '') + command.slice(from, at + query.length + 220) + (at + query.length + 220 < command.length ? '…' : '') });
    }
  }
  return results;
}

export async function searchCommands(query) {
  const results = [];
  const recent = listConversations(30);
  let scanned = 0;
  let budget = 48 * 1024 * 1024;
  for (const conv of recent) {
    if (conv.size > budget || conv.size > maxSize) continue;
    budget -= conv.size;
    const steps = await readTranscript(conv.id);
    if (!steps) continue;
    ++scanned;
    results.push(...matchCommands(steps, query).reverse().slice(0, 50 - results.length).map(hit => ({ ...hit, id: conv.id, title: conv.title || '未命名会话' })));
    if (results.length >= 50) break;
  }
  return { results, scanned };
}

