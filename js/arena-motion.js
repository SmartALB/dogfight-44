'use strict';

// Nostr only. Keep the latest network state separate from the displayed pose:
// the host must never forward its own interpolated copy of a guest.
class ArenaMotion {
  constructor() {
    this.samples = [];
    this.period = 100;
    this.jitter = 0;
    this.buffer = 80;
    this.target = new THREE.Vector3();
    this.rotation = new THREE.Quaternion();
  }

  push(peer, seq, stamp) {
    const now = peer.time;
    const prev = this.samples.at(-1);
    if (prev && seq <= prev.seq) return;
    const steps = prev ? seq - prev.seq : 1;
    const elapsed = prev ? now - prev.arrival : 0;
    const delta = prev && stamp !== undefined && prev.stamp !== undefined
      ? stamp - prev.stamp : undefined;
    // Missing timestamps (old clients or tight padding): keep a regular
    // sequence-based timeline instead of playing out network arrival jitter.
    const valid = delta > 0 && delta <= 1000;
    let time = 0;
    if (!prev || elapsed > 1000 || steps > 8 || delta > 1000) {
      this.samples.length = 0;
      this.offset = now;
      this.cursor = undefined;
      this.period = 100;
      this.jitter = 0;
      this.buffer = 80;
    } else {
      const interval = valid ? delta : this.period * steps;
      time = prev.time + interval;
      const cadence = Math.max(70, Math.min(250, (valid ? delta : elapsed) / steps));
      this.period += (cadence - this.period) * 0.18;
      this.jitter += (Math.min(300, Math.abs(elapsed - interval)) - this.jitter) * 0.15;
      const goal = Math.max(65, Math.min(260, this.period * 0.8 + this.jitter * 1.5));
      this.buffer += (goal - this.buffer) * (goal > this.buffer ? 0.4 : 0.08);
      // Estimate baseline arrival time without synchronizing device clocks.
      this.offset = Math.min(now - time, this.offset + elapsed * 0.025);
    }
    this.samples.push({ time, seq, stamp, arrival: now,
      pos: peer.pos.clone(), vel: peer.vel.clone(), quat: peer.quat.clone() });
    if (this.samples.length > 16) this.samples.shift();
  }

  render(plane, now, dt) {
    const latest = this.samples.at(-1);
    if (!latest) return;
    const desired = now - this.offset - this.buffer;
    // Changing the delay must not rewind the aircraft. Slew playback speed
    // gently instead. A stalled stream coasts briefly, then holds position.
    if (this.cursor === undefined || dt > 0.5) this.cursor = desired;
    else {
      const step = dt * 1000;
      const error = desired - (this.cursor + step);
      this.cursor += step * (1 + Math.max(-0.15, Math.min(0.15, error / 400)));
    }
    this.cursor = Math.min(this.cursor, latest.time + 150);
    const t = this.cursor;
    const i = this.samples.findIndex(sample => sample.time >= t);
    if (i > 0) {
      const a = this.samples[i - 1], b = this.samples[i];
      const f = (t - a.time) / (b.time - a.time);
      this.target.lerpVectors(a.pos, b.pos, f);
      this.rotation.copy(a.quat).slerp(b.quat, f);
      plane.vel.lerpVectors(a.vel, b.vel, f);
    } else {
      const a = i === 0 ? this.samples[0] : latest;
      this.target.copy(a.pos).addScaledVector(a.vel, Math.max(0, t - a.time) / 1000);
      this.rotation.copy(a.quat);
      plane.vel.copy(a.vel);
    }
    const snap = plane.pos.distanceToSquared(this.target) > 100 * 100;
    const blend = snap ? 1 : 1 - Math.exp(-40 * dt);
    plane.pos.lerp(this.target, blend);
    plane.quat.slerp(this.rotation, blend);
  }

  rate(now) {
    const first = this.samples[0], last = this.samples.at(-1);
    if (!last || now - last.arrival > 1000 || last.arrival === first.arrival) return 0;
    return (this.samples.length - 1) * 1000 / (last.arrival - first.arrival);
  }
}
