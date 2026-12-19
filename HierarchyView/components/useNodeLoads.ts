import * as React from 'react';
import { faultMessage, HierarchySource } from '../data/HierarchyData';
import { pendingLoads, TreeAction, TreeState } from '../tree/reducer';

/**
 * Loads whatever is open and unloaded, for either tree: the record's own and,
 * since 0.4.0, the one a parent is chosen from. Runs after every state change
 * and marks each node `loading` first, so a second pass finds nothing pending.
 *
 * Ids with a load in flight are held apart from the reducer's own `loading`:
 * a dispatch from inside an effect re-runs the effect before the loop below
 * has finished, and a set the loop owns is what keeps the second run from
 * asking for the same children twice. The set is returned, for the tree that
 * starts over to clear.
 */
export function useNodeLoads(
    state: TreeState,
    dispatch: React.Dispatch<TreeAction>,
    source: React.MutableRefObject<HierarchySource | null>,
    opensBelow: (id: string) => boolean,
): Set<string> {
    const inflight = React.useRef(new Set<string>()).current;

    React.useEffect(() => {
        const current = source.current;

        if (!current || !state.ready) {
            return;
        }

        pendingLoads(state).forEach((id) => {
            if (inflight.has(id)) {
                return;
            }

            inflight.add(id);
            dispatch({ type: 'loading', id });

            const expandChildren = opensBelow(id);

            current
                .loadChildren(id)
                .then((result) => {
                    if (source.current === current) {
                        dispatch({ type: 'childrenLoaded', id, children: result.children, truncated: result.truncated, expandChildren });
                    }
                })
                .catch((error: unknown) => {
                    if (source.current === current) {
                        dispatch({ type: 'loadFailed', id, message: faultMessage(error) });
                    }
                })
                .then(() => {
                    inflight.delete(id);
                });
        });
        // `opensBelow` reads the state of the same pass.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [state]);

    return inflight;
}
