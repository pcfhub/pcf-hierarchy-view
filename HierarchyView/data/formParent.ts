/**
 * 0.4.0: the hierarchy as the form has it, when the form holds a parent the
 * server does not have yet.
 *
 * A new parent chosen on the form is only in the form until a save (SPEC.md
 * H2), so every query still answers with the old one. Drawn from the server
 * alone, the tree contradicts the field it is bound to — and after a save the
 * server refused, it goes on doing so (H5). This takes the server's answers
 * and moves the one record: pure over a `HierarchySource`, so both routes and
 * the suite use it unchanged.
 */

import { Node } from '../query/types';
import { ChildrenResult, HierarchySource } from './HierarchyData';

/** A record as a lookup names it. */
export interface ParentRef {
    id: string;
    name: string;
}

export interface FormView {
    /** Top-most ancestor first, the record last. */
    chain: Node[];
    /** The form's parent is not the server's. */
    unsaved: boolean;
    /**
     * The form's parent is the record itself or sits under it. There is no
     * tree to draw, so the chain is the saved one; the server will refuse the
     * save.
     */
    loop: boolean;
    /** The server's parent: `null` for none, `undefined` when it cannot be read and so cannot be put back by name. */
    saved: ParentRef | null | undefined;
    /** Where the nodes' children come from, with the record moved. */
    source: HierarchySource;
    /** The save went through: the server's answers are right as they come. */
    settle: () => void;
}

/** Whether `id` can go under the record `chain` ends in: a record above it in that chain is a loop. */
export const wouldLoop = (chain: readonly Node[], id: string): boolean => chain.some((node) => node.id === id);

/**
 * `formParent` is the bound lookup's value: an id, `null` for a parent the
 * person took off, or `undefined` when the form has not said — an empty
 * lookup on the first pass is not yet "no parent" (P6).
 */
export async function asOnForm(source: HierarchySource, formParent: string | null | undefined): Promise<FormView> {
    const chain = await source.loadChain();
    const nothing = (): void => undefined;

    if (chain.length === 0) {
        return { chain, unsaved: false, loop: false, saved: undefined, source, settle: nothing };
    }

    const record = chain[chain.length - 1];
    const above = chain[chain.length - 2];
    const savedId = record.parentId;
    const saved = savedId === null ? null : above?.id === savedId ? { id: above.id, name: above.name } : undefined;

    if (formParent === undefined || formParent === savedId) {
        return { chain, unsaved: false, loop: false, saved, source, settle: nothing };
    }

    // A parent that cannot be read is still the form's: the chain starts at the record.
    const upper = formParent === null ? [] : await source.chainOf(formParent).catch(() => [] as Node[]);

    if (formParent === record.id || wouldLoop(upper, record.id)) {
        return { chain, unsaved: true, loop: true, saved, source, settle: nothing };
    }

    let moving = true;
    const moved: Node = { ...record, parentId: formParent };

    /** The server's counts, with the record taken from one parent and given to the other. */
    const recount = (node: Node): Node => {
        const by = node.id === formParent ? 1 : node.id === savedId ? -1 : 0;

        return by === 0 || node.childCount === null ? node : { ...node, childCount: Math.max(0, node.childCount + by) };
    };

    const children = async (id: string): Promise<ChildrenResult> => {
        const result = await source.loadChildren(id);

        if (!moving) {
            return result;
        }

        const others = result.children.filter((node) => node.id !== record.id).map(recount);

        if (id !== formParent) {
            return { children: others, truncated: result.truncated };
        }

        // In its place by name, as the server will list it once it is saved.
        const at = others.findIndex((node) => node.name.localeCompare(moved.name) > 0);

        others.splice(at < 0 ? others.length : at, 0, moved);

        return { children: others, truncated: result.truncated };
    };

    return {
        chain: [...upper.map(recount), moved],
        unsaved: true,
        loop: false,
        saved,
        source: { ...source, loadChildren: children },
        settle: () => {
            moving = false;
        },
    };
}
