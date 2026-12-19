/*
 * The tree's keyboard, pressed for real, in both layouts: `npm run keys`.
 *
 * The suite proves the key map as a function (tree/keyboard.ts over the
 * template's lib/tree-keys); this proves the control around it — that Tab
 * reaches the tree once and leaves it on the next press, that a key reaches
 * the listener and moves aria-activedescendant to the row it names, that →
 * loads children through the reducer, that `*` under a partial ancestor
 * loads the family, that the page does not scroll under a handled key, and
 * that the ring is drawn on the active row while the tree has keyboard
 * focus.
 *
 * 0.4.2 adds two walks: choosing a parent from the keyboard alone — open,
 * search, pick, undo, save, a refusal, Escape and where focus goes after each
 * — against a page that takes the value back as a form does; and the zoom
 * buttons, with the record still in the middle. 0.4.3 adds the two together:
 * the zoom is still there after a parent is chosen. Real presses through the DevTools protocol (`dev/keys.js`, the
 * template's), against `dev/preview.html` on a spare port.
 *
 * Exits 1 on any failure. Needs a build: `npm run build` first.
 */

'use strict';

const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const { launch, sleep } = require('./cdp');
const { press, type, focused } = require('./keys');

const root = path.join(__dirname, '..');
let passed = 0;
let failed = 0;

function check(label, actual, expected) {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    if (a === e) {
        passed += 1;
        console.log('  ok    ' + label);
    } else {
        failed += 1;
        console.log('  FAIL  ' + label + '\n          got      ' + a + '\n          expected ' + e);
    }
}

/** The active row as a reader meets it: its name, level, place, open state; and what the page did. */
const STATE = `(() => {
    const tree = document.querySelector('[role=tree]');
    const id = tree && tree.getAttribute('aria-activedescendant');
    const row = id ? document.getElementById(id) : null;
    const name = row && row.querySelector('.HierarchyView-name, .HierarchyView-open');
    return {
        onTree: document.activeElement === tree,
        row: name ? name.textContent : null,
        level: row ? row.getAttribute('aria-level') : null,
        pos: row ? row.getAttribute('aria-posinset') + '/' + row.getAttribute('aria-setsize') : null,
        expanded: row ? row.getAttribute('aria-expanded') : null,
        selected: row ? row.getAttribute('aria-selected') : null,
        ring: row ? getComputedStyle(row.classList.contains('HierarchyView-node') ? row : row.querySelector('.HierarchyView-row')).outlineStyle : null,
        rows: document.querySelectorAll('[role=treeitem]').length,
        scrolled: window.scrollY,
    };
})()`;

async function walk(chrome, port, layout) {
    const state = () => chrome.evaluate(STATE);

    await chrome.navigate(`http://localhost:${port}/dev/preview.html?layout=${layout}&width=900`, 1500);

    console.log(`\n${layout}: one tab stop`);
    await press(chrome, 'Tab');
    let s = await state();
    check('Tab reaches the tree, on the record the form is open on, selected', [s.onTree, s.row, s.level, s.selected], [true, 'Contoso Deutschland GmbH', '3', 'true']);
    check('…and the ring is on that row', s.ring, 'solid');
    check('the tree is the focus, the rows are not: the role it names is a treeitem', (await focused(chrome)).active.role, 'treeitem');

    console.log(`${layout}: arrows`);
    await press(chrome, 'ArrowDown');
    s = await state();
    check('Down: the first child, one of two', [s.row, s.pos, s.expanded], ['Contoso Berlin', '1/2', 'false']);
    await press(chrome, 'ArrowRight', { wait: 400 });
    s = await state();
    check('Right on a closed node opens it and its children load; focus stays', [s.row, s.expanded, s.rows], ['Contoso Berlin', 'true', 6]);
    await press(chrome, 'ArrowRight');
    s = await state();
    check('Right on an open one moves into its first child', [s.row, s.level], ['Contoso Berlin Mitte', '5']);
    await press(chrome, 'ArrowLeft');
    await press(chrome, 'ArrowLeft');
    s = await state();
    check('Left goes to the parent, Left again closes it', [s.row, s.expanded, s.rows], ['Contoso Berlin', 'false', 5]);
    await press(chrome, 'Home');
    s = await state();
    check('Home: the top of the chain', s.row, 'Contoso Holdings');
    await press(chrome, 'End');
    s = await state();
    check('End: the last row on show', s.row, 'Contoso München — Niederlassung Süd, Vertrieb und Service');
    await press(chrome, ' ');
    s = await state();
    check('Space is taken: nothing scrolled', s.scrolled, 0);

    console.log(`${layout}: type-ahead and *`);
    await press(chrome, 'Home');
    await type(chrome, 'contoso e');
    s = await state();
    check('typing a name finds it', s.row, 'Contoso Europe');
    await press(chrome, 'ArrowDown');
    await press(chrome, '*', { wait: 400 });
    s = await state();
    check('* under an ancestor showing only its path child loads the family: France appears beside the record', [s.row, s.rows], ['Contoso Deutschland GmbH', 6]);

    console.log(`${layout}: leaving`);
    await press(chrome, 'Tab');
    s = await state();
    check('Tab again leaves the tree — one stop, not one per row', s.onTree, false);
}

