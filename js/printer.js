export class PrinterSim {
  constructor(onUpdate) {
    this.onUpdate = onUpdate || (() => {});
    this.state = 'idle';
    this.nozzleTemp = 25;
    this.bedTemp = 25;
    this.nozzleTarget = 0;
    this.bedTarget = 0;
    this.progress = 0;
    this.currentJob = null;
    this.queue = [];
    this.timeRemaining = 0;
    this.tickHandle = null;
    this.startedAt = null;
    this.pausedProgress = 0;
    this.emergency = false;
  }

  setQueue(q) { this.queue = q; this.emit(); }
  loadQueue(q) { this.queue = [...q]; this.emit(); }
  enqueue(job) { this.queue.push(job); this.emit(); }

  removeJob(id) {
    this.queue = this.queue.filter(j => j.id !== id);
    if (this.currentJob && this.currentJob.id === id) this.cancel();
    this.emit();
  }

  clearQueue() {
    if (this.currentJob) this.cancel();
    this.queue = [];
    this.emit();
  }

  startQueue() {
    if (this.state === 'printing' || this.state === 'heating' || this.state === 'paused') return;
    if (this.queue.length === 0) return;
    this.startNext();
  }

  startNext() {
    if (this.queue.length === 0) {
      this.state = 'idle';
      this.currentJob = null;
      this.nozzleTarget = 0; this.bedTarget = 0;
      this.progress = 0; this.timeRemaining = 0;
      this.emit();
      return;
    }
    const job = this.queue.shift();
    this.currentJob = job;
    this.state = 'heating';
    this.progress = 0;
    const targets = materialTargets(job.material);
    this.nozzleTarget = targets.nozzle;
    this.bedTarget = targets.bed;
    this.timeRemaining = job.estSeconds;
    this.emit();
    this.ensureTick();
  }

  pause() {
    if (this.state === 'printing') {
      this.state = 'paused';
      this.emit();
    }
  }

  resume() {
    if (this.state === 'paused') {
      this.state = 'printing';
      this.emit();
    }
  }

  cancel() {
    if (this.currentJob) {
      this.state = 'idle';
      this.logEvent('annullata', this.currentJob);
    }
    this.currentJob = null;
    this.progress = 0;
    this.timeRemaining = 0;
    this.nozzleTarget = 0; this.bedTarget = 0;
    this.emit();
  }

  estop() {
    this.emergency = true;
    if (this.currentJob) this.logEvent('stop emergenza', this.currentJob);
    this.state = 'error';
    this.currentJob = null;
    this.progress = 0;
    this.timeRemaining = 0;
    this.nozzleTarget = 0; this.bedTarget = 0;
    this.emit();
    setTimeout(() => { this.emergency = false; this.state = 'idle'; this.emit(); }, 3000);
  }

  ensureTick() {
    if (this.tickHandle) return;
    this.tickHandle = setInterval(() => this.tick(), 1000);
  }

  stopTick() {
    if (this.tickHandle) { clearInterval(this.tickHandle); this.tickHandle = null; }
  }

  tick() {
    this.nozzleTemp = ramp(this.nozzleTemp, this.nozzleTarget, 8);
    this.bedTemp = ramp(this.bedTemp, this.bedTarget, 4);

    if (this.state === 'heating') {
      const nozzleReady = Math.abs(this.nozzleTemp - this.nozzleTarget) < 3;
      const bedReady = Math.abs(this.bedTemp - this.bedTarget) < 3;
      if (nozzleReady && bedReady) {
        this.state = 'printing';
        this.startedAt = Date.now();
      }
      this.emit();
      return;
    }

    if (this.state === 'printing') {
      const job = this.currentJob;
      if (!job) { this.state = 'idle'; this.emit(); return; }
      const increment = 100 / Math.max(1, job.estSeconds);
      this.progress = Math.min(100, this.progress + increment);
      this.timeRemaining = Math.max(0, Math.round(job.estSeconds * (1 - this.progress / 100)));
      this.emit();
      if (this.progress >= 100) {
        this.completeJob(job);
      }
      return;
    }

    if (this.state === 'idle' && this.nozzleTarget === 0) {
      this.nozzleTemp = ramp(this.nozzleTemp, 25, 5);
      this.bedTemp = ramp(this.bedTemp, 25, 3);
      this.emit();
    }
  }

  completeJob(job) {
    this.state = 'done';
    this.progress = 100;
    this.timeRemaining = 0;
    this.logEvent('completata', job);
    this.emit();
    setTimeout(() => {
      this.currentJob = null;
      this.progress = 0;
      this.nozzleTarget = 0; this.bedTarget = 0;
      if (this.queue.length > 0) this.startNext();
      else { this.state = 'idle'; this.emit(); }
    }, 2000);
  }

  logEvent(type, job) {
    if (this.onJobEvent) this.onJobEvent(type, job);
  }

  emit() {
    this.onUpdate(this.snapshot());
  }

  snapshot() {
    return {
      state: this.state,
      nozzleTemp: Math.round(this.nozzleTemp),
      bedTemp: Math.round(this.bedTemp),
      nozzleTarget: this.nozzleTarget,
      bedTarget: this.bedTarget,
      progress: Math.round(this.progress),
      currentJob: this.currentJob,
      queue: [...this.queue],
      timeRemaining: this.timeRemaining,
    };
  }
}

function ramp(cur, target, step) {
  if (cur < target) return Math.min(target, cur + step);
  if (cur > target) return Math.max(target, cur - step);
  return cur;
}

function materialTargets(mat) {
  const map = {
    pla: { nozzle: 200, bed: 60 },
    petg: { nozzle: 230, bed: 80 },
    abs: { nozzle: 240, bed: 100 },
    tpu: { nozzle: 220, bed: 50 },
  };
  return map[mat] || map.pla;
}

export function formatTime(seconds) {
  if (!seconds || seconds <= 0) return '-';
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  if (m === 0) return `${s}s`;
  return `${m}m ${s}s`;
}

export function estimatePrintSeconds(volumeMm3, material) {
  const base = volumeMm3 / 200;
  const factors = { pla: 1, petg: 1.1, abs: 1.15, tpu: 1.4 };
  return Math.max(30, Math.round(base * (factors[material] || 1)));
}
