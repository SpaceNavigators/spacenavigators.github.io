'use strict';

// Educational translational planners. The flight model applies engine lag, attitude dynamics and fuel use separately.
const seleneGuidance = (() => {
  const axes = ['x', 'y', 'z'];
  const terminalSpeed = -1;
  const solveInterval = 0.25;
  const mpc = { steps: 7, dt: 1, positionWeight: 0.12, velocityWeight: 0.6, controlWeight: 2.2 };

  function plan(ship, target, time, gravity, thrust) {
    const destination = [target.x, target.y + 0.6, target.z];
    const height = Math.max(0, ship.y - destination[1]);
    const range = Math.hypot(ship.x - target.x, ship.z - target.z);
    const brakingAuthority = Math.max(0.3, Math.min(0.7 * gravity, 0.65 * (thrust - gravity)));
    const lateralAuthority = Math.max(0.25, 0.36 * Math.min(gravity, thrust));
    const nominalTime = Math.max(8, height / 17, Math.sqrt(5.8 * height / brakingAuthority),
      Math.sqrt(5.8 * range / lateralAuthority));
    // With downward initial velocity, limit the duration to keep the vertical reference above its endpoint.
    const descentTime = 2.4 * height / (Math.max(0, -ship.vy) - terminalSpeed);
    const duration = Math.min(nominalTime, Math.max(4, descentTime));
    const endVelocity = [0, terminalSpeed, 0];
    const coefficients = axes.map((axis, index) => {
      const start = ship[axis];
      const velocity = ship['v' + axis] * duration;
      const positionError = destination[index] - start - velocity;
      const velocityError = endVelocity[index] * duration - velocity;
      // Normalized quintic with prescribed position and velocity, and zero acceleration at both ends.
      return [start, velocity, 10 * positionError - 4 * velocityError,
        -15 * positionError + 7 * velocityError, 6 * positionError - 3 * velocityError];
    });
    return { time, duration, destination, endVelocity, coefficients };
  }

  function sample(reference, time) {
    const elapsed = Math.max(0, time - reference.time);
    if (elapsed >= reference.duration) {
      const extra = elapsed - reference.duration;
      return {
        position: reference.destination.map((value, axis) => value + extra * reference.endVelocity[axis]),
        velocity: reference.endVelocity,
        acceleration: [0, 0, 0],
      };
    }
    const s = elapsed / reference.duration;
    const position = [], velocity = [], acceleration = [];
    for (const [index, [b0, b1, b3, b4, b5]] of reference.coefficients.entries()) {
      position[index] = b0 + s * (b1 + s * s * (b3 + s * (b4 + s * b5)));
      velocity[index] = (b1 + s * s * (3 * b3 + s * (4 * b4 + 5 * s * b5))) / reference.duration;
      acceleration[index] = s * (6 * b3 + s * (12 * b4 + 20 * s * b5)) / reference.duration ** 2;
    }
    return { position, velocity, acceleration };
  }

  function boundAcceleration([x, y, z], gravity, maxThrustAcceleration) {
    const tilt = 24 * Math.PI / 180;
    const lateral = Math.hypot(x, z);
    let up = y + gravity;
    // Project thrust onto the tilt cone, then limit the magnitude by current mass and engine thrust.
    if (lateral > up * Math.tan(tilt)) {
      const magnitude = Math.max(0, lateral * Math.sin(tilt) + up * Math.cos(tilt));
      const scale = lateral > 0 ? magnitude * Math.sin(tilt) / lateral : 0;
      x *= scale;
      z *= scale;
      up = magnitude * Math.cos(tilt);
    }
    const magnitude = Math.hypot(x, up, z);
    const scale = magnitude > maxThrustAcceleration ? maxThrustAcceleration / magnitude : 1;
    return [x * scale, up * scale - gravity, z * scale];
  }

  function predict(ship, controls, dt, afterStep) {
    const position = axes.map(axis => ship[axis]);
    const velocity = axes.map(axis => ship['v' + axis]);
    for (const [step, acceleration] of controls.entries()) {
      for (let axis = 0; axis < axes.length; axis++) {
        position[axis] += (velocity[axis] + 0.5 * acceleration[axis] * dt) * dt;
        velocity[axis] += acceleration[axis] * dt;
      }
      afterStep(position, velocity, step);
    }
  }

  function mpcStepSize() {
    const { steps, dt, positionWeight, velocityWeight, controlWeight } = mpc;
    let curvatureBound = controlWeight;
    // The trace of the tracking Hessian bounds its largest eigenvalue on each axis.
    for (let end = 1; end <= steps; end++) {
      for (let input = 0; input < end; input++) {
        curvatureBound += positionWeight * (dt ** 2 * (end - input - 0.5)) ** 2 + velocityWeight * dt ** 2;
      }
    }
    return 1 / curvatureBound;
  }
  const gradientStep = mpcStepSize();

  function recedingHorizon(ship, reference, time, bound) {
    const { steps, dt, positionWeight, velocityWeight, controlWeight } = mpc;
    const targets = Array.from({ length: steps }, (_, step) => sample(reference, time + (step + 1) * dt));
    const nominal = Array.from({ length: steps }, (_, step) => sample(reference, time + (step + 0.5) * dt).acceleration);
    let controls = nominal.map(bound);
    let estimate = controls;
    const positionErrors = targets.map(() => [0, 0, 0]);
    const velocityErrors = targets.map(() => [0, 0, 0]);
    for (let pass = 0; pass < 18; pass++) {
      predict(ship, estimate, dt, (position, velocity, step) => {
        for (let axis = 0; axis < axes.length; axis++) {
          positionErrors[step][axis] = position[axis] - targets[step].position[axis];
          velocityErrors[step][axis] = velocity[axis] - targets[step].velocity[axis];
        }
      });
      const positionCost = [0, 0, 0], velocityCost = [0, 0, 0];
      const next = new Array(steps);
      for (let step = steps - 1; step >= 0; step--) {
        const candidate = [];
        for (let axis = 0; axis < axes.length; axis++) {
          positionCost[axis] += positionWeight * positionErrors[step][axis];
          velocityCost[axis] += velocityWeight * velocityErrors[step][axis];
          const effort = estimate[step][axis] - nominal[step][axis];
          const gradient = 0.5 * dt ** 2 * positionCost[axis] + dt * velocityCost[axis] + controlWeight * effort;
          candidate[axis] = estimate[step][axis] - gradientStep * gradient;
          velocityCost[axis] += dt * positionCost[axis];
        }
        next[step] = bound(candidate);
      }
      const momentum = pass / (pass + 3);
      estimate = next.map((control, step) => control.map(
        (value, axis) => value + momentum * (value - controls[step][axis])
      ));
      controls = next;
    }
    return controls[0];
  }

  function terminalCorrection(ship, reference, time, bound) {
    const steps = 10;
    const horizon = Math.max(5, reference.time + reference.duration - time);
    const dt = horizon / steps;
    const terminal = sample(reference, time + horizon);
    const sensitivity = Array.from({ length: steps }, (_, step) => dt * (horizon - (step + 0.5) * dt));
    const controls = sensitivity.map((_, step) => bound(sample(reference, time + (step + 0.5) * dt).acceleration));
    const pp = sensitivity.reduce((sum, value) => sum + value * value, 0);
    const pv = sensitivity.reduce((sum, value) => sum + value * dt, 0);
    const vv = steps * dt ** 2;
    const determinant = pp * vv - pv ** 2;

    // Correct both terminal errors through the analytic control-to-terminal sensitivities.
    // This is the minimum-norm sequence correction for the linear predictor before projection.
    for (let pass = 0; pass < 3; pass++) {
      const positionFactor = [], velocityFactor = [];
      predict(ship, controls, dt, (position, velocity, step) => {
        if (step !== steps - 1) return;
        for (let axis = 0; axis < axes.length; axis++) {
          const miss = terminal.position[axis] - position[axis];
          const speedError = terminal.velocity[axis] - velocity[axis];
          positionFactor[axis] = (vv * miss - pv * speedError) / determinant;
          velocityFactor[axis] = (pp * speedError - pv * miss) / determinant;
        }
      });
      for (const [step, positionSensitivity] of sensitivity.entries()) {
        controls[step] = bound(controls[step].map((value, axis) =>
          value + positionSensitivity * positionFactor[axis] + dt * velocityFactor[axis]));
      }
    }
    return controls[0];
  }

  function acceleration(mode, memory, ship, target, time, gravity, maxThrust) {
    const thrust = ship.fuel > 0 ? maxThrust / ship.mass : 0;
    if (!memory.reference) memory.reference = plan(ship, target, time, gravity, thrust);
    const reference = memory.reference;
    const bound = vector => boundAcceleration(vector, gravity, thrust);
    if (mode === 'polynomial') {
      const desired = sample(reference, time);
      return bound(axes.map((axis, index) =>
        desired.acceleration[index] + 0.18 * (desired.position[index] - ship[axis]) +
        0.85 * (desired.velocity[index] - ship['v' + axis])));
    }
    if (!memory.command || time - memory.solvedAt >= solveInterval - 1e-9) {
      memory.command = mode === 'mpc' ? recedingHorizon(ship, reference, time, bound) :
        terminalCorrection(ship, reference, time, bound);
      memory.solvedAt = time;
    }
    return memory.command;
  }

  return { acceleration };
})();
