import * as React from 'react';
import { Button, Input, Spinner } from '@fluentui/react-components';
import { ParentRef, wouldLoop } from '../data/formParent';
import { faultMessage, HierarchySource, SearchResult } from '../data/HierarchyData';
import { Node } from '../query/types';
import { positions } from '../tree/keyboard';
import { initialState, reduce, TreeState, VisibleRow, visibleRows } from '../tree/reducer';
import { fill, Strings, TreeRow } from './HierarchyViewControl';
import { useNodeLoads } from './useNodeLoads';
import { useTreeFocus } from './useTreeFocus';

/** Typing settles for this long before a search is sent. */
const DEBOUNCE = 300;
/** One letter finds half the table. */
export const SEARCH_FROM = 2;

/**
 * The reducer knows one top; a table has many. They hang under a node that is
 * never drawn, whose "children" are the records with no parent.
 */
export const ROOT = '*';
export const rootNode: Node = { id: ROOT, name: '', parentId: null, details: [], childCount: null, image: null };

/**
 * The rows to choose from: the hidden top dropped, and the record itself
 * marked, shut, and not a choice. Everything below it is out of reach that
 * way, which is the loop rule drawn rather than explained. Pure.
 */
export function chooserRows(state: TreeState, recordId: string): VisibleRow[] {
    const out: VisibleRow[] = [];
    // The depth of the record itself while the walk is under it.
    let under: number | null = null;

    visibleRows(state).slice(1).forEach((row) => {
        if (under !== null && row.depth > under) {
            return;
        }

        const self = row.node.id === recordId;

        under = self ? row.depth : null;
        out.push({
            ...row,
            depth: row.depth - 1,
            isCurrent: self,
            isAncestor: false,
            hasChildren: self ? 'no' : row.hasChildren,
            expanded: self ? false : row.expanded,
        });
    });

    return out;
}

/** A search's hits as rows: flat, each saying whose child it is, because two records can share a name. Pure. */
export function searchRows(result: SearchResult, recordId: string, under: string): VisibleRow[] {
    return result.hits.map(({ node, parentName }) => ({
        node: parentName === ''
            ? node
            : { ...node, details: [{ column: '', text: fill(under, parentName) }, ...node.details] },
        depth: 0,
        depthBelowCurrent: 0,
        isCurrent: node.id === recordId,
        isAncestor: false,
        expanded: false,
        hasChildren: 'no',
        loading: false,
        failed: null,
        truncated: false,
        loadedCount: 0,
        partial: false,
    }));
}

export interface PickerProps {
    resolve: () => Promise<HierarchySource>;
    /** The record being given a parent; `''` for one not saved yet, which has nothing under it. */
    recordId: string;
    /** It has a parent now, so *No parent* is a choice. */
    hasParent: boolean;
    instance: string;
    showImage: boolean;
    imageUrl: (node: Node) => string | undefined;
    strings: Strings;
    onChoose: (next: ParentRef | null) => void;
    onCancel: () => void;
}

/**
 * 0.4.2: choose the record's parent — from the table's records as a tree,
 * from the top, or by typing part of a name. One press chooses: the value
 * only goes to the form, which says it is not saved and offers it back.
 */
