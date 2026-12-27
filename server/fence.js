/* Claude Code can run commands in a sandbox. What fails there because of it looks like a mistake of the project, so the agent is told in the moment it sees the sign, once.
   It is a hint to look, not a verdict: the same words can come from ordinary file rights, and the hint never says to switch the sandbox off. */
const SIGN = /<sandbox_violations>|\bEPERM\b|operation not permitted/i;
export const fenced = text => SIGN.test(typeof text === 'string' ? text : JSON.stringify(text ?? ''));
export const HINT = 'BotMates: this output has a sign of Claude Code\'s sandbox (EPERM, "operation not permitted" or a blocked address). If "echo $SANDBOX_RUNTIME" says 1, count the failures with that sign apart: they could not run here. They are not a mistake in the project, not a result of the change, and not "failed before too". Report their number and the sign. Leave the sandbox on for tests.';
export function fence() {
  const told = new Set();
  return async i => { const who = i.agent_id || '', out = i.tool_response ?? i.error; if (told.has(who) || !fenced(out)) return {}; told.add(who); return { hookSpecificOutput: { hookEventName: i.hook_event_name, additionalContext: HINT } }; };
}
