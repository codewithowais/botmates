/* Claude's agent kit, and zod that describes tools to it. Reading both takes about as long as everything else BotMates starts with, and 30 MB.
   To open BotMates needs neither, so they come with the first chat, or the first question to Claude Code. Whoever uses sdk or z waits for kit() before. */
export let sdk = null, z = null; let job = null;
export const kit = () => job ||= Promise.all([import('@anthropic-ai/claude-agent-sdk'), import('zod')]).then(([a, b]) => { z = b.z; return sdk = a; }).catch(e => { job = null; throw e; });
