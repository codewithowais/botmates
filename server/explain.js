/* "Explain the changes": one question in the chat of a finished task, answered in plain words for somebody who reads no code.
   Nothing is changed by it: whatever is more than reading is refused (server/runner.js), so the review and the test still hold (server/progress.js). Both know the question by its first sentences, also in a saved chat. */
import { UserError } from './store.js';

const ASK = 'Explain the changes of this task to me in simple words. Only explain: change no file, run no command and start no agent.', MOST = 60;
/* in the chat only the first words are shown (server/messages.js); typed by hand they mean the same */
export const SAID = 'Explain the changes', explains = text => { const t = String(text || ''); return t === SAID || t.startsWith(ASK); };
export const READS = /^(Read|Grep|Glob|LS|ToolSearch|TaskList|TaskGet)$/;
export const ONLY = 'the owner only wants an explanation now. Read files if you have to, and answer with what you know. Nothing is changed, started or run for it.';
const name = f => String(f.in ? `${f.name}/${f.file}` : f.file).replace(/[\p{Cc}\p{Cf}`]+/gu, ' ').slice(0, 200);
export const question = (files, language = 'English') => `${ASK} Write in ${language}.

I am not a programmer. Write this, and nothing else:
1. What is different now for the people who use it, in 3 to 6 short points, the most important one first. Name at the end of each point the file or files it is about. What nobody can see, such as a test, gets one point at most.
2. What I should look at or try before I add it, in 1 to 3 short points. Say here too what is not finished, not reviewed or not tested.
Say only what you know from this work or from the files. For a very small change fewer points are enough.

Changed files:
${files.slice(0, MOST).map(f => `- ${name(f)} (+${f.add} -${f.del})`).join('\n')}${files.length > MOST ? `\n- and ${files.length - MOST} more` : ''}`;
export async function explain(desk, id, language) {
  const c = desk.settled(id); if (c.interrupted) throw new UserError('This task is not finished yet. Press Continue first.');
  const files = await desk.count(c); if (!files.length) throw new UserError('This task changed no files.'); desk.settled(id);
  return await desk.runner.send(c, question(files, language), c.mode || 'default') || {};
}