export function ParentPicker(props: PickerProps): React.ReactElement {
    const { strings, recordId, resolve } = props;
    const [state, dispatch] = React.useReducer(reduce, ROOT, initialState);
    const source = React.useRef<HierarchySource | null>(null);
    const input = React.useRef<HTMLInputElement>(null);
    const alive = React.useRef(true);
    const [term, setTerm] = React.useState('');
    const [found, setFound] = React.useState<{ term: string; result: SearchResult } | null>(null);
    const [checking, setChecking] = React.useState(false);
    const [problem, setProblem] = React.useState<string | null>(null);
    const wanted = term.trim();
    const searching = wanted.length >= SEARCH_FROM;

    useNodeLoads(state, dispatch, source, () => false);

    React.useEffect(() => {
        alive.current = true;
        input.current?.focus({ preventScroll: true });

        resolve().then(
            (resolved) => {
                if (alive.current) {
                    source.current = {
                        ...resolved,
                        loadChildren: (id) => (id === ROOT ? resolved.loadRoots() : resolved.loadChildren(id)),
                    };
                    dispatch({ type: 'chainLoaded', chain: [rootNode], initialDepth: 1 });
                }
            },
            (error: unknown) => {
                if (alive.current) {
                    dispatch({ type: 'chainFailed', message: faultMessage(error) });
                }
            },
        );

        return () => {
            alive.current = false;
        };
        // Mounted once per opening; the source is the one the control is on.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    React.useEffect(() => {
        const current = source.current;

        if (!searching || !current) {
            return undefined;
        }

        let latest = true;
        const timer = setTimeout(() => {
            current.search(wanted).then(
                (result) => {
                    if (latest) {
                        setFound({ term: wanted, result });
                        setProblem(null);
                    }
                },
                (error: unknown) => {
                    if (latest) {
                        setFound(null);
                        setProblem(fill(strings.loadFailed, faultMessage(error)));
                    }
                },
            );
        }, DEBOUNCE);

        return () => {
            latest = false;
            clearTimeout(timer);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [wanted, searching, state.ready]);

    const answered = searching && found !== null && found.term === wanted ? found.result : null;
    const rows = React.useMemo(
        () => (searching ? (answered ? searchRows(answered, recordId, strings.under) : []) : chooserRows(state, recordId)),
        [searching, answered, state, recordId, strings.under],
    );
    const places = React.useMemo(() => positions(rows), [rows]);
    const top = searching ? undefined : visibleRows(state)[0];

    const choose = (id: string): void => {
        const row = rows.find((candidate) => candidate.node.id === id);
        const current = source.current;

        if (!row || !current || checking || id === recordId) {
            return;
        }

        const { name } = row.node;

        setProblem(null);

        if (recordId === '') {
            props.onChoose({ id, name });

            return;
        }

        /*
         * Asked now rather than read off the tree: a search can land anywhere,
         * and somebody may have moved a record since the tree was drawn. The
         * server refuses a loop too, on a plain lookup as on a hierarchical
         * one (H5) — but at the save, in its own words, with the field left
         * holding it.
         */
        setChecking(true);
        current.chainOf(id).then(
            (chain) => {
                if (!alive.current) {
                    return;
                }
                setChecking(false);
                if (wouldLoop(chain, recordId)) {
                    setProblem(fill(strings.wouldLoop, name));
                } else {
                    props.onChoose({ id, name });
                }
            },
            (error: unknown) => {
                if (alive.current) {
                    setChecking(false);
                    setProblem(fill(strings.loadFailed, faultMessage(error)));
                }
            },
        );
    };

    const tree = useTreeFocus(rows, `${props.instance}-choose`, dispatch, choose);
    const rowStrings = React.useMemo(() => ({ ...strings, open: strings.choose }), [strings]);

    const onKeyDown = (event: React.KeyboardEvent): void => {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            props.onCancel();
        }
    };

    let failed = problem;

    if (failed === null && !searching) {
        const fault = state.error ?? top?.failed ?? null;

        failed = fault === null ? null : fill(strings.loadFailed, fault);
    }

    const busy = failed === null && (searching ? answered === null : !state.ready || Boolean(top?.loading));
    let status = '';

    if (checking) {
        status = strings.checking;
    } else if (busy) {
        status = searching ? strings.searching : strings.loading;
    } else if (answered) {
        status = answered.hits.length === 0 ? strings.nothingFound : fill(strings.found, answered.hits.length);
    }

    const cut = searching ? answered?.truncated : top?.truncated;

    return (
        <div className="HierarchyView-chooser" role="group" aria-label={strings.chooserTitle} onKeyDown={onKeyDown}>
            <div className="HierarchyView-chooserHead">
                <span className="HierarchyView-chooserTitle">{strings.chooserTitle}</span>
                {props.hasParent && (
                    <Button appearance="subtle" size="small" onClick={() => props.onChoose(null)}>{strings.noParent}</Button>
                )}
                <Button appearance="subtle" size="small" onClick={props.onCancel}>{strings.cancel}</Button>
            </div>
            <Input
                ref={input}
                className="HierarchyView-search"
                type="search"
                appearance="filled-darker"
                value={term}
                placeholder={strings.searchLabel}
                aria-label={strings.searchLabel}
                onChange={(_event, data) => {
                    setTerm(data.value);
                    setProblem(null);
                }}
                onKeyDown={(event) => {
                    if (event.key === 'ArrowDown' && rows.length > 0) {
                        event.preventDefault();
                        tree.containerProps.ref.current?.focus({ preventScroll: true });
                    }
                }}
            />
            {failed !== null && <p className="HierarchyView-message" role="alert">{failed}</p>}
            <p className="HierarchyView-chooserStatus" role="status">
                {(busy || checking) && <Spinner size="extra-tiny" aria-hidden="true" />}
                {status !== '' && <span>{status}</span>}
            </p>
            {rows.length > 0 && (
                <ul
                    {...tree.containerProps}
                    className="HierarchyView-tree HierarchyView-tree--choose"
                    role="tree"
                    aria-label={strings.chooserTitle}
                    aria-busy={checking}
                >
                    {rows.map((row, index) => (
                        <TreeRow
                            key={row.node.id}
                            row={row}
                            strings={rowStrings}
                            openRecord={(id) => {
                                choose(id);

                                return Promise.resolve();
                            }}
                            domId={tree.domId(row.node.id)}
                            active={row.node.id === tree.activeId}
                            position={places[index]}
                            image={props.showImage ? props.imageUrl(row.node) ?? null : undefined}
                            onSelect={tree.select}
                            onToggle={(id) => dispatch({ type: 'toggle', id })}
                            onRetry={(id) => dispatch({ type: 'retry', id })}
                            onShowAll={(id) => dispatch({ type: 'showAll', id })}
                        />
                    ))}
                </ul>
            )}
            {cut && (
                <p className="HierarchyView-chooserStatus">
                    {fill(strings.moreRecords, rows.filter((row) => row.depth === 0).length)}
                </p>
            )}
        </div>
    );
}
