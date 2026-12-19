import * as React from 'react';
import { IInputs, IOutputs } from './generated/ManifestTypes';
import { HierarchyViewControl, IProps, Mode, Strings } from './components/HierarchyViewControl';
import { createFetchXmlSource, createODataSource, HierarchySource } from './data/HierarchyData';
import { asBoolean, asLayout } from './inputs';
import { isHierarchical, readHost } from './platform';
import { ParentRef } from './data/formParent';
import { parseDetailColumns } from './query/fetchXml';
import { QueryShape } from './query/types';

/** What `initialDepth` and `maxChildren` are clamped to: a form is not a place to load a whole tree. */
const DEPTH_MAX = 5;
const CHILDREN_MIN = 1;
const CHILDREN_MAX = 250;

const clamp = (raw: number | null | undefined, fallback: number, min: number, max: number): number =>
    typeof raw === 'number' && Number.isFinite(raw) ? Math.min(max, Math.max(min, Math.floor(raw))) : fallback;

/**
 * A virtual (React) field control bound to a self-referential lookup. Unless
 * the maker turns on `changeParent` (0.4.2) it never writes: `getOutputs` is
 * empty, and the only thing it does with the bound value is read the parent
 * off it. With it on, the one thing it writes is that lookup, and the form
 * saves it.
 *
 * `updateView` runs on every change to anything bound, so everything the tree
 * is built from is folded into one `sourceKey`, and the component starts over
 * only when that string changes. The `resolve` function handed down is
 * memoised on the same key, because it is a dependency of the component's
 * effect and a fresh closure per pass would restart the load per pass.
 */
export class HierarchyView implements ComponentFramework.ReactControl<IInputs, IOutputs> {
    private resolved: { key: string; resolve: () => Promise<HierarchySource> } | null = null;
    private notifyOutputChanged: () => void = () => undefined;
    /** The parent this control gave the form; `undefined` until it has, and again once the form has taken it. */
    private given: ParentRef | null | undefined = undefined;
    private target = '';
    private lastRecord: string | null = null;
    private lastParent: string | null = null;
    /**
     * The lookup has held a parent, or this control took it off. Only then is
     * an empty lookup *no parent*: 0.0.1's probe saw one arrive empty on the
     * first pass of a record that has a parent (P6), and 0.3.5's did not (H1).
     */
    private emptyMeansNone = false;
    private passes = 0;

    public init(context: ComponentFramework.Context<IInputs>, notifyOutputChanged?: () => void): void {
        this.notifyOutputChanged = notifyOutputChanged ?? this.notifyOutputChanged;
        // Ask for width changes; without this `allocatedWidth` is -1 forever.
        // Guarded because the hub's harness has no such method.
        if (typeof context.mode.trackContainerResize === 'function') {
            context.mode.trackContainerResize(true);
        }
    }

    public updateView(context: ComponentFramework.Context<IInputs>): React.ReactElement {
        const host = readHost(context);
        const inputs = context.parameters;
        const initialDepth = clamp(inputs.initialDepth?.raw, 1, 0, DEPTH_MAX);
        const maxChildren = clamp(inputs.maxChildren?.raw, 50, CHILDREN_MIN, CHILDREN_MAX);
        const details = parseDetailColumns(inputs.detailColumns?.raw, [host.column]);
        const layout = asLayout(inputs.layout?.raw);
        const showImage = asBoolean(inputs.showImage?.raw);
        const choosing = asBoolean(inputs.changeParent?.raw);
        const strings = this.strings(context);

        this.passes += 1;
        this.target = host.target;
        this.readParent(host.recordId, host.parentId);

        // `undefined` leaves the tree to the server, which is all it read before 0.4.2.
        const formParent = !choosing ? undefined : host.parentId ?? (this.emptyMeansNone ? null : undefined);

        let mode: Mode;
        const currentId = host.recordId ?? '';
        let resolve: (() => Promise<HierarchySource>) | null = null;
        let key: string;

        if (!host.readable) {
            mode = 'no-access';
            key = mode;
        } else if (host.webAPI === null) {
            mode = 'not-available';
            key = mode;
        } else if (host.target === '' || host.column === '') {
            mode = 'not-a-lookup';
            key = mode;
        } else if (host.recordId === null && !choosing) {
            mode = 'save-first';
            key = mode;
        } else {
            mode = host.recordId === null ? 'save-first' : 'live';
            // While a parent can be chosen the component follows the lookup
            // itself, through `formParent`: the key must not change when the
            // form hands back what the component already drew.
            key = [mode, host.target, host.column, currentId, choosing ? 'choose' : host.parentId ?? '', details.join(','), initialDepth, maxChildren, host.clientUrl ?? '', showImage ? 'image' : ''].join('|');

            const { webAPI, target, column, clientUrl, primaryColumns } = host;
            // The fallback route's first step up, and only where the lookup can be taken for what is saved.
            const parentId = choosing ? null : host.parentId;

            resolve = this.memo(key, async () => {
                const unknown = { primaryId: `${target}id`, primaryName: 'name', primaryImage: null, lookups: [] };
                const primary = primaryColumns ? await primaryColumns(target, details).catch(() => unknown) : unknown;
                const q: QueryShape = {
                    entity: target,
                    primaryId: primary.primaryId,
                    primaryName: primary.primaryName,
                    column,
                    details: details.filter((name) => name !== primary.primaryId && name !== primary.primaryName),
                    lookups: primary.lookups,
                    // No primary image, no select: the column would refuse the query (C3b).
                    image: showImage && primary.primaryImage ? `${primary.primaryImage}_url` : null,
                };
                // No client URL means no metadata read, and no metadata read
                // means the route that works everywhere.
                const hierarchical = clientUrl !== null && await isHierarchical(clientUrl, target, column);
                const options = { webAPI, q, recordId: currentId, parentId, maxChildren };

                return hierarchical ? createFetchXmlSource(options) : createODataSource(options);
            });
        }

        const props: IProps = {
            mode,
            resolve,
            sourceKey: key,
            currentId,
            initialDepth,
            layout,
            showImage,
            clientUrl: host.clientUrl,
            openRecord: host.openRecord,
            visible: host.visible,
            label: host.label,
            isRTL: host.isRTL,
            theme: context.fluentDesignLanguage?.tokenTheme,
            dark: host.dark,
            allocatedWidth: host.allocatedWidth,
            showZoom: asBoolean(inputs.showZoom?.raw),
            formParent,
            formParentName: choosing ? host.parentName : '',
            changeParent: choosing && host.editable ? this.changeParent : null,
            pass: this.passes,
            strings,
        };

        return React.createElement(HierarchyViewControl, props);
    }

