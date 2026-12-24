// The frame of the map in degrees; scripts/map/build.py has the same numbers.
export const WEST = 44.72;
export const SOUTH = 39.97;
export const EAST = 46.08;
export const NORTH = 40.81;

export const inFrame = (lat: number, lon: number) => lat > SOUTH && lat < NORTH && lon > WEST && lon < EAST;
