---
title: API reference
description: Properties and outputs, generated from the control manifest.
order: 5
---

# API reference

<!--
  Do not write the property tables by hand.

  `props-table` renders from what the hub parsed out of
  ControlManifest.Input.xml at the release being viewed, so it cannot drift from
  the control. A hand-written table is wrong the first time somebody adds a
  property and forgets this file, and a reader has no way to tell.

  kind: input | bound | output | dataset | dataset_column
  Omit `kind` to render every property in one table.
-->

## Input properties

::props-table{kind=input}

## Bound properties

::props-table{kind=bound}

## Notes

**The bound lookup** is read, and written only while **Choose the parent** is on
and somebody chooses: one record of the lookup's own table, or nothing for *No
parent*. The form saves it. With the property off, or on a read-only form, an
inactive record or a column the user may not update, the control never writes.

**Detail columns** is a comma-separated list of logical names —
`address1_city, revenue, primarycontactid`. Case does not matter, spaces are
ignored, duplicates and the primary name and key are dropped, and anything that
is not a logical name (`[a-z][a-z0-9_]*`) is dropped rather than sent to the
server. The first three survivors are shown, in the order given, as the
platform formats them: a currency with its symbol, a choice as its label, a
lookup as the related record's name.

**Layout** is `tree` or `chart`; blank is the tree. **Show pictures**, **Choose
the parent** and **Zoom buttons** are Yes/No; blank is off. None of them is a
default the platform hands over — a blank input arrives empty, and the control
reads empty as the tree and as off. **Zoom buttons** does nothing while the tree
is drawn.

**Levels open at start** is clamped to 0–5. **Children per node** is clamped to
1–250 and is the page size of every children query; a node with more children
than that shows the first page and says so.
