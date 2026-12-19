---
title: Limitations
description: What Hierarchy View does not do, and why each of those is a decision.
order: 7
---

# Limitations

Each of these is a constraint that was chosen, not a defect waiting on a fix.

- **It changes one record's parent: the one the form is open on.** With *Choose
  the parent* on, the control writes the lookup it is bound to, and the form
  saves it. To move another record in the tree, open it. There is no drag and
  drop, no *add child* and no delete: those would write to records whose forms,
  rules and unsaved changes nobody is looking at.
- **A new parent is not saved until the form is.** The tree shows it at once and
  says *New parent not saved yet*; the child counts beside it are worked out, not
  read. A save that Dataverse refuses leaves the new parent in the field, as it
  does with any lookup, and the note stays until you undo it or save it.
- **Choosing starts from the first page of top-level records.** A table can have
  thousands with no parent, so the list shows as many as *Children per node*
  allows, by name, and search finds the others. Search looks for the text
  anywhere in the **primary name**, from two letters on, and lists the first 20.
  Records without a name are left out of the list.
- **The lookup's own filters are not applied.** A view or a related-records
  filter set on the column in the form designer limits the standard lookup
  dialog, not this list: every record the user can read is offered.
- **Model-driven only.** It binds a `Lookup.Simple`, which canvas apps cannot
  bind, and it reads through `context.webAPI`, which canvas apps do not have.
  There is no canvas page because there is nothing to put on it.
- **One table.** The lookup must point at the record's own table. A customer
  lookup (account *or* contact) and a regarding lookup are polymorphic, and a
  hierarchy that changes table halfway down is not one tree.
- **Children arrive a page at a time, per node.** *Children per node* is the
  page size, capped at 250 by the control and by the platform. A node with more
  children shows the first page, ordered by name, and says *Showing the first
  N*. There is no *load more* under one node — a record with hundreds of direct
  children is a list, not a tree, and a view serves it better.
- **Counts before opening need a hierarchical relationship.** A closed node's
  child-count badge and the "chevron only where there are children" behaviour
  come from Dataverse's `CountChildren` aggregate, which exists only for a
  relationship flagged hierarchical. On any other self-referential lookup every
  node gets a chevron until it is opened, and its count once it has. The flag is
  one checkbox on the relationship.
- **One hundred levels.** Dataverse limits hierarchical operators to 100
  recursions, and the fallback route stops walking up after 20 levels. Neither
  has been met by a real hierarchy.
- **An ancestor the user cannot read ends the chain there.** The tree starts at
  the top-most record the user is allowed to see, without saying that anything
  sits above it. Saying so would leak that a record exists.
- **Below 480 pixels the org chart draws the tree, and the tree's indent
  tightens** from 24 to 16 pixels per level, so four levels still fit a phone;
  nothing is hidden. The measurement is the control's own width, not the
  browser's — a narrow form column on a desktop does the same, and a field
  with its label beside it in a two-column section is often that narrow.
- **Zooming shows the shape, not more text.** The buttons scale the whole chart,
  from 40% to 150%, so a long name is cut at the same letter at every size. *Fit
  to width* stops at 40%, where a very wide family still scrolls, and never
  enlarges a small one. The zoom stays while the form is on the record, also
  when its parent changes, and is not remembered after that: the next record
  opens at actual size. Only what is loaded is drawn: an ancestor shows the
  branch you are on until *Show all children*, as in the tree.
- **Every card is one height**, the height the card with the most detail lines
  needs, so a level is one straight line. A long name is cut with an ellipsis
  and shown whole on hover; the tree wraps it instead.
- **Pictures come from the table's primary image column only.** One picture
  per record, the 144-pixel thumbnail; a second Image column is not read. A
  table without an image column shows initials.
- **Not yet measured on the phone client or Power Pages**, and **not yet
  heard under a screen reader.** The web client is where every claim above was
  checked; the phone layout renders in the harness and has not been opened on
  a device, and the keyboard follows the WAI-ARIA tree pattern but nobody has
  listened to it with Narrator or NVDA.
