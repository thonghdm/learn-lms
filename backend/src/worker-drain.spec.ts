import { WorkerDrain } from './worker-drain';
it('waits for accepted work and refuses another tick after shutdown', async () => {
  const drain = new WorkerDrain();
  let finish!: () => void;
  const run = jest.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  void drain.run(run);
  let done = false;
  const stop = drain.stop().then(() => { done = true; });
  void drain.run(run);
  await Promise.resolve();
  expect(done).toBe(false);
  expect(run).toHaveBeenCalledTimes(1);
  finish();
  await stop;
  expect(done).toBe(true);
});
