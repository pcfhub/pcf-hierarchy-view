import * as React from 'react';
import { Buffer } from '../lib/tree-keys/typeAhead';
import { KeyEffect, onTreeKey } from '../tree/keyboard';
import { VisibleRow } from '../tree/reducer';

/** Rows a Page Up or Page Down moves: about a screenful of 36px rows. */
const PAGE = 10;

export interface TreeFocus {
    /** The row that has the tree's focus, or `null` with no rows. */
    activeId: string | null;
    domId: (id: string) => string;
    /** A press on a row: selects it, keeping the keyboard on the tree. */
    select: (id: string, event?: React.MouseEvent) => void;
    /** What the one focusable element of the tree carries. */
    containerProps: {
        ref: React.RefObject<HTMLDivElement & HTMLUListElement>;
        tabIndex: number;
        'aria-activedescendant': string | undefined;
        onKeyDown: (event: React.KeyboardEvent) => void;
        onFocus: () => void;
        onBlur: () => void;
    };
}

/**
 * 0.3.0's one tab stop, for any list of rows: the record's tree, its org
 * chart, and since 0.4.2 the tree a parent is chosen from. The rows are never
 * focused themselves.
 */
export function useTreeFocus(
    rows: readonly VisibleRow[],
    instance: string,
    dispatch: (effect: KeyEffect) => void,
    open: (id: string) => void,
): TreeFocus {
    const ref = React.useRef<HTMLDivElement & HTMLUListElement>(null);
    const [focusId, setFocusId] = React.useState<string | null>(null);
    const [focused, setFocused] = React.useState(false);
    const typed = React.useRef<Buffer | null>(null);

    /*
     * The row that has the tree's focus: the one the keys last moved to, or —
     * before any key, or when that row has gone shut under a closed parent —
     * the record the form is open on.
     */
    let focusIndex = focusId === null ? -1 : rows.findIndex((row) => row.node.id === focusId);
    if (focusIndex < 0) {
        focusIndex = Math.max(0, rows.findIndex((row) => row.isCurrent));
    }
    const activeId = rows.length > 0 ? rows[focusIndex].node.id : null;
    const domId = (id: string): string => `${instance}-${id}`;

    // Keep the row a key moved to in sight — only while the tree has focus, so
    // a load or a re-render never scrolls the form under somebody reading it.
    React.useEffect(() => {
        if (!focused || activeId === null) {
            return;
        }
        const element = ref.current?.ownerDocument.getElementById(domId(activeId));
        element?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeId, focused]);

    const onKeyDown = (event: React.KeyboardEvent): void => {
        const outcome = onTreeKey(
            rows,
            focusIndex,
            { key: event.key, ctrl: event.ctrlKey, meta: event.metaKey, alt: event.altKey },
            typed.current,
            Date.now(),
            PAGE,
        );

        if (!outcome.handled) {
            return;
        }

        event.preventDefault();
        typed.current = outcome.buffer;
        setFocusId(rows[outcome.focus].node.id);
        outcome.effects.forEach((effect) => dispatch(effect));
        if (outcome.open !== null) {
            open(outcome.open);
        }
    };

    /*
     * A press on a row or a card selects it and keeps the keyboard on the
     * tree. Without the preventDefault, the chevron or Show all under the
     * pointer takes focus on mousedown — tabIndex -1 still does — and when it
     * unmounts, as Show all does, focus falls to the page and the arrows stop
     * (walkthrough on the form, 0.3.0). The tree is focused without scrolling
     * the form.
     */
    const select = (id: string, event?: React.MouseEvent): void => {
        if (event) {
            if (event.button !== 0) {
                return;
            }
            event.preventDefault();
            ref.current?.focus({ preventScroll: true });
        }
        setFocusId(id);
    };

    return {
        activeId,
        domId,
        select,
        containerProps: {
            ref,
            tabIndex: 0,
            'aria-activedescendant': activeId === null ? undefined : domId(activeId),
            onKeyDown,
            onFocus: () => setFocused(true),
            onBlur: () => setFocused(false),
        },
    };
}
