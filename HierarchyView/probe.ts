/**
 * THROWAWAY — the 0.3.5 probe for 0.4.0 (choose the parent from the tree).
 * Deleted before the feature is written; the answers live in SPEC.md.
 *
 * Parked on `window.__pcfHierarchyProbe`. Every call returns its answer as
 * well as logging it, so a session driving the form reads it straight back.
 * The server questions run on accounts the probe creates and deletes, never
 * on a record somebody keeps.
 */

import { IInputs, IOutputs } from './generated/ManifestTypes';

/* eslint-disable @typescript-eslint/no-explicit-any */

const VERSION = '0.3.5';
const HEADERS = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'OData-MaxVersion': '4.0',
    'OData-Version': '4.0',
};

interface Pass {
    at: number;
    record: unknown;
    raw: unknown;
    type: unknown;
    disabled: unknown;
    security: unknown;
    error: unknown;
    updated: unknown;
}

const passes: Pass[] = [];
const started = Date.now();
let notify: (() => void) | null = null;
let pending: ComponentFramework.LookupValue[] | undefined;
let latest: any = null;

const say = <T>(name: string, answer: T): T => {
    // eslint-disable-next-line no-console
    console.log(`[hierarchy-view probe ${VERSION}] ${name}`, JSON.stringify(answer));
    return answer;
};

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const base = (): string => `${latest.page.getClientUrl()}/api/data/v9.2`;

/** Q1, Q4, Q7: what every pass hands over. */
export function probePass(context: ComponentFramework.Context<IInputs>): void {
    const value: any = context.parameters.value;

    latest = context;
    passes.push({
        at: Date.now() - started,
        record: (context.mode as any).contextInfo,
        raw: JSON.parse(JSON.stringify(value?.raw ?? null)),
        type: value?.type,
        disabled: context.mode.isControlDisabled,
        security: value?.security,
        error: value?.error ? value?.errorMessage : null,
        updated: context.updatedProperties,
    });
}

export function probeInit(notifyOutputChanged: () => void): void {
    notify = notifyOutputChanged;
}

/** Nothing until the probe has written: an empty bag, as 0.3.4 returns. */
export const probeOutputs = (): IOutputs => (pending === undefined ? {} : { value: pending });

const form = (): any => (window as any).Xrm?.Page;

/** What the form itself holds for the bound column. */
function attribute(): unknown {
    const column = (latest.parameters.value as any)?.attributes?.LogicalName;
    const attr = form()?.getAttribute?.(column);

    return {
        column,
        value: attr?.getValue?.() ?? null,
        dirty: attr?.getIsDirty?.(),
        submit: attr?.getSubmitMode?.(),
        formDirty: form()?.data?.entity?.getIsDirty?.(),
        controls: attr?.controls?.getAll?.().map((c: any) => c.getName()),
    };
}

async function write(next: ComponentFramework.LookupValue[]): Promise<unknown> {
    const from = passes.length;
    const before = attribute();

    pending = next;
    notify?.();
    await sleep(1500);

    return { before, after: attribute(), passes: passes.slice(from) };
}

