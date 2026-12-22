import { keys } from '../timeline';

/*
 * The inside of the grinder as radii by height, shared by the steel you see,
 * the beans that roll down it and the fragments caught in between.
 */

export const AXIS_X = -30;
export const HOPPER_TOP = 39.6;
export const BURR_TOP = 31.4;
export const BURR_EXIT = 27;
export const CHUTE_EXIT = 21.5;

/** Inner wall: hopper cone, throat, then the crests of the outer burr. */
export const wallR = keys([
  [27, 2.66], [28, 2.62], [29, 2.62], [30, 2.68], [31.4, 2.76], [32.3, 2.2], [34.6, 2.1], [35.2, 2.24], [39.6, 4.4], [60, 4.4],
]);
/** Crests of the inner cone, closing the gap from bean-sized to a hair. */
export const coneR = keys([[27, 2.6], [28, 2.38], [29, 1.94], [30, 1.38], [31, 0.86], [31.5, 0.62], [31.9, 0.35], [32.1, 0]]);
/** Funnel under the burrs, down to the chute. */
export const funnelR = keys([[21.5, 0.95], [23.4, 0.95], [23.9, 1.05], [26.2, 3.1], [27, 3.25]]);
