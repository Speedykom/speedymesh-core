import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  TASK_WINDOW,
  selectActiveTourTask,
  selectTourModalRequest,
  selectTourWindowStepRequest,
  stopTour,
  type TourModalRequest,
} from '@/common/redux/TourSlice';

/**
 * How the guided tour uses one of the step-by-step create windows (SPEED-2095).
 *
 * - `shown`: a look-only tour opens the window itself and goes through its
 *   steps. The page keeps it open whatever its own state says, and ignores a
 *   close while the tour holds it.
 * - `followed`: the assistant walks the person through filling it in for real.
 *   They opened it with the real button; saving or closing it ends the
 *   walkthrough (`end`).
 * - `docked`: the window moves aside so the tour's card fits next to it.
 */
export function useTourWindow(key: Exclude<TourModalRequest, null>) {
  const dispatch = useDispatch();
  const shown = useSelector(selectTourModalRequest) === key;
  const task = useSelector(selectActiveTourTask);
  const followed = !!task && TASK_WINDOW[task] === key;
  return {
    shown,
    followed,
    docked: shown || followed,
    /** The window was saved or closed: a walkthrough of it is over. */
    end: () => {
      if (followed) dispatch(stopTour());
    },
  };
}

/**
 * Inside a create window: shows the step the look-only tour asks for. `isOpen`
 * is a dependency so the step is set again after the window's own reset on
 * opening (keep this hook after that reset, effects run in order).
 */
export function useTourWindowStep(
  key: Exclude<TourModalRequest, null>,
  isOpen: boolean,
  showStep: (step: number) => void
) {
  const shown = useSelector(selectTourModalRequest) === key;
  const step = useSelector(selectTourWindowStepRequest);
  useEffect(() => {
    if (isOpen && shown && step !== null) showStep(step);
    // showStep is a setter from the window; a new function each render must
    // not set the step again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, shown, step]);
}