async function send(method: string, path: string, body?: unknown): Promise<any> {
    const at = performance.now();
    const response = await fetch(`${base()}/${path}`, {
        method,
        headers: HEADERS,
        credentials: 'same-origin',
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    let json: any = null;

    try {
        json = text ? JSON.parse(text) : null;
    } catch {
        json = text.slice(0, 200);
    }

    return {
        status: response.status,
        ms: Math.round(performance.now() - at),
        code: json?.error?.code,
        message: json?.error?.message?.split('\n')[0]?.slice(0, 300),
        id: response.headers.get('OData-EntityId')?.match(/\(([^)]+)\)/)?.[1],
        json: json?.error ? undefined : json,
    };
}

let made: string[] = [];

const api = {
    version: VERSION,
    passes,
    attribute: () => say('attribute', attribute()),

    /** Q2: write a parent through the output. */
    write: async (id: string, name: string, entityType = 'account') =>
        say('write', await write([{ id, name, entityType } as ComponentFramework.LookupValue])),
    /** Q3: clear it. */
    clear: async () => say('clear', await write([])),

    /** Q4: save the form, and what the control is told. */
    save: async () => {
        const from = passes.length;
        let outcome: unknown;

        try {
            await form().data.save();
            outcome = 'saved';
        } catch (error: any) {
            outcome = { code: error?.errorCode ?? error?.code, message: String(error?.message ?? error).slice(0, 300) };
        }

        await sleep(2500);

        return say('save', { outcome, attribute: attribute(), passes: passes.slice(from) });
    },

    /** Three accounts, A over B over C, and the hierarchical and plain lookups between them. */
    setup: async () => {
        const create = async (name: string): Promise<string> => {
            const { id } = await send('POST', 'accounts', { name });

            made.push(id);
            return id;
        };
        const [a, b, c] = [await create('ZZ Probe A'), await create('ZZ Probe B'), await create('ZZ Probe C')];

        return say('setup', {
            a, b, c,
            bUnderA: (await send('PATCH', `accounts(${b})`, { 'parentaccountid@odata.bind': `/accounts(${a})` })).status,
            cUnderB: (await send('PATCH', `accounts(${c})`, { 'parentaccountid@odata.bind': `/accounts(${b})` })).status,
        });
    },

    /** Q5: the server's answer to each loop, on the hierarchical lookup and on a plain self-referential one. */
    loops: async (plain = 'msa_managingpartnerid') => {
        const [a, b, c] = made;
        const bind = (column: string, child: string, parent: string): Promise<any> =>
            send('PATCH', `accounts(${child})`, { [`${column}@odata.bind`]: `/accounts(${parent})` });
        const brief = ({ status, code, message, ms }: any): unknown => ({ status, code, message, ms });

        return say('loops', {
            hierarchical: {
                self: brief(await bind('parentaccountid', a, a)),
                child: brief(await bind('parentaccountid', a, b)),
                grandchild: brief(await bind('parentaccountid', a, c)),
            },
            plain: {
                self: brief(await bind(plain, a, a)),
                forward: brief(await bind(plain, b, a)),
                back: brief(await bind(plain, a, b)),
            },
        });
    },

    /** Q6: the records with no parent, by both routes. */
    roots: async (max = 50) => {
        const xml = "<fetch><entity name='account'><attribute name='accountid'/><attribute name='name'/><attribute name='parentaccountid'/>"
            + "<attribute name='accountid' rowaggregate='CountChildren' alias='children'/>"
            + "<filter><condition attribute='parentaccountid' operator='null'/></filter><order attribute='name'/></entity></fetch>";
        const time = async (options: string): Promise<unknown> => {
            const at = performance.now();

            try {
                const result = await latest.webAPI.retrieveMultipleRecords('account', options, max);

                return {
                    ms: Math.round(performance.now() - at),
                    rows: result.entities.length,
                    first: result.entities[0],
                    nextLink: Boolean(result.nextLink),
                    cookie: Boolean(result.fetchXmlPagingCookie),
                };
            } catch (error: any) {
                return { code: error?.errorCode, message: error?.message };
            }
        };

        return say('roots', {
            fetchXml: await time(`?fetchXml=${xml}`),
            odata: await time('?$select=accountid,name,_parentaccountid_value&$filter=_parentaccountid_value eq null&$orderby=name asc'),
        });
    },

    made: () => made,
    cleanup: async () => {
        const gone: number[] = [];

        // A plain loop between two of them would refuse neither delete, but unlink first to be sure.
        for (const id of made) {
            await send('DELETE', `accounts(${id})/msa_managingpartnerid/$ref`);
            await send('DELETE', `accounts(${id})/parentaccountid/$ref`);
        }
        for (const id of made) {
            gone.push((await send('DELETE', `accounts(${id})`)).status);
        }
        made = [];

        return say('cleanup', gone);
    },
};

(window as any).__pcfHierarchyProbe = api;
