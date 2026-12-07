import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';

const rules = join(homedir(), '.gemini', 'config', 'AGENTS.md');
const block = "<!-- stage-updates:begin -->\n## 阶段汇报\n\n处理需要实质工具操作或多个步骤的任务时，用用户的语言在当前聊天中发送可见的简短进展。第一次关键操作前，用一句话说明马上要做什么和目的。取得重要发现、完成一个阶段或需要改变方向时，用一到两句话说明结果与下一步，然后继续完成任务。\n\n汇报应跟随实际进度，避免逐条播报命令。无需为简单问答和一步就能完成的小事插入阶段汇报。只报告可公开的工作进展，不输出内部推理、凭据或隐私信息。用户要求静默、仅给最终结果或指定输出格式时，按用户的要求执行。\n每条进展单独发送，以「【阶段汇报】」开头。发送最终答复时，如果本轮发过进展，在正常的最终答复之后，另起一段单独写「【阶段结束】」。只有阶段汇报和完成标记使用这些前缀。\n<!-- stage-updates:end -->";
const begin = '<!-- stage-updates:begin -->';
const end = '<!-- stage-updates:end -->';

export function stageUpdates(enabled) {
    const original = existsSync(rules) ? readFileSync(rules, 'utf8') : '';
    const first = original.indexOf(begin);
    const last = original.indexOf(end);
    const active = first >= 0;
    if (active !== (last >= 0) || (active && (last < first || original.indexOf(begin, first + begin.length) >= 0 || original.indexOf(end, last + end.length) >= 0))) {
        throw new Error('Ambiguous stage updates markers');
    }
    if (typeof enabled !== 'boolean' || enabled === active) return active;
    const next = enabled
        ? original + (original && !original.endsWith('\n') ? '\n' : '') + block + '\n'
        : original.slice(0, first) + original.slice(last + end.length).replace(/^\r?\n/, '');
    const pending = rules + '.' + randomUUID() + '.tmp';
    try {
        writeFileSync(pending, next, { encoding: 'utf8', flag: 'wx' });
        renameSync(pending, rules);
    } finally {
        if (existsSync(pending)) unlinkSync(pending);
    }
    return enabled;
}