/** What a person sees of the choosing half: what is focused, the notice, the rows, the chain. */
const CHOOSING = `(() => {
    const text = (s) => { const e = document.querySelector(s); return e ? e.textContent : null; };
    const active = document.activeElement;
    return {
        open: !!document.querySelector('.HierarchyView-chooser'),
        focus: active && active.matches('.HierarchyView-search input') ? 'search'
            : active && active.matches('.HierarchyView-tree--choose') ? 'tree'
            : active && active.matches('.HierarchyView-bar button') ? active.textContent : active && active.tagName,
        notice: text('.HierarchyView-unsaved'),
        alert: text('.HierarchyView-chooser [role=alert]'),
        status: text('.HierarchyView-chooser [role=status]'),
        undo: [...document.querySelectorAll('.HierarchyView-bar button')].some((b) => b.textContent === 'Undo'),
        rows: [...document.querySelectorAll('[role=treeitem]')].map((li) => li.querySelector('.HierarchyView-name, .HierarchyView-open').textContent.replace('Contoso ', '') + '@' + li.getAttribute('aria-level')),
        form: window.__preview.form.value().map((v) => v.id).join(),
        saved: window.__preview.form.saved(),
    };
})()`;

/**
 * The state once `ready(state)` holds, or whatever it is after three seconds:
 * the check that follows then fails with what was on screen. Waiting for the
 * thing itself, not for a number of milliseconds.
 */
async function settled(read, ready) {
    const until = Date.now() + 3000;
    let state = await read();

    while (!ready(state) && Date.now() < until) {
        await sleep(25);
        state = await read();
    }

    return state;
}

