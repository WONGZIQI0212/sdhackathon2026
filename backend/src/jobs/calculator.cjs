// A dedicated process keeps CPU work and cancellation outside the HTTP event loop.
const model = require('../../../frontend/public/model.js');
process.once('message', async input => {
  try {
    const result = await model.calculateAsync(input, progress => process.send?.({ type: 'progress', percent: progress.percent }));
    process.send?.({ type: 'result', result }, () => process.disconnect());
  } catch {
    process.send?.({ type: 'error', message: 'Calculation failed.' }, () => process.disconnect());
  }
});
process.on('disconnect', () => process.exit());
