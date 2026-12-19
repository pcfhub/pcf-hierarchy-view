---
title: Migrating to 0.4
description: What changed, and what a maker has to do about it.
appliesTo: ">=0.4.0"
order: 9
---

# Migrating to 0.4

## What changed

**Two new properties, both off.** *Choose the parent* adds a button that gives
the record a new parent; *Zoom buttons* adds zoom to the org chart. A form that
had 0.3 draws exactly what it drew, and the control writes nothing, until
somebody sets them.

## What to do

**Nothing.** No property was renamed or removed and no feature is newly
required.

**Before you turn on *Choose the parent*,** know that anybody who can edit the
lookup on that form can then change it from the control. If the standard lookup
was locked or hidden by a form script rather than by security, lock this control
the same way: it follows the field's read-only state. A filter set on the lookup
in the form designer does not limit the list.

## Migrating to 0.3

**Two new properties, both off.** *Layout* (the tree, as before, or an org
chart) and *Show pictures*.

**The keyboard.** The tree is one Tab stop with the arrow keys inside it, where
0.2 made every chevron and every name a stop of its own. Somebody who tabbed
through the rows now tabs past the tree in one press and moves inside it with the
arrows; a mouse works as before.

## Migrating to 0.2.0

**Sample data (demo only) is gone.** Until 0.1.2 it took a JSON tree that the
control drew instead of querying. A form where it was set queries the record's
hierarchy as it would anywhere else; nothing needs removing.
