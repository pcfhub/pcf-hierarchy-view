/**
 * The queries, as strings. Pure: nothing here touches `context`, so the smoke
 * suite drives every function directly and asserts the exact text a server
 * would receive.
 *
 * Two routes, one shape. The **hierarchical** route sends FetchXML through
 * `retrieveMultipleRecords`, because only FetchXML has `eq-or-above` (the
 * whole ancestor chain in one call) and `rowaggregate='CountChildren'` (a
 * chevron drawn only where there is something under it). The **fallback**
 * route sends OData, because a lookup nobody flagged as hierarchical refuses
 * the operators and still answers a `$filter`.
 */

import { QueryShape } from './types';

/** A Dataverse logical name: lower-case, starts with a letter, `[a-z0-9_]`. */
export const isLogicalName = (value: string): boolean => /^[a-z][a-z0-9_]*$/.test(value);

/**
 * An id as the tree spells it — braces off, case folded — or `null` for a
 * non-string or an empty one. The platform hands ids down in three spellings
 * (`{UPPER}`, `lower`, `UPPER`), and a query built from the wrong one
 * matches nothing without saying so. Lenient about the shape on purpose: the
 * rig's fixture uses short ids, and only
 * `contextInfo` needs the strict reading below.
 */
export function bareId(value: unknown): string | null {
    if (typeof value !== 'string') {
        return null;
    }

    const bare = value.replace(/[{}]/g, '').trim().toLowerCase();

    return bare === '' ? null : bare;
}

/** The five characters XML cares about, in attribute values. */
export const escapeXml = (value: string): string =>
    value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/**
 * `detailColumns` as the maker typed it → the logical names in it, at most
 * three, without duplicates and without the columns the card already shows.
 * Anything that is not a logical name is dropped rather than sent — a typo
 * costs one line on the card, not the whole query.
 */
export function parseDetailColumns(raw: string | null | undefined, exclude: string[]): string[] {
    const out: string[] = [];

    (raw ?? '').split(',').forEach((part) => {
        const name = part.trim().toLowerCase();

        if (isLogicalName(name) && exclude.indexOf(name) === -1 && out.indexOf(name) === -1 && out.length < 3) {
            out.push(name);
        }
    });

    return out;
}

/** Every column a card needs, once each, primary key first. */
export function selectColumns(q: QueryShape): string[] {
    const out = [q.primaryId, q.primaryName, q.column];

    q.details.forEach((column) => {
        if (out.indexOf(column) === -1) {
            out.push(column);
        }
    });

    if (q.image && isLogicalName(q.image) && out.indexOf(q.image) === -1) {
        out.push(q.image);
    }

    return out;
}

/**
 * The same columns as an OData `$select` spells them: a lookup is
 * `_<column>_value`.
 *
 * Its logical name is accepted there and answered with nothing — no value, no
 * null, no error (measured on the Accounts form, 2026-12-18). Until 0.4.2 this
 * route sent that name, so its walk up the tree stopped at the first parent
 * and a lookup in `detailColumns` was always blank.
 */
export const odataColumns = (q: QueryShape): string =>
    selectColumns(q)
        .map((column) => (column === q.column || (q.lookups ?? []).indexOf(column) !== -1 ? `_${column}_value` : column))
        .join(',');

/** The alias `CountChildren` arrives under. */
export const COUNT_ALIAS = 'children';

const attributesXml = (q: QueryShape): string =>
    selectColumns(q).map((column) => `<attribute name='${column}'/>`).join('')
    + `<attribute name='${q.primaryId}' rowaggregate='CountChildren' alias='${COUNT_ALIAS}'/>`;

/**
 * The record and every ancestor, in one call. Order is not asked for: the
 * chain is put in order client-side by following the parent lookup, because
 * the server has no "depth" to sort by.
 */
export const ancestorsFetchXml = (q: QueryShape, recordId: string): string =>
    `<fetch><entity name='${q.entity}'>${attributesXml(q)}`
    + `<filter><condition attribute='${q.primaryId}' operator='eq-or-above' value='${escapeXml(recordId)}'/></filter>`
    + `</entity></fetch>`;

/** One node's children, by name, each with its own child count. */
export const childrenFetchXml = (q: QueryShape, parentId: string): string =>
    `<fetch><entity name='${q.entity}'>${attributesXml(q)}`
    + `<filter><condition attribute='${q.column}' operator='eq' value='${escapeXml(parentId)}'/></filter>`
    + `<order attribute='${q.primaryName}'/>`
    + `</entity></fetch>`;

/**
 * Whether the FetchXML is URL-encoded inside `?fetchXml=`.
 *
 * The Client API reference says an OData query "should be encoded" and a
 * FetchXML one "should not be"; the PCF reference says only that the
 * `fetchXml` parameter takes the query. **Measured on the Accounts form
 * (2026-09-17, SPEC.md P1): the platform accepts both spellings** and returned
 * the same rows for each, so this follows the documentation. It is the one
 * place the decision lives, should a host ever disagree.
 */
export const FETCHXML_ENCODED = false;

/** `?fetchXml=…`, in the spelling P1 chose. */
export const queryString = (xml: string): string =>
    `?fetchXml=${FETCHXML_ENCODED ? encodeURIComponent(xml) : xml}`;

/** The fallback route's children: an OData `$filter` on the lookup's `_value`. */
export const childrenOData = (q: QueryShape, parentId: string): string =>
    `?$select=${odataColumns(q)}`
    + `&$filter=_${q.column}_value eq ${encodeURIComponent(parentId)}`
    + `&$orderby=${q.primaryName} asc`;

/**
 * 0.4.2: where the choosing tree starts — the records with no parent, by name.
 *
 * A record without a name is left out. Nulls sort first, so on the test
 * environment a page of fifty opened on ten blank rows (SPEC.md H6), and a
 * parent nobody can tell from the next is not one to choose.
 */
export const rootsFetchXml = (q: QueryShape): string =>
    `<fetch><entity name='${q.entity}'>${attributesXml(q)}`
    + `<filter><condition attribute='${q.column}' operator='null'/><condition attribute='${q.primaryName}' operator='not-null'/></filter>`
    + `<order attribute='${q.primaryName}'/>`
    + `</entity></fetch>`;

/** The same by the fallback route. */
export const rootsOData = (q: QueryShape): string =>
    `?$select=${odataColumns(q)}`
    + `&$filter=_${q.column}_value eq null and ${q.primaryName} ne null`
    + `&$orderby=${q.primaryName} asc`;

/**
 * 0.4.2: the records whose name contains what was typed. OData on both
 * routes: nothing here needs a hierarchical operator. The quote is doubled
 * before the encoding, which leaves `'` alone (pcf-lookup-search's rule).
 */
export const searchOData = (q: QueryShape, term: string): string =>
    `?$select=${odataColumns(q)}`
    + `&$filter=contains(${q.primaryName},'${encodeURIComponent(term.replace(/'/g, "''"))}')`
    + `&$orderby=${q.primaryName} asc`;

/** 0.4.2: the one column that says whether a new parent has been saved. */
export const parentSelect = (q: QueryShape): string => `?$select=${q.primaryId},_${q.column}_value`;

/** The fallback route's one record: what `retrieveRecord` is asked for. */
export const recordSelect = (q: QueryShape): string => `?$select=${odataColumns(q)}`;
