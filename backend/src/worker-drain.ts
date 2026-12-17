export class WorkerDrain {
  private stopping = false;
  private readonly pending = new Set<Promise<unknown>>();

  async run(task: () => Promise<unknown>) {
    if (this.stopping) return;
    const work = task();
    this.pending.add(work);
    try {
      await work;
    } finally {
      this.pending.delete(work);
    }
  }

  async stop() {
    this.stopping = true;
    await Promise.allSettled(this.pending);
  }
}