async function chooseWalk(chrome, port, hierarchical) {
    const state = (ready) => settled(() => chrome.evaluate(CHOOSING), ready || (() => true));
    const loaded = (s) => s !== null && s.rows.length > 2;
    const go = async (query, ready) => {
        await chrome.navigate(`http://localhost:${port}/dev/preview.html?width=700&choose=1&hierarchical=${hierarchical}${query || ''}`, 0);

        // The page has to exist before it can be read.
        return settled(() => chrome.evaluate(`window.__preview ? ${CHOOSING} : null`), (s) => s !== null && (ready || loaded)(s));
    };
    const route = hierarchical ? 'hierarchical' : 'fallback';

    console.log(`\nchoosing a parent, ${route} route: from the keyboard alone`);
    await go();
    await press(chrome, 'Tab');
    let s = await state();
    check('Tab reaches Choose parent before the tree', [s.focus, s.open], ['Choose parent', false]);
    await press(chrome, 'Enter');
    s = await state((x) => x.open && x.rows.length > 0);
    check('Enter opens the chooser on its search box, with the tops of the table', [s.open, s.focus, s.rows], [true, 'search', ['Holdings@1']]);
    await type(chrome, 'amer');
    s = await state((x) => x.status === 'Found: 1');
    check('typing part of a name finds it, and says how many', [s.rows, s.status], [['Americas@1'], 'Found: 1']);
    await press(chrome, 'ArrowDown');
    s = await state();
    check('Down goes from the box to the list', s.focus, 'tree');
    await press(chrome, 'Enter');
    s = await state((x) => x.form === 'o1' && x.rows.length > 2 && x.notice !== null);
    check('Enter chooses: the form has it, the server does not', [s.open, s.form, s.saved], [false, 'o1', 'p1']);
    check('the tree is the form\'s: the record under its new parent', s.rows.slice(0, 3), ['Holdings@1', 'Americas@2', 'Deutschland GmbH@3']);
    check('it says so, offers the old one back, and the keyboard is on the button that opened it', [s.notice, s.undo, s.focus], ['New parent not saved yet.', true, 'Choose parent']);

    await press(chrome, 'Tab');
    s = await state();
    check('Undo is the next stop', s.focus, 'Undo');
    await press(chrome, 'Enter');
    s = await state((x) => x.form === 'p1' && x.rows.length > 2 && x.notice === null);
    check('and puts the old parent back', [s.form, s.notice, s.undo, s.rows.slice(0, 3)], ['p1', null, false, ['Holdings@1', 'Europe@2', 'Deutschland GmbH@3']]);
    check('and leaves the keyboard on Choose parent, the Undo button being gone', s.focus, 'Choose parent');

    console.log(`choosing a parent, ${route} route: saving, and being refused`);
    s = await go('&pick=o1', (x) => x.notice !== null);
    const marked = s.notice;
    const answer = await chrome.evaluate('__preview.save()');
    s = await state((x) => x.notice === null);
    check('a good save: the mark goes by itself', [marked, answer, s.notice], ['New parent not saved yet.', 'saved', null]);
    s = await go('&pick=k1', (x) => x.notice !== null && x.rows.length > 2);
    check('a form holding the record\'s own child says why it cannot be, and keeps the saved tree', [s.notice, s.rows.slice(0, 3)], ['Contoso Berlin is this record or sits below it, so it can’t be the parent.', ['Holdings@1', 'Europe@2', 'Deutschland GmbH@3']]);
    check('the server refuses the save', /circular reference/.test(await chrome.evaluate('__preview.save()')), true);
    s = await state();
    check('and it goes on saying so: the form still holds it', [s.form, s.notice !== null, s.undo], ['k1', true, true]);

    console.log(`choosing a parent, ${route} route: what cannot be chosen`);
    await go('&chooser=1&term=berlin', (x) => x.status === 'Found: 2');
    await press(chrome, 'ArrowDown');
    await press(chrome, 'Enter');
    s = await state((x) => x.alert !== null);
    check('a search can find what is below the record; choosing it is explained, and nothing is written', [s.open, s.alert, s.form], [true, 'Contoso Berlin is this record or sits below it, so it can’t be the parent.', 'p1']);
    await press(chrome, 'Escape');
    s = await state((x) => !x.open);
    check('Escape closes it, with the keyboard back on the button', [s.open, s.focus, s.form], [false, 'Choose parent', 'p1']);
    await press(chrome, 'Enter');
    await state((x) => x.open && x.rows.length === 1);
    await press(chrome, 'ArrowDown');
    await press(chrome, 'ArrowRight');
    await state((x) => x.rows.length === 3);
    await press(chrome, 'ArrowDown');
    await press(chrome, 'ArrowDown');
    await press(chrome, 'ArrowRight');
    s = await state((x) => x.rows.length === 5);
    check('browsing: the record is in the list, shut', s.rows, ['Holdings@1', 'Americas@2', 'Europe@2', 'Deutschland GmbH@3', 'France SARL@3']);
    await press(chrome, 'ArrowDown');
    await press(chrome, 'ArrowRight');
    await press(chrome, 'Enter');
    s = await state();
    check('Right and Enter on the record itself do nothing', [s.open, s.rows.length, s.form], [true, 5, 'p1']);

    console.log(`choosing a parent, ${route} route: no parent`);
    await go('&chooser=1', (x) => x.open && x.rows.length > 0);
    await press(chrome, 'Tab', { modifiers: ['Shift'], times: 2 });
    await press(chrome, 'Enter');
    s = await state((x) => x.form === '' && x.rows.length > 2 && x.notice !== null);
    check('No parent: the form is empty and the record is the top', [s.form, s.rows[0], s.notice], ['', 'Deutschland GmbH@1', 'New parent not saved yet.']);
    await go('&disabled=1');
    check('a read-only form has no button', (await chrome.evaluate("document.querySelectorAll('.HierarchyView-bar').length")), 0);
}

