const { Worker } = require("worker_threads");
const path = require("path");

/**
 * A small worker_threads pool.
 *
 * Why threads at all for an I/O-bound DB task? Two reasons this project
 * cares about, both directly relevant to the "multi-threaded programming"
 * requirement:
 *   1. It genuinely parallelizes CPU-bound validation/hashing work that
 *      accompanies each transfer (fraud-check style scoring, in
 *      transferWorker.js) off the main event loop, so the API stays
 *      responsive under load.
 *   2. It gives us a controlled concurrency level (POOL_SIZE) independent
 *      of incoming request volume — a simple backpressure mechanism.
 *
 * The DB-level correctness under concurrency (no double-spend, no lost
 * updates) is enforced separately inside transferWorker.js via row-level
 * locking (SELECT ... FOR UPDATE) taken in a fixed order — the threads
 * create the concurrency, the locking makes it safe.
 */
class WorkerPool {
  constructor(size = 4) {
    this.size = size;
    this.workers = [];
    this.freeWorkers = [];
    this.queue = [];

    for (let i = 0; i < size; i++) {
      this._spawnWorker();
    }
  }

  _spawnWorker() {
    const worker = new Worker(path.join(__dirname, "transferWorker.js"));
    worker.on("message", (msg) => {
      const { resolve } = worker.currentJob;
      worker.currentJob = null;
      this.freeWorkers.push(worker);
      resolve(msg);
      this._processQueue();
    });
    worker.on("error", (err) => {
      if (worker.currentJob) {
        worker.currentJob.reject(err);
        worker.currentJob = null;
      }
      // Replace a crashed worker so the pool stays at full size
      this.workers = this.workers.filter((w) => w !== worker);
      this._spawnWorker();
    });
    this.workers.push(worker);
    this.freeWorkers.push(worker);
  }

  _processQueue() {
    if (this.queue.length === 0 || this.freeWorkers.length === 0) return;
    const worker = this.freeWorkers.pop();
    const job = this.queue.shift();
    worker.currentJob = job;
    worker.postMessage(job.payload);
  }

  runTransfer(payload) {
    return new Promise((resolve, reject) => {
      this.queue.push({ payload, resolve, reject });
      this._processQueue();
    });
  }

  async close() {
    await Promise.all(this.workers.map((w) => w.terminate()));
  }
}

module.exports = WorkerPool;
