export interface Clock {
  now(): Date;
}

export const systemClock: Clock = {
  now: () => new Date(),
};

export function fixedClock(instant: Date): Clock {
  const timestamp = instant.getTime();
  return {
    now: () => new Date(timestamp),
  };
}
