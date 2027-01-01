/* One press on a finished task: the team says in plain words what is different now. The answer stands in the chat of the task. */
import { language } from '/lang.js';

export const explaining = ({ post, toast, openIn }) => ({
  can: t => t.files > 0 && !t.direct && ['ready', 'added'].includes(t.state),
  async ask(t) { const r = await post('/api/task/explain', { id: t.id, lang: language() }); await openIn(t); if (!r.elsewhere) toast('The team explains the changes here. No file is changed.'); },
});
