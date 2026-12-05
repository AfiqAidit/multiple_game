// Whether this page is being used on a touch screen, decided once when it loads.
import { wantsTouch } from './touchMath';

export const isTouch =
  typeof matchMedia === 'function' && wantsTouch(location.search, matchMedia('(pointer: coarse)').matches);
