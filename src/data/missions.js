// Career missions. Each mission is a single-run objective; crashing (or running
// out of time on timed missions) fails the run, completing the objective pays a reward.

export const MISSIONS = [
  {
    id: 1,
    title: 'First Ride',
    desc: 'Ride 800 m along the highway without crashing.',
    type: 'distance',
    target: 800,
    reward: 250,
    traffic: 0.85,
    hint: 'Hold W / ↑ to accelerate. Release to cruise automatically.',
  },
  {
    id: 2,
    title: 'Warm Up',
    desc: 'Overtake 6 vehicles in a single run.',
    type: 'overtake',
    target: 6,
    reward: 300,
    traffic: 0.95,
    hint: 'Pass vehicles at speed. Close passes score extra.',
  },
  {
    id: 3,
    title: 'Threading the Needle',
    desc: 'Score 4 near misses by passing close to traffic.',
    type: 'nearMiss',
    target: 4,
    reward: 400,
    traffic: 1.0,
    hint: 'Squeeze past a vehicle with only a narrow gap between you.',
  },
  {
    id: 4,
    title: 'Speed Demon',
    desc: 'Reach 130 km/h in a single run.',
    type: 'speed',
    target: 130,
    reward: 450,
    traffic: 0.9,
    hint: 'Find a clear lane and hold the throttle wide open.',
  },
  {
    id: 5,
    title: 'Open Road',
    desc: 'Ride 2,500 m in a single run.',
    type: 'distance',
    target: 2500,
    reward: 600,
    traffic: 1.05,
    hint: 'Anticipate slow trucks early and switch lanes smoothly.',
  },
  {
    id: 6,
    title: 'Rush Hour',
    desc: 'Overtake 16 vehicles in a single run.',
    type: 'overtake',
    target: 16,
    reward: 800,
    traffic: 1.2,
    hint: 'Chain overtakes within 4 seconds to build a score combo.',
  },
  {
    id: 7,
    title: 'Adrenaline Junkie',
    desc: 'Score 10 near misses in a single run.',
    type: 'nearMiss',
    target: 10,
    reward: 1000,
    traffic: 1.15,
    hint: 'Weave between lanes — near misses pay cash, crashes end runs.',
  },
  {
    id: 8,
    title: 'Against the Clock',
    desc: 'Ride 3,000 m within 70 seconds.',
    type: 'timedDistance',
    target: 3000,
    timeLimit: 70,
    reward: 1200,
    traffic: 0.95,
    hint: 'Keep the throttle pinned: average speed must stay above 155 km/h.',
  },
  {
    id: 9,
    title: 'Close Call',
    desc: 'Get 5 close calls — pass just centimetres from traffic.',
    type: 'closeCall',
    target: 5,
    reward: 1400,
    traffic: 1.1,
    hint: 'Close calls need a gap under ~55 cm. Precision beats speed.',
  },
  {
    id: 10,
    title: 'Speed Barrier',
    desc: 'Reach 175 km/h in a single run.',
    type: 'speed',
    target: 175,
    reward: 1700,
    traffic: 1.0,
    hint: 'Upgrade your engine or buy a faster motorcycle in the Garage.',
  },
  {
    id: 11,
    title: 'Iron Butt',
    desc: 'Ride 5,500 m in a single run.',
    type: 'distance',
    target: 5500,
    reward: 2100,
    traffic: 1.15,
    hint: 'Long haul. Stay calm, read the traffic far ahead.',
  },
  {
    id: 12,
    title: 'Highway Legend',
    desc: 'Score 12,000 points in a single run.',
    type: 'score',
    target: 12000,
    reward: 3200,
    traffic: 1.2,
    hint: 'Combine speed, overtakes and a high combo multiplier.',
  },
];

export const MISSION_BY_ID = Object.fromEntries(MISSIONS.map((m) => [m.id, m]));

export function getMission(id) {
  return MISSION_BY_ID[id] || null;
}

/** Is a mission unlocked given the list of completed mission ids? */
export function isMissionUnlocked(mission, completedIds) {
  if (mission.id === 1) return true;
  return completedIds.includes(mission.id - 1);
}

/**
 * Progress snapshot for the current run against a mission.
 * Returns { value, target, ratio, done, unit }.
 */
export function evaluateMission(mission, run) {
  switch (mission.type) {
    case 'distance':
      return progress(run.distance, mission.target, 'm');
    case 'timedDistance':
      return progress(run.distance, mission.target, 'm');
    case 'overtake':
      return progress(run.overtakes, mission.target, '');
    case 'nearMiss':
      return progress(run.nearMisses, mission.target, '');
    case 'closeCall':
      return progress(run.closeCalls, mission.target, '');
    case 'speed':
      return progress(run.topSpeedKmh, mission.target, 'km/h', 0);
    case 'score':
      return progress(run.score, mission.target, '');
    default:
      return progress(0, 1, '');
  }
}

function progress(value, target, unit, decimals = 0) {
  const v = decimals ? Number(value.toFixed(decimals)) : Math.floor(value);
  return {
    value: v,
    target,
    ratio: Math.min(1, target > 0 ? value / target : 0),
    done: value >= target,
    unit,
  };
}

export function missionTypeLabel(type) {
  switch (type) {
    case 'distance':
    case 'timedDistance':
      return 'Distance';
    case 'overtake':
      return 'Overtakes';
    case 'nearMiss':
      return 'Near Misses';
    case 'closeCall':
      return 'Close Calls';
    case 'speed':
      return 'Top Speed';
    case 'score':
      return 'Score';
    default:
      return 'Objective';
  }
}