    /**
     * Nothing until a parent has been chosen: an empty bag is "no change" on
     * every host. A parent taken off is `[]`, which a lookup reads as clear;
     * `null` would leave the column as it was.
     */
    public getOutputs(): IOutputs {
        if (this.given === undefined) {
            return {};
        }

        return { value: this.given === null ? [] : [{ id: this.given.id, name: this.given.name, entityType: this.target }] };
    }

    public destroy(): void {
        this.resolved = null;
    }

    /** One function for the life of the control, so it is never a reason to render. */
    private changeParent = (next: ParentRef | null): void => {
        this.given = next;
        this.emptyMeansNone = this.emptyMeansNone || next === null;
        this.notifyOutputChanged();
    };

    /** What the bound lookup has said so far about this record. */
    private readParent(record: string | null, parent: string | null): void {
        if (record !== this.lastRecord) {
            this.lastRecord = record;
            this.lastParent = null;
            this.emptyMeansNone = false;
            this.given = undefined;
        }

        if (parent !== this.lastParent) {
            // The form has taken what it was given, or somebody else has changed it since.
            this.lastParent = parent;
            this.given = undefined;
        }

        this.emptyMeansNone = this.emptyMeansNone || parent !== null;
    }

    private memo(key: string, make: () => Promise<HierarchySource>): () => Promise<HierarchySource> {
        if (this.resolved === null || this.resolved.key !== key) {
            let promise: Promise<HierarchySource> | null = null;

            this.resolved = {
                key,
                resolve: () => {
                    promise = promise ?? make();
                    return promise;
                },
            };
        }

        return this.resolved.resolve;
    }

    private strings(context: ComponentFramework.Context<IInputs>): Strings {
        const s = (name: string): string => context.resources.getString(`HierarchyView_${name}`);

        return {
            noAccess: s('NoAccess'),
            notAvailable: s('NotAvailable'),
            saveFirst: s('SaveFirst'),
            notALookup: s('NotALookup'),
            loading: s('Loading'),
            noChildren: s('NoChildren'),
            expand: s('Expand'),
            collapse: s('Collapse'),
            open: s('Open'),
            children: s('Children'),
            truncated: s('Truncated'),
            loadFailed: s('LoadFailed'),
            current: s('Current'),
            retry: s('Retry'),
            showAll: s('ShowAll'),
            notFound: s('NotFound'),
            chooseParent: s('ChooseParent'),
            chooserTitle: s('ChooserTitle'),
            searchLabel: s('SearchLabel'),
            choose: s('Choose'),
            cancel: s('Cancel'),
            noParent: s('NoParent'),
            checking: s('Checking'),
            searching: s('Searching'),
            found: s('Found'),
            nothingFound: s('NothingFound'),
            under: s('Under'),
            wouldLoop: s('WouldLoop'),
            notSaved: s('NotSaved'),
            undo: s('Undo'),
            parentIs: s('ParentIs'),
            moreRecords: s('MoreRecords'),
            zoom: s('Zoom'),
            zoomIn: s('ZoomIn'),
            zoomOut: s('ZoomOut'),
            zoomReset: s('ZoomReset'),
            zoomFit: s('ZoomFit'),
        };
    }
}
