/* Puts each failed test on the page of the run, where everybody can read it. */
export default async function* report(events) {
  const clean = s => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A').slice(0, 3000);
  for await (const e of events) if (e.type === 'test:stderr' && /left open/.test(e.data.message)) yield `::error title=${process.platform} left open::${clean(e.data.message)}\n`; else if (e.type === 'test:fail') { const c = e.data.details?.error?.cause; yield `::error title=${process.platform} ${clean(e.data.name).replace(/[:,]/g, ' ')}::${clean(c?.stack || c?.message || c || e.data.details?.error?.message)}\n`; }
}