async function zoomWalk(chrome, port) {
    const READ = `(() => {
        const s = document.querySelector('.HierarchyView-chartScroll');
        const me = document.querySelector('.HierarchyView-node--current').getBoundingClientRect();
        const box = s.getBoundingClientRect();
        const buttons = [...document.querySelectorAll('.HierarchyView-zoom button')];
        return { level: buttons[1].textContent, off: Math.round(Math.abs(me.left + me.width / 2 - (box.left + box.width / 2))), scrolls: s.scrollWidth > s.clientWidth + 1,
            card: Math.round(me.width), ends: buttons.map((b) => b.getAttribute('aria-disabled')).join(), focus: buttons.indexOf(document.activeElement), tall: Math.round(box.height) };
    })()`;
    const read = () => chrome.evaluate(READ);

    console.log('\nzoom, in the org chart');
    await chrome.navigate(`http://localhost:${port}/dev/preview.html?layout=chart&width=640&zoom=1&showall=r1,p1&depth=2`, 0);
    let z = await settled(
        () => chrome.evaluate(`document.querySelectorAll('.HierarchyView-node').length === 8 && document.querySelector('.HierarchyView-node--current') ? ${READ} : null`),
        (x) => x !== null && x.off <= 1,
    );
    check('it starts at actual size, wider than the form, the record in the middle', [z.level, z.card, z.scrolls, z.off <= 1], ['100%', 216, true, true]);
    const tall = z.tall;
    await press(chrome, 'Tab');
    await press(chrome, 'Enter');
    await press(chrome, 'Enter');
    z = await read();
    check('Zoom out twice: 67%, the keyboard still on the button, the control shorter', [z.level, z.card, z.focus, z.tall < tall], ['67%', 145, 0, true]);
    check('…and the record still in the middle, or the whole chart in view', z.off <= 1 || !z.scrolls, true);
    await press(chrome, 'Enter');
    await press(chrome, 'Enter');
    await press(chrome, 'Enter');
    z = await read();
    check('at the end the button says so and keeps the focus', [z.level, z.ends, z.focus], ['40%', 'true,,,', 0]);
    await press(chrome, 'Tab');
    await press(chrome, 'Enter');
    z = await read();
    check('the percentage goes back to actual size', [z.level, z.card, z.off <= 1], ['100%', 216, true]);
    await press(chrome, 'Tab');
    await press(chrome, 'Tab');
    await press(chrome, 'Enter');
    z = await read();
    check('Fit to width leaves nothing to scroll', [z.scrolls, parseInt(z.level, 10) < 100], [false, true]);
}

/**
 * The chooser takes the chart's place and the new tree takes the old one's, so
 * the chart is drawn anew each time; the size the person chose is not part of
 * what starts over (0.4.2 went back to 100%).
 */
