---
title: Overview
description: What Hierarchy View does, and when to reach for it.
order: 1
---

# Hierarchy View

A record's place in its hierarchy — ancestors above, children below — from its parent lookup.

:::callout{type=warning}
**Reference example · built with AI.** This control was written with AI (Claude) and tested on a live Dataverse form; its code has not been reviewed line by line. It is published as a worked example and is not maintained — read the source and [SPEC.md](https://github.com/pcfhub/pcf-hierarchy-view/blob/main/SPEC.md) (what was measured on the form) before you use it. Fixes are not guaranteed.
:::

::image{src=media/screenshot-chart-0.3.png alt="An org chart on an account form: Contoso Holdings at the top with Contoso Americas and Contoso Europe side by side beneath it, each card with a picture, a city and a revenue; under Contoso Europe the open record Contoso Deutschland GmbH, marked 'This record', with its two subsidiaries below it" zoom}

::image{src=media/screenshot.png alt="The same hierarchy as an indented tree: Contoso Holdings at the top, Contoso Europe beneath it, the open record Contoso Deutschland GmbH marked 'This record' with a count of 2, and its two child accounts indented below with their city and revenue" zoom}

Place it on the lookup that points at a record's own table — **Parent Account**
on an account, **Manager** on a user, the *Parent* column of a custom table —
and it draws the record's position in that hierarchy: every ancestor up to the
top, the record itself marked, and its children beneath it, each expandable
one level at a time — as an indented tree, or since 0.3.0 as an **org chart**,
top down, with each record's **picture** if you want them. Click a name to
open that record. Since 0.4.0 it can also **give the record a new parent**, if
you turn that on.

Model-driven apps removed their built-in hierarchy visualisation in October
2025. This is a replacement that lives on the form rather than behind a button,
reads the same self-referential relationship, and works whether or not that
relationship was ever flagged as hierarchical.

## Why this one

- **It configures itself from the column it is bound to.** The target table,
  the column children are filtered on, the record's own parent — all read from
  the lookup. Rebind it to another parent lookup and it shows that hierarchy.
- **It works on a lookup nobody flagged as hierarchical.** Dataverse's
  hierarchy operators need `IsHierarchical` set on the relationship, and on a
  custom table it usually is not. The control asks first: with the flag it
  reads the whole ancestor chain in one call and knows how many children each
  node has; without it, it walks up one level at a time and filters children on
  the lookup. Both work; the second just has no counts until a node is opened.
- **It loads what you look at.** Children come one node at a time, ordered by
  name and capped at a page size you set. An ancestor shows only the branch you
  are on until you ask for *Show all children*, so a wide company tree does not
  arrive all at once.
- **It shows the columns you name.** Up to three logical names under each
  record — a city, a revenue, an owner — as the platform formats them.
- **A tree or an org chart.** The tree fits any column. The chart lays a team
  of teams side by side and hangs a team of leaves in a column, so twelve
  direct reports are one card wide; it scrolls sideways inside its own column
  and keeps this record in the middle. Below 480 pixels it draws the tree.
- **Pictures, from the table's own image column.** Whatever the table shows in
  its form header — `entityimage`, or a custom Image column made primary — on
  each card, and the record's initials where it has none.
- **One stop for the keyboard.** Tab reaches the tree once; the arrows walk it,
  → and ← open and close, Home and End jump, typing a name finds it, Enter
  opens the record. The same keys in both layouts.
- **A new parent, chosen from the tree.** Off until you turn it on. *Choose
  parent* opens the table's records as a tree, with a search box; one press
  puts the record under another one. The form saves it, so its rules and
  security apply, and until then the control says *New parent not saved yet*
  and offers the old one back.
- **No loops.** A record cannot go under itself or under anything below it. The
  control says so by name before the save; Dataverse would refuse it after.
- **Zoom, in the org chart.** Off until you turn it on: out to 40%, in to 150%,
  or fitted to the width.
- **It writes nothing unless you ask it to.** With *Choose the parent* off, the
  control reads the lookup and leaves it exactly as it found it.

## What it works with

| Host | Works | Notes |
| --- | --- | --- |
| Model-driven form (web) | Yes | Both routes, counts on a hierarchical lookup |
| Model-driven form (phone, tablet) | Yes | Below 480px the chart draws the tree and the indent tightens; not yet measured on the phone client |
| Canvas app | No | Binds a `Lookup.Simple`, which canvas cannot |
| Power Pages | No | No Web API from a code component there |

## What it does not do

It changes the parent of the record the form is open on, and of no other: there
is no drag and drop, and no *add child*. See [Limitations](limitations.md) for
what else was decided against.