async function zoomKeptWalk(chrome, port) {
    const READ = `(() => {
        const level = document.querySelector('.HierarchyView-zoomLevel');
        const me = document.querySelector('.HierarchyView-node--current');
        const s = document.querySelector('.HierarchyView-chartScroll');
        if (!level || !me || !s) { return { open: !!document.querySelector('.HierarchyView-chooser'), form: window.__preview.form.value().map((v) => v.id).join() }; }
        const card = me.getBoundingClientRect();
        const box = s.getBoundingClientRect();
        const off = Math.round(Math.abs(card.left + card.width / 2 - (box.left + box.width / 2)));
        return {
            open: false, level: level.textContent, card: Math.round(card.width), seen: off <= 1 || s.scrollWidth <= s.clientWidth + 1,
            form: window.__preview.form.value().map((v) => v.id).join(), name: me.querySelector('.HierarchyView-name').textContent,
            cards: document.querySelectorAll('.HierarchyView-node').length, unsaved: !!document.querySelector('.HierarchyView-unsaved'),
        };
    })()`;
    const state = (ready) => settled(() => chrome.evaluate(`window.__preview ? ${READ} : null`), (s) => s !== null && ready(s));
    const drawn = (form) => (s) => s.form === form && s.cards > 2 && s.seen;
    const shown = (s) => [s.level, s.card, s.seen];

    console.log('\nzoom, and choosing a parent');
    await chrome.navigate(`http://localhost:${port}/dev/preview.html?layout=chart&width=640&zoom=1&choose=1&depth=2`, 0);
    await state(drawn('p1'));
    await press(chrome, 'Tab', { times: 2 });
    await press(chrome, 'Enter', { times: 2 });
    let s = await state((x) => x.level === '67%');
    check('zoomed out to 67%', shown(s), ['67%', 145, true]);

    await press(chrome, 'Tab', { modifiers: ['Shift'] });
    await press(chrome, 'Enter');
    await state((x) => x.open);
    await press(chrome, 'Escape');
    s = await state(drawn('p1'));
    check('the chooser opened and shut: still 67%', shown(s), ['67%', 145, true]);

    await press(chrome, 'Enter');
    await state((x) => x.open);
    await type(chrome, 'amer');
    await settled(() => chrome.evaluate("(document.querySelector('.HierarchyView-chooser [role=status]') || {}).textContent"), (t) => t === 'Found: 1');
    await press(chrome, 'ArrowDown');
    await press(chrome, 'Enter');
    s = await state((x) => drawn('o1')(x) && x.unsaved);
    check('a parent chosen: still 67%, the record in the middle of the new tree', [s.form, ...shown(s)], ['o1', '67%', 145, true]);

    await press(chrome, 'Tab');
    await press(chrome, 'Enter');
    s = await state((x) => drawn('p1')(x) && !x.unsaved);
    check('Undo: still 67%', [s.form, ...shown(s)], ['p1', '67%', 145, true]);

    await press(chrome, 'Enter');
    await state((x) => x.open);
    await press(chrome, 'Tab', { modifiers: ['Shift'], times: 2 });
    await press(chrome, 'Enter');
    s = await state((x) => drawn('')(x) && x.unsaved);
    check('No parent: still 67%', [s.form, ...shown(s)], ['', '67%', 145, true]);

    await chrome.evaluate("__preview.open('o1')");
    s = await state((x) => x.name === 'Contoso Americas' && x.cards > 1);
    check('another record opens at actual size', [s.name, s.level, s.card], ['Contoso Americas', '100%', 216]);

    // Choosing turned off, and the form's own lookup given another parent: the tree starts over, on the same record.
    await chrome.navigate(`http://localhost:${port}/dev/preview.html?layout=chart&width=640&zoom=1&depth=2`, 0);
    await state(drawn('p1'));
    await press(chrome, 'Tab');
    await press(chrome, 'Enter', { times: 2 });
    await state((x) => x.level === '67%');
    await chrome.evaluate(`document.querySelector('.HierarchyView-chartScroll').dataset.before = '1';
        __preview.form.take({ value: [{ id: 'o1', name: 'Contoso Americas', entityType: 'account' }] }); __preview.paint();`);
    await settled(() => chrome.evaluate("!!document.querySelector('.HierarchyView-chartScroll:not([data-before])')"), (fresh) => fresh);
    s = await state(drawn('o1'));
    check('the standard lookup changed beside it: drawn anew, still 67%', shown(s), ['67%', 145, true]);
}

async function main() {
    const spare = http.createServer();
    await new Promise((resolve) => spare.listen(0, resolve));
    const port = spare.address().port;
    await new Promise((resolve) => spare.close(resolve));
    const server = spawn(process.execPath, [path.join(root, 'dev', 'serve.js'), '--no-open', '--port', String(port)], { stdio: 'ignore' });
    await sleep(600);

    const chrome = await launch({ width: 1100, height: 900 });

    try {
        await walk(chrome, port, 'tree');
        await walk(chrome, port, 'chart');
        await chooseWalk(chrome, port, true);
        await chooseWalk(chrome, port, false);
        await zoomWalk(chrome, port);
        await zoomKeptWalk(chrome, port);
        const errors = await chrome.evaluate('(window.__pageErrors || []).length');
        check('no page errors', errors, 0);
    } finally {
        await chrome.close();
        server.kill();
    }

    console.log(`\n  ${passed} passed, ${failed} failed — real keys in the preview; a form is SPEC.md's walkthrough\n`);
    process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
